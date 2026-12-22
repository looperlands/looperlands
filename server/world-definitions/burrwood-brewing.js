const {randomUUID} = require('node:crypto');
const {mix, describe, cooldown} = require('../../shared/js/burrwood-brewing');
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

// Stable slot identity across refills. A rival pair loses its second
// property, so only interchangeable partners can be sorted.
function stackId(recipe) {
    const [a, b, finish] = recipe.items;
    const pair = brew(recipe).warning ? [a, b] : [a, b].sort();
    return ['brew', ...pair, finish || 'plain', recipe.charm || 'none'].join('-');
}

// Rows and columns match art/burrwood/bottles.pxa. Use a stable tie break
// for equally strong ingredients so reversing a stackable pair keeps its art.
const hues = ['Mending', 'Guard', 'Might', 'Aim', 'Haste', 'Veil', 'Angling', 'Insight', 'Fortune'];
function bottleArt(bottle, potion) {
    const parts = bottle.items.map(key => ingredients.get(key));
    const [main] = parts.slice(0, potion.warning ? 1 : 2).sort((a, b) =>
        (b.potency || 0) - (a.potency || 0) || a.id.localeCompare(b.id));
    const column = potion.secret || parts.some(p => p.group === 'Rare') ? 3 :
        parts.some(p => p.group === 'Fish') ? 2 : parts.some(p => p.group === 'Loot') ? 1 : 0;
    return {sheet: 'burrwood-bottles', columns: 4, rows: hues.length, column, row: hues.indexOf(main.property)};
}

