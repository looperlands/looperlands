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

// A late spectator or an older server may only supply a count. Never
// guess unknown faces or use private hands to reconstruct past rounds.
function updateStacks(prior, active, round) {
    const back = 54;
    const {last, seats} = active;
    const earlier = round.reset ? null : prior;
    const winner = last?.winner;
    const captured = [];
    if (round.reveal && winner != null) {
        if (last.stack) {
            captured.push(...last.stack);
        } else {
            const unknown = round.taken - last.shown.filter(Boolean).length;
            for (let i = 0; i < unknown; i++) captured.push({seat: i % 2, face: back});
            last.shown.forEach((card, seat) => {
                if (card) captured.push({seat, face: card.face});
            });
        }
        // Move only the winning card, keeping the rest in table order.
        const top = captured.findLastIndex(card => card.seat === winner);
        captured.push(...captured.splice(top, 1));
    }
    const piles = seats.map(({won}, seat) => {
        const added = seat === winner ? captured.map(card => card.face) : [];
        const old = earlier?.piles[seat] ?? [];
        // A refill can recycle the entire won pile, even on the winning flip.
        return old.length + added.length === won ? old.concat(added)
            : Array(Math.max(0, won - added.length)).fill(back).concat(added).slice(0, won);
    });
    return {piles, captured};
}

if (typeof module !== 'undefined') module.exports.updateStacks = updateStacks;
