const {placements} = require('../../tools/tiles/burrwood.json');
const {completed} = require('../js/quests/queststate');

const calls = [
    {
        id: 'crumb', action: 'singCopper', notes: [0, 2],
        clue: 'Take the copper lift southeast of the Dry Sock Inn. Find the violet crystal in northeast Copperroot.',
        answer: 'Crumb climbs out of the basket. “My sisters followed the green mushrooms east!” He scampers back to the lift.'
    },
    {
        id: 'fern', action: 'singBasin', notes: [1, 2, 3],
        clue: 'Go east into Glowcap Basin. Follow the south wall to the teal crystal near the way down.',
        answer: 'A mushroom cap tips up. Fern whispers, “Pipkin heard me twice. She went south to find the other me.”'
    },
    {
        id: 'pipkin', action: 'singQuartz', notes: [0, 1, 3, 4],
        clue: 'Go south into Quartz Choir. Look for a violet crystal in the southeast corner.',
        answer: '“There you are!” Pipkin says to her reflection. She leaves it half a sandwich and hurries after Fern.'
    }
];
const thistle = 1800000079;
const quest = {
    id: 'BURR_CHOIR', name: 'The Missing Chord', mapId: 'burrwood',
    npc: thistle, returnToNpc: thistle, level: 35, requiredLevel: 1,
    dialogueOnly: true, noExperience: true,
    startText: 'Thistle’s three kits have gone missing. Ask Zip outside the Dry Sock Inn about the little tracks.',
    longText: 'The copper lift leads into caves with level 12–40 patrols. Look for a gold glint above a large crystal. Press E at its base and copy the lights to call a kit home.',
    returnHint: 'Ride the Copperroot lift back up. Tap twice with Thistle west of the ferry pond at Toothmark Dam.',
    endText: 'Three kits are home for supper. Thistle left you a piece of hare quartz.',
    objectives: [
        {id: 'tracks', eventType: 'NPC_TALKED', target: 1800000019, requiredChoices: ['burr:basket'],
            label: 'Ask Zip outside the Dry Sock Inn about three little rabbits.'},
        ...calls.map(call => ({id: call.id, eventType: 'TILE_ACTION', target: call.action, stage: 'in-tune', label: call.clue}))
    ]
};
const stations = calls.map(call => placements.find(p => p.action === call.action));

function status(data, index) {
    const finished = completed(data, quest.id);
    const active = !finished && !!data.quests?.IN_PROGRESS?.some(q => (q.questKey || q.id) === quest.id);
    const steps = active ? require('../js/quests/objectives').progress(data, quest) : [];
    const next = steps.find(step => !step.done);
    const found = finished ? calls.length : steps.slice(1).filter(step => step.done).length;
    const call = calls[index];
    const rescued = finished || !!steps[index + 1]?.done;
    const playable = finished || next?.target === call.action;
    return {
        found, total: calls.length, rescued, active,
        notes: playable ? call.notes : [],
        answer: rescued ? call.answer : '',
        hint: finished ? '' : active ? next?.label || quest.returnHint :
            'Three small pawprints lead away from the lift. Find Thistle west of the ferry pond at Toothmark Dam.'
    };
}

function installHttp(app, {cache, worlds}) {
    const busy = new WeakSet();
    const path = '/session/:sessionId/quartz-choir/:action';
    function visit({sessionId, action}) {
        const session = cache.get(sessionId);
        if (session?.mapId !== quest.mapId || !session.gameData) return;
        const player = worlds().burrwood?.getPlayerById(session.entityId);
        if (!player?.hasEnteredGame || player.isDead || player.disconnected || player.isBot?.() ||
            player.sessionId !== sessionId || player.nftId !== session.nftId) return;
        const index = stations.findIndex(s => s.action === action && Math.abs(player.x - s.x) <= 1 && Math.abs(player.y - s.y) <= 1);
        if (index < 0) return;
        return {player, index, state: status(session.gameData, index)};
    }

    app.get(path, (req, res) => {
        const here = visit(req.params);
        if (!here) return res.sendStatus(409);
        return res.set('Cache-Control', 'no-store').json(here.state);
    });

    app.post(path, async (req, res) => {
        const here = visit(req.params);
        if (!here || !here.state.active || busy.has(here.player)) return res.sendStatus(409);
        const {player, index, state} = here;
        if (state.rescued) return res.json(state);
        if (!state.notes.length) return res.sendStatus(409);
        const notes = req.body?.notes;
        if (!Array.isArray(notes) || notes.length !== state.notes.length ||
            !state.notes.every(note => notes.includes(note))) return res.sendStatus(400);

        busy.add(player);
        try {
            const {target, stage} = quest.objectives[index + 1];
            await player.playerEventBroker.tileAction({action: target, stage});
            const latest = visit(req.params);
            if (latest?.player !== player) return res.sendStatus(409);
            if (!latest.state.rescued) return res.sendStatus(503);
            return res.json(latest.state);
        } catch (error) {
            console.error('Unable to save the crystal chord', error.message);
            return res.sendStatus(503);
        } finally {
            busy.delete(player);
        }
    });
}

function createScene(world) {
    return {inventoryItems(player) {
        const data = world.server.cache.get(player.sessionId)?.gameData;
        if (!completed(data, quest.id)) return {};
        return {burrwood_hare_quartz: {
            name: 'Hare quartz', qty: 1, consumable: false,
            description: 'Thistle picked out a stone with two long ears.',
            effect: 'The left ear hums a little lower than the right.',
            art: {sheet: 'journal/hare-quartz', columns: 1, rows: 1, row: 0}
        }};
    }};
}

const crystals = stations.map(p => [p.x, p.y]);
module.exports = {id: 'burrwood-choir', quests: [quest], installHttp, createScene, crystals};
