// Public snapshots only. No private hands, score estimates or client-side winner selection.
function describeRound(previous, next, prior = {}) {
    if (!previous || !next || next.roundCount < previous.roundCount || previous.result && !next.result) {
        return {reset: true, streak: 0, taken: 0};
    }
    const finish = !!next.result && !previous.result;
    if (!next.last || next.roundCount === previous.roundCount) {
        return {finish, streak: prior.streak, taken: prior.taken};
    }
    const {winner, shown, faceDown} = next.last;
    if (winner === null) return {reveal: true, finish, streak: 0, taken: 0};

    // Won cards may already have been reshuffled when the server refills the hand.
    const taken = previous.potSize + shown.filter(Boolean).length + faceDown.filter(Boolean).length;
    const streak = winner === previous.last?.winner ? (prior.streak || 0) + 1 : 1;
    return {reveal: true, finish, streak, taken};
}

if (typeof module !== 'undefined') module.exports = describeRound;
