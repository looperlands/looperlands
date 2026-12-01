(() => {
    'use strict';
    const pool = window.PocketPool, guest = window.LooperArcadeGuest;
    const canvas = document.querySelector('canvas'), draw = window.createPoolPainter(canvas, pool);
    const power = document.querySelector('#power'), shoot = document.querySelector('#shoot');
    const result = document.querySelector('#result'), restart = document.querySelector('#restart');
    const status = document.querySelector('#status'), counter = document.querySelector('#shots');
    const rack = [...document.querySelectorAll('.rack [data-id]')];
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
        draw(game, angle, Number(power.value)/100);
    }
    function sync() {
        counter.textContent = game.remaining;
        status.textContent = game.message;
        shoot.disabled = power.disabled = game.phase !== 'aim';
        for (const node of rack) {
            const sunk = game.balls.find(ball => ball.id === Number(node.dataset.id)).sunk;
            node.classList.toggle('sunk', sunk);
            node.setAttribute('aria-label', 'Ball ' + node.dataset.id + (sunk ? ', pocketed' : ', on table'));
        }
        result.hidden = game.phase !== 'won' && game.phase !== 'lost';
        if (!result.hidden) {
            result.querySelector('h2').textContent = game.phase === 'won' ? 'Table cleared!' : 'Rack over';
            result.querySelector('p').textContent = game.message;
            restart.focus({preventScroll:true});
        }
        paint();
    }
    function reset() {
        game = pool.create();
        const [cue, one] = game.balls;
        angle = Math.atan2(one.y-cue.y,one.x-cue.x);
        power.value = 65;
        document.querySelector('output').value = '65%';
        sync();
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
        if (game.phase === 'rolling') { paint(); requestAnimationFrame(animate); }
        else sync();
    }
    function takeShot() {
        if (!pool.shoot(game,angle,Number(power.value)/100)) return;
        canvas.focus({preventScroll:true});
        clickSound(640,.045); sync();
        lastTime = performance.now(); remainder = 0;
        requestAnimationFrame(animate);
    }
    function aim(event) {
        if (game.phase !== 'aim') return;
        const rect = canvas.getBoundingClientRect(), cue = game.balls[0];
        const dx = (event.clientX-rect.left)*canvas.width/rect.width - cue.x;
        const dy = (event.clientY-rect.top)*canvas.height/rect.height - cue.y;
        if (Math.hypot(dx,dy) > 1) angle = Math.atan2(dy,dx);
        paint();
    }
    canvas.addEventListener('pointerdown', event => {canvas.focus(); aim(event);});
    canvas.addEventListener('pointermove', event => {if (event.buttons) aim(event);});
    power.addEventListener('input', () => {document.querySelector('output').value = power.value + '%'; paint();});
    shoot.addEventListener('click', takeShot);
    restart.addEventListener('click', () => {reset(); canvas.focus();});
    document.addEventListener('keydown', event => {
        if (game.phase !== 'aim' || event.altKey || event.ctrlKey || event.metaKey) return;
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
    guest.connect({standaloneAvatar:false}).then(context => {
        muted = !!context.muted;
        guest.send('loaded');
    }).catch(() => guest.send('error'));
})();
