// The mapmaker's offline platform uses its existing transactional JSON save.
const {boards, acceptsScore, acceptsScoreDifficulty} = require('./minigameboards');
const {creditMinigameRecord, walletKey} = require('./localpointsstore');
const {supportsRecordReward} = require('./minigamerecordreceipt');

function record(client, state, boardId, runId, nftId, value, playerWallet, {difficulty} = {}) {
    const board = boards.get(boardId);
    if (!acceptsScore(board, value) || !acceptsScoreDifficulty(boardId, board, difficulty) || !/^[0-9a-f-]{36}$/i.test(runId)) {
        throw new Error('Invalid minigame result');
    }
    runId = runId.toLowerCase();
    state.minigameScores ||= {};
    const runs = state.minigameScores[boardId] ||= {};
    const wallet = supportsRecordReward(boardId) && playerWallet ? walletKey(playerWallet) : null;
    const previous = runs[runId];
    if (previous) {
        if (previous.nftId !== nftId || previous.value !== value || previous.difficulty !== difficulty ||
            ((previous.playerWallet || previous.receipt) && (previous.playerWallet ?? null) !== wallet)) {
            throw Object.assign(new Error('Conflicting minigame result'), {response: {status: 409}});
        }
        return previous.receipt || (wallet ? {accepted: true, pointsAwarded: previous.pointsAwarded || 0} : {accepted: true});
    }

    const order = board.direction === 'asc' ? 1 : -1;
    const best = new Map();
    for (const entry of Object.values(runs)) {
        const personal = best.get(entry.nftId);
        if (!personal || order * (entry.value - personal.value) < 0) best.set(entry.nftId, entry);
    }
    const previousBest = best.get(nftId);
    const personalBest = !previousBest || order * (value - previousBest.value) < 0;
    const receipt = {accepted: true, personalBest};
    const run = {nftId, value, achieved: Date.now(), receipt};
    if (difficulty !== undefined) run.difficulty = difficulty;
    if (wallet) {
        const leaders = [];
        for (const entry of best.values()) {
            const leader = leaders[0];
            if (leader && order * (entry.value - leader.value) > 0) continue;
            if (leader && leader.value !== entry.value) leaders.length = 0;
            leaders.push(entry);
        }
        receipt.firstRecord = leaders.length === 0;
        receipt.worldRecord = !receipt.firstRecord && order * (value - leaders[0].value) < 0;
        receipt.pointsAwarded = receipt.worldRecord && leaders.every(entry => entry.playerWallet && entry.playerWallet !== wallet)
            ? creditMinigameRecord(client, state, wallet, boardId, runId) : 0;
        run.playerWallet = wallet;
    }
    runs[runId] = run;
    return receipt;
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
        const result = {name: run.nftId, rank, value: run.value, isMe: run.nftId === nftId};
        if (run.difficulty !== undefined && acceptsScoreDifficulty(boardId, boards.get(boardId), run.difficulty)) result.difficulty = run.difficulty;
        best.push(result);
    }
    return {entries: best.slice(0, 10), personalBest: best.find(row => row.isMe) || null};
}

module.exports = {record, standings};
