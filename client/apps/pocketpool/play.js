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
        node.style.backgroundPositionX = -id * 24 + 'px';
        if (id === 8) node.className = 'eight';
        document.querySelector('.rack').append(node);
        return node;
    });
    let seating = 'solo', seat = 0, revision = 0, pending = false, animation, practice, rematch = false;
    const online = window.poolConnection(receive);
    let game, angle, lastTime, remainder, sound, muted = false;

    function clickSound(frequency, duration) {
        if (muted || !window.AudioContext) return;
        try {
            sound ??= new AudioContext();
            if (sound.state === 'suspended') sound.resume().catch(() => {});
            const tone = sound.createOscillator(), gain = sound.createGain(), now = sound.currentTime;
            tone.type = 'triangle';
            tone.frequency.setValueAtTime(frequency, now);
            tone.frequency.exponentialRampToValueAtTime(frequency/3, now + duration);
            gain.gain.setValueAtTime(.09, now);
            gain.gain.exponentialRampToValueAtTime(.001, now + duration);
            tone.connect(gain); gain.connect(sound.destination);
            tone.start(); tone.stop(now+duration);
        } catch { /* Audio may be unavailable in the embedded browser. */ }
    }
    function paint() {
        draw(game, angle, Number(power.value)/100, canShoot());
    }
    function canShoot() {
        return game.phase === 'aim' && (seating !== 'match' || (game.turn === seat && !pending));
    }
    function sync() {
        const match = seating === 'match';
        document.querySelector('#counter-label').textContent = match ? 'At the cue' : 'Shots left';
        counter.textContent = match ? group(game.turn) : game.remaining;
        status.textContent = game.message;
        shoot.disabled = power.disabled = !canShoot();
        if (match) {
            seats.textContent = '2 / 2 · You play ' + group(seat).toLowerCase() +
                (game.phase === 'finished' ? '' : game.turn === seat ? ' · Your turn' : ' · Opponent’s turn');
        }
        for (const node of rack) {
            const sunk = game.balls.find(ball => ball.id === Number(node.dataset.id)).sunk;
            node.classList.toggle('sunk', sunk);
            node.setAttribute('aria-label', 'Ball ' + node.dataset.id + (sunk ? ', pocketed' : ', on table'));
        }
        result.hidden = (match && pending) || !['won','lost','finished'].includes(game.phase);
        if (!result.hidden) {
            result.querySelector('h2').textContent = match ? (game.winner === seat ? 'You won!' : 'Opponent wins') : game.phase === 'won' ? 'Table cleared!' : 'Rack over';
            restart.textContent = match ? (rematch ? 'Waiting for opponent…' : 'Request rematch') : 'Play again';
            restart.disabled = match && rematch;
            result.querySelector('p').textContent = game.message;
            if (!restart.disabled) restart.focus({preventScroll:true});
        }
        paint();
    }
    function reset() {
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
    function animate(time) {
        remainder += Math.min((time-lastTime)/1000, 0.05);
        lastTime = time;
        const before = game.balls.filter(b => b.sunk).length;
        while (remainder >= pool.step && game.phase === 'rolling') {
            pool.tick(game);
            remainder -= pool.step;
        }
        if (game.balls.filter(b => b.sunk).length > before) { clickSound(210, .12); sync(); }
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
            clickSound(640,.045); sync(); startAnimation();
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
        if (type === 'table') {
            if (!practice) practice = {game, angle, power:power.value};
            cancelAnimationFrame(animation);
            const newRack = seating !== 'match' || rematch;
            seating = 'match';
            ({game, seat, revision} = payload);
            pending = false;
            rematch = false;
            if (newRack) { aimAtOne(); power.value = 100; updatePower(); }
        } else if (type === 'shot') {
            pending = true;
            angle = payload.angle;
            pool.shoot(game, angle, payload.power);
            clickSound(640,.045); startAnimation();
        } else if (type === 'rematch-offer') {
            status.textContent = 'Opponent requested a rematch.';
            restart.textContent = 'Accept rematch';
            return;
        } else {
            seating = type;
            if (practice) {
                cancelAnimationFrame(animation);
                game = practice.game; angle = practice.angle; power.value = practice.power;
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
        mode.textContent = ['match','waiting','joining'].includes(seating) ? 'Play solo' : 'Join table';
        sync();
    }
    mode.addEventListener('click', () => {
        if (['match','waiting','joining'].includes(seating)) {online.leave(); receive('solo');}
        else online.join();
    });
    document.addEventListener('keydown', event => {
        if (!canShoot() || event.target.closest('button:not(#shoot)') || event.altKey || event.ctrlKey || event.metaKey) return;
        if (event.code === 'Space' && event.target !== shoot) {
            event.preventDefault();
            if (!event.repeat) takeShot();
        } else if (event.key.startsWith('Arrow') && event.target !== power) {
            event.preventDefault();
            const turn = event.shiftKey ? Math.PI/360 : Math.PI/90;
            if (event.key === 'ArrowLeft') angle -= turn;
            if (event.key === 'ArrowRight') angle += turn;
            if (event.key === 'ArrowUp') power.stepUp(5);
            if (event.key === 'ArrowDown') power.stepDown(5);
            power.dispatchEvent(new Event('input'));
        }
    });
    reset();
    document.querySelectorAll('#table-art, #ball-art').forEach(image => image.addEventListener('load', paint));
    online.join();
    guest.connect({standaloneAvatar:false}).then(context => {
        muted = !!context.muted;
        guest.send('loaded');
    }).catch(() => guest.send('error'));
})();
