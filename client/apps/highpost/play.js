const el = id => document.getElementById(id);
const post = (type, extra = {}) => window.parent.postMessage({
    channel: 'looper-arcade-v1', type, ...extra
}, window.location.origin);
const send = (action, id = -1) => post('highpost-command', {action, id});
const sounds = tableSounds();
const tutorial = tableTutorial();
const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
const reduced = () => motion.matches || document.body.classList.contains('reduce');
const TURN_MS = 360;
const suits = ['hearts','diamonds','clubs','spades'];
const cardLabel = face => face === 54 ? 'Face down' : face >= 52 ? 'Joker' : cardRank(face) + ' of ' + suits[Math.floor(face / 13)];

let current;
let deadline = 0;
let selected = null;
let flipTimer;
let poseTimer;
let round = {};
let stacks;
let collectTimer;
let collected = false;

function makeCard(face = 54, id = null) {
    const card = document.createElement(id === null ? 'span' : 'button');
    card.className = 'card';
    // Background percentages address the gaps between the 13 columns and 5 rows.
    card.style.setProperty('--x', (face % 13) * 100 / 12 + '%');
    card.style.setProperty('--y', Math.floor(face / 13) * 25 + '%');
    card.setAttribute('aria-label', id === null ? cardLabel(face) : 'Play ' + cardLabel(face));
    if (id === null) {
        card.setAttribute('role', 'img');
    } else {
        card.dataset.id = id;
        card.addEventListener('click', () => commit(card, id));
    }
    return card;
}

function updateClock() {
    const seconds = Math.max(0, Math.ceil((deadline - performance.now()) / 1000));
    el('clock').classList.toggle('urgent', seconds <= 30);
    el('clock').textContent = current?.active?.lastRound ? 'Last round'
        : Math.floor(seconds/60) + ':' + String(seconds % 60).padStart(2, '0');
}
setInterval(updateClock, 250);

function lobby({seat, seats, unavailable}) {
    const open = !unavailable && seat === -1 && !seats.every(Boolean);
    const waiting = !unavailable && seat === 0 && !seats[1];
    el('join').hidden = !open || !!seats[0]?.classic;
    el('classic').hidden = !open || !!seats[0] && !seats[0].classic;
    el('cpu').hidden = !waiting;
    el('welcome').textContent = unavailable || (waiting ? 'Waiting for a second player…'
        : seats[0] ? seats[0].name + ' is at the table' : 'Highest card takes the pile!');
    el('hint').textContent = unavailable ? '' : waiting ? 'Or practise while the other chair is free.'
        : seats[0] ? 'Join the game' : 'Choose a mode to play a friend or practise against the CPU.';
}

function pose(name, duration = 0) {
    clearTimeout(poseTimer);
    const owl = el('owl');
    if (!name) delete owl.dataset.pose;
    else owl.dataset.pose = name;
    if (duration) poseTimer = setTimeout(() => delete owl.dataset.pose, duration);
}

function burst(slot, count) {
    if (reduced()) return;
    for (let n = 0; n < count; n++) {
        const star = document.createElement('i');
        star.className = 'spark';
        slot.append(star);
        const angle = n * 2 * Math.PI / count;
        const x = Math.round(Math.cos(angle) * 540);
        const y = Math.round(Math.sin(angle) * 650);
        const spark = star.animate([
            {transform: 'scale(.2)', opacity: 0},
            {opacity: 1, offset: .3},
            {transform: 'translate(' + x + '%, ' + y + '%) rotate(90deg)', opacity: 0}
        ], {duration: 500 + n % 3 * 100, easing: 'ease-out'});
        spark.onfinish = () => star.remove();
    }
}

function commit(button, id = -1) {
    if (button.disabled || selected !== null || flipTimer) return;
    selected = id;
    sounds.cue('play');
    send('ready', id);
    for (const choice of el('choices').children) choice.disabled = true;
    if (id === -1) return;
    button.classList.add('played');
    flyCard(button, el('reveal' + current.seat));
}

