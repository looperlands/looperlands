const {dayOf} = require('../js/dailyplay');
const entities = require('../../shared/js/mapmakerentities.json');
const {placements} = require('../../tools/tiles/burrwood.json');
const {near} = require('./burrwood-passages');
const id = 'burrwood-kitchen';
const station = placements.find(p => p.action === 'lookMorelPot');
const pointsPerDish = 5;
const heat = {period: 4000, opens: 1200, closes: 2800};

function ingredient(item, enemy, habitat, directions) {
    const lookup = key => entities.find(entry => entry.id === 'burrwood_' + key);
    const mob = lookup(enemy);
    return {item, name: lookup(item).name, enemy: mob.name, type: mob.id, kind: mob.kind, habitat, directions};
}

const pear = ingredient('pear', 'thornbuck', 'Spore hollow edge', 'East of the green wheel in Spore Warrens');
const curl = ingredient('curl', 'fiddlefrond', 'Spore hollow nest', 'South of the Thornbucks in the east tunnel');
const cap = ingredient('cap', 'puffcap', 'Spores', 'West side of Glowcap Basin · Lv 22');
const chili = ingredient('chili', 'cindertail', 'Spark chute', 'East side of the Last Kiln · Lv 41');
const prey = new Set([pear, curl, cap, chili].map(food => food.kind));
const guests = ['Purl', 'Burr', 'Mothkin', 'Wick', 'Tansy', 'Pip', 'Sloe'];

