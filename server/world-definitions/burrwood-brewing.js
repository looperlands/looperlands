const {randomUUID} = require('node:crypto');
const {mix, capacity, cooldown} = require('../../shared/js/burrwood-brewing');
const ingredients = require('./burrwood-ingredients');
const botanicals = require('./burrwood-botanicals');
const createEffects = require('./burrwood-brew-effects');
const id = 'burrwood-brewing';
const legendaryPiers = require('../maps/world_server_burrwood.json').fishingAreas
    .filter(area => area.scope !== 'closed' && area.fish.some(row => row.rarity === 'legendary'))
    .map(area => [area.x + Math.floor(area.width / 2), area.y]);
const supplies = [...ingredients.values()];
const empty = {revision: 'empty', bottles: [], recipes: [], readyAt: 0};

function brew(recipe) {
    return mix(...recipe.items.map(key => ingredients.get(key)));
}

function recipeFor(request, bag) {
    const {items, charm} = request;
    if (!Array.isArray(items) || ![2, 3].includes(items.length) ||
        !items.every(key => ingredients.get(key)?.property)) return;
    if (charm != null) {
        const label = ingredients.get(charm);
        if (label?.group !== 'Oddities' || !(bag[label.kind] > 0)) return;
    }
    const recipe = {items, charm: charm ?? null};
    const result = brew(recipe);
    if (!result.blocked) return {recipe, discovery: result.discovery};
}

function createScene(world) {
    const memory = world.server?.npcMemory;
    const itemEffects = createEffects(world);
    const busy = new Set(), paid = new Map(), guests = new WeakMap();
    // Scene packets run every tick. Read the cloned session and persistent
    // notebook once on entry, then update the HUD summary only after a save.
    const summaries = new WeakMap();
    const owner = (player, session = world.server.cache.get(player.sessionId)) =>
        session.f2p === true ? player : String(player.nftId).toLowerCase();

    function summary(book) {
        const herbCount = Object.values(book.herbs || {}).reduce((sum, item) => sum + item.qty, 0);
        return {count: book.bottles.length, herbCount, herbs: book.herbs};
    }

    function save(player, key, next) {
        if (key === player) guests.set(player, next);
        else memory.remember('burrwood', id, player, JSON.stringify(next), {replace: true});
        summaries.set(player, summary(next));
        paid.delete(key);
    }

    function read(player, key) {
        if (paid.has(key)) save(player, key, paid.get(key));
        if (key === player) return guests.get(player) || empty;
        const flag = memory.flagsFor('burrwood', id, player).values().next().value;
        if (!flag) return empty;
        const book = JSON.parse(flag);
        // Keep discoveries still present in notebooks from before the checklist.
        if (!book.discoveries) {
            book.discoveries = {};
            for (const recipe of [...book.recipes].reverse()) {
                const {discovery} = brew(recipe);
                if (discovery) book.discoveries[discovery] ||= recipe;
            }
        }
        return book;
    }

    function state(player) {
        const session = world.server.cache.get(player.sessionId);
        const data = session.gameData;
        const shift = data.quests?.IN_PROGRESS?.some(q => (q.questKey || q.id) === 'BURR_SHIFT');
        const book = read(player, owner(player, session));
        const shelf = supplies.map(item => {
            if (item.group === 'Rare') {
                const stash = book.herbs?.[item.id];
                return {...item, qty: stash?.qty || 0, readyAt: stash?.readyAt || 0};
            }
            return {...item, qty: data.items?.[item.kind] || 0, reserved: item.id === 'cordial' && shift ? 1 : 0};
        });
        summaries.set(player, summary(book));
        const {revision, bottles, recipes, readyAt} = book;
        return {revision, bottles, recipes, discoveries: book.discoveries || {}, readyAt, shelf, now: Date.now()};
    }

    async function submit(player, request, exchanges) {
        const key = owner(player);
        if (busy.has(key)) return 'Your last batch is still simmering.';
        const book = read(player, key);
        const now = Date.now();
        if (request?.action === 'pick') {
            const herbs = botanicals.harvest(world, player, book.herbs, request, now);
            if (!herbs) return 'No ripe plant here. Try another patch.';
            save(player, key, {...book, revision: randomUUID(), herbs});
            return;
        }
        if (request?.revision !== book.revision) return 'Your satchel changed. Check the bottles.';
        if (request.action === 'drink') {
            if (book.readyAt > now || itemEffects.active(player)) return 'Wait for the last brew to wear off.';
            const bottle = book.bottles.find(row => row.id === request.bottle);
            if (!bottle) return 'That bottle is gone.';
            const drink = brew(bottle);
            const conflict = itemEffects.conflict(player, drink);
            if (conflict) return conflict;
            const readyAt = now + Math.max(cooldown, drink.seconds) * 1000;
            save(player, key, {...book, revision: randomUUID(), readyAt, bottles: book.bottles.filter(row => row !== bottle)});
            itemEffects.apply(player, drink, now);
            return;
        }
        if (request.action !== 'bottle' || !world.scenes.get('burrwood-kitchen').stationAt(player)) return 'Stand by a kettle to brew.';
        if (book.bottles.length >= capacity) return 'Your satchel is full.';
        const data = world.server.cache.get(player.sessionId).gameData;
        const batch = recipeFor(request, data.items || {});
        if (!batch) return 'Choose a valid mixture and a label you own.';
        const {recipe, discovery} = batch;
        // Botanical stock belongs to the satchel. Stage its debit alongside the
        // new bottle so failed inventory exchanges cannot consume a rare plant.
        const herbs = {...book.herbs}, costs = [];
        for (const ingredient of recipe.items) {
            const item = ingredients.get(ingredient);
            if (item.group !== 'Rare') costs.push({item: item.kind, amount: 1});
            else if (herbs[ingredient]?.qty > 0) herbs[ingredient] = {...herbs[ingredient], qty: herbs[ingredient].qty - 1};
            else return 'You need more ' + item.name + '.';
        }
        const same = row => row.items.join() === recipe.items.join() && row.charm === recipe.charm;
        const next = {...book, herbs, revision: randomUUID(), bottles: [...book.bottles, {...recipe, id: randomUUID()}],
            recipes: [recipe, ...book.recipes.filter(row => !same(row))].slice(0, 20)};
        // The permanent collection and the recent list share the bottle's
        // receipt. Only the first successful version of each recipe is kept.
        if (discovery && !book.discoveries?.[discovery]) {
            next.discoveries = {...book.discoveries, [discovery]: recipe};
        }
        busy.add(key);
        try {
            if (costs.length) await exchanges.spend({sessionId: player.sessionId, costs});
            // Retry only the local receipt on read if saving after payment fails.
            paid.set(key, next);
            save(player, key, next);
        } catch (error) {
            if (error.code === 'insufficient_items') return 'You no longer have enough ingredients.';
            if (error.code === 'exchange_in_progress') return 'Your bag is busy. Try again shortly.';
            throw error;
        } finally {
            busy.delete(key);
        }
    }

    function packet(player) {
        if (!player?.nftId || !memory || player.isBot?.()) return;
        if (!summaries.has(player)) {
            const session = world.server.cache?.get(player.sessionId);
            if (!session) return;
            const key = owner(player, session);
            if (paid.has(key)) return;
            summaries.set(player, summary(read(player, key)));
        }
        const {count, herbCount, herbs} = summaries.get(player);
        const active = itemEffects.active(player);
        const sites = botanicals.growing(world, player, herbs, Date.now());
        if (!count && !herbCount && !active && !sites.length) return;
        const packet = {rendererExtensions: []};
        if (sites.length) {
            packet.rendererExtensions.push({id: 'burrwood-botanicals', script: 'burrwood-botanicals-worker.js',
                data: {scene: world.map.getSceneAt(player.x, player.y).id, sites}});
        }
        if (count || active || herbCount) packet.brewing = {count, herbCount, name: active?.name, expiresAt: active?.expiresAt, secret: active?.secret};
        if (!active) return packet;
        const {fx, finish, startedAt, seconds, burst, stats} = active;
        const plants = stats.forageRadius ? [...world.scenes.get('burrwood-forage').ripe(player),
            ...sites.map(site => [site.x, site.y])] : undefined;
        packet.rendererExtensions.push({id, script: 'burrwood-brewing-worker.js', alignStart: true,
            data: {fx, finish, startedAt, seconds, plants, sky: active.secret === 'sky', radius: stats.forageRadius,
                piers: active.secret === 'river' ? legendaryPiers : undefined,
                burst: burst && {...burst, at: burst.at - startedAt}}});
        return packet;
    }

    return {itemEffects, state, submit, packet};
}

