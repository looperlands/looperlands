(async function () {
    'use strict';
    const rules = window.NexusBowling, guest = window.LooperArcadeGuest;
    const chat = window.LooperTableChat.create((text, scope) => guest.send('table-chat-send', {text, scope}));
    const id = name => document.getElementById(name);
    const canvas = document.querySelector('canvas'), ctx = canvas.getContext('2d');
    const art = new Image(), pieces = new Image(), machine = new Image();
    art.src = 'approach.png'; pieces.src = 'pieces.png'; machine.src = 'pinsetter.png';
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
    const timing = window.NexusBowlingTiming, attempt = timing.create(), pinsetter = window.NexusPinsetter;
    const powerStage = id('power-stage');
    const strengthTrack = document.querySelector('.timing-track');
    const cursor = document.querySelector('.timing-cursor');
    const {pose, sprites} = window.NexusBowler;
    const bowler = sprites();
    const stance = id('stance'), positionInput = id('start-position');
    const canPosition = () => mine() && phase === 'aim';
    let drag, gamepadSide = 0, repeatAt = 0;
    const pinCue = id('pin-cue'), scoreCue = id('score-cue');
    let room, phase = 'menu', shot, cycle, latest = '', hideScoreAt = 0;
    const table = () => room?.game;
    const mine = () => table() && !table().done && room.seat === table().turn;
    const send = (action, values) => guest.send('bowling-command', {action, revision:room?.revision || 0, ...values});
    const pinsLabel = pins => pins + (pins === 1 ? ' pin' : ' pins');

    function clearCues() {
        pinCue.hidden = scoreCue.hidden = true;
        hideScoreAt = 0;
    }

    function showPinCue(kind, pins) {
        const label = kind === 'strike' ? 'STRIKE! · ' : kind === 'spare' ? 'SPARE! · ' : '';
        pinCue.dataset.kind = kind;
        pinCue.textContent = label + pinsLabel(pins);
        pinCue.hidden = false;
    }
    function rolls(frame) {
        return frame.map((n,i) => {
            if (i && n + frame[i-1] === 10 && frame[i-1] !== 10 && (i === 1 || frame[0] === 10)) return '/';
            return n === 10 ? 'X' : n === 0 ? '–' : n;
        }).join(' ');
    }
    function scorecards(game) {
        const cards = id('cards'); cards.replaceChildren();
        game?.cards.forEach((card,seat) => {
            const totals = rules.scores(card);
            const title = document.createElement('h2');
            title.textContent = room.names[seat] + ' · ' + (totals.at(-1) ?? 0);
            const row = document.createElement('div');
            row.className = 'card';
            for (let i = 0; i < 10; i++) {
                const cell = document.createElement('div');
                cell.className = 'cell' + (!game.done && game.frame === i+1 && seat === game.turn ? ' current' : '');
                const number = document.createElement('small'), marks = document.createElement('b');
                number.textContent = String(i+1);
                marks.textContent = rolls(card[i] || []);
                cell.append(number,marks); row.append(cell);
            }
            cards.append(title,row);
        });
    }
    function display(message) {
        const game = table(), active = mine() && ['aim','charge'].includes(phase);
        id('modes').hidden = phase !== 'menu';
        id('controls').hidden = !game || game.done;
        id('leave').hidden = !room;
        powerStage.hidden = !['charge','pending'].includes(phase);
        id('roll').disabled = !active;
        stance.hidden = !active;
        positionInput.disabled = !canPosition();
        positionInput.value = attempt.position;
        positionInput.setAttribute('aria-valuetext', positionDescription(attempt.position));
        id('roll').textContent = phase === 'charge' ? 'Release ball' : phase === 'setting' ? 'Setting pins' : ['roll','pending'].includes(phase) ? 'Rolling' : 'Lock aim';
        id('hint').textContent = phase === 'charge' ? 'Position and aim locked. Release in the gold zone.' :
            phase === 'setting' ? 'The pinsetter is clearing the lane.' :
            ['roll','pending'].includes(phase) ? 'Aim locked. Watch the pins.' :
            active ? 'Move with ←/→, A/D, the stick or slider. Lock aim with Space, gamepad A or a tap.' : 'Watch the lane until your turn.';
        id('frame').textContent = game ? 'Frame ' + game.frame + ' / 10' : 'Lane one';
        id('status').textContent = message;
        scorecards(game);
    }
    function finish(game) {
        const totals = game.cards.map(card => rules.scores(card).at(-1));
        if (totals.length === 1) return 'Final score · ' + totals[0];
        return totals[0] === totals[1] ? 'Tie game · ' + totals[0] :
            room.names[totals.indexOf(Math.max(...totals))] + ' wins · ' + Math.max(...totals);
    }
    function showScoreStatus(status) {
        const labels = {
            saving: 'Saving global score…',
            saved: 'Global score saved',
            unavailable: 'Could not save global score',
            unranked: 'This game was not ranked'
        };
        const notice = id('score-status');
        notice.textContent = labels[status] || '';
        notice.hidden = !notice.textContent;
        id('scores').disabled = status === 'saving';
    }
    guest.onBowlingAvatar(({actorId, avatar}) => {
        if (room?.actors?.includes(actorId)) bowler.set(actorId, avatar);
    });
    guest.onBowling(event => {
        if (event.type === 'score-status') {
            if (room?.revision === event.revision && table()?.done) showScoreStatus(event.status);
            return;
        }
        if (['table', 'busy', 'closed'].includes(event.type)) showScoreStatus(event.scoreStatus);
        if (event.type === 'chat') return chat.receive(event.chat);
        if (event.type === 'table') chat.setScope(event.chatScope);
        if (event.type === 'busy' || event.type === 'closed') chat.setScope(null);
        if (event.type === 'roll') {
            const result = rules.simulate(event.mask, event.release, true);
            const {pins, kind} = timing.pinResult(event.mask, result.remaining);
            latest = kind === 'strike' ? 'Strike!' : kind === 'spare' ? 'Spare!' : pins ? pinsLabel(pins) : 'Miss';
            const game = table();
            if (!game) return;
            const turn = game.turn;
            cycle = null;
            shot = {result, start:performance.now(), pins, kind, turn, release:event.release, actorId:room.actors?.[turn],
                scoreBefore:timing.scoreTotal(game.cards[turn])};
            clearCues();
            phase = 'roll'; display('Ball in play');
        } else if (event.type === 'table') {
            const completed = shot;
            const previous = table();
            room = event; shot = cycle = null; drag = undefined;
            bowler.clearExcept(event.actors ?? []);
            pinCue.hidden = true;
            const game = table();
            if (completed && game) {
                const points = timing.scoreTotal(game.cards[completed.turn]) - completed.scoreBefore;
                if (points > 0) {
                    scoreCue.textContent = '+' + points + ' pts';
                    scoreCue.hidden = false;
                    hideScoreAt = performance.now() + 1050;
                }
            }
            if (completed && game && !reducedMotion.matches &&
                (completed.pins || game.turn !== previous.turn || game.frame !== previous.frame || game.done)) {
                cycle = {start:performance.now(), remaining:completed.result.remaining,
                    deadwood:completed.result.frames.at(-1).pins};
                phase = 'setting';
                return display('Setting pins · ' + latest);
            }
            showNextTurn();
        } else if (event.type === 'busy' || event.type === 'closed') {
            room = shot = cycle = null; drag = undefined; bowler.clearExcept([]); latest = ''; phase = 'menu'; clearCues();
            display(event.type === 'busy' ? 'Lane occupied · try again shortly' :
                event.reason === 'opponent-left' ? 'Your opponent left the lane' : 'Choose your game');
        }
    });
    function showNextTurn() {
        const game = table();
        phase = game ? 'aim' : 'waiting';
        if (game) attempt.reset(performance.now());
        if (!game) return display('Waiting for an opponent at lane one…');
        if (game.done) return display(finish(game));
        const turn = mine() ? 'Your throw' : room.names[game.turn] + ' to bowl';
        display(latest ? latest + ' · ' + turn : turn);
    }
    id('scores').onclick = () => guest.send('open-highscores');
    id('solo').onclick = () => send('solo');
    id('versus').onclick = () => send('versus');
    id('leave').onclick = () => send('leave');
    function deliver() {
        if (!mine() || !['aim','charge'].includes(phase)) return;
        const action = attempt.press(performance.now());
        if (action.kind === 'aim') {
            phase = 'charge'; display('Time your release');
        } else if (action.kind === 'release') {
            phase = 'pending';
            display(timing.goodPower(action.release.power) ? 'Clean release' : 'Releasing…');
            send('roll', action.release);
        }
    }
    function positionDescription(value) {
        return value === 0 ? 'Center' : Math.abs(value) + (value < 0 ? ' left' : ' right');
    }
    function setPosition(value) {
        if (!canPosition() || !attempt.setPosition(value)) return;
        positionInput.value = attempt.position;
        positionInput.setAttribute('aria-valuetext', positionDescription(attempt.position));
    }
    id('roll').onclick = deliver;
    positionInput.addEventListener('input', () => setPosition(positionInput.valueAsNumber));
    const screenX = x => Math.round(73 + x*.70);
    const screenY = y => Math.round(75 + y*.77);
    function approachPoint(event) {
        const rect = canvas.getBoundingClientRect();
        return {x:(event.clientX-rect.left)*canvas.width/rect.width, y:(event.clientY-rect.top)*canvas.height/rect.height};
    }
    function placeFromLane(x) {
        setPosition(10 * Math.round((x-73)/(rules.startX(10)*.70)));
    }
    canvas.addEventListener('pointerdown', event => {
        if (!event.isPrimary || event.button !== 0 || !mine()) return;
        const p = approachPoint(event);
        if (canPosition() && p.y >= screenY(rules.startY)-4 && p.x >= 37 && p.x <= 109) {
            drag = event.pointerId;
            canvas.setPointerCapture(drag);
            placeFromLane(p.x);
        } else deliver();
        event.preventDefault();
    });
    canvas.addEventListener('pointermove', event => {
        if (drag === event.pointerId) placeFromLane(approachPoint(event).x);
    });
    for (const type of ['pointerup','pointercancel','lostpointercapture']) {
        canvas.addEventListener(type, event => { if (drag === event.pointerId) drag = undefined; });
    }
    function editing(node) {
        return !!node?.closest?.('input, textarea, select, [contenteditable="true"]');
    }
    window.addEventListener('keydown', e => {
        if (chat.node.contains(e.target) || !mine() || e.isComposing || e.ctrlKey || e.altKey || e.metaKey) return;
        const direction = timing.positionDirection(e.code);
        const isEditing = editing(e.target);
        if (canPosition() && direction && (!isEditing || e.target === positionInput)) {
            e.preventDefault();
            setPosition(attempt.position + direction * 10);
        } else if (!isEditing && (e.code === 'Space' || e.code === 'Enter') && e.target.tagName !== 'BUTTON') {
            e.preventDefault();
            if (!e.repeat) deliver();
        }
    });
    guest.onGamepad((button, down) => {
        const side = button === 'left' ? -1 : button === 'right' ? 1 : 0;
        if (!down) {
            if (side === gamepadSide) gamepadSide = 0;
            return;
        }
        if (button === 'x' && !id('scores').hidden) return id('scores').click();
        if (phase === 'menu') {
            if (side || button === 'up' || button === 'down') {
                id(button === 'right' || button === 'down' ? 'versus' : 'solo').focus();
            } else if (button === 'a') {
                (document.activeElement === id('versus') ? id('versus') : id('solo')).click();
            }
        } else if (button === 'a') {
            if (table()?.done) send('leave');
            else deliver();
        } else if (side && canPosition()) {
            gamepadSide = side;
            repeatAt = performance.now() + 260;
            setPosition(attempt.position + side * 10);
        }
    }, () => { gamepadSide = 0; });
    function sprite(row, pose, x, y, mirror = false) {
        ctx.save(); ctx.translate(x,y); if (mirror) ctx.scale(-1,1);
        ctx.drawImage(pieces,pose*24,row*24,24,24,-9,-9,18,18); ctx.restore();
    }
    function draw(now) {
        ctx.imageSmoothingEnabled = false; ctx.drawImage(art,0,0);
        // The left lane retains the lounge side posts and gutters. The machine
        // covers its painted rack, then layers the live pins and moving parts.
        ctx.drawImage(machine,0,0,49,34,49,62,49,34);
        if (cycle && (now - cycle.start >= pinsetter.duration || reducedMotion.matches)) {
            cycle = null;
            showNextTurn();
        }
        const index = shot ? Math.min(shot.result.frames.length-1, Math.floor((now-shot.start)/rules.stepMs)) : 0;
        const frame = shot?.result.frames[Math.max(0,index)];
        const impactAge = shot?.result.impactMs == null ? Infinity : now - shot.start - shot.result.impactMs;
        if (shot) {
            const showAt = shot.result.impactMs ?? Math.max(0, shot.result.duration - 230);
            if (!shot.announced && now - shot.start >= showAt) {
                shot.announced = true;
                showPinCue(shot.kind, shot.pins);
            }
        }
        if (!scoreCue.hidden && now >= hideScoreAt) scoreCue.hidden = true;
        const mask = table()?.mask ?? rules.fullRack;
        const setter = cycle ? pinsetter.pose(now - cycle.start, cycle.remaining, mask) : null;
        const sweepY = setter?.sweep == null ? null : Math.round(66 + setter.sweep*37);
        const rack = frame?.pins ?? rules.pins.map((p,i) => {
            if ((setter?.mask ?? mask) & (1<<i)) {
                if (setter && !setter.respot && !setter.clear && sweepY !== null && sweepY >= screenY(p.y))
                    return {x:p.x,y:(sweepY + 3 - 75)/.77,fall:13};
                return {...p,rise:setter?.rise ?? 0};
            }
            const dead = cycle?.deadwood[i];
            return setter && !setter.clear && dead?.fall && (sweepY === null || screenY(dead.y) > sweepY) ? dead : null;
        });
        ctx.save();ctx.beginPath();ctx.rect(36,54,76,205);ctx.clip();
        for (let i = rack.length-1; i >= 0; i--) {
            const p = rack[i]; if (!p) continue;
            const pose = Math.min(4,Math.floor((p.fall || 0)/3));
            const x = screenX(p.x), y = screenY(p.y);
            if (p.fall && (x < 47 || x > 99 || y < 64 || y > 108)) continue;
            if (!p.rise) {
                ctx.fillStyle = '#66484a';ctx.fillRect(x-3,y-1,7,2);
            }
            sprite(0,pose,x,y-6+(pose ? 2 : 0)-(p.rise || 0),p.dir < 0);
        }
        const rollingAge = shot ? now - shot.start : 0;
        const ball = rollingAge >= rules.stepMs && frame ? frame.ball :
            {x:rules.startX(shot?.release.position ?? attempt.position),y:rules.startY};
        if (!frame && mine() && ['aim','charge'].includes(phase)) {
            attempt.tick(now);
            const aim = attempt.angle ?? 0;
            const pocket = (x => Math.round((x-ball.x) / ((rules.startY-rules.pins[0].y)*rules.aimSlope)));
            const targets = mask === rules.fullRack ? [pocket(-3.4), pocket(3.4)] :
                rules.pins.filter((pin,i) => mask & (1<<i))
                    .map(pin => Math.round((pin.x-ball.x) / ((rules.startY-pin.y)*rules.aimSlope)));
            function mark(angle, color, size) {
                ctx.fillStyle = color;
                ctx.fillRect(screenX(ball.x + 124 * angle * rules.aimSlope)-size/2,screenY(ball.y-124),size,4);
            }
            targets.forEach(angle => mark(angle,'#ecb753',4));
            const onMark = targets.some(angle => Math.abs(angle - aim) <= 4);
            ctx.fillStyle = onMark ? '#ffeb90' : '#d8fff1';
            for (let dy = 8; dy <= 120; dy += 8)
                ctx.fillRect(screenX(ball.x + dy*aim*rules.aimSlope),screenY(ball.y-dy),2,2);
            mark(aim,onMark ? '#ffeb90' : '#8ef8db',3);
        }
        if (frame) sprite(1,Math.floor(index/3)%4,screenX(ball.x),screenY(ball.y));
        if (!reducedMotion.matches && impactAge >= 0 && impactAge < 240) {
            const contact = shot.result.frames[Math.floor(shot.result.impactMs / rules.stepMs)].ball;
            const travel = Math.floor(impactAge / (shot.kind === 'strike' ? 12 : 18));
            const count = Math.min(13, 3 + shot.pins);
            for (let i = 0; i < count; i++) {
                const angle = i * 2.4;
                ctx.fillStyle = ['#fff3bc','#f5bc67','#78e6d3'][i % 3];
                ctx.fillRect(Math.round(screenX(contact.x) + Math.cos(angle) * (4 + travel)),
                    Math.round(screenY(contact.y) + Math.sin(angle) * travel * .70), 2, 2);
            }
        }
        ctx.restore();
        const deck = setter?.table ?? 0;
        if (sweepY !== null) ctx.drawImage(machine,0,48,59,9,44,sweepY,59,9);
        ctx.drawImage(machine,0,34,59,9,44,55 + deck,59,9);
        ctx.drawImage(machine,0,57,59,12,44,48,59,12);
        if (shot || mine() && ['aim','charge','pending'].includes(phase)) {
            const current = pose(phase, phase === 'pending' ? 1 : (attempt.power ?? 0)/100, rollingAge, reducedMotion.matches);
            const x = screenX(rules.startX(shot?.release.position ?? attempt.position)), y = screenY(rules.startY);
            bowler.draw(ctx, shot ? shot.actorId : room.actors?.[room.seat], x, y, current);
            if (!shot) sprite(1,0,x,y+current.hand);
        }
        if (phase === 'charge') {
            const power = attempt.power ?? 0;
            cursor.style.left = power + '%';
            strengthTrack.classList.toggle('clean', timing.goodPower(power));
        }
        if (gamepadSide && canPosition() && now >= repeatAt && document.hasFocus()) {
            setPosition(attempt.position + gamepadSide * 10);
            repeatAt = now + 88;
        }
        requestAnimationFrame(draw);
    }
    try {
        const [context] = await Promise.all([guest.connect({standaloneAvatar:false}),art.decode(),pieces.decode(),machine.decode()]);
        id('scores').hidden = !context.globalScores;
        if (window.parent === window) {
            id('modes').hidden = true; id('status').textContent = 'Visit lane one in the Nexus Arcade';
        }
        requestAnimationFrame(draw); guest.send('loaded');
    } catch { guest.send('error'); }
})();