// Keep travelling cards outside the slots. An immediate server acknowledgement
// replaces the slot contents, but shouldn't cut a throw short.
function flyCard(source, target) {
    if (reduced()) return;
    const from = source.getBoundingClientRect();
    const to = target.getBoundingClientRect();
    const dx = to.left + to.width / 2 - from.left - from.width / 2;
    const dy = to.top + to.height / 2 - from.top - from.height / 2;
    const flight = makeCard();
    flight.setAttribute('aria-hidden', 'true');
    flight.classList.add('flight');
    Object.assign(flight.style, {left: from.left + 'px', top: from.top + 'px', width: from.width + 'px'});
    document.body.append(flight);
    const move = flight.animate([
        {transform: 'rotateY(85deg)'},
        {transform: 'translate(' + dx * .55 + 'px,' + (dy * .55 - 30) + 'px) rotate(-12deg) scale(1.05)'},
        {transform: 'translate(' + dx + 'px,' + dy + 'px) scale(' + to.width / from.width + ')'}
    ], {duration: 210, easing: 'ease-out'});
    move.onfinish = () => flight.remove();
}

// The last few cards give each pile depth. Index by total won so older
// cards stay in place as new ones land, even after a screen resize.
function stackCard(face, index, seat) {
    const card = makeCard(face);
    const side = seat === 0 ? -1 : 1;
    const angle = [12, -9, 6, -16, 11, -5, 16, -12, 4][index % 9];
    const x = (index * 7 % 13 - 6) * side;
    const y = index * 5 % 9 - 4;
    card.style.transform = 'translate(' + x + '%, ' + y + '%) rotate(' + angle * side + 'deg)';
    return card;
}

function drawStacks() {
    stacks.piles.forEach((pile, seat) => {
        const first = Math.max(0, pile.length - 8);
        el('won' + seat).replaceChildren(...pile.slice(first).map((face, i) => stackCard(face, first + i, seat)));
    });
}

function collectCards() {
    clearTimeout(collectTimer);
    collectTimer = null;
    const {captured, piles} = stacks;
    const winner = current.active.last.winner;
    const target = el('won' + winner);
    const pileSize = piles[winner].length;
    const from = [0, 1].map(i => {
        const slot = el('reveal' + i);
        const cards = [...slot.querySelectorAll('.pot-card')];
        return {slot: slot.getBoundingClientRect(), cards: cards.map(c => c.getBoundingClientRect())};
    });
    const to = target.getBoundingClientRect();
    collected = true;
    el('table').classList.add('collected');
    showCards(current.active);
    drawStacks();
    if (reduced() || !to.width) return;

    // Animate the actual stack elements from the two reveal slots. Extra
    // tie cards travel underneath and are discarded once covered or recycled.
    const spacing = Math.min(95, 360 / captured.length);
    const visible = Math.min(pileSize, target.childElementCount, captured.length);
    const settled = [...target.children].slice(target.childElementCount - visible);
    captured.forEach(({seat, face}, i) => {
        const source = from[seat].cards.shift() ?? from[seat].slot;
        const dx = source.left + source.width / 2 - to.left - to.width / 2;
        const dy = source.top + source.height / 2 - to.top - to.height / 2;
        const scale = source.width / to.width;
        const permanent = settled[i - captured.length + visible];
        const card = permanent || stackCard(face, i, winner);
        if (!permanent) target.insertBefore(card, settled[0] ?? null);
        const lift = Math.min(74, source.height * .35) + i % 3 * 6;
        const spin = (winner ? 1 : -1) * (seat === winner ? 16 : 24);
        const move = card.animate([
            {transform: 'translate(' + dx + 'px,' + dy + 'px) scale(' + scale + ')'},
            {transform: 'translate(' + dx * .58 + 'px,' + (dy * .55 - lift) + 'px) rotate(' + spin + 'deg) scale(' + scale * .92 + ')', offset: .41},
            {transform: card.style.transform + ' scale(.94)', offset: .88},
            {transform: card.style.transform}
        ], {duration: 470, delay: i * spacing, fill: 'backwards', easing: 'ease-in-out'});
        move.onfinish = () => {
            if (!permanent) card.remove();
            if (i === captured.length - 1 && card.isConnected) sounds.cue('deal');
        };
    });
}

