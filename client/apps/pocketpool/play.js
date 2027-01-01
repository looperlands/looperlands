(() => {
    'use strict';
    const pool = window.PocketPool, guest = window.LooperArcadeGuest;
    const canvas = document.querySelector('canvas'), draw = window.createPoolPainter(canvas, pool);
    const power = document.querySelector('#power'), shoot = document.querySelector('#shoot');
    const result = document.querySelector('#result'), restart = document.querySelector('#restart');
    const status = document.querySelector('#status'), counter = document.querySelector('#shots');
    const mode = document.querySelector('#mode'), seats = document.querySelector('#seats');
    const group = seat => seat === 0 ? 'Solids' : 'Stripes';
    const rack = [1,2,3,4,5,6,7,9,10,11,12,13,14,15,8].map(id => {
        const node = document.createElement('span');
        node.dataset.id = id;
        node.setAttribute('role', 'img');
        node.style.backgroundPositionX = -id * 28 + 'px';
        if (id === 8) node.className = 'eight';
        document.querySelector('.rack').append(node);
        return node;
    });
    let seating = 'solo', seat = 0, revision = 0, pending = false, animation, practice, rematch = false;
    const online = window.arcadeConnection('/pocketpool', [
        'waiting', 'table', 'aim', 'shot', 'rematch-offer', 'chat', 'chat-delay'
    ], receive);
    let game, angle, lastTime, remainder, cpuOpponent = false;
    let chargeStart = null, chargeFrame, previousPower, shareShot = false;
    const lastRoomCue = new Map();
    const cpu = document.querySelector('#cpu'), controls = document.querySelector('.controls');
    const sound = window.createPoolSound(document.querySelector('#sound'));

    const highscores = document.querySelector('#highscores');
    const rackScore = document.querySelector('#rack-score');
    let nextPlay = 0, run;
    function newRun(board) {
        return {board, play: ++nextPlay, started: false, status: ''};
    }
    function startRun() {
        if (highscores.hidden || run.started) return;
        run.started = true;
        guest.send('start-run', {board: run.board, play: run.play});
    }
    function showRackScore() {
        const best = game.bestStreaks[seating === 'match' ? seat : 0];
        if (best && run.started && !run.status) {
            run.status = 'Saving score…';
            guest.send('result', {board: run.board, play: run.play, score: best, level: 1});
        }
        rackScore.textContent = 'Your best streak: ' + best + (best === 1 ? ' ball.' : ' balls.') +
            (highscores.hidden ? ' Play at the Duckville cabinet to rank your streak.' : run.status ? ' ' + run.status : '');
    }
    highscores.addEventListener('click', () => guest.send('open-highscores', {board: run.board}));
    guest.onScoreStatus(({play, saved}) => {
        const scored = [run, practice?.run].find(candidate => candidate?.play === play);
        if (!scored) return;
        scored.status = saved ? 'Score saved.' : 'Score could not be saved.';
        if (scored === run && !result.hidden) showRackScore();
    });

    const chat = window.LooperTableChat.create((text, scope) => online.send('chat', scope ? {text, scope} : text));
    let playerName, opponent;
    let opponentAim, aimTimer, lastAim;
    function shareAim() {
        aimTimer = null;
        if (seating !== 'match' || cpuOpponent || !canShoot()) return;
        const strength = Number(power.value)/100;
        if (lastAim?.angle === angle && lastAim.power === strength) return;
        lastAim = {revision, angle, power:strength};
        online.send('aim', lastAim);
    }
    function paint() {
        const mine = canShoot();
        if (mine && seating === 'match' && !cpuOpponent && !aimTimer) aimTimer = setTimeout(shareAim, 50);
        if (opponentAim && !pending && game.phase === 'aim' && game.turn !== seat) {
            draw(game, opponentAim.angle, opponentAim.power, 'ghost');
        } else {
            draw(game, angle, Number(power.value)/100, mine ? 'solid' : null);
        }
    }
    function canShoot() {
        return game.phase === 'aim' && (seating !== 'match' || (game.turn === seat && !pending));
    }
    function sync() {
        const match = seating === 'match';
        const takingTurn = match && game.phase !== 'finished';
        const myTurn = game.turn === seat;
        counter.parentElement.dataset.turn = takingTurn ? (myTurn ? 'mine' : 'opponent') : '';
        document.querySelector('#counter-label').textContent = takingTurn ? group(game.turn) : match ? 'Match' : 'Shots left';
        counter.textContent = takingTurn ? (myTurn ? 'Your turn' : cpuOpponent ? 'CPU’s turn' : 'Opponent’s turn')
            : match ? 'Rack over' : game.remaining;
        status.textContent = game.message;
        shoot.disabled = power.disabled = !canShoot();
        if (match) {
            seats.textContent = ('2 / 2 · vs ' + opponent + ' · You play ') + group(seat).toLowerCase();
        }
        for (const node of rack) {
            const sunk = game.balls.find(ball => ball.id === Number(node.dataset.id)).sunk;
            node.classList.toggle('sunk', sunk);
            node.setAttribute('aria-label', 'Ball ' + node.dataset.id + (sunk ? ', pocketed' : ', on table'));
        }
        result.hidden = (match && pending) || !['won','lost','finished'].includes(game.phase);
        if (!result.hidden) {
            result.querySelector('h2').textContent = match ? (game.winner === seat ? 'You won!' : cpuOpponent ? 'CPU wins' : 'Opponent wins') : game.phase === 'won' ? 'Table cleared!' : 'Rack over';
            restart.textContent = match ? (rematch ? 'Waiting for opponent…' : 'Request rematch') : 'Play again';
            restart.disabled = match && rematch;
            result.querySelector('p').textContent = game.message;
            showRackScore();
            if (!restart.disabled && !chat.node.contains(document.activeElement)) restart.focus({preventScroll:true});
        }
        paint();
    }
    function reset() {
        run = newRun('pocketpool.solo');
        game = pool.create();
        aimAtOne();
        power.value = 65;
        updatePower();
        sync();
    }
    function aimAtOne() {
        const [cue, one] = game.balls;
        angle = Math.atan2(one.y-cue.y,one.x-cue.x);
    }
    function playShotCue(cue, speed) {
        sound.play(cue, speed);
        if (!shareShot || (speed < 12 && cue !== 'pocket')) return;
        const elapsed = performance.now();
        if (elapsed - (lastRoomCue.get(cue) ?? -Infinity) < 110) return;
        lastRoomCue.set(cue, elapsed);
        guest.send('cabinet-cue', {cue, level: Math.min(4, Math.max(0, Math.round(speed / 110)))});
    }
    function animate(time) {
        remainder += Math.min((time-lastTime)/1000, 0.05);
        lastTime = time;
        const before = game.balls.filter(b => b.sunk).length;
        while (remainder >= pool.step && game.phase === 'rolling') {
            pool.tick(game, playShotCue);
            draw.track(game);
            remainder -= pool.step;
        }
        if (game.balls.filter(b => b.sunk).length > before) sync();
        if (game.phase === 'rolling') { paint(); animation = requestAnimationFrame(animate); }
        else sync();
    }
    function startAnimation() {
        cancelAnimationFrame(animation);
        lastTime = performance.now(); remainder = 0;
        animation = requestAnimationFrame(animate);
    }
    function takeShot() {
        if (!canShoot()) return;
        canvas.focus({preventScroll:true});
        const strength = Number(power.value)/100;
        if (seating === 'match') {
            pending = true;
            online.send('shoot', {angle, power:strength, revision});
            sync();
        } else if (pool.shoot(game,angle,strength)) {
            startRun();
            shareShot = true;
            playShotCue('cue', 75+365*strength); sync(); startAnimation();
        }
    }
    function aim(event) {
        if (!canShoot()) return;
        const rect = canvas.getBoundingClientRect(), cue = game.balls[0];
        const dx = (event.clientX-rect.left)*canvas.width/rect.width - cue.x;
        const dy = (event.clientY-rect.top)*canvas.height/rect.height - cue.y;
        if (Math.hypot(dx,dy) > 1) angle = Math.atan2(dy,dx);
        paint();
    }
    canvas.addEventListener('pointerdown', event => {canvas.focus(); aim(event);});
    canvas.addEventListener('pointermove', event => {if (event.buttons) aim(event);});
    function updatePower() {document.querySelector('output').value = power.value + '%';}
    power.addEventListener('input', () => {updatePower(); paint();});
    shoot.addEventListener('click', takeShot);
    restart.addEventListener('click', () => {
        if (seating === 'match') { rematch = true; online.send('rematch'); sync(); }
        else { reset(); canvas.focus(); }
    });
    function receive(type, payload) {
        if (type === 'aim') {
            if (seating === 'match' && !pending && game.turn !== seat && payload.revision === revision) {
                opponentAim = payload;
                paint();
            }
            return;
        }
        if (type === 'chat') return chat.receive({author: opponent, mine: payload.seat === seat, ...payload});
        if (type === 'chat-delay') return chat.receive({notice: 'Message not sent. Please wait a moment.'});
        opponentAim = lastAim = null;
        clearTimeout(aimTimer);
        aimTimer = null;
        stopCharging(true);
        if (type === 'table') {
            if (!practice) practice = {game, angle, power:power.value, run};
            cancelAnimationFrame(animation);
            const newRack = seating !== 'match' || rematch;
            if (!newRack) draw.replace(game, payload.game);
            seating = 'match';
            shareShot = false;
            ({game, seat, revision} = payload);
            cpuOpponent = !!payload.cpu;
            opponent = payload.opponent || (cpuOpponent ? 'CPU' : 'Player ' + (2-seat));
            pending = false;
            rematch = false;
            if (newRack) {
                run = newRun(cpuOpponent ? 'pocketpool.cpu' : 'pocketpool.duel');
                aimAtOne(); power.value = 100; updatePower();
            }
        } else if (type === 'shot') {
            startRun();
            pending = true;
            angle = payload.angle;
            shareShot = game.turn === seat || cpuOpponent;
            pool.shoot(game, angle, payload.power);
            playShotCue('cue', 75+365*payload.power); startAnimation();
        } else if (type === 'rematch-offer') {
            status.textContent = 'Opponent requested a rematch.';
            restart.textContent = 'Accept rematch';
            return;
        } else {
            seating = type;
            shareShot = false;
            if (practice) {
                cancelAnimationFrame(animation);
                game = practice.game; run = practice.run; angle = practice.angle; power.value = practice.power;
                updatePower(); practice = null;
                if (game.phase === 'rolling') startAnimation();
            }
            const labels = {
                joining:'Joining the public table…',
                waiting:payload?.opponentLeft ? '1 / 2 · Opponent left. Practicing until someone joins.' : '1 / 2 · Practice until a second player joins.',
                full:'Table full (2 / 2). You can play solo or try again.',
                offline:'Table offline. Solo play is available.',
                solo:'Private solo game'
            };
            seats.textContent = labels[type];
        }
        if (type === 'table') chat.setScope(cpuOpponent ? null : (payload.chatScope ?? 0));
        else if (seating !== 'match') chat.setScope(null);
        cpu.hidden = seating !== 'waiting';
        mode.textContent = ['match','waiting','joining'].includes(seating) ? 'Play solo' : 'Join table';
        sync();
    }
    mode.addEventListener('click', () => {
        if (['match','waiting','joining'].includes(seating)) {online.leave(); receive('solo');}
        else online.join({name: playerName});
        canvas.focus({preventScroll:true});
    });
    cpu.addEventListener('click', () => {online.send('add-cpu'); canvas.focus({preventScroll:true});});
    function chargeValue() {
        return Math.round(5 + 95 * Math.min(1, (performance.now()-chargeStart)/1250));
    }
    function refreshCharge() {
        power.value = chargeValue();
        updatePower(); paint();
        if (Number(power.value) < 100) chargeFrame = requestAnimationFrame(refreshCharge);
    }
    function stopCharging(cancelled) {
        if (chargeStart === null) return;
        power.value = cancelled ? previousPower : chargeValue();
        chargeStart = null;
        controls.classList.remove('charging');
        cancelAnimationFrame(chargeFrame);
        updatePower(); paint();
    }
    function adjust(direction, fine) {
        const turn = fine ? Math.PI/360 : Math.PI/90;
        switch (direction) {
        case 'left': angle -= turn; break;
        case 'right': angle += turn; break;
        case 'up': power.stepUp(5); break;
        case 'down': power.stepDown(5); break;
        }
        updatePower(); paint();
    }
    let heldButton, repeatTimer;
    function stopAdjusting() {
        clearTimeout(repeatTimer);
        heldButton = null;
    }
    function adjustWithPad(button) {
        if (!canShoot() || chargeStart !== null || document.hidden) {
            return stopAdjusting();
        }
        adjust(button === 'lb' ? 'left' : button === 'rb' ? 'right' : button, button === 'lb' || button === 'rb');
        repeatTimer = setTimeout(() => adjustWithPad(button), heldButton ? 55 : 250);
        heldButton = button;
    }
    guest.onGamepad((button, down) => {
        if (!down) {
            if (heldButton === button) stopAdjusting();
            return;
        }
        stopAdjusting();
        if (chargeStart !== null) return;
        if (button === 'a') {
            if (!result.hidden) restart.click();
            else takeShot();
        } else if (button === 'x' && !highscores.hidden) highscores.click();
        else if (button === 'y' && !cpu.hidden) cpu.click();
        else if (button === 'start') mode.click();
        else if (['left', 'right', 'up', 'down', 'lb', 'rb'].includes(button)) adjustWithPad(button);
    }, stopAdjusting);
    window.addEventListener('blur', stopAdjusting);
    window.addEventListener('blur', () => stopCharging(true));
    document.addEventListener('visibilitychange', () => {if (document.hidden) stopCharging(true);});
    document.addEventListener('pointerdown', () => stopCharging(true));
    document.addEventListener('keydown', event => {
        if (chat.node.contains(event.target)) return;
        if (!canShoot() || event.altKey || event.ctrlKey || event.metaKey) return;
        if ((event.code === 'Space' || event.key === 'Enter') && event.target.closest('button:not(#shoot)')) return;
        if (event.code === 'Space') {
            event.preventDefault();
            if (event.repeat || chargeStart !== null) return;
            previousPower = power.value;
            chargeStart = performance.now();
            controls.classList.add('charging');
            refreshCharge();
            return;
        }
        if (chargeStart !== null) return;
        if (event.key === 'Enter' && event.target !== shoot) {
            event.preventDefault();
            if (!event.repeat) takeShot();
            return;
        }
        const key = event.key.toLowerCase();
        if (event.target === power && key.startsWith('arrow')) return;
        const direction = {arrowleft:'left', a:'left', arrowright:'right', d:'right',
            arrowup:'up', w:'up', arrowdown:'down', s:'down'}[key];
        if (!direction) return;
        event.preventDefault();
        adjust(direction, event.shiftKey);
    });
    document.addEventListener('keyup', event => {
        if (event.code !== 'Space' || chargeStart === null) return;
        event.preventDefault();
        stopCharging(false);
        takeShot();
    });
    reset();
    document.querySelectorAll('#table-art, #ball-art').forEach(image => image.addEventListener('load', paint));
    guest.connect({standaloneAvatar:false}).then(context => {
        playerName = context.name;
        online.join({name: playerName});
        highscores.hidden = !context.globalScores;
        if (game.phase === 'rolling' || (seating === 'match' && pending)) startRun();
        sound.setMuted(!!context.muted);
        guest.send('loaded');
    }).catch(() => guest.send('error'));
})();
