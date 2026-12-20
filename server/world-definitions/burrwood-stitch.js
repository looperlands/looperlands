const {patterns, solved} = require('../../shared/js/stitch-board');
const {completed} = require('../js/quests/queststate');
const action = 'stitchShawl';
const stations = require('../../tools/tiles/burrwood.json').placements.filter(p => p.action === action);
const mothkin = 1800000096;
const quest = {
    id: 'BURR_STITCH', name: 'Stitch in Time', mapId: 'burrwood',
    npc: mothkin, returnToNpc: mothkin, requiredLevel: 1, level: 2,
    localBuilder: true, dialogueOnly: true, noExperience: true,
    startText: 'Take the balloon east of Rye Bakery to the Flying Yard. Stitch six squares at the thread rack east of Pip.',
    returnHint: 'Bring the shawl to Mothkin. Try the Dry Sock Inn in the morning or the balloon landing at noon.',
    endText: 'Mothkin stitched your patch into the shawl. Ask her about its new owner whenever you like.',
    objectives: patterns.map(({name}, i) => {
        const stage = 'square-' + (i + 1);
        return {id: stage, eventType: 'TILE_ACTION', target: action, stage, label: 'Stitch “' + name + '”.'};
    })
};

const chapters = [
    'A tiny green cross appears under your thumb. A note in the hem reads “For the first passenger.”',
    'The bramble thorns turn out to be pencil marks. Someone kept a record of how tall the passenger was.',
    'A river curls round the third square. Two small feet dangle over the edge of a basket.',
    'Burr’s apron has a pocket just big enough for a passenger. There’s still a crumb of pie in it.',
    'A candle shines through the basket weave. In its light, two long ears stick up behind the little feet.',
    'The last seam opens into a pocket. A cloth rabbit peers out, one ear held on by a green cross. Show Mothkin!'
];

function status(data) {
    if (completed(data, quest.id)) return {active: false, chapters};
    if (!data.quests?.IN_PROGRESS?.some(q => (q.questKey || q.id) === quest.id)) return {active: false, chapters: []};
    const steps = require('../js/quests/objectives').progress(data, quest);
    const next = steps.findIndex(step => !step.done);
    return {active: true, chapters: chapters.slice(0, next < 0 ? steps.length : next)};
}

function installHttp(app, {cache, worlds}) {
    const busy = new WeakSet();
    const path = '/session/:sessionId/stitch-in-time';
    function visit(sessionId) {
        const session = cache.get(sessionId);
        if (session?.mapId !== quest.mapId || !session.gameData) return;
        const player = worlds().burrwood?.getPlayerById(session.entityId);
        if (!player?.hasEnteredGame || player.isDead || player.disconnected || player.isBot?.() ||
            player.sessionId !== sessionId || player.nftId !== session.nftId) return;
        if (stations.some(s => player.x >= s.x - 1 && player.x <= s.x + s.width &&
            player.y >= s.y - 1 && player.y <= s.y + s.height)) {
            return {player, state: status(session.gameData)};
        }
    }

    app.get(path, (req, res) => {
        const here = visit(req.params.sessionId);
        if (!here) return res.sendStatus(409);
        return res.set('Cache-Control', 'no-store').json(here.state);
    });

    app.post(path, async (req, res) => {
        const {sessionId} = req.params;
        const here = visit(sessionId);
        if (!here || !here.state.active || busy.has(here.player)) return res.sendStatus(409);
        const {player, state} = here;
        const {index, lines} = req.body || {};
        if (!Number.isInteger(index) || !solved(patterns[index], lines)) return res.sendStatus(400);
        if (index > state.chapters.length) return res.sendStatus(409);
        // A dropped response can be retried without emitting a second quest event.
        if (index < state.chapters.length) return res.json(state);

        busy.add(player);
        try {
            await player.playerEventBroker.tileAction({action, stage: quest.objectives[index].stage});
            const latest = visit(sessionId);
            if (latest?.player !== player || !latest.state.active) return res.sendStatus(409);
            if (latest.state.chapters.length <= index) return res.sendStatus(503);
            return res.json(latest.state);
        } catch (error) {
            console.error('Unable to save Mothkin’s shawl', error.message);
            return res.sendStatus(503);
        } finally {
            busy.delete(player);
        }
    });
}

module.exports = {id: 'burrwood-stitch', quests: [quest], installHttp};
