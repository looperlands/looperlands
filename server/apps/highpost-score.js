const {randomUUID} = require('node:crypto');
const {acceptsScore, boards, highPostBoard} = require('../js/minigameboards');

function identity(player) {
    if (!player || typeof player.sessionId !== 'string' || !player.sessionId ||
        typeof player.walletId !== 'string' || !player.walletId.trim() ||
        typeof player.nftId !== 'string' || !player.nftId.trim()) return null;
    return {
        session: player.sessionId,
        wallet: player.walletId.trim().toLowerCase().split(':')[0],
        nft: player.nftId
    };
}

function sameOwner(a, b) {
    return !!a && !!b && a.session === b.session && a.wallet === b.wallet && a.nft === b.nft;
}

function startSettlement(seats, strategic, board = boards.get(highPostBoard)) {
    if (!strategic || !board || !seats.every(s => !s?.cpu && s?.player && s.platform)) return null;
    const owners = seats.map(s => identity(s.player));
    if (owners.some(owner => !owner) || owners[0].session === owners[1].session ||
        owners[0].wallet === owners[1].wallet || owners[0].nft === owners[1].nft) return null;
    return {board, submitted: false, manualReveals: 0, seats: owners.map(owner => ({owner, run: randomUUID()}))};
}

function settle(settlement, seats, result, log = console.warn) {
    if (!settlement || settlement.submitted || settlement.manualReveals === 0 || !result ||
        !['time', 'exhausted'].includes(result.reason) || result.points.length !== 2 ||
        !result.points.every(points => acceptsScore(settlement.board, points)) ||
        result.points[0] + result.points[1] !== 446 ||
        !seats.every((s, i) => sameOwner(identity(s?.player), settlement.seats[i].owner) && s.platform)) return [];
    settlement.submitted = true;
    return seats.map(async (s, i) => {
        const {owner, run} = settlement.seats[i];
        try {
            return await s.platform.recordMinigameScore(highPostBoard, run, owner.nft, result.points[i]);
        } catch (error) {
            log('High Post score delivery failed:', error.message);
            return null;
        }
    });
}

module.exports = {startSettlement, settle};