function addBottles(book, recipe, amount) {
    const id = stackId(recipe);
    const qty = (book.bottles.find(stack => stack.id === id)?.qty || 0) + amount;
    return [...book.bottles.filter(stack => stack.id !== id), {...recipe, id, qty}];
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

// A server owns all maps. Share the gift provider, write locks and paid
// receipts across worlds, including while a player is going through a portal.
const inventories = new WeakMap();
function createInventory(server) {
    const memory = server.npcMemory;
    const busy = new Set(), paid = new Map(), guests = new WeakMap();
    // Scene packets run every tick. Read the cloned session and persistent
    // notebook once on entry, then update the HUD summary only after a save.
    const summaries = new WeakMap();
    const owner = (player, session = server.cache.get(player.sessionId)) =>
        session.f2p === true ? player : String(player.nftId).toLowerCase();

    function summary(book) {
        return {bottles: book.bottles, readyAt: book.readyAt, herbs: book.herbs};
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
        // Upgrade individually saved bottles without losing duplicates.
        if (book.bottles.some(b => !b.qty)) {
            const stacks = new Map();
            for (const bottle of book.bottles) {
                const id = stackId(bottle);
                stacks.set(id, {...bottle, id, qty: (stacks.get(id)?.qty || 0) + (bottle.qty || 1)});
            }
            book.bottles = [...stacks.values()];
        }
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

    function summaryFor(player) {
        if (!player?.nftId || !memory || player.isBot?.()) return;
        if (!summaries.has(player)) {
            const session = server.cache?.get(player.sessionId);
            if (!session) return;
            const key = owner(player, session);
            if (paid.has(key)) return;
            summaries.set(player, summary(read(player, key)));
        }
        return summaries.get(player);
    }

    function inventoryItems(player) {
        if (!player?.nftId || !memory || player.isBot?.()) return {};
        // A previous map can finish a paid brew after the avatar has moved.
        // Inventory requests must see that write even with a cached scene packet.
        const {herbs = {}, bottles, readyAt} = read(player, owner(player));
        const items = {};
        for (const {item} of botanicals.plants) {
            const qty = herbs[item.id]?.qty;
            if (!qty) continue;
            items['herb_' + item.id] = {name: item.name, qty, consumable: false,
                description: 'Brewing herb · ' + item.source, effect: item.property + ' · ' + item.finish + ' finish',
                art: {sheet: 'burrwood-botanicals', columns: 8, rows: botanicals.plants.length, row: item.row}};
        }
        for (const bottle of bottles) {
            const potion = brew(bottle);
            const label = bottle.charm ? ' · ' + ingredients.get(bottle.charm).name : '';
            const name = potion.name + (potion.finish ? ' · ' + potion.finish : '') + label;
            const effects = Object.entries(potion.stats).map(([stat, value]) => describe(stat, value) + (stat === 'forageRadius' ? ' (Burrwood only)' : ''));
            if (potion.fatigue) effects.push('Then ' + potion.fatigue + '% attack speed for ' + (potion.seconds - potion.surge) + 's');
            items[bottle.id] = {name, qty: bottle.qty, consumable: true, quickSlotOnly: true,
                description: 'Potion · ' + bottle.items.map(key => ingredients.get(key).name).join(' + '),
                effect: (potion.surge || potion.seconds) + 's · ' + effects.join(' · '),
                art: bottleArt(bottle, potion),
                cooldown: readyAt, maxCooldown: cooldown * 1000};
        }
        return items;
    }

    const inventoryGifts = {
        accepts: item => item.startsWith('brew-'),
        items(player) {
            if (owner(player) === player) return [];
            return Object.entries(inventoryItems(player)).filter(([item]) => this.accepts(item))
                .map(([item, {name, art, qty, description}]) => ({item, name, art, quantity: qty, description}));
        },
        transfer(sender, recipient, item, quantity, transferId) {
            const from = owner(sender), to = owner(recipient);
            if (from === sender || to === recipient || from === to) return {error: 'item_not_transferable'};
            if (busy.has(from) || busy.has(to)) return {error: 'inventory_unavailable'};
            const source = read(sender, from);
            // Recover a committed transfer even if chat history failed before restart.
            const previous = source.sent?.find(row => row.transferId === transferId);
            if (previous) return previous.item === item && previous.quantity === quantity &&
                previous.recipient === memory.key('burrwood', id, recipient) ? previous.details : {error: 'request_conflict'};
            const bottle = source.bottles.find(b => b.id === item);
            if (!bottle || !Number.isSafeInteger(quantity) || quantity < 1 || bottle.qty < quantity) return {error: 'insufficient_items'};
            const target = read(recipient, to);
            const {name, art, description} = inventoryItems(sender)[item];
            const details = {item, name, art, description};
            const receipt = {transferId, item, quantity, recipient: memory.key('burrwood', id, recipient), details};
            const outgoing = {...source, revision: randomUUID(), sent: [receipt, ...(source.sent || [])].slice(0, 100),
                bottles: source.bottles.map(b => b === bottle ? {...b, qty: b.qty - quantity} : b).filter(b => b.qty)};
            const incoming = {...target, revision: randomUUID(), bottles: addBottles(target, bottle, quantity)};
            memory.replaceTogether('burrwood', id, [[sender, JSON.stringify(outgoing)], [recipient, JSON.stringify(incoming)]]);
            summaries.set(sender, summary(outgoing));
            summaries.set(recipient, summary(incoming));
            return details;
        }
    };

    function savePaidBatch(player, key, next) {
        paid.set(key, next);
        save(player, key, next);
    }

    return {owner, busy, save, savePaidBatch, read, summaryFor, inventoryItems, inventoryGifts};
}

function createScene(world) {
    const server = world.server || world;
    if (!inventories.has(server)) inventories.set(server, createInventory(server));
    const {owner, busy, save, savePaidBatch, read, summaryFor, inventoryItems, inventoryGifts} = inventories.get(server);
    const itemEffects = createEffects(world);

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
        const {revision, bottles, recipes, readyAt} = book;
        return {revision, bottles, recipes, discoveries: book.discoveries || {}, readyAt, shelf, now: Date.now()};
    }

    async function submit(player, request, exchanges) {
        const key = owner(player);
        if (busy.has(key)) return 'Your last batch is still simmering.';
        const book = read(player, key);
        const now = Date.now();
        if (player.mapId !== 'burrwood') return 'Visit a kettle in Burrwood.';
        if (request?.action === 'pick') {
            const herbs = botanicals.harvest(world, player, book.herbs, request, now);
            if (!herbs) return 'No ripe plant here. Try another patch.';
            save(player, key, {...book, revision: randomUUID(), herbs});
            return;
        }
        if (request?.revision !== book.revision) return 'Your satchel changed. Check the bottles.';
        if (request.action === 'drink') return drink(player, key, book, request.bottle, now).error;
        if (request.action !== 'bottle' || !world.scenes.get('burrwood-kitchen').stationAt(player)) return 'Stand by a kettle to brew.';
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
        const bottles = addBottles(book, recipe, 1);
        const next = {...book, herbs, revision: randomUUID(), bottles,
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
            savePaidBatch(player, key, next);
        } catch (error) {
            if (error.code === 'insufficient_items') return 'You no longer have enough ingredients.';
            if (error.code === 'exchange_in_progress') return 'Your bag is busy. Try again shortly.';
            throw error;
        } finally {
            busy.delete(key);
        }
    }

    function drink(player, key, book, id, now) {
        const denied = error => ({consumed: false, error});
        if (book.readyAt > now || itemEffects.active(player)) return denied('Wait for the last brew to wear off.');
        const bottle = book.bottles.find(row => row.id === id);
        if (!bottle) return denied('That bottle is gone.');
        const potion = brew(bottle);
        const conflict = itemEffects.conflict(player, potion);
        if (conflict) return denied(conflict);
        const readyAt = now + Math.max(cooldown, potion.seconds) * 1000;
        const bottles = book.bottles.map(row => row === bottle ? {...row, qty: row.qty - 1} : row).filter(row => row.qty);
        save(player, key, {...book, revision: randomUUID(), readyAt, bottles});
        itemEffects.apply(player, potion, now);
        return {consumed: true, cooldown: readyAt, items: book.bottles.map(row => row.id)};
    }

    function consumeInventoryItem(player, item) {
        if (!item.startsWith('brew-')) return;
        const session = server.cache.get(player.sessionId);
        if (!session || session.mapId !== player.mapId || session.nftId !== player.nftId || session.walletId !== player.walletId ||
            player.isDead || player.disconnected || player.isBot?.()) {
            return {consumed: false, error: 'You cannot drink a potion right now.'};
        }
        const key = owner(player, session);
        if (busy.has(key)) return {consumed: false, error: 'Your last batch is still simmering.'};
        return drink(player, key, read(player, key), item, Date.now());
    }

    function packet(player) {
        const active = itemEffects.active(player);
        const local = player?.mapId === 'burrwood';
        const saved = local && summaryFor(player);
        const sites = saved ? botanicals.growing(world, player, saved.herbs, Date.now()) : [];
        if (!active && !sites.length) return;
        const packet = {rendererExtensions: []};
        if (sites.length) {
            packet.rendererExtensions.push({id: 'burrwood-botanicals', script: 'burrwood-botanicals-worker.js',
                data: {scene: world.map.getSceneAt(player.x, player.y).id, sites}});
        }
        if (!active) return packet;
        packet.brewing = {name: active.name, expiresAt: active.expiresAt, secret: active.secret};
        const {fx, finish, startedAt, seconds, burst, stats} = active;
        const plants = local && stats.forageRadius ? [...world.scenes.get('burrwood-forage').ripe(player),
            ...sites.map(site => [site.x, site.y])] : undefined;
        packet.rendererExtensions.push({id, script: 'burrwood-brewing-worker.js', alignStart: true,
            data: {fx, finish, startedAt, seconds, plants, sky: active.secret === 'sky', radius: stats.forageRadius,
                piers: local && active.secret === 'river' ? legendaryPiers : undefined,
                burst: burst && {...burst, at: burst.at - startedAt}}});
        return packet;
    }

    return {itemEffects, packet, inventoryItems, inventoryGifts, consumeInventoryItem, state, submit};
}

function createPotionScene(world) {
    const {itemEffects, packet, inventoryItems, inventoryGifts, consumeInventoryItem} = createScene(world);
    return {itemEffects, packet, inventoryItems, inventoryGifts, consumeInventoryItem};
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

module.exports = {id, installHttp, createScene, createPotionScene};