// Keep the unplayed card under the same finger, including on an opponent's ready update.
function hand({seat, active}, locked) {
    const choices = el('choices');
    const mine = active.seats[seat];
    if (!mine || active.result) {
        choices.replaceChildren();
        return;
    }
    if (!active.strategic || !mine.hand.length) {
        if (!choices.querySelector('.key')) {
            const flip = document.createElement('button');
            flip.className = 'key';
            flip.innerHTML = '<i class="stack"></i> Flip card';
            flip.addEventListener('click', () => commit(flip));
            choices.replaceChildren(flip);
        }
    } else {
        const remaining = mine.hand.slice();
        for (const old of choices.children) {
            const index = remaining.findIndex(c => c.id === Number(old.dataset.id));
            if (index >= 0) remaining.splice(index, 1);
        }
        for (const old of [...choices.children]) {
            if (mine.hand.some(c => c.id === Number(old.dataset.id))) continue;
            const next = remaining.shift();
            if (next) old.replaceWith(deal(next));
            else old.remove();
        }
        for (const next of remaining) choices.append(deal(next));
    }
    for (const button of choices.children) {
        button.disabled = locked;
        button.classList.toggle('played', Number(button.dataset.id) === selected);
    }
}

function deal(card) {
    const button = makeCard(card.face, card.id);
    button.classList.add('dealt');
    return button;
}

// A two-sided card turns above the deck, so there is no empty frame.
function placeCard(parent, face, turn) {
    const card = makeCard(face);
    if (!turn || reduced() || face === 54) {
        parent.append(card);
        return;
    }
    const deck = makeCard();
    deck.setAttribute('aria-hidden', 'true');
    const top = document.createElement('span');
    top.className = 'turn';
    top.style.setProperty('--duration', TURN_MS + 'ms');
    top.append(deck.cloneNode(), card);
    parent.append(deck, top);
}

function showCards(active, turn = false) {
    const waiting = active.seats.some(s => s.ready);
    const last = collected ? null : active.last;
    el('table').classList.remove('spread');
    for (let i = 0; i < 2; i++) {
        const slot = el('reveal' + i);
        slot.replaceChildren();
        const layers = last?.stack?.filter(c => c.seat === i) ?? [];
        // The last card is the one turning on top. Until the winner is
        // announced, even a resolved snapshot must look like a closed pile.
        if (waiting && active.potSize) layers.push({blind: true});
        else if (last?.shown[i]) layers.pop();
        else if (waiting) layers.length = 0;
        const under = layers.slice(-4);
        under.forEach(({face, blind}, index) => {
            const card = makeCard(blind ? 54 : face);
            card.classList.add('under');
            card.style.setProperty('--depth', (under.length - index) * Math.min(1, 2 / under.length));
            slot.append(card);
        });
        placeCard(slot, waiting ? 54 : last?.shown[i]?.face ?? 54, turn);
    }
}

