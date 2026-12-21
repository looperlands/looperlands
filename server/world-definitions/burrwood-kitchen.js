const {dayOf} = require('../js/dailyplay');
const {getName} = require('../../shared/js/altnames');
const entities = require('../../shared/js/mapmakerentities.json');
const {placements} = require('../../tools/tiles/burrwood.json');
const forage = require('./burrwood-forage');
const id = 'burrwood-kitchen';
const landings = placements.filter(p => p.action === 'lookMorelPot');
const reach = 5, warrens = 10, inn = 18, clubhouse = 599;
const pointsPerDish = 5;
const heat = {period: 4000, opens: 1200, closes: 2800};

function drop(item, required, enemy, habitat, directions) {
    const lookup = key => entities.find(entry => entry.id === 'burrwood_' + key);
    const mob = lookup(enemy);
    const {name, kind} = lookup(item);
    return {source: 'loot', item, required, name, kind, enemy: mob.name, type: mob.id, habitat, directions};
}

const pear = drop('pear', 7, 'thornbuck', 'Hollow grove heart', 'Northeast of the Dry Sock Inn in Kingfisher Reach');
const curl = drop('curl', 10, 'fiddlefrond', 'Hollow grove nest', 'Just south of the Thornbucks in Kingfisher Reach');
const cap = drop('cap', 5, 'puffcap', 'Spores', 'West side of Glowcap Basin · Lv 22');
const chili = drop('chili', 5, 'cindertail', 'Spark chute', 'East side of the Last Kiln · Lv 41');
const dumpling = drop('dumpling', 4, 'kilnclaw', 'Cooling trough', 'Cooling trough in the Last Kiln · Lv 44');

// The pier's Post bridge catch table replaces the brook on its east side.
// Both spots accept Bobbin's level-one rod, but only the brook has chub.
const fish = [
    {item: 'alderdace', x: 81, directions: 'Stump Square pier, two steps right of Bobbin. Cast two tiles south.'},
    {item: 'acornchub', x: 77, directions: 'Stump Square bank, two steps left of Bobbin. Cast two tiles south.'}
].map(food => ({...food, source: 'catch', kind: food.item, required: 2, y: 121, name: getName(food.item)}));

const kinds = new Set([pear, curl, cap, chili, dumpling, ...fish, ...forage.plants].map(food => food.kind));
function gather(item, required) {
    return {...forage.plants.find(plant => plant.item === item), required};
}

const pondBank = {x: 124, y: 136, directions: 'North shore of the pond southwest of Kingfisher bridge. Press E to cast.'};

function localIngredient(food, scene) {
    if (food.source === 'catch' && (scene === inn || scene === reach)) return {...food, ...pondBank};
    if (scene === warrens) {
        if (food.item === pear.item) return {...food, habitat: 'Spore hollow edge', directions: 'East of the green wheel in Spore Warrens'};
        if (food.item === curl.item) return {...food, habitat: 'Spore hollow nest', directions: 'South of the Thornbucks in the east tunnel'};
    }
    return food;
}

function needsMore(food) {
    return food.collected < food.required;
}

function progress(food) {
    return food.name + ' ' + food.collected + '/' + food.required;
}

function balance(items, kind) {
    const quantity = items?.[kind];
    return Number.isSafeInteger(quantity) && quantity > 0 ? quantity : 0;
}

const guests = ['Purl', 'Burr', 'Mothkin', 'Wick', 'Tansy', 'Pip', 'Sloe'];

function orders(day) {
    const seed = Date.parse(day) / 86400000;
    const soupFish = fish[seed % 2];
    const [soupGreen, hotpotGreen] = Math.floor(seed / 2) % 2 ? [curl, pear] : [pear, curl];
    return [
        ['Short', 'Dam keeper’s greens', {...pear, required: 3}, curl, gather('briarberry', 4), gather('honeycap', 2)],
        ['Medium', 'Glowcap fish soup', soupFish, soupGreen, cap, gather('glowmorel', 4), gather('mistbell', 2)],
        ['Long', 'Last Kiln hotpot', fish[(seed + 1) % 2], soupFish, hotpotGreen, chili, dumpling,
            gather('glowmorel', 5), gather('emberbloom', 3), seed % 2 ? gather('honeycap', 4) : gather('briarberry', 6)]
    ].map(([effort, dish, ...foods], i) => ({guest: guests[(seed + i * 3) % guests.length], effort, dish, foods}));
}

function live(player, session) {
    return session?.mapId === 'burrwood' && player?.hasEnteredGame && player.mapId === session.mapId &&
        !player.isDead && !player.disconnected && !player.isBot?.() && !!player.nftId &&
        session.nftId === player.nftId && session.walletId === player.walletId;
}

