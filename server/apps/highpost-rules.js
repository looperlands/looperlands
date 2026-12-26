const { createCards, deal, drawTop, drawChosen, project } = require('./cardpiles');

const score = card => card.face >= 52 ? 15 : (card.face % 13 === 0 ? 14 : card.face % 13 + 1);
const holdings = pile => [...pile.draw, ...pile.won, ...pile.hand];

class HighPostRules {
    constructor({ strategic = false, pick, piles } = {}) {
        this.strategic = strategic;
        this.pick = pick;
        this.players = piles || deal(createCards(), 2, { pick, minSeats: 2, maxSeats: 2 });
        this.intent = [null, null];
        this.pot = [];
        this.last = null;
        this.lastRound = false;
        this.roundCount = 0;
        this.result = null;
        for (const pile of this.players) this.refill(pile);
    }

    refill(pile) {
        while (this.strategic && pile.hand.length < 2) {
            const card = drawTop(pile, this.pick);
            if (!card) break;
            pile.hand.push(card);
        }
    }

    ready(seat, id = null) {
        const pile = this.players[seat];
        if (!pile || this.result || this.intent[seat]) return false;
        if (this.strategic && pile.hand.length && !pile.hand.some(card => card.id === id)) return false;
        this.intent[seat] = { id };
        if (this.intent.every(Boolean)) this.reveal();
        return true;
    }

    reveal() {
        const tie = this.pot.length > 0;
        const faceDown = [null, null];
        const shown = this.players.map((pile, seat) => {
            if (tie && holdings(pile).length > 1) {
                // In strategy mode this burns a blind card if available (never the chosen card).
                faceDown[seat] = drawTop(pile, this.pick);
            }
            return this.strategic
                ? drawChosen(pile.hand, this.intent[seat].id, () => true)
                : drawTop(pile, this.pick);
        });
        this.intent = [null, null];
        this.last = { shown: shown.map(card => card ? project(card, true) : null),
            faceDown: faceDown.map(Boolean), winner: null };
        if (shown.some(Boolean)) this.roundCount++;
        for (const cards of [faceDown, shown]) {
            cards.forEach((card, seat) => { if (card) this.pot.push({card, seat, blind: cards === faceDown}); });
        }
        if (!shown.some(Boolean)) {
            for (const {card, seat} of this.pot.splice(0)) this.players[seat].won.push(card);
            this.finish(null, 'standoff');
            return;
        }
        const ranks = shown.map(card => card ? score(card) : 0);
        const tied = ranks[0] === ranks[1];
        // Preserve the order on each side. Even a repeat tie must not expose
        // a blind card's face or id until somebody wins the whole stack.
        if (tie || tied) {
            this.last.stack = this.pot.map(({card, seat, blind}) => ({
                seat, blind, face: blind && tied ? null : card.face
            }));
        }
        if (!tied) {
            const winner = ranks[0] > ranks[1] ? 0 : 1;
            this.last.winner = winner;
            this.players[winner].won.push(...this.pot.splice(0).map(entry => entry.card));
            if (!holdings(this.players[1 - winner]).length) this.finish(winner, 'exhausted');
            else if (this.lastRound) this.finishByPoints();
        }
        if (!this.result) for (const pile of this.players) this.refill(pile);
    }

    finishByPoints() {
        const [left, right] = this.points();
        this.finish(left === right ? null : left > right ? 0 : 1, 'time');
    }

    finish(winner, reason) {
        this.result = { winner, reason, points: this.points(), roundCount: this.roundCount };
    }

    points() {
        return this.players.map(pile => holdings(pile).reduce((sum, card) => sum + score(card), 0));
    }

    snapshot(seat = -1) {
        return { strategic: this.strategic, lastRound: this.lastRound, roundCount: this.roundCount,
            potSize: this.pot.length, result: this.result, last: this.last,
            seats: this.players.map((pile, index) => ({ draw: pile.draw.length, won: pile.won.length,
                hand: pile.hand.map(card => project(card, index === seat)), ready: !!this.intent[index] })) };
    }
}

module.exports = { HighPostRules, score };
