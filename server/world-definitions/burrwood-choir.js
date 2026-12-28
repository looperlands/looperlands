const {actions, voices} = require('../../shared/js/burrwood-crystals');
const {placements} = require('../../tools/tiles/burrwood.json');
const {completed} = require('../js/quests/queststate');

// Voices run from D4 to E5. Each chord includes the voice of its own crystal.
const chords = [
    {notes: [0, 1, 2], place: 'on the road just northwest of Thistle'},
    {notes: [1, 2, 3], place: 'along the north edge of the road east from Toothmark Dam'},
    {notes: [0, 2, 4], place: 'just east of the Oak Hall doors in Stump Square'},
    {notes: [0, 1, 2, 3], place: 'by the east wall of Rye Bakery'},
    {notes: [2, 3, 4], place: 'east of the Dry Sock Inn doors'}
];
const thistle = 1800000079;
const quest = {
    id: 'BURR_CHOIR', name: 'The Missing Chord', mapId: 'burrwood',
    npc: thistle, returnToNpc: thistle, level: 2, requiredLevel: 1,
    dialogueOnly: true, noExperience: true, ordered: false,
    startText: 'Thistle’s drumming partner has fallen silent. Match one chord at each of five colours of singing crystal.',
    longText: 'Listen for a tinkle. Press E beside a sparkling crystal or tap it. Compare the echo with your chord, or show the pitches. Any stone of the same colour counts.',
    returnHint: 'Tap the root with Thistle, the rabbit west of the ferry pond at Toothmark Dam.',
    endText: 'Five tiny paws drummed back from under the root. Thistle left you a piece of hare quartz.',
    objectives: actions.map((target, i) => {
        const id = voices[i].colour.toLowerCase();
        return {id, eventType: 'TILE_ACTION', target, stage: 'in-tune',
            label: 'Match the ' + id + ' chord. Try the crystal ' + chords[i].place + '.'};
    })
};
const stations = placements.filter(p => actions.includes(p.action));

function status(data, index) {
    const finished = completed(data, quest.id);
    const active = !finished && !!data.quests?.IN_PROGRESS?.some(q => (q.questKey || q.id) === quest.id);
    const steps = active ? require('../js/quests/objectives').progress(data, quest) : [];
    const matched = quest.objectives.map((_, i) => finished || !!steps[i]?.done);
    const next = steps.find(step => !step.done);
    return {notes: chords[index].notes, active, matched,
        hint: finished ? '' : !active ? 'Find Thistle west of the ferry pond at Toothmark Dam to start the quest.' :
            next?.label || quest.returnHint};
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
        if (!stations.some(s => s.action === action && Math.abs(player.x - s.x) <= 1 && Math.abs(player.y - s.y) <= 1)) return;
        const index = actions.indexOf(action);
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
        const notes = req.body?.notes;
        if (!Array.isArray(notes) || notes.length !== state.notes.length ||
            !state.notes.every(note => notes.includes(note))) return res.sendStatus(400);
        if (state.matched[index]) return res.json(state);

        busy.add(player);
        try {
            const {target, stage} = quest.objectives[index];
            await player.playerEventBroker.tileAction({action: target, stage});
            const latest = visit(req.params);
            if (latest?.player !== player) return res.sendStatus(409);
            if (!latest.state.matched[index]) return res.sendStatus(503);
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

const crystals = stations.map(p => [p.x, p.y, actions.indexOf(p.action)]);
module.exports = {id: 'burrwood-choir', quests: [quest], installHttp, createScene, crystals};
