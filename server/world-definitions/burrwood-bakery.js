const {createHash} = require('node:crypto');
const {levels, divide, scoreBoard} = require('../../shared/js/rye-pie');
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

// Use one idempotency key per Looper, level and score across both game
// servers: re-serving an equally good pie cannot create another result.
function scoreId(boardId, nftId, score) {
    const hex = createHash('sha256').update(JSON.stringify([boardId, nftId, score])).digest('hex');
    return hex.slice(0, 8) + '-' + hex.slice(8, 12) + '-8' + hex.slice(13, 16) +
        '-8' + hex.slice(17, 20) + '-' + hex.slice(20, 32);
}

function installHttp(app, {cache, worlds, platformClient}) {
    const lastServing = new WeakMap();
    async function recordScore(player, session, level, score) {
        if (!platformClient || !session.nftId || !session.walletId || player.nftId !== session.nftId ||
            player.walletId !== session.walletId || player.isBot?.()) return null;

        if (Date.now() - (lastServing.get(player) ?? -Infinity) < 1500) return 'busy';
        lastServing.set(player, Date.now());
        const boardId = scoreBoard(level);
        try {
            const receipt = await platformClient.recordMinigameScore(boardId, scoreId(boardId, session.nftId, score), session.nftId, score);
            return receipt?.accepted === true ? 'saved' : 'unavailable';
        } catch (error) {
            console.warn('Unable to save A Fair Slice score:', error.message);
            return 'unavailable';
        }
    }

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
        const ranking = recordScore(player, session, level, serving.score);
        if (!active) {
            const scoreStatus = await ranking;
            return scoreStatus ? res.json({scoreStatus}) : res.sendStatus(204);
        }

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
        return res.json({scoreStatus: await ranking, done: steps.filter(step => step.done).length, total: steps.length,
            served: steps[index].done, nextTable: next < 0 ? null : tables[next]});
    });
}

module.exports = {id: 'burrwood-bakery', quests: [quest], installHttp};
