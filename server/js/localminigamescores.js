// The mapmaker's offline platform uses its existing transactional JSON save.
const {boards, acceptsScore} = require('./minigameboards');

function record(state, boardId, runId, nftId, value) {
    const board = boards.get(boardId);
    if (!acceptsScore(board, value) || !/^[0-9a-f-]{36}$/i.test(runId)) throw new Error('Invalid minigame result');
    state.minigameScores ||= {};
    const runs = state.minigameScores[boardId] ||= {};
    if (runs[runId]) {
        if (runs[runId].nftId !== nftId || runs[runId].value !== value) {
            throw Object.assign(new Error('Conflicting minigame result'), {response: {status: 409}});
        }
    } else {
        runs[runId] = {nftId, value, achieved: Date.now()};
    }
    return {accepted: true};
}

function standings(state, boardId, nftId) {
    const multiplier = boards.get(boardId).direction === 'asc' ? 1 : -1;
    const runs = Object.values(state.minigameScores?.[boardId] || {});
    runs.sort((a, b) => multiplier * (a.value - b.value) || a.achieved - b.achieved || a.nftId.localeCompare(b.nftId));
    const best = [];
    const seen = new Set();
    for (const run of runs) {
        if (seen.has(run.nftId)) continue;
        seen.add(run.nftId);
        const previous = best[best.length - 1];
        const rank = previous?.value === run.value ? previous.rank : best.length + 1;
        best.push({name: run.nftId, rank, value: run.value, isMe: run.nftId === nftId});
    }
    return {entries: best.slice(0, 10), personalBest: best.find(row => row.isMe) || null};
}

module.exports = {record, standings};
