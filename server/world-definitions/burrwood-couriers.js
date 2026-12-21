const {quest, route, letters, tree, bags: sites} = require('../js/quests/burrwood-couriers');
const {completed} = require('../js/quests/queststate');

const id = 'burrwood-couriers';
const step = key => quest.objectives.find(row => row.id === key);
const nearby = (player, site) => Math.max(Math.abs(player.x - site.x), Math.abs(player.y - site.y)) <= 1;

function createScene(world) {
    const {progress} = require('../js/quests/objectives');
    const dataFor = player => world.server?.cache?.get?.(player.sessionId)?.gameData;
    const busy = new Set();
    const routes = new WeakMap();

    function journey(data) {
        if (!data?.quests?.IN_PROGRESS?.some(q => (q.questKey || q.id) === quest.id)) return;
        // Ambience polls five times a second. Each saved objective replaces
        // the array of choices, so reuse the route until that snapshot changes.
        const {choices} = data;
        if (choices && routes.has(choices)) return routes.get(choices);
        const current = route(progress(data, quest).filter(row => !row.done).map(row => row.id));
        if (choices) routes.set(choices, current);
        return current;
    }

    function visibleSites(player) {
        const data = dataFor(player);
        const current = journey(data);
        const room = world.map?.getSceneAt(player.x, player.y);
        if (!room) return;
        const here = site => world.map.getSceneAt(site.x, site.y)?.id === room.id;
        const bags = (current?.lost || []).filter(here).map(({id, x, y}) => ({id, x, y}));
        // The abandoned trunk is a landmark even before the route is found.
        const claimed = completed(data, quest.id);
        const office = here(tree) ? {x: tree.x, y: tree.y, stage: claimed ? 4 : current?.stage || 0, claimed} : null;
        if (!bags.length && !office) return;
        const actions = bags.map(({id, x, y}) => ({id: 'bag-' + id, x, y, label: 'Recover mailbag'}));
        if (office && current && !current.lost.length && !current.carried.length) {
            const next = step(current.steps[0]);
            if (next?.eventType === 'TILE_ACTION') actions.push({id: next.id, x: tree.x, y: tree.y, label: next.label});
        }
        return {bags, office, actions};
    }

    return {
        // Only accept conversations for letters already held and the current
        // repair errand. Keep normal dialogue and other quests independent.
        event(player, type, data) {
            const pending = data.allowedObjectives?.[quest.id];
            if (!pending || !['NPC_TALKED', 'TILE_ACTION'].includes(type)) return;
            data.allowedObjectives[quest.id] = route(pending).steps;
        },

        conversation(player, npc) {
            const current = journey(dataFor(player));
            if (!current) return;
            const {lost, carried, steps} = current;
            const match = steps.map(step).find(row => row.eventType === 'NPC_TALKED' && row.target === npc.kind);
            if (match) {
                if (!carried.length) return 'Supplies collected. Return to the hollow tree at ' + tree.place + '.';
                const bag = carried.find(bag => 'letter-' + bag.id === match.id);
                const stamps = sites.length - lost.length - carried.length + 1;
                return bag.place + ' letter delivered! Stamp ' + stamps + ' of ' + sites.length + '.';
            }
            if (carried.length) {
                const bag = carried[0];
                return bag.place + ' letter · “' + letters[bag.id][2] + '”';
            }
        },

        packet(player) {
            const visible = player && visibleSites(player);
            if (!visible) return;
            const {bags, office, actions} = visible;
            return {couriers: actions, rendererExtensions: [{id, script: id + '-worker.js', data: {bags, tree: office}}]};
        },

        async interact(player, key) {
            if (busy.has(player.nftId)) return;
            const action = visibleSites(player)?.actions.find(row => row.id === key);
            if (!action || !nearby(player, action)) return;
            const objective = step(key);
            busy.add(player.nftId);
            try {
                await player.playerEventBroker.tileAction({action: objective.target});
                const data = dataFor(player);
                if (!completed(data, quest.id) && !progress(data, quest).find(row => row.id === key).done) return;
                if (key.startsWith('bag-')) return {message: 'Mailbag recovered! Read the envelope in your Journal [X].'};
                if (key === 'chest') return {message: 'Courier’s Boots · +5% movement speed'};
                const next = step(journey(data)?.steps[0]);
                return {message: 'Post office repaired · ' + next.label};
            } finally {
                busy.delete(player.nftId);
            }
        }
    };
}

function installHttp(app, {cache, worlds}) {
    app.post('/session/:sessionId/burrwood-couriers', async (req, res) => {
        const {sessionId} = req.params;
        const session = cache.get(sessionId);
        if (session?.mapId !== 'burrwood') return res.sendStatus(404);
        const world = worlds().burrwood;
        const player = world?.getPlayerById(session.entityId);
        if (!player?.hasEnteredGame || player.isDead || player.disconnected || player.isBot?.() ||
            player.sessionId !== sessionId || player.mapId !== session.mapId || !player.nftId ||
            player.nftId !== session.nftId || player.walletId !== session.walletId) return res.sendStatus(403);
        try {
            const result = await world.scenes.get(id).interact(player, req.body?.id);
            if (!result) return res.status(409).json({error: 'Step closer or check your Journal for the next stop.'});
            res.json(result);
        } catch {
            res.status(503).json({error: 'Could not save your route. Try again.'});
        }
    });
}

module.exports = {id, quests: [quest], createScene, installHttp};