// Start with the two packs in the Warrens. Later tickets lead deeper into the mine.
function orders(day) {
    const seed = Date.parse(day) / 86400000;
    return [
        ['Dam keeper’s greens', pear, curl],
        seed % 2 ? ['Glowcap soup', curl, cap] : ['Orchard broth', pear, cap],
        [['Torchlight bisque', cap, chili], ['Ember stew', curl, chili], ['Fireside pears', pear, chili]][seed % 3]
    ].map(([dish, ...foods], i) => ({guest: guests[(seed + i * 3) % guests.length], dish, foods}));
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
    const remember = (player, flag, replace = false) => {
        memory.remember('burrwood', id, player, flag, {replace});
        changes.set(player, (changes.get(player) || 0) + 1);
    };

    // Portions belong to one ticket. A serving flag spends both at once.
    // Count receipts directly so there is no separate balance to double credit.
    function ticket(player, day) {
        const has = flag => memory.has('burrwood', id, player, flag);
        const active = has(day);
        const menu = orders(day);
        const served = active ? menu.filter((_, n) => has(day + ':' + n + ':served')).length : 0;
        const key = day + ':' + served;
        const order = menu[served];
        const ingredients = order ? order.foods.map(food => ({
            ...food, collected: active && has(key + ':' + food.item)
        })) : [];
        return {day, active, key, served, total: menu.length, points: pointsPerDish * served,
            pointsPerDish, guest: order?.guest, dish: order?.dish, ingredients};
    }

    function submit(player, request, now) {
        const day = dayOf(now);
        const current = ticket(player, day);
        const {key, active, ingredients} = current;
        const {action, items} = request || {};
        if (request?.key !== key || !ingredients.length) return {status: 409, data: current};
        if (action === 'accept') {
            // Expire the previous day's flags on the first sign-up. The key is
            // dedicated to this challenge, separate from Morel's dialogue memory.
            if (!active) remember(player, day, true);
            return {data: ticket(player, day)};
        }
        if (!active || !ingredients.every(i => i.collected)) return {status: 409, data: current};
        if (action === 'cook') {
            if (!Array.isArray(items) || items.length !== ingredients.length ||
                !ingredients.every(i => items.includes(i.item))) return {status: 400, data: current};
            pots.set(player, {key, started: now});
            return {data: {...current, heat}};
        }
        const pot = pots.get(player);
        if (action !== 'serve' || pot?.key !== key) return {status: 409, data: current};
        const elapsed = (now - pot.started) % heat.period;
        // Allow a short network round trip at the edges of the green window.
        if (elapsed < heat.opens - 200 || elapsed > heat.closes + 200) {
            return {data: {...current, miss: true, heat}};
        }
        remember(player, key + ':served');
        pots.delete(player);
        return {data: {...ticket(player, day), servedGuest: current.guest}};
    }

    return {
        ticket, submit,
        revision(player) {return Math.floor(Date.now() / 86400000) + ':' + (changes.get(player) || 0);},
        goal(player) {
            if (!memory || !player?.nftId) return;
            const order = ticket(player, dayOf(Date.now()));
            if (!order.active || !order.ingredients.length) return;
            const next = order.ingredients.find(i => !i.collected);
            const goal = {id, name: 'Midnight Kitchen · ' + order.guest, active: true};
            if (!next) return {...goal, x: station.x, y: station.y, clue: 'Serve ' + order.dish + ' at Morel’s pot west of the green wheel in Spore Warrens.'};
            const area = world.map.mobAreas.find(a => a.type === next.type && a.name === next.habitat && a.nb > 0);
            return {...goal, ...(area && {x: area.x + Math.floor(area.width / 2), y: area.y + Math.floor(area.height / 2), radius: 4}),
                clue: 'Defeat a ' + next.enemy + ' for one ' + next.name + '. ' + next.directions + '.'};
        },
        event(player, type, data) {
            if (type !== 'KILL_MOB' || !prey.has(data?.mob?.kind) || !memory || !live(player, data.playerData)) return;
            const current = ticket(player, dayOf(Date.now()));
            if (!current.active) return;
            const food = current.ingredients.find(i => i.kind === data.mob?.kind && !i.collected);
            if (!food) return;
            // Keep the kitchen's guaranteed portion separate from ordinary
            // inventory rolls, trading and other quests' delivery items.
            const {Notify} = require('../js/message');
            try {
                remember(player, current.key + ':' + food.item);
            } catch (error) {
                console.error('Unable to save kitchen ingredient', error.message);
                world.pushToPlayer(player, new Notify('Morel could not save that portion. Try again later.'));
                return;
            }
            const next = current.ingredients.find(i => i !== food && !i.collected);
            const hint = next ? 'Next, hunt a ' + next.enemy + '.' : 'Return to Morel’s pot in Spore Warrens.';
            world.pushToPlayer(player, new Notify('Midnight Kitchen · ' + food.name + ' collected! ' + hint));
        },
        forget(player) {pots.delete(player); changes.delete(player);},
        packet(player) {
            if (!player || world.map?.getSceneAt?.(player.x, player.y)?.id !== 10) return;
            return {rendererExtensions: [{id, script: 'burrwood-kitchen-worker.js', data: {x: station.x, y: station.y}}]};
        }
    };
}

function installHttp(app, {cache, worlds}) {
    const path = '/session/:sessionId/midnight-kitchen';
    function handle(req, res, read) {
        const {sessionId} = req.params;
        const session = cache.get(sessionId);
        if (session?.mapId !== 'burrwood') return res.sendStatus(404);
        const world = worlds().burrwood;
        const player = world?.getPlayerById(session.entityId);
        if (!live(player, session) || player.sessionId !== sessionId || !near(player, station)) return res.sendStatus(403);
        const kitchen = world.scenes.get(id);
        res.set('Cache-Control', 'no-store');
        try {
            if (read) return res.json(kitchen.ticket(player, dayOf(Date.now())));
            const {status = 200, data} = kitchen.submit(player, req.body, Date.now());
            return res.status(status).json(data);
        } catch (error) {
            console.error('Unable to save kitchen order', error.message);
            return res.sendStatus(503);
        }
    }
    app.get(path, (req, res) => handle(req, res, true));
    app.post(path, (req, res) => handle(req, res, false));
}

module.exports = {id, createScene, installHttp};