function installHttp(app, {cache, worlds, inventoryExchanges}) {
    const path = '/session/:sessionId/burrwood-brewing';
    async function handle(req, res, write) {
        const {sessionId} = req.params;
        const session = cache.get(sessionId);
        if (session?.mapId !== 'burrwood' || !session.gameData) return res.sendStatus(404);
        const world = worlds().burrwood;
        const player = world?.getPlayerById(session.entityId);
        const live = () => player?.hasEnteredGame && player.sessionId === sessionId && player.mapId === 'burrwood' &&
            !player.isDead && !player.disconnected && !player.isBot?.() && !!player.nftId &&
            player.nftId === session.nftId && player.walletId === session.walletId;
        if (!live()) return res.sendStatus(403);
        const scene = world.scenes.get(id);
        res.set('Cache-Control', 'no-store');
        try {
            const error = write && await scene.submit(player, req.body, inventoryExchanges);
            if (!live() || !cache.get(sessionId)) return res.sendStatus(403);
            if (write && req.body?.action === 'pick') {
                if (error) return res.status(409).json({error});
                return res.status(200).json({name: ingredients.get(req.body.id).name});
            }
            return res.status(error ? 409 : 200).json({...scene.state(player), error});
        } catch (error) {
            console.error('Unable to confirm Burrwood brew', error.message);
            return res.sendStatus(503);
        }
    }
    app.get(path, (req, res) => handle(req, res, false));
    app.post(path, (req, res) => handle(req, res, true));
}

module.exports = {id, installHttp, createScene};