// Spread both sides of the awarded pot. Leave enough of every corner
// exposed to read its rank and suit, adding rows for chains of ties.
function spreadCards() {
    const {stack, winner} = current.active.last;
    el('table').classList.add('spread');
    for (let seat = 0; seat < 2; seat++) {
        const slot = el('reveal' + seat);
        const cards = stack.filter(c => c.seat === seat);
        const cols = Math.ceil(Math.sqrt(cards.length * 2 - 1));
        const rows = Math.ceil(cards.length / cols);
        const width = Math.min(1.75, slot.parentElement.clientWidth / slot.offsetWidth);
        const scale = Math.min(.93 / rows, width * .96 / (1 + (cols - 1) * .56));
        slot.replaceChildren();
        cards.forEach(({face, blind}, i) => {
            const row = Math.floor(i / cols);
            const count = Math.min(cols, cards.length - row * cols);
            const x = i % cols - (count - 1) / 2;
            const y = row - (rows - 1) / 2;
            const spot = document.createElement('span');
            spot.className = 'pot-card';
            if (seat === winner && i === cards.length - 1) spot.classList.add('high');
            spot.style.transform = 'translate(' + x * 56 * scale + '%, ' + y * 105 * scale + '%) ' +
                'rotate(' + x * 4 / rows + 'deg) scale(' + scale + ')';
            placeCard(spot, face, blind);
            slot.append(spot);
            if (!reduced()) spot.animate([{transform: 'none'}, {transform: spot.style.transform}],
                {duration: TURN_MS, easing: 'cubic-bezier(.2,.7,.25,1)'});
        });
    }
    sounds.cue('flip');
    flipTimer = setTimeout(() => {
        flipTimer = null;
        renderTable(current);
        collectTimer = setTimeout(collectCards, stack.length > 6 ? 2150 : 1550);
    }, reduced() ? 0 : TURN_MS);
}

function seats({seat, seats, active}) {
    const waiting = active.seats.some(p => p.ready);
    for (let i = 0; i < 2; i++) {
        const pile = active.seats[i];
        const player = el('player' + i);
        el('seat' + i).textContent = seats[i].cpu ? 'Postmaster' : seats[i].name + (i === seat ? ' (you)' : '');
        el('pile' + i).textContent = pile.draw + ' draw · ' + pile.won + ' won';
        player.classList.toggle('me', i === seat);
        player.classList.toggle('locked', pile.ready);
        player.classList.toggle('tie', !waiting && active.potSize > 0);
        const winner = active.result ? active.result.winner : active.last?.winner;
        player.classList.toggle('taken', !waiting && winner === i);
        player.classList.toggle('lost', !waiting && winner === 1 - i);
    }
}

function verdict({seat, active, seats}) {
    const waiting = active.seats.some(p => p.ready);
    const winner = active.last?.winner;
    const pile = active.potSize;
    const {taken, streak} = round;
    let label = 'VS';
    let detail = '';
    if (active.result) {
        label = active.result.reason === 'time' ? 'Time!' : 'Game over';
    } else if (waiting) {
        label = active.seats[seat]?.ready ? 'Locked!' : 'Ready?';
        if (pile) detail = pile + ' in pile';
    } else if (pile) {
        label = 'Tie!';
        detail = pile + ' in pile';
    } else if (winner != null) {
        if (seat < 0) label = winner ? 'Right wins!' : 'Left wins!';
        else if (seat === winner) label = 'You win!';
        else label = seats[winner].cpu ? 'Bot wins!' : 'They win!';
        detail = taken ? '+' + taken + (taken === 1 ? ' card' : ' cards') : '';
        if (streak >= 2) detail += ' · ' + streak + ' in a row';
    }
    el('verdict').textContent = label;
    el('prize').textContent = detail;
}

function react({seat, active, seats}) {
    const {taken, streak} = round;
    const winner = active.result ? active.result.winner : active.last?.winner;
    const won = seat < 0 || winner === seat;
    const bigWin = taken > 2 || streak >= 3;
    if (winner == null) sounds.cue('tie');
    else if (active.result) sounds.cue(won ? 'victory' : 'defeat');
    else if (!won) sounds.cue('lose');
    else sounds.cue(bigWin ? 'sweep' : 'win');
    const happy = seats[1].cpu ? winner === 1 : seat < 0 || winner === seat;
    pose(winner == null || !happy ? 'gasp' : 'cheer', 1150);
    if (winner == null) return;
    burst(el('reveal' + winner), active.result || bigWin ? 20 : 10);
}

function controls({seat, active, draws, rematches}, both) {
    const draw = el('draw');
    draw.hidden = !!flipTimer || seat < 0 || !!active.result || !both || active.potSize > 0 || active.seats.some(s => s.ready);
    draw.disabled = draws.includes(seat);
    draw.textContent = draw.disabled ? 'Draw offered' : draws.includes(1 - seat) ? 'Accept draw' : 'Offer a draw';
    el('rematch').hidden = seat < 0 || !active.result || !both;
    el('rematch').disabled = rematches.includes(seat);
    el('rematch').textContent = rematches.includes(seat) ? 'Waiting…' : 'Rematch';
}

