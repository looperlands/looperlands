const {levels, divide} = require('../../shared/js/rye-pie');
const {placements} = require('../../tools/tiles/burrwood.json');
const action = 'lookPieTin';
const tables = [...new Set(levels.map(level => level.orders.length))];
const rye = 1800000028;
const quest = {
    id: 'BURR_SLICES', mapId: 'burrwood', name: 'Room for One More',
    npc: rye, returnToNpc: rye, requiredLevel: 1, level: 2,
    localBuilder: true, dialogueOnly: true, ordered: false,
    startText: 'Help Rye feed four tables. Tap a pie on the left in Rye Bakery. For each table size, serve one pie that meets all the special wishes of at least one guest who has them. Any order, any score.',
    returnHint: 'Tell Rye in the middle of the bakery that all four tables have eaten.',
    endText: 'Rye saved you two Bramble Tarts for feeding all four tables.',
    reward: {item: 1800000037, amount: 2},
    objectives: tables.map(size => {
        const first = levels.findIndex(level => level.orders.length === size) + 1;
        const last = levels.findLastIndex(level => level.orders.length === size) + 1;
        const stage = 'table-' + size;
        return {id: stage, eventType: 'TILE_ACTION', target: action, stage,
            label: 'Serve ' + size + ' guests at Rye Bakery (levels ' + first + '–' + last + '). Fill one special order.'};
    })
};

function nearPie(player) {
    return placements.some(p => p.action === action &&
        player.x >= p.x - 1 && player.x <= p.x + p.width &&
        player.y >= p.y - 1 && player.y <= p.y + p.height);
}

function installHttp(app, {cache, worlds}) {
    app.post('/session/:sessionId/rye-pie', async (req, res) => {
        const {sessionId} = req.params;
        const session = cache.get(sessionId);
        if (session?.mapId !== 'burrwood') return res.sendStatus(404);
        const player = worlds().burrwood?.getPlayerById(session.entityId);
        if (!player?.hasEnteredGame || player.sessionId !== sessionId || player.isDead ||
            player.disconnected || !nearPie(player)) return res.sendStatus(409);

        const {level, cuts} = req.body || {};
        const pie = Number.isInteger(level) && levels[level - 1];
        const serving = pie && divide(pie, cuts);
        if (!serving) return res.sendStatus(400);
        const active = session.gameData.quests?.IN_PROGRESS?.some(q => (q.questKey || q.id) === quest.id);
        if (!active) return res.sendStatus(204);

        const {progress} = require('../js/quests/objectives');
        const index = tables.indexOf(pie.orders.length);
        if (serving.completeOrders > 0 && !progress(session.gameData, quest)[index].done) {
            try {
                await player.playerEventBroker.tileAction({action, stage: quest.objectives[index].stage});
            } catch (error) {
                console.error('Unable to save Rye Bakery progress', error.message);
                return res.sendStatus(503);
            }
        }
        const latest = cache.get(sessionId);
        if (latest?.nftId !== session.nftId || latest?.mapId !== session.mapId) return res.sendStatus(409);
        const steps = progress(latest.gameData, quest);
        const next = steps.findIndex(step => !step.done);
        return res.json({done: steps.filter(step => step.done).length, total: steps.length,
            served: steps[index].done, nextTable: next < 0 ? null : tables[next]});
    });
}

module.exports = {id: 'burrwood-bakery', quests: [quest], installHttp};
