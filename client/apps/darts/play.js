(async function () {
    'use strict';
    const guest = window.LooperArcadeGuest;
    const local = window.parent === window;
    const byId = id => document.getElementById(id);
    const canvas = byId('board'), draw = byId('draw'), primary = byId('main'), back = byId('back');
    const meter = document.querySelector('#meter b'), help = document.querySelector('dialog');
    const solo = byId('solo'), duel = byId('duel'), sound = byId('sound');
    const blank = Darts.create(1);
    const context = await guest.connect();
    const empty = () => ({game: null, names: [], ready: [], away: [], seat: -1, revision: 0, waiting: 0});
    let room = empty(), game = blank, aim = Darts.point(20, 79);
    let online = local, deadline = 0, charging = null, submitted = null, landed = -Infinity;
    let feedback = '', audio, muted = context.muted, drag, changed = true, celebrating = false;
    let localCount = 2;

    function tone(hz, end, duration, delay = 0, volume = .07) {
        if (muted || audio?.state !== 'running') return;
        const start = audio.currentTime + delay;
        const osc = audio.createOscillator(), level = audio.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(hz, start);
        osc.frequency.exponentialRampToValueAtTime(end, start + duration);
        level.gain.setValueAtTime(volume, start);
        level.gain.exponentialRampToValueAtTime(.0001, start + duration);
        osc.connect(level).connect(audio.destination);
        osc.start(start);
        osc.stop(start + duration);
    }

    function unlock() {
        if (muted || !window.AudioContext) return;
        audio ??= new AudioContext();
        if (audio.state === 'suspended') audio.resume().catch(() => {});
    }

    function setSound(value) {
        muted = value;
        sound.textContent = muted ? 'Sound off' : 'Sound on';
        sound.setAttribute('aria-pressed', String(!muted));
    }

    function impactSound(mark) {
        tone(240, 60, .12, 0, .24);
        if (game.event === 'bust' || !mark.points) return tone(190, 92, .24, .08);
        const notes = celebrating ? [523, 659, 784, 1047] : mark.points >= 50 ? [659, 988, 1319] : [523];
        notes.forEach((hz, i) => tone(hz, hz, .25, .06 + i * .085));
    }

    const idle = () => !room.game && !room.names.length;
    const reserved = () => idle() && room.waiting && room.queued !== 1;
    const myTurn = () => online && !reserved() && (idle() || (room.game && !game.result &&
        (local || room.seat === game.pending[0])));
    const target = () => game.phase === 'solo' ? Darts.calls[Math.floor(game.card.length / 3)] : null;
    const name = seat => room.names[seat] || context.name;
    const active = () => game.pending[0];
    const actor = () => !local && room.seat === active() ? 'You' : name(active());

    function send(action) {
        guest.send('darts', {action, revision: room.revision});
    }

    function label(tag, text, className = '') {
        const element = document.createElement(tag);
        element.textContent = text;
        element.className = className;
        return element;
    }

    function ledger() {
        const ledger = byId('ledger');
        ledger.replaceChildren();
        if (game.phase === 'solo' && (idle() || room.game)) {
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
                const row = label('div', '', 'player' + (room.game && i === (game.winner ?? active()) ? ' active' : ''));
                row.style.setProperty('--flight', DartsBoard.colors[i]);
                const status = game.out.includes(i) ? 'Out' : room.away[i] ? 'Away' : room.ready[i] ? 'Ready' : room.game ? game.scores[i] : 'In';
                row.append(label('span', player + (!local && i === room.seat ? ' · You' : '')), label('b', status));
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

    function practice(count, opener = null) {
        const match = Darts.create(count, opener);
        receive({...empty(), seat: 0, game: match, names: Array.from({length: count}, (_, i) => 'Player ' + (i + 1)), remaining: Darts.visitMs});
    }

    function localLobby() {
        receive({...empty(), seat: 0, names: Array.from({length: localCount}, (_, i) => 'Player ' + (i + 1))});
    }

    function renderLobby() {
        byId('who').textContent = local ? 'Pass & play' : 'At the board';
        byId('call').textContent = '301';
        byId('progress').textContent = 'Players';
        byId('score').textContent = room.names.length + ' / 4';
        byId('status').textContent = 'Closest bull opens. Finish on a double.';
        if (local) {
            action(primary, 'Start 301', () => practice(localCount));
            action(back, localCount + ' players ↻', () => {
                localCount = localCount === 4 ? 2 : localCount + 1;
                localLobby();
            });
        } else if (room.seat === 0 && room.names.length > 1) {
            action(primary, 'Start 301', () => send('start'));
        } else if (room.seat < 0 && room.names.length < 4) {
            action(primary, 'Join 301', () => send('join'));
        } else {
            byId('status').textContent = room.names.length === 1 ? 'Waiting for another Looper to join at the board…' : 'Waiting for the host to start 301…';
        }
    }

    function outcome() {
        if (game.phase === 'solo') {
            const score = game.scores[0];
            byId('call').textContent = score === 501 ? 'Perfect!' : 'Final';
            byId('who').textContent = 'Nine darts';
            byId('progress').textContent = 'Card complete';
            if (room.seat >= 0 && !local) {
                const status = room.saved === undefined ? 'Saving score…' : room.saved ? 'Score saved' : 'Score unavailable';
                byId('status').append(label('span', status));
            }
        } else {
            byId('who').textContent = name(game.winner);
            byId('call').textContent = 'Wins!';
            byId('score').textContent = game.scores[game.winner];
            byId('progress').textContent = game.result === 'checkout' ? 'Checked out' : game.result;
        }
        if (room.seat < 0) return;
        if (local) {
            action(primary, 'Play again', () => game.phase === 'solo' ? receive(empty()) : practice(localCount, (game.opener + 1) % localCount));
        } else if (!room.waiting && !room.ready[room.seat] && (game.phase === 'solo' || game.scores.length - game.out.length >= 2)) {
            action(primary, game.phase === 'solo' ? 'Play again' : 'Rematch', () => send('rematch'));
        } else if (room.waiting || room.ready[room.seat]) {
            byId('status').append(label('span', room.waiting ? 'Next Looper has priority' : 'Waiting for players…'));
        }
        action(back, 'Done', () => local ? receive(empty()) : send('back'));
    }

    function summary() {
        const isSolo = game.phase === 'solo';
        const bull = game.phase === 'opening' || game.phase === 'tiebreak';
        byId('who').textContent = isSolo ? 'Called target' : actor() + (bull ? ' · closest wins' : ' · ' + (3 - game.darts) + ' left');
        byId('call').textContent = isSolo ? (target() === 25 ? 'Bull' : target()) : bull ? 'Bull-off' : game.scores[active()];
        byId('progress').textContent = isSolo ? 'Dart ' + (game.card.length + 1) + ' / 9' : bull ? (game.phase === 'opening' ? 'Opening' : 'Tiebreak') : 'Visit ' + game.round + ' / 8';
        byId('score').textContent = isSolo ? game.scores[0] : seconds() + 's';
        const status = byId('status');
        if (feedback) status.append(label('span', feedback, celebrating ? 'streak' : ''));
        if (game.result) return outcome();
        if (room.away[active()]) status.append(label('span', 'Waiting for ' + name(active()) + ' to reconnect…'));
        else if (!myTurn()) status.append(label('span', name(active()) + ' to throw'));
        else if (bull) status.append(label('strong', 'Closest to the center wins'));
        else if (!isSolo) {
            const route = Darts.checkout(game.scores[active()], 3 - game.darts);
            status.append(label('strong', route ? 'Finish on ' + route : actor() + ' · double out'));
        } else if (!feedback) {
            status.append(label('span', 'Only the called target scores.'), label('strong', 'Try the thin inner band for triple 20.'));
        } else if (game.card.length && !game.darts) {
            status.append(label('strong', target() === 25 ? 'Last three · aim for bull' : 'Next three · aim for 19'));
        }
    }

    function render() {
        const lobby = !room.game && room.names.length > 0;
        const isSolo = game.phase === 'solo' && !lobby;
        solo.setAttribute('aria-pressed', String(isSolo));
        duel.setAttribute('aria-pressed', String(!isSolo));
        solo.disabled = !online || !!room.game || !!reserved();
        duel.disabled = !online || !idle() || !!reserved();
        byId('limit').hidden = !isSolo;
        byId('release').hidden = byId('instructions').hidden = draw.hidden = !myTurn();
        draw.disabled = !myTurn() || !!submitted;
        primary.hidden = back.hidden = true;
        byId('status').replaceChildren();
        ledger();
        if (lobby) renderLobby();
        else summary();
        if (reserved()) byId('status').textContent = 'The next player has the board.';
        if (!idle() && room.seat < 0 && primary.hidden) {
            action(primary, room.queued ? 'Leave queue · #' + room.queued : 'Play next', () => send(room.queued ? 'back' : 'next'));
        }
        if (room.game && game.phase === 'solo' && !game.result && room.seat < 0) byId('who').textContent = name(0) + ' · target';
        draw.classList.toggle('drawing', !!charging);
        draw.textContent = charging ? 'Release' : submitted ? 'Dart away' : 'Hold to draw';
        if (!submitted) draw.append(' ', label('kbd', 'Space'));
        if (!charging) {
            byId('cue').textContent = 'Release on gold';
            meter.style.left = '0%';
        }
        changed = true;
    }

    function report(grade) {
        const hit = game.marks.at(-1);
        if (game.event === 'timeout') return 'Time up · next visit';
        if (game.event === 'bust') return 'Bust on ' + hit.name + ' · back to ' + game.scores[hit.seat];
        if (game.event === 'tie') return 'Dead heat · throw again';
        if (game.event === 'open') return name(active()) + ' opens 301';
        if (game.event === 'tiebreak') return 'Level scores · closest bull wins';
        if (!hit) return '';
        const detail = hit.name + (game.phase === 'solo' ? '  +' + hit.points : '');
        if (game.marks.length === 3 && game.marks.every(mark => mark.points === 60)) return 'One hundred and eighty!';
        if (game.marks.length === 3 && game.marks.every(mark => mark.name === 'Bull')) return 'Hat trick · three inner bulls!';
        if (grade === 'Early') return detail + ' · High, release later';
        if (grade === 'Late') return detail + ' · Low, release sooner';
        return detail + (grade ? ' · ' + grade + ' release' : '');
    }

    function receive(next, avatar) {
        if (next.unavailable) {
            online = false;
            render();
            byId('status').textContent = 'Step up to the brass line and reopen the board.';
            return;
        }
        const previous = game;
        const fresh = !online || (next.game?.serial ?? 0) < previous.serial;
        room = next;
        game = room.game || blank;
        online = true;
        deadline = performance.now() + (room.remaining || 0);
        const thrown = !fresh && game.serial > previous.serial && game.marks.length;
        if (thrown) {
            landed = performance.now();
            feedback = report(submitted?.grade);
            const mark = game.marks.at(-1);
            celebrating = game.result === 'checkout' || game.result === 'card' ||
                (game.marks.length === 3 && game.marks.every(m => m.points >= 50));
            setTimeout(() => impactSound(mark), 250);
        } else if (fresh || !game.serial) {
            feedback = game.serial || game.event ? report() : '';
            celebrating = false;
            landed = -Infinity;
        } else if (game.event !== previous.event || game.phase !== previous.phase) {
            feedback = report();
            celebrating = false;
        }
        if (fresh || game.phase !== previous.phase || previous.pending[0] !== active() ||
            (game.phase === 'solo' && thrown && game.darts === 0)) {
            aim = game.phase === 'solo' ? Darts.point(target() || 25, 79) : game.phase === 'leg' ? Darts.point(20, 79) : {x: 0, y: -15};
        }
        if (fresh || thrown || !myTurn() || game.phase !== previous.phase || previous.pending[0] !== active()) charging = null;
        submitted = null;
        DartsBoard.setAvatar(avatar || context.avatar);
        render();
    }

    function seconds() {
        return Math.max(0, Math.ceil((deadline - performance.now()) / 1000));
    }

    function localTurn(shot) {
        const next = structuredClone(room.game || blank);
        if (shot) Darts.land(next, aim.x + shot.dx, aim.y + shot.dy);
        else Darts.timeout(next);
        const remaining = next.darts ? Math.max(0, deadline - performance.now()) : Darts.visitMs;
        receive({...room, game: next, seat: next.pending[0], names: next.phase === 'solo' ? [context.name] : room.names, remaining});
    }

    function release() {
        if (!charging || !myTurn()) return;
        const held = Math.min(60000, performance.now() - charging.at);
        submitted = Darts.release(game.serial, held);
        charging = null;
        tone(850, 160, .15);
        if (local) localTurn(submitted);
        else {
            guest.send('darts', {action: 'throw', revision: room.revision, ...aim, held});
            render();
        }
    }

    function press(source) {
        if (!myTurn() || submitted || performance.now() - landed < 300 || help.open) return;
        if (charging) return release();
        unlock();
        charging = {source, at: performance.now()};
        tone(270, 530, .1);
        render();
    }

    function lift(source) {
        if (charging?.source === source && performance.now() - charging.at > 180) release();
    }

    function cancel() {
        drag = null;
        if (!charging) return;
        charging = null;
        render();
    }

    function setAim({x, y}) {
        if (!myTurn() || submitted) return;
        const factor = Math.max(1, Math.hypot(x, y) / 109);
        aim = {x: x / factor, y: y / factor};
        changed = true;
    }

    function nudge(dx, dy, step) {
        setAim({x: aim.x + dx * step, y: aim.y + dy * step});
    }

    canvas.onpointerdown = event => {
        canvas.focus({preventScroll: true});
        canvas.setPointerCapture(event.pointerId);
        drag = event.pointerId;
        setAim(DartsBoard.position(event));
    };
    canvas.onpointermove = event => { if (drag === event.pointerId) setAim(DartsBoard.position(event)); };
    canvas.onlostpointercapture = () => { drag = null; };
    draw.onpointerdown = event => {
        if (event.button !== 0) return;
        event.preventDefault();
        draw.setPointerCapture(event.pointerId);
        press(event.pointerId);
    };
    draw.onpointerup = event => lift(event.pointerId);
    draw.onpointercancel = cancel;
    draw.onclick = event => { if (event.detail === 0) press('click'); };
    window.addEventListener('blur', cancel);
    const arrows = {ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0]};
    window.addEventListener('keydown', event => {
        if (help.open || event.ctrlKey || event.altKey || event.metaKey) return;
        if (event.target.tagName === 'BUTTON' && event.target !== draw) return;
        if (arrows[event.code]) {
            event.preventDefault();
            nudge(...arrows[event.code], event.shiftKey ? 5 : 1);
        } else if (event.code === 'Space' || event.code === 'Enter') {
            event.preventDefault();
            if (!event.repeat) press(event.code);
        }
    });
    window.addEventListener('keyup', event => lift(event.code));

    let gamepadPressed = false, lastFrame = 0;
    function gamepad(dt) {
        const pad = navigator.getGamepads?.()[0];
        if (!pad || help.open) return;
        const axis = i => Math.abs(pad.axes[i]) > .18 ? pad.axes[i] : 0;
        const x = axis(0) + Number(pad.buttons[15]?.pressed || 0) - Number(pad.buttons[14]?.pressed || 0);
        const y = axis(1) + Number(pad.buttons[13]?.pressed || 0) - Number(pad.buttons[12]?.pressed || 0);
        if (x || y) nudge(x, y, dt * .09);
        const pressed = pad.buttons[0]?.pressed;
        if (pressed !== gamepadPressed) {
            gamepadPressed = pressed;
            if (pressed && !primary.hidden) primary.click();
            else if (pressed) press('pad');
            else lift('pad');
        }
    }

    function frame(now) {
        gamepad(Math.min(now - lastFrame, 50));
        lastFrame = now;
        if (room.game && !game.result && game.phase !== 'solo') {
            const left = seconds();
            if (local && !left) localTurn();
            else if (byId('score').textContent !== left + 's') byId('score').textContent = left + 's';
        }
        const age = now - landed;
        if (charging || changed) {
            const shot = charging && Darts.release(game.serial, Math.max(0, now - charging.at));
            if (shot) {
                meter.style.left = 50 + shot.error * 50 + '%';
                const clean = Math.abs(shot.error) <= .24;
                if (clean && !charging.clean) tone(660, 740, .055, 0, .04);
                charging.clean = clean;
                const cue = clean ? 'Release!' : shot.error < 0 ? 'High' : 'Low';
                if (byId('cue').textContent !== cue) byId('cue').textContent = cue;
            }
            if (changed) {
                const label = 'Aim · ' + Darts.bed(aim.x, aim.y).name;
                if (byId('aim').textContent !== label) byId('aim').textContent = label;
            }
            DartsBoard.draw({call: target(), aim: myTurn() && !submitted && aim, release: shot, game, age, celebrating});
            changed = age < (celebrating ? 1650 : 760);
        }
        requestAnimationFrame(frame);
    }

    solo.onclick = () => { if (local) receive(empty()); else if (!idle()) send('back'); canvas.focus(); };
    duel.onclick = () => { if (local) localLobby(); else send('join'); canvas.focus(); };
    sound.onclick = () => { setSound(!muted); unlock(); tone(660, 660, .14); canvas.focus(); };
    byId('help').onclick = () => { cancel(); help.showModal(); };
    byId('scores').hidden = !context.globalScores;
    byId('scores').onclick = () => { cancel(); guest.send('open-highscores'); };
    document.addEventListener('pointerdown', unlock);
    setSound(context.muted);
    DartsBoard.setAvatar(context.avatar);
    if (local) receive(empty());
    else {
        guest.onDarts(receive);
        send('open');
    }
    guest.send('loaded');
    document.fonts.ready.then(() => { changed = true; });
    canvas.focus({preventScroll: true});
    requestAnimationFrame(frame);
})().catch(error => {
    console.error('Nexus Darts failed to load', error);
    window.LooperArcadeGuest.send('error');
});