function createScene(world) {
    const memory = world.server?.npcMemory;
    const pots = new WeakMap();
    const changes = new WeakMap();
    const serving = new Set();
    const paid = new Map();
    const room = point => world.map?.getSceneAt?.(point.x, point.y)?.id;
    const stations = landings.map(row => ({room: room(row), row,
        center: {x: row.x + Math.floor(row.width / 2), y: row.y}}));
    const counter = stations.find(s => s.room === inn);
    const cauldron = stations.find(s => s.room === warrens);

    // The clubhouse door handles ownership. Only a player already inside
    // can use its cookware. The request never supplies a location.
    function stationAt(player) {
        const here = room(player);
        if (here !== inn && here !== warrens && here !== clubhouse) return;
        return stations.find(({room, row}) => room === here && player.x >= row.x - 1 &&
            player.x <= row.x + row.width && player.y >= row.y - 1 && player.y <= row.y + row.height);
    }

    function destination(player) {
        const here = room(player);
        if (here === warrens) return cauldron;
        if (here !== clubhouse) return counter;
        const distance = ({center}) => Math.abs(center.x - player.x) + Math.abs(center.y - player.y);
        return stations.filter(s => s.room === clubhouse).sort((a, b) => distance(a) - distance(b))[0];
    }

    const remember = (player, flag, replace = false) => {
        memory.remember('burrwood', id, player, flag, {replace});
        changes.set(player, (changes.get(player) || 0) + 1);
    };

    // A confirmed inventory debit must never be repeated if the local points
    // file temporarily fails. Retry only the serving receipt on the next read.
    function recordServing(player) {
        const flag = paid.get(player.nftId);
        if (!flag) return;
        remember(player, flag);
        paid.delete(player.nftId);
    }

    function ticket(player, day) {
        recordServing(player);
        const flags = memory.flagsFor('burrwood', id, player);
        const active = flags.has(day);
        const menu = orders(day);
        const served = active ? menu.filter((_, n) => flags.has(day + ':' + n + ':served')).length : 0;
        const key = day + ':' + served;
        const order = menu[served];
        const scene = room(player);
        // All pickups, including those from before the shift, already reside
        // in this bag. A second counter would let one item fill two orders.
        const items = world.server.cache?.get(player.sessionId)?.gameData?.items;
        const ingredients = order ? order.foods.map(food => {
            const available = balance(items, food.kind);
            return {...localIngredient(food, scene), available, collected: Math.min(available, food.required)};
        }) : [];
        const upcoming = menu.slice(served + 1).map(({dish, foods}) => ({
            dish, ingredients: foods.map(({source, item, name, required}) => ({source, item, name, required}))
        }));
        return {day, active, key, served, total: menu.length, points: pointsPerDish * served, upcoming,
            pointsPerDish, guest: order?.guest, dish: order?.dish, effort: order?.effort, ingredients};
    }

    async function submit(player, station, request, now, inventoryExchanges) {
        const day = dayOf(now);
        const current = ticket(player, day);
        const {key, active, ingredients} = current;
        const {action, items} = request || {};
        if (serving.has(player.nftId) || request?.key !== key || !ingredients.length) return {status: 409, data: current};
        if (action === 'accept') {
            // Expire the previous day's flags on the first sign-up. The key is
            // dedicated to this challenge, separate from Morel's dialogue memory.
            if (!active) remember(player, day, true);
            return {data: ticket(player, day)};
        }
        if (!active || ingredients.some(needsMore)) return {status: 409, data: current};
        if (action === 'cook') {
            if (!Array.isArray(items) || items.length !== ingredients.length ||
                !ingredients.every(i => items.includes(i.item))) return {status: 400, data: current};
            pots.set(player, {key, station, started: now});
            return {data: {...current, heat}};
        }
        const pot = pots.get(player);
        if (action !== 'serve' || pot?.key !== key || pot.station !== station) return {status: 409, data: current};
        const elapsed = (now - pot.started) % heat.period;
        // Allow a short network round trip at the edges of the green window.
        if (elapsed < heat.opens - 200 || elapsed > heat.closes + 200) {
            return {data: {...current, miss: true, heat}};
        }
        // Only a successful timing window spends the complete server recipe.
        // Lock the avatar across entrances while the provider confirms the debit.
        const costs = ingredients.map(food => ({item: String(food.kind), amount: food.required}));
        const avatar = player.nftId;
        serving.add(avatar);
        try {
            await inventoryExchanges.spend({sessionId: player.sessionId, costs});
            pots.delete(player);
            paid.set(avatar, key + ':served');
            recordServing(player);
            return {data: {...ticket(player, dayOf(Date.now())), servedGuest: current.guest}};
        } catch (error) {
            if (error.code === 'insufficient_items' || error.code === 'exchange_in_progress') {
                return {status: 409, data: ticket(player, day)};
            }
            throw error;
        } finally {
            serving.delete(avatar);
        }
    }

    return {
        ticket, submit, stationAt,
        revision(player, items) {
            return [Math.floor(Date.now() / 86400000), changes.get(player) || 0,
                ...Array.from(kinds, kind => balance(items, kind))].join(':');
        },
        goal(player) {
            if (!memory || !player?.nftId) return;
            const order = ticket(player, dayOf(Date.now()));
            if (!order.active || !order.ingredients.length) return;
            const next = order.ingredients.find(needsMore);
            const goal = {id, name: 'Midnight Kitchen · ' + order.guest, active: true};
            if (!next) {
                const station = destination(player);
                const place = station.room === clubhouse ? 'the kettle or herb counter beside the east bread shelves' :
                    station.room === warrens ? 'Morel’s cauldron west of the green wheel in Spore Warrens' :
                        'the right-hand soup counter in the Dry Sock Inn';
                return {...goal, ...station.center, clue: 'Serve ' + order.dish + ' at ' + place + '.'};
            }
            if (next.source === 'forage') {
                const site = world.scenes.get(forage.id)?.nearest(player, next);
                const clue = site ? 'Pick with E. ' + next.directions : 'Let the patches grow back. ' + next.directions;
                return {...goal, ...site, clue: progress(next) + ' · ' + clue};
            }
            if (next.source === 'catch') {
                return {...goal, x: next.x, y: next.y, radius: 0,
                    clue: progress(next) + ' · Catch or use fish from your bag. ' + next.directions + ' Bobbin has a Willow Rod at the Stump Square pier.'};
            }
            const area = world.map.mobAreas.find(a => a.type === next.type && a.name === next.habitat && a.nb > 0);
            return {...goal, ...(area && {x: area.x + Math.floor(area.width / 2), y: area.y + Math.floor(area.height / 2), radius: 4}),
                clue: progress(next) + ' · Pick up drops from ' + next.enemy + '. ' + next.directions + '.'};
        },
        event(player, type, data) {
            if (type !== 'LOOT_ITEM' || !kinds.has(data?.kind) || !Number.isSafeInteger(data.amount) ||
                data.amount <= 0 || !memory || !live(player, data.playerData) || paid.has(player.nftId)) return;
            const current = ticket(player, dayOf(Date.now()));
            if (!current.active) return;
            const food = current.ingredients.find(i => i.kind === data.kind);
            if (!food || food.available - data.amount >= food.required) return;
            const {Notify} = require('../js/message');
            const next = current.ingredients.find(needsMore);
            let hint = '';
            if (!next) hint = ' · Serve at the Dry Sock Inn or Morel’s cauldron in Spore Warrens.';
            else if (!needsMore(food)) hint = (next.source === 'catch' ? ' · Catch ' : ' · Pick up ') + progress(next) + '.';
            world.pushToPlayer(player, new Notify('Midnight Kitchen · ' + progress(food) + hint));
        },
        forget(player) {pots.delete(player); changes.delete(player);},
        packet(player) {
            // The Long Table already has its own kettle and herb pot.
            if (!player) return;
            const here = room(player);
            if (here !== inn && here !== warrens) return;
            const station = here === warrens ? cauldron : counter;
            return {rendererExtensions: [{id, script: 'burrwood-kitchen-worker.js', data: station.center}]};
        }
    };
}

function installHttp(app, {cache, worlds, inventoryExchanges}) {
    const path = '/session/:sessionId/midnight-kitchen';
    async function handle(req, res, read) {
        const {sessionId} = req.params;
        const session = cache.get(sessionId);
        if (session?.mapId !== 'burrwood') return res.sendStatus(404);
        const world = worlds().burrwood;
        const player = world?.getPlayerById(session.entityId);
        if (!live(player, session) || player.sessionId !== sessionId) return res.sendStatus(403);
        const kitchen = world.scenes.get(id);
        const station = kitchen.stationAt(player);
        if (!station) return res.sendStatus(403);
        res.set('Cache-Control', 'no-store');
        try {
            if (read) return res.json(kitchen.ticket(player, dayOf(Date.now())));
            const {status = 200, data} = await kitchen.submit(player, station, req.body, Date.now(), inventoryExchanges);
            return res.status(status).json(data);
        } catch (error) {
            console.error('Unable to save kitchen order', error.message);
            return res.sendStatus(503);
        }
    }
    app.get(path, (req, res) => handle(req, res, true));
    app.post(path, (req, res) => handle(req, res, false));
}

module.exports = {id, orders, createScene, installHttp};