function showTip(state) {
    const tip = state.seats.every(s => s.connected) && tutorial.tip(state);
    el('coach').hidden = !tip;
    el('status').hidden = !!tip || !!state.active.result;
    if (!tip) return;
    el('tip').textContent = tip[0];
    el('explanation').textContent = tip[1];
}

function renderTable(state) {
    const {seats: players, seat, active} = state;
    const mine = active.seats[seat];
    const both = players.every(s => s.connected);
    const result = active.result;
    el('table').classList.toggle('watching', seat === -1);
    el('table').classList.toggle('classic', !active.strategic);
    el('round').textContent = 'Round ' + (active.roundCount + (active.last && !active.seats.some(s => s.ready) ? 0 : 1));
    seats(state);
    verdict(state);
    controls(state, both);
    hand(state, mine?.ready || !both || selected !== null || !!flipTimer);
    el('rail').hidden = !!result;
    el('replay').hidden = !mine || !!result || active.lastRound;
    showTip(state);
    el('finish').hidden = !result;
    if (result) {
        el('winner').textContent = result.winner === null ? (result.reason === 'mutual' ? 'Draw agreed' : 'Draw!') :
            result.winner === seat ? 'Victory!' : players[result.winner].name + ' wins!';
        el('points').textContent = 'Final score · ' + result.points.join(' – ');
        return;
    }
    const status = el('status');
    if (!both) status.textContent = 'Waiting for a player to reconnect…';
    else if (!mine) status.textContent = 'Watching this match';
    else if (mine.ready) status.textContent = players[1 - seat].cpu ? 'The Postmaster is thinking…' : 'Waiting for your opponent…';
    else if (active.potSize) status.textContent = 'Break the tie!';
    else status.textContent = active.strategic ? 'Choose your card' : 'Flip the top card';
}

function finishReveal() {
    const {active} = current;
    const spread = stacks.captured.length && active.last.stack;
    flipTimer = spread ? setTimeout(spreadCards, 480) : null;
    el('table').classList.add('impact');
    renderTable(current);
    react(current);
    if (spread) return;
    if (active.seats.some(p => p.ready)) {
        showCards(active);
        pose('think');
        if (stacks.captured.length) collectCards();
    } else if (stacks.captured.length) {
        collectTimer = setTimeout(collectCards, 620);
    }
    if (!stacks.captured.length) drawStacks();
}

function revealCards(active) {
    clearTimeout(flipTimer);
    el('verdict').textContent = 'VS';
    el('prize').textContent = '';
    showCards(active, true);
    sounds.cue('flip');
    flipTimer = setTimeout(finishReveal, reduced() ? 0 : TURN_MS);
}

function receive(state) {
    const previous = current?.active;
    const {active} = state;
    if (collectTimer && active && !previous.result && (active.seats.some(s => s.ready) || active.roundCount > previous.roundCount)) {
        collectCards();
    }
    current = state;
    const playing = !!active && !state.unavailable;
    el('game').classList.toggle('playing', playing);
    el('lobby').hidden = playing;
    el('table').hidden = !playing;
    el('rankings').hidden = !state.rankings;
    round = describeRound(previous, active, round);
    if (round.reset || round.reveal) {
        clearTimeout(collectTimer);
        collectTimer = null;
        collected = false;
        el('table').classList.remove('collected');
    }
    if (round.reset) {
        tutorial.start(state);
        el('replay').hidden = true;
        clearTimeout(flipTimer);
        flipTimer = null;
        selected = null;
        el('choices').replaceChildren();
        el('table').classList.remove('impact');
        pose(null);
        if (!playing) return lobby(state);
        stacks = updateStacks(null, active, round);
        drawStacks();
        pose('deal', 460);
        sounds.cue('deal');
    }
    deadline = performance.now() + state.secondsRemaining * 1000;
    updateClock();

    // Only a new reveal earns a reaction. Publishing readiness, offers or a reconnect
    // can repeat the last reveal, including while its animation is still running.
    if (round.reveal) {
        stacks = updateStacks(stacks, active, round);
        selected = null;
        el('draw').hidden = true;
        el('table').classList.remove('impact');
        for (const section of document.querySelectorAll('.duel section')) section.classList.remove('taken', 'lost', 'tie', 'locked');
        revealCards(active);
        return;
    }
    if (flipTimer) return;
    if (active.seats.some(p => p.ready)) {
        el('table').classList.remove('impact');
        pose('think');
    } else {
        selected = null;
    }
    if (!collectTimer) showCards(active);
    renderTable(state);
    if (round.finish) {
        if (active.result.reason === 'standoff') {
            stacks = updateStacks(stacks, active, round);
            drawStacks();
        }
        react(state);
    }
}

