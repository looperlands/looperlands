const el = id => document.getElementById(id);
const post = (type, extra = {}) => window.parent.postMessage({
    channel: 'looper-arcade-v1', type, ...extra
}, window.location.origin);
const send = (action, id = -1) => post('highpost-command', {action, id});

const ranks = ['Ace','2','3','4','5','6','7','8','9','10','Jack','Queen','King'];
const suits = ['hearts','diamonds','clubs','spades'];
const cardLabel = face => face === 54 ? 'Face down' : face >= 52 ? 'Joker' : ranks[face % 13] + ' of ' + suits[Math.floor(face / 13)];

function makeCard(face = 54, id = null, locked = false) {
    const card = document.createElement(id === null ? 'span' : 'button');
    card.className = 'card';
    card.style.backgroundPosition = (-42 * (face % 13)) + 'px ' + (-58 * Math.floor(face / 13)) + 'px';
    card.setAttribute('aria-label', id === null ? cardLabel(face) : 'Play ' + cardLabel(face));
    if (id !== null) {
        card.type = 'button';
        card.disabled = locked;
        card.addEventListener('click', () => send('ready', id));
    } else card.setAttribute('role','img');
    return card;
}

el('rankings').addEventListener('click', () => post('open-highscores', {board: 'highpost.long-table-v1'}));

let deadline = 0;
let lastRound = false;
function updateClock() {
    const seconds = Math.max(0, Math.ceil((deadline - performance.now()) / 1000));
    el('clock').textContent = lastRound ? 'Last round' : deadline
        ? Math.floor(seconds/60) + ':' + String(seconds % 60).padStart(2, '0') : '';
}
setInterval(updateClock, 250);

for (const [id, action] of Object.entries({join:'join', classic:'join-classic', cpu:'cpu', draw:'draw', rematch:'rematch'})) {
    const button = el(id);
    button.hidden = true;
    button.addEventListener('click', () => send(action));
}

window.addEventListener('message', event => {
    if (event.source !== window.parent || event.origin !== window.location.origin ||
        event.data?.channel !== 'looper-arcade-v1') return;
    if (event.data.type === 'init') {
        post('loaded');
        send('open');
        return;
    }
    if (event.data.type !== 'highpost') return;
    const state = event.data.state;
    const status = el('status');
    if (state.unavailable) {
        status.textContent = state.unavailable;
        return;
    }
    const {seats, seat, active} = state;
    el('rankings').hidden = !state.rankings;
    const mine = active?.seats[seat];
    const both = seats.every(s => s?.connected);
    el('table').hidden = !active;
    el('join').hidden = seat !== -1 || seats.every(Boolean) || !!seats[0]?.classic;
    el('classic').hidden = seat !== -1 || seats.every(Boolean) || !!seats[0] && !seats[0].classic;
    el('cpu').hidden = seat !== 0 || !!seats[1] || !!active;
    el('draw').hidden = !active || seat < 0 || !!active.result || !both ||
        active.potSize > 0 || active.seats.some(s => s.ready);
    el('draw').disabled = state.draws.includes(seat);
    el('draw').textContent = state.draws.includes(1 - seat) ? 'Accept draw' : 'Offer a draw';
    el('rematch').hidden = seat < 0 || !active?.result || !both;
    el('rematch').disabled = state.rematches.includes(seat);
    el('choices').replaceChildren();
    deadline = active && !active.result ? performance.now() + state.secondsRemaining * 1000 : 0;
    lastRound = !!active?.lastRound && !active.result;
    updateClock();
    if (!active) {
        status.textContent = seat === -1 ? 'Pull up a chair or watch the table.' : 'Waiting for a second player.';
        return;
    }

    status.textContent = active.result
        ? (active.result.winner === null ? 'Draw.' : seats[active.result.winner].name + ' wins.') +
          ' Final score: ' + active.result.points.join(' to ') + '.'
        : !both ? 'Waiting for your opponent to reconnect.'
        : seat === -1 ? 'Watching this match.'
        : mine.ready ? 'Your card is locked in.'
        : active.potSize ? 'It’s a tie. Play another card to break it.'
        : active.strategic ? 'Choose a card to play. Keep the other for later.' : 'Flip a card together.';
    el('pot').textContent = active.potSize ? 'Tie pile: ' + active.potSize : 'Flip ' + active.roundCount;
    for (let i=0;i<2;i++) {
        const name = seats[i]?.name ?? 'Waiting';
        el('seat' + i).textContent = i === seat ? name + ' (you)' : name;
        const pile = active.seats[i];
        el('pile' + i).textContent = pile.draw + ' draw · ' + pile.won + ' won' + (pile.ready ? ' · Ready' : '');
        const reveal = el('reveal' + i);
        reveal.replaceChildren();
        if (active.last?.faceDown[i]) reveal.append(makeCard());
        reveal.append(makeCard(active.last?.shown[i]?.face ?? 54));
    }
    if (mine && !active.result) {
        if (active.strategic && mine.hand.length) {
            for (const card of mine.hand) el('choices').append(makeCard(card.face, card.id, mine.ready || !both));
        } else {
            const flip = document.createElement('button');
            flip.type = 'button';
            flip.textContent = 'Flip';
            flip.disabled = mine.ready || !both;
            flip.addEventListener('click', () => send('ready'));
            el('choices').append(flip);
        }
    }
});

window.addEventListener('keydown', event => {
    if (event.key === 'Escape') {
        event.preventDefault();
        post('close');
    }
});
post('ready');
