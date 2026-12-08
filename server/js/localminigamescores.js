// The mapmaker's offline platform uses its existing transactional JSON save.
const {boards, acceptsScore} = require('./minigameboards');
const {creditPinballRecord, walletKey} = require('./localpointsstore');

function record(client, state, boardId, runId, nftId, value, playerWallet) {
    const board = boards.get(boardId);
    if (!acceptsScore(board, value) || !/^[0-9a-f-]{36}$/i.test(runId)) throw new Error('Invalid minigame result');
    state.minigameScores ||= {};
    const runs = state.minigameScores[boardId] ||= {};
    const pinball = board.source === 'replay' && boardId.startsWith('pinball.');
    const wallet = pinball && playerWallet ? walletKey(playerWallet) : null;
    const previous = runs[runId];
    if (previous) {
        if (previous.nftId !== nftId || previous.value !== value || (previous.playerWallet && previous.playerWallet !== wallet)) {
            throw Object.assign(new Error('Conflicting minigame result'), {response: {status: 409}});
        }
        return pinball ? {accepted: true, pointsAwarded: previous.pointsAwarded || 0} : {accepted: true};
    }

    const run = {nftId, value, achieved: Date.now()};
    if (pinball) {
        // Runs are saved in acceptance order. Matching the leader never transfers the record.
        let leader;
        for (const entry of Object.values(runs)) {
            if (!leader || entry.value > leader.value) leader = entry;
        }
        run.playerWallet = wallet;
        run.pointsAwarded = wallet && leader?.playerWallet && leader.playerWallet !== wallet && value > leader.value
            ? creditPinballRecord(client, state, wallet, boardId, runId) : 0;
    }
    runs[runId] = run;
    return pinball ? {accepted: true, pointsAwarded: run.pointsAwarded} : {accepted: true};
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
