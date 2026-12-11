const rewardedBoards = new Set([
    'pinball.dragonforge', 'pinball.lunaria-orbit', 'pinball.nexus-undertow',
    'bowling.tenpin-solo-v1', 'turtlesurfer.precision', 'ufochase.classic'
]);

function supportsRecordReward(boardId) {
    return rewardedBoards.has(boardId) || /^piano[.]song-(?:0|[1-9][0-9]*)-v1$/.test(boardId);
}

function formatRecordReceipt(boardId, runId, value, receipt) {
    if (receipt?.accepted !== true) receipt = null;
    const optionalBoolean = flag => typeof flag === 'boolean' ? flag : null;
    return {
        boardId, runId, value,
        personalBest: optionalBoolean(receipt?.personalBest),
        worldRecord: optionalBoolean(receipt?.worldRecord),
        firstRecord: optionalBoolean(receipt?.firstRecord),
        pointsAwarded: [0,5].includes(receipt?.pointsAwarded) ? receipt.pointsAwarded : null
    };
}

function sendRecordReceipt(player, boardId, runId, value, receipt) {
    if (player.disconnected || receipt?.accepted !== true) return;
    if (!supportsRecordReward(boardId) && boardId !== 'darts.nexus-nine') return;
    if (boardId === 'darts.nexus-nine') receipt = {accepted: true, personalBest: receipt.personalBest};
    const event = formatRecordReceipt(boardId, runId, value, receipt);
    if (event.personalBest || event.worldRecord || event.firstRecord || event.pointsAwarded === 5) {
        const {Messages} = require('../../shared/js/gametypes');
        player.send([Messages.MINIGAME_RECORD, event]);
    }
}

module.exports = {supportsRecordReward, formatRecordReceipt, sendRecordReceipt};