for (const face of [54, 0, 54, 51]) el('fan').append(makeCard(face));
el('close').addEventListener('click', () => post('close'));
el('help').addEventListener('click', () => el('rules').showModal());
el('skip').addEventListener('click', () => {
    tutorial.dismiss();
    showTip(current);
});
el('replay').addEventListener('click', () => {
    tutorial.start(current, true);
    showTip(current);
});
el('rankings').addEventListener('click', () => post('open-highscores', {board: 'highpost.long-table-v1'}));
for (const [id, action] of Object.entries({join:'join', classic:'join-classic', cpu:'cpu', draw:'draw', rematch:'rematch'})) {
    el(id).addEventListener('click', () => send(action));
}

function visibleControls() {
    return [...document.querySelectorAll('main button:enabled')].filter(button => button.getClientRects().length);
}

function gamepad(button) {
    const rules = el('rules');
    if (rules.open) {
        if (button === 'a' || button === 'y') rules.close();
        return;
    }
    if (button === 'y') return el('help').click();
    if (button === 'x' && !el('rankings').hidden) return el('rankings').click();
    const actions = visibleControls().filter(control => control.closest('.modes, #choices, #draw, #finish'));
    if (!actions.length) return;
    const index = Math.max(0, actions.indexOf(document.activeElement));
    if (button === 'a') actions[index].click();
    else if (button === 'left' || button === 'up') actions[Math.max(0, index - 1)].focus();
    else if (button === 'right' || button === 'down') actions[Math.min(actions.length - 1, index + 1)].focus();
}

window.addEventListener('message', event => {
    if (event.source !== window.parent || event.origin !== window.location.origin ||
        event.data?.channel !== 'looper-arcade-v1') return;
    if (event.data.type === 'init') {
        const context = event.data.context || {};
        document.body.classList.toggle('reduce', !!context.reducedMotion);
        sounds.init(context);
        post('loaded');
        send('open');
    } else if (event.data.type === 'gamepad' && event.data.down === true) {
        gamepad(event.data.button);
    } else if (event.data.type === 'highpost') {
        receive(event.data.state);
    } else if (event.data.type === 'focus-entry') {
        visibleControls().at(event.data.last ? -1 : 0)?.focus();
    }
});

window.addEventListener('keydown', event => {
    if (el('rules').open || event.repeat || event.altKey || event.ctrlKey || event.metaKey) return;
    if (event.key === 'Escape') {
        event.preventDefault();
        post('close');
    } else if (event.key === 'Tab') {
        const controls = visibleControls();
        if (document.activeElement === (event.shiftKey ? controls[0] : controls.at(-1))) {
            event.preventDefault();
            post('focus-exit');
        }
    } else if (event.key === '1' || event.key === '2') {
        el('choices').querySelectorAll('button.card')[Number(event.key) - 1]?.click();
    } else if (event.key === ' ' && event.target === document.body) {
        event.preventDefault();
        el('choices').querySelector('.key')?.click();
    }
});
post('ready');
