(async function () {
    'use strict';
    const guest = window.LooperArcadeGuest;
    const standalone = window.parent === window;
    const byId = id => document.getElementById(id);
    const canvas = byId('board'), draw = byId('draw'), primary = byId('main');
    const help = byId('rules'), picker = byId('picker');
    const solo = byId('solo'), duel = byId('duel'), sound = byId('sound');
    const format = byId('format');
    const online = window.arcadeConnection('/darts', ['table', 'chat'], connection);
    const chat = window.LooperTableChat.create((text, scope) => send('chat', {text, scope}));
    const [context] = await Promise.all([guest.connect(), DartsBoard.ready]);
    const practice = (variant = 'nine') => ({mode: 'solo', game: Darts.create(1, null, 1, variant), seat: 0, names: ['You'], away: [], ready: []});
    let room = practice(), game = room.game, guide;
    let connected = false, joining = false, deadline = 0, submitted = false, landed = -Infinity;
    let horizontalMs = null, shownMs = null, sweepStart = performance.now();
    let feedback = '', muted = context.muted, changed = true, celebrating = false;
    let actor, offline = false;

    function setSound(value) {
        muted = value;
        DartsSound.mute(muted);
        sound.textContent = muted ? 'Sound off' : 'Sound on';
        sound.setAttribute('aria-pressed', String(!muted));
    }

    const myTurn = () => !joining && !game.result && game.phase !== 'break' && room.seat === game.pending[0];
    const target = () => game.phase === 'solo' ? Darts.calls[Math.floor(game.card.length / 3)] : null;
    const name = seat => game.phase === 'solo' ? context.name : room.names[seat];
    const active = () => game.pending[0];

    function send(action, timing) {
        online.send('action', {action, mode: room.mode, revision: room.revision, ...timing});
    }

    function join() {
        joining = true;
        offline = false;
        render();
        if (standalone) online.join({});
        else guest.send('darts-open');
    }

    function connection(type, payload) {
        if (type === 'chat') return chat.receive(payload);
        if (type === 'joining') return;
        joining = false;
        connected = type === 'table';
        offline = !connected;
        receive(connected ? payload : practice());
    }

    function label(tag, text, className = '') {
        const element = document.createElement(tag);
        element.textContent = text;
        element.className = className;
        return element;
    }

    const games = [
        {variant: 'nine', name: 'Nexus Nine', detail: 'Nine darts at 20, 19 and bull. Aim for 501.'},
        {variant: '301', detail: 'Count down to zero. Finish on a double or inner bull.'},
        {variant: 'clock', detail: 'Climb from 1 to bull. Doubles and triples skip ahead.'},
        {variant: 'cricket', detail: 'Close 20 through 15 and bull with three marks each.'},
        {variant: 'order', detail: 'Hit every number from 1 to 20 in sequence. Any ring counts.'}
    ];

    function choose(action, variant) {
        picker.close();
        canvas.focus({preventScroll: true});
        if (connected) send(action, {variant});
        else if (action === 'solo') { online.leave(); joining = false; receive(practice(variant)); }
    }

    function pickGame() {
        const options = byId('options');
        options.replaceChildren();
        for (const {variant, name, detail} of games) {
            const row = label('section', '');
            const copy = label('div', '');
            copy.append(label('strong', name || Darts.variants[variant]), label('span', detail));
            row.append(copy);
            const add = (text, action) => {
                const button = label('button', text);
                button.setAttribute('aria-label', (name || Darts.variants[variant]) + ' · ' + text);
                button.disabled = action !== 'solo' && !connected;
                button.onclick = () => choose(action, variant);
                row.append(button);
            };
            add('Solo', 'solo');
            if (variant === '301') add('CPU', 'cpu');
            if (variant !== 'nine') add('2P', 'board');
            options.append(row);
        }
        picker.showModal();
    }

    function cricketLedger(ledger) {
        const header = label('div', '', 'cricket');
        header.append(label('span', 'Marks'));
        for (const n of Darts.cricketTargets) header.append(label('b', n === 25 ? 'B' : n));
        ledger.append(header);
        game.cricket.forEach((marks, i) => {
            const row = label('div', '', 'cricket');
            row.style.setProperty('--flight', DartsBoard.colors[i]);
            row.append(label('span', (room.seat === i ? 'You' : name(i)) + ' · ' + game.scores[i]));
            for (const count of marks) {
                const cell = label('b', ['–', '/', '×', '●'][count], count === 3 ? 'closed' : '');
                cell.setAttribute('aria-label', count + ' marks');
                row.append(cell);
            }
            ledger.append(row);
        });
    }

    function raceSummary() {
        const seat = game.winner ?? active();
        const target = Darts.target(game, seat);
        const cricket = game.variant === 'cricket';
        byId('who').textContent = cricket ? 'Aim for' : 'Next number';
        byId('call').textContent = target === 25 ? 'Bull' : target;
        if (game.scores.length === 1) {
            byId('progress').textContent = 'Darts used';
            byId('score').textContent = game.serial;
        } else {
            byId('progress').textContent = 'Visit ' + game.round;
            byId('score').textContent = seconds() + 's';
        }
        const hint = cricket ? 'Three marks close a target' : game.variant === 'clock'
            ? 'Doubles and triples skip ahead' : 'Any ring counts · no skips';
        byId('status').textContent = feedback || hint;
    }

    function ledger() {
        const ledger = byId('ledger');
        ledger.replaceChildren();
        if (game.cricket) return cricketLedger(ledger);
        if (game.phase === 'solo') {
            Darts.calls.forEach((call, index) => {
                const row = label('div', '', 'row' + (target() === call ? ' active' : ''));
                row.append(label('b', call === 25 ? 'Bull' : call));
                for (let j = index * 3; j < index * 3 + 3; j++) {
                    const value = game.card[j], current = j === game.card.length;
                    row.append(label('span', value ?? (current ? '◆' : '–'), current ? 'current' : value == null ? '' : value ? 'hit' : 'off'));
                }
                ledger.append(row);
            });
        } else {
            room.names.forEach((player, i) => {
                const row = label('div', '', 'player' + (i === (game.winner ?? game.legWinner ?? active()) ? ' active' : ''));
                row.style.setProperty('--flight', DartsBoard.colors[i]);
                const status = game.out.includes(i) ? 'Out' : room.away[i] ? 'Away' : room.ready[i] ? 'Ready' : game.scores[i];
                row.append(label('span', player + (i === room.seat ? ' · You' : '')));
                if (game.bestOf > 1) row.append(label('small', game.wins[i] + (game.wins[i] === 1 ? ' leg' : ' legs')));
                const progress = game.phase === 'race' && !game.out.includes(i) && !room.away[i]
                    ? game.scores[i] + (game.variant === 'clock' ? ' / 21' : ' / 20') : status;
                row.append(label('b', progress));
                ledger.append(row);
            });
        }
    }

    function action(button, text, callback) {
        button.hidden = false;
        button.textContent = text;
        button.onclick = () => {
            callback();
            canvas.focus({preventScroll: true});
        };
    }

    function outcome() {
        if (game.phase === 'solo') {
            const score = game.scores[0];
            byId('call').textContent = score === 501 ? 'Perfect!' : 'Final';
            byId('who').textContent = 'Nine darts';
            byId('progress').textContent = 'Card complete';
            if (connected && !standalone) {
                const status = room.saved === undefined ? 'Saving score…' : room.saved ? 'Score saved' : 'Score unavailable';
                byId('status').append(label('span', status));
            }
        } else if (game.scores.length === 1) {
            byId('who').textContent = Darts.variants[game.variant];
            byId('call').textContent = 'Complete!';
            byId('progress').textContent = 'Darts used';
            byId('score').textContent = game.serial;
        } else {
            byId('who').textContent = name(game.winner);
            byId('call').textContent = 'Won!';
            byId('score').textContent = game.bestOf === 3 ? game.wins.join('–') : game.scores[game.winner];
            byId('progress').textContent = game.result === 'checkout' ? 'Checked out' : game.result;
        }
        if (room.seat < 0) return;
        if (room.mode !== 'match') {
            action(primary, 'Play again', () => connected ? send('rematch') : receive(practice(game.variant)));
        } else if (!room.waiting && !room.ready[room.seat]) {
            action(primary, room.ready.some(Boolean) ? 'Accept rematch' : 'Rematch', () => send('rematch'));
        } else {
            byId('status').append(label('span', room.waiting ? 'Next Looper has priority' : 'Waiting for players…'));
        }
    }

    function showTurn() {
        const turn = byId('turn');
        const between = game.phase === 'break';
        const seat = game.winner ?? game.legWinner ?? active();
        const player = name(seat);
        let title = seat === room.seat ? 'Your turn' : player + '’s turn';
        if (game.result) title = player + ' wins!';
        else if (between) title = player + ' wins leg ' + game.leg;
        else if (room.away[seat]) title = player + ' · Reconnecting';
        turn.style.setProperty('--flight', DartsBoard.colors[seat]);
        const stage = game.phase === 'decider' ? 'Decider' : game.bestOf === 1
            ? Darts.variants[game.variant] : 'Leg ' + game.leg + ' / ' + game.bestOf;
        if (game.scores.length === 1) title = game.result ? 'Finished!' : 'Solo';
        turn.replaceChildren(label('strong', title), label('small', stage));
        turn.hidden = false;
    }

    function finishHint() {
        const hint = byId('checkout');
        hint.hidden = false;
        if (guide.route.length) {
            hint.replaceChildren(label('span', 'Finish'), label('b', guide.route.join(' → ')));
        } else if (game.scores[active()] <= 170) {
            const hit = Darts.bed(guide.x, guide.y);
            hint.textContent = guide.name + ' leaves ' + (game.scores[active()] - hit.value);
        } else hint.hidden = true;
    }

    function summary() {
        const isSolo = game.phase === 'solo';
        const bull = ['opening', 'tiebreak', 'decider'].includes(game.phase);
        if (!isSolo) showTurn();
        if (game.phase === 'race' && !game.result) return raceSummary();
        const left = bull ? 1 : 3 - game.darts;
        byId('who').textContent = isSolo ? 'Called target' : left + (left === 1 ? ' dart left' : ' darts left');
        byId('call').textContent = isSolo ? (target() === 25 ? 'Bull' : target()) : bull ? 'Bull-off' : game.scores[active()];
        byId('progress').textContent = isSolo ? 'Dart ' + (game.card.length + 1) + ' / 9' : bull ? (game.phase === 'opening' ? 'Opening' : 'Tiebreak') : 'Visit ' + game.round + ' / 8';
        byId('score').textContent = isSolo ? game.scores[0] : seconds() + 's';
        const status = byId('status');
        if (feedback) status.append(label('span', feedback, game.lastThrow?.bust ? 'bust' : celebrating ? 'streak' : ''));
        if (game.result) return outcome();
        if (game.phase === 'break') {
            byId('who').textContent = 'Leg ' + game.leg;
            byId('call').textContent = game.legResult === 'checkout' ? 'Checkout!' : 'Won!';
            byId('progress').textContent = game.leg === game.bestOf ? 'Bull-off in' : 'Next leg in';
            return;
        }
        if (!isSolo && game.scores.length === 1) {
            byId('progress').textContent = 'Darts used';
            byId('score').textContent = game.serial;
        }
        if (room.away[active()]) status.append(label('span', 'Waiting for ' + name(active()) + ' to reconnect…'));
        else if (!myTurn()) {
            if (!feedback) status.append(label('span', 'Watching ' + name(active())));
        } else if (bull) status.append(label('strong', 'Closest to the center wins'));
        else if (!isSolo) {
            finishHint();
            if (!feedback) status.append(label('strong', 'Reach zero on a double or inner bull.'));
        } else if (!feedback) {
            status.append(label('span', 'Only the called target scores.'), label('strong', 'Aim for gold to hit ' + guide.name + '.'));
        } else if (game.card.length && !game.darts) {
            status.append(label('strong', target() === 25 ? 'Last three · aim for bull' : 'Next three · aim for 19'));
        }
    }

    function render() {
        const isSolo = game.phase === 'solo';
        const waiting = room.mode === 'waiting';
        byId('turn').hidden = byId('checkout').hidden = true;
        byId('seating').hidden = !waiting || room.variant !== '301';
        byId('offer').hidden = !room.offer || room.seat < 0;
        if (room.offer && room.seat >= 0) action(byId('offer'), 'Play ' + Darts.variants[room.offer] + '?', () => send('board', {variant: room.offer}));
        format.disabled = byId('count').disabled = !room.host;
        const cycle = room.host ? ' ↻' : '';
        byId('count').textContent = room.size + ' players' + cycle;
        format.textContent = (room.bestOf === 3 ? 'Best of 3 legs' : 'Single leg') + cycle;
        const publicBoard = waiting || room.mode === 'match';
        const publicName = Darts.variants[room.variant] || '301';
        solo.setAttribute('aria-pressed', String(room.mode === 'solo' && isSolo && !joining));
        duel.setAttribute('aria-pressed', String(publicBoard || joining));
        byId('games').setAttribute('aria-pressed', String(!publicBoard && !isSolo));
        duel.textContent = joining ? 'Joining…' : waiting ? 'Board ' + room.names.length + ' / ' + room.size :
            !publicBoard ? 'Join board' : room.seat < 0 ? 'Watching' : game.variant === '301' ? '301 · ' + room.names.length + 'P' : '2 players';
        duel.disabled = joining || publicBoard;
        byId('limit').hidden = !isSolo;
        byId('release').hidden = byId('instructions').hidden = draw.hidden = !myTurn();
        draw.disabled = !myTurn() || !!submitted;
        primary.hidden = true;
        byId('status').replaceChildren();
        guide = myTurn() ? Darts.guide(game) : null;
        ledger();
        summary();
        if (waiting && !feedback && !game.result) {
            byId('status').textContent = 'Practice while you wait. ' + publicName + ' starts when the board fills.';
        }
        if (joining) byId('status').textContent = 'Joining the public board…';
        if (offline && !feedback && isSolo) byId('status').textContent = 'Board offline · playing Nexus Nine';
        if (room.seat < 0) {
            action(primary, room.queued ? 'Leave queue · #' + room.queued : 'Play next', () => send('next'));
        }
        const vertical = horizontalMs !== null;
        if (guide) {
            byId('horizontal').className = vertical ? 'locked' : 'sweeping';
            byId('vertical').className = vertical ? 'sweeping' : '';
            byId('goal').textContent = guide.name;
        }
        draw.classList.toggle('drawing', vertical);
        draw.textContent = submitted ? 'Dart away' : vertical ? 'Lock height & throw' : 'Lock horizontal';
        if (!submitted) draw.append(' ', label('kbd', 'Space'));
        changed = true;
    }

    function report(shotGuide) {
        const hit = game.lastThrow;
        if (game.event === 'timeout') return 'Time up · next visit';
        if (hit?.phase === 'race') {
            const marks = hit.advance + (hit.advance === 1 ? ' mark' : ' marks');
            const change = game.cricket ? marks + (hit.bonus ? ' · +' + hit.bonus + ' points' : '') :
                hit.advance ? 'Advanced ' + hit.advance : 'No progress';
            return name(hit.seat) + ' · ' + hit.name + ' · ' + change;
        }
        if (hit?.bust) return name(hit.seat) + ' bust · ' + hit.name + ' · ' + hit.bust + ' · back to ' + game.scores[hit.seat];
        if (game.event === 'tie') return 'Dead heat · throw again';
        if (game.event === 'open') return name(active()) + ' opens 301';
        if (game.event === 'tiebreak') return 'Level scores · closest bull wins';
        if (!hit) return '';
        const detail = game.phase === 'solo' ? hit.name + '  +' + hit.points : name(hit.seat) + ' · ' + hit.name + ' · ' + hit.points;
        const owner = game.phase === 'solo' ? '' : name(hit.seat) + ' · ';
        if (hit.visitTotal === 180) return owner + 'One hundred and eighty!';
        if (hit.hatTrick) return owner + 'Hat trick · three inner bulls!';
        if (!shotGuide || (game.phase === 'leg' && hit.points && !shotGuide.route.length)) return detail;
        if (hit.name === shotGuide.name || hit.name === 'Outer bull' && shotGuide.name === '25') return detail + ' · On target!';
        const dx = hit.x - shotGuide.x, dy = hit.y - shotGuide.y;
        const direction = Math.abs(dx) > Math.abs(dy) ? (dx < 0 ? 'Left of' : 'Right of') : (dy < 0 ? 'Above' : 'Below');
        return detail + ' · ' + direction + ' ' + shotGuide.name;
    }

    function receive(next) {
        chat.setScope(next.chatScope);
        const previous = game;
        const fresh = room.mode !== next.mode || previous.variant !== next.game.variant || next.game.serial < previous.serial;
        if (picker.open && next.mode === 'match' && fresh) picker.close();
        room = next;
        game = next.game;
        deadline = performance.now() + (room.remaining || 0);
        const thrown = !fresh && game.serial > previous.serial && game.lastThrow;
        if (thrown) {
            landed = performance.now();
            feedback = report(submitted && guide);
            const impact = DartsBoard.announce(game, context.combatInfo);
            celebrating = impact.tier >= 2;
            DartsSound.throwDart(game, impact.tier);
        } else if (fresh || !game.serial) {
            feedback = game.serial || game.event ? report() : '';
            celebrating = false;
            landed = -Infinity;
        } else if (game.event !== previous.event || game.phase !== previous.phase) {
            feedback = report();
            celebrating = false;
        }
        if (fresh || thrown || submitted || !myTurn() || game.phase !== previous.phase || previous.pending[0] !== active()) {
            resetAim();
            if (thrown) sweepStart += 400;
        }
        submitted = false;
        const nextActor = room.mode === 'match' ? room.actors[active()] : undefined;
        if (nextActor !== actor) {
            actor = nextActor;
            if (actor) guest.send('darts-actor', {actor});
            else DartsBoard.setAvatar(context.avatar);
        }
        render();
    }

    function seconds() {
        return Math.max(0, Math.ceil((deadline - performance.now()) / 1000));
    }

    function resetAim() {
        horizontalMs = null;
        shownMs = null;
        sweepStart = performance.now();
    }

    function lock() {
        if (!myTurn() || submitted || shownMs === null || (help.open || picker.open)) return;
        DartsSound.unlock();
        if (horizontalMs === null) {
            horizontalMs = shownMs;
            shownMs = null;
            sweepStart = performance.now();
            DartsSound.lock();
            render();
            return;
        }
        const verticalMs = shownMs;
        submitted = true;
        if (connected) {
            send('throw', {horizontalMs, verticalMs});
            render();
        } else {
            const next = structuredClone(game);
            const {x, y} = Darts.aim(game.pace, horizontalMs, verticalMs);
            Darts.land(next, x, y);
            receive({...room, game: next});
        }
    }

    for (const control of [draw, canvas]) {
        control.onpointerdown = event => {
            if (event.button !== 0 || !event.isPrimary) return;
            event.preventDefault();
            canvas.focus({preventScroll: true});
            lock();
        };
    }
    draw.onclick = event => { if (event.detail === 0) lock(); };
    window.addEventListener('keydown', event => {
        if (chat.node.contains(event.target)) return;
        if ((help.open || picker.open) || event.ctrlKey || event.altKey || event.metaKey) return;
        if (event.target.tagName === 'BUTTON' && event.target !== draw) return;
        if (event.code !== 'Space' && event.code !== 'Enter') return;
        event.preventDefault();
        if (!event.repeat) lock();
    });

    function gamepad(button, down) {
        if (!down || (standalone && document.activeElement?.closest('.ll-table-chat section'))) return;
        if (help.open) {
            if (button === 'a') help.close();
            return;
        }
        if (picker.open) {
            const choices = [...picker.querySelectorAll('button:enabled')];
            const index = choices.indexOf(document.activeElement);
            if (button === 'a') choices[index]?.click();
            if (button === 'y') picker.close();
            if (['up', 'down', 'left', 'right'].includes(button)) {
                const delta = button === 'up' || button === 'left' ? -1 : 1;
                choices[(index + delta + choices.length) % choices.length].focus();
            }
            return;
        }
        if (button === 'x' && !byId('scores').hidden) byId('scores').click();
        if (button === 'y') pickGame();
        if (button === 'a') {
            if (!primary.hidden) primary.click();
            else lock();
        }
    }
    guest.onGamepad(gamepad);

    let gamepadPressed = false;
    function frame(now) {
        if (standalone) {
            const pressed = !!navigator.getGamepads?.().find(Boolean)?.buttons[0]?.pressed;
            if (pressed && !gamepadPressed) gamepad('a', true);
            gamepadPressed = pressed;
        }
        if (!game.result && game.scores.length > 1) {
            const left = seconds();
            if (byId('score').textContent !== left + 's') byId('score').textContent = left + 's';
        }
        const age = now - landed;
        let aim = null;
        if (myTurn() && !submitted && age >= 400 && !(help.open || picker.open)) {
            // Latch the displayed tick. A slow frame must never move the shot after a press.
            shownMs = Math.max(0, Math.floor(now - sweepStart));
            aim = horizontalMs === null ? Darts.aim(game.pace, shownMs) : Darts.aim(game.pace, horizontalMs, shownMs);
        }
        if (aim || changed) {
            DartsBoard.draw({call: target(), aim, guide, game, age});
            changed = age < 1930;
        }
        requestAnimationFrame(frame);
    }

    byId('games').onclick = pickGame;
    picker.onclose = () => canvas.focus({preventScroll: true});
    format.onclick = () => send('format');
    byId('count').onclick = () => send('count');
    solo.onclick = () => {
        if (connected) send('solo');
        else {
            online.leave();
            joining = false;
            if (game.variant !== 'nine') receive(practice());
            else render();
        }
        canvas.focus({preventScroll: true});
    };
    duel.onclick = () => {
        if (connected) send('join');
        else join();
        canvas.focus({preventScroll: true});
    };
    sound.onclick = () => { setSound(!muted); DartsSound.unlock(); DartsSound.lock(); canvas.focus(); };
    byId('help').onclick = () => { help.showModal(); };
    help.onclose = () => canvas.focus({preventScroll: true});
    byId('scores').hidden = !context.globalScores;
    byId('scores').onclick = () => { guest.send('open-highscores'); };
    document.addEventListener('pointerdown', DartsSound.unlock);
    setSound(context.muted);
    DartsBoard.setAvatar(context.avatar);
    guest.onDarts((state, avatar) => {
        if (state.unavailable) connection('offline');
        else if (state.ticket && joining) online.join({ticket: state.ticket});
        else if (state.actor === actor) DartsBoard.setAvatar(avatar || context.avatar);
    });
    join();
    guest.send('loaded');
    canvas.focus({preventScroll: true});
    requestAnimationFrame(frame);
})().catch(error => {
    console.error('Nexus Darts failed to load', error);
    window.LooperArcadeGuest.send('error');
});
