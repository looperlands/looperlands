const { randomInt } = require('node:crypto');

function shuffle(cards, pick = randomInt) {
    for (let i = cards.length - 1; i > 0; i--) {
        const j = pick(i + 1);
        [cards[i], cards[j]] = [cards[j], cards[i]];
    }
    return cards;
}

function createCards(decks = 1, jokers = true) {
    if (!Number.isSafeInteger(decks) || decks < 1 || decks > 32) throw new RangeError('Invalid deck count');
    const faces = jokers ? 54 : 52;
    return Array.from({ length: decks * faces }, (_, id) => ({ id, face: id % faces }));
}

function deal(cards, seatCount, { minSeats = 1, maxSeats = 8, pick } = {}) {
    if (!Number.isSafeInteger(seatCount) || seatCount < minSeats || seatCount > Math.min(32, maxSeats)) {
        throw new RangeError('Invalid seat count');
    }
    const piles = Array.from({ length: seatCount }, () => ({ draw: [], won: [], hand: [] }));
    shuffle(cards.slice(), pick).forEach((card, index) => piles[index % piles.length].draw.push(card));
    return piles;
}

function drawTop(pile, pick) {
    if (!pile.draw.length && pile.won.length) pile.draw = shuffle(pile.won.splice(0), pick);
    return pile.draw.pop();
}

function drawChosen(pile, id, permits) {
    const index = pile.findIndex(card => card.id === id && permits(card));
    return index === -1 ? undefined : pile.splice(index, 1)[0];
}

function project(card, visible = false) {
    return visible === true ? { id: card.id, face: card.face } : { face: null };
}

module.exports = { createCards, deal, drawTop, drawChosen, project };
