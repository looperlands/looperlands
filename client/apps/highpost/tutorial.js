function cardRank(face) {
    if (face >= 52) return 'Joker';
    const rank = face % 13;
    return ({0: 'Ace', 10: 'Jack', 11: 'Queen', 12: 'King'})[rank] ?? String(rank + 1);
}

function tableTutorial() {
    // Keep an in-memory fallback for browsers that restrict iframe storage.
    const seen = new Set();
    let key;
    let firstRound = null;
    let lastTipRound = null;

    function start({seat, active}, replay = false) {
        firstRound = null;
        lastTipRound = null;
        if (seat < 0 || !active || active.result) return;
        key = 'looper.highpost.guide.v1.' + (active.strategic ? 'two-card' : 'classic');
        if (!replay) {
            if (active.roundCount || seen.has(key)) return;
            try {
                if (window.localStorage.getItem(key)) return;
            } catch { /* Session only. */ }
        }
        firstRound = active.roundCount;
    }

    function remember() {
        if (seen.has(key)) return;
        seen.add(key);
        try {
            window.localStorage.setItem(key, '1');
        } catch { /* Session only. */ }
    }

    function dismiss() {
        firstRound = null;
        remember();
    }

    function tip({active, seat}) {
        if (firstRound === null || seat < 0 || active.result || active.lastRound) return null;
        const {strategic, roundCount, potSize, last} = active;
        const nextHand = roundCount > firstRound && !potSize && active.seats.some(s => s.ready);
        if (nextHand || lastTipRound !== null && roundCount !== lastTipRound) {
            dismiss();
            return null;
        }
        if (active.seats[seat].ready) {
            return ['Card locked in!', 'Both cards flip when everyone is ready.'];
        }
        if (potSize) {
            return ['Tied! Play again for the pile.', 'Each side adds a blind card if it can.'];
        }
        if (roundCount === firstRound) {
            return [strategic ? 'Pick one card. Keep the other.' : 'Flip the top card of your deck.',
                'High card wins. Joker > Ace > King.'];
        }
        if (last?.winner == null) return null;
        lastTipRound = roundCount;
        remember();
        const high = last.shown[last.winner];
        const low = last.shown[1 - last.winner];
        const comparison = high && low ? cardRank(high.face) + ' beats ' + cardRank(low.face) + '. ' : '';
        return [comparison + (last.winner === seat ? 'You take the pile!' : 'They take the pile.'),
            'Lead on points when time runs out.'];
    }

    return {start, tip, dismiss};
}

if (typeof module !== 'undefined') module.exports = tableTutorial;
