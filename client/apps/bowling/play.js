(async function () {
    'use strict';
    const rules = window.NexusBowling, guest = window.LooperArcadeGuest;
    const id = name => document.getElementById(name);
    const canvas = document.querySelector('canvas'), ctx = canvas.getContext('2d');
    const art = new Image(), pieces = new Image();
    art.src = 'approach.png'; pieces.src = 'pieces.png';
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
    const resultSign = document.querySelector('.throw-result');
    let room, phase = 'menu', shot, chargeAt, latest = '';
    const table = () => room?.game;
    const mine = () => table() && !table().done && room.seat === table().turn;
    const send = (action, values) => guest.send('bowling-command', {action, revision:room?.revision || 0, ...values});
    const position = () => Number(id('position').value);
    const angle = () => Number(id('angle').value);
    // The sight oscillates while charging. Sample it once on release.
    const sightAt = now => Math.round(Math.max(-100,Math.min(100,
        angle() + (phase === 'charge' ? 19*Math.sin((now-chargeAt)/230) : 0))));
    const powerAt = now => Math.round(100 * (1 - Math.abs(((now-chargeAt)/650 % 2) - 1)));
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
        id('position').disabled = id('angle').disabled = !active || phase !== 'aim';
        id('roll').disabled = !active;
        id('roll').textContent = phase === 'charge' ? 'Release ball' : phase === 'roll' || phase === 'pending' ? 'Rolling' : 'Set power';
        id('hint').textContent = phase === 'charge' ? 'Watch the sight and power. Press again to release.' :
            phase === 'roll' || phase === 'pending' ? 'Aim locked. Watch the pins.' :
            active ? 'Choose your line, then time the release.' : 'Watch the lane until your turn.';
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
    guest.onBowling(event => {
        if (event.type === 'roll') {
            const result = rules.simulate(event.mask, event.release, true);
            const lastCount = rules.count(event.mask) - rules.count(result.remaining);
            latest = lastCount === 10 ? 'Strike!' : result.remaining === 0 ? 'Spare!' :
                lastCount ? lastCount + (lastCount === 1 ? ' pin' : ' pins') : 'Miss';
            shot = {result, start:performance.now(), lastCount};
            phase = 'roll'; display('Ball in play');
        } else if (event.type === 'table') {
            room = event; shot = null;
            const game = table();
            phase = game ? 'aim' : 'waiting';
            if (!game) return display('Waiting for an opponent at lane one…');
            if (game.done) return display(finish(game));
            const turn = mine() ? 'Your throw' : room.names[game.turn] + ' to bowl';
            display(latest ? latest + ' · ' + turn : turn);
        } else if (event.type === 'busy' || event.type === 'closed') {
            room = shot = null; latest = ''; phase = 'menu';
            display(event.type === 'busy' ? 'Lane occupied · try again shortly' :
                event.reason === 'opponent-left' ? 'Your opponent left the lane' : 'Choose your game');
        }
    });
    id('solo').onclick = () => send('solo');
    id('versus').onclick = () => send('versus');
    id('leave').onclick = () => send('leave');
    function deliver() {
        if (!mine()) return;
        if (phase === 'aim') {
            phase = 'charge'; chargeAt = performance.now(); display('Time your release');
        } else if (phase === 'charge') {
            const now = performance.now(), power = powerAt(now), direction = sightAt(now);
            phase = 'pending'; id('power').value = power;
            display('Releasing…'); send('roll',{position:position(),angle:direction,power});
        }
    }
    id('roll').onclick = deliver;
    window.addEventListener('keydown', e => {
        if (e.code !== 'Space' || !mine() || e.target.tagName === 'BUTTON') return;
        e.preventDefault();
        if (!e.repeat) deliver();
    });
    const screenX = x => Math.round(73 + x*.70);
    const screenY = y => Math.round(75 + y*.77);
    function sprite(row, pose, x, y, mirror = false) {
        ctx.save(); ctx.translate(x,y); if (mirror) ctx.scale(-1,1);
        ctx.drawImage(pieces,pose*24,row*24,24,24,-9,-9,18,18); ctx.restore();
    }
    function draw(now) {
        ctx.imageSmoothingEnabled = false; ctx.drawImage(art,0,0);
        // Preserve the lounge's pinsetter, wood and gutters. The live rack replaces its painted pins.
        ctx.fillStyle = '#423340'; ctx.fillRect(49,62,49,28);
        ctx.fillStyle = '#74504c'; ctx.fillRect(49,80,49,10);
        ctx.fillStyle = '#ae7851'; ctx.fillRect(49,88,49,4);
        const index = shot ? Math.min(shot.result.frames.length-1, Math.floor((now-shot.start)/rules.stepMs)) : 0;
        const frame = shot?.result.frames[Math.max(0,index)];
        const impactAge = shot?.result.impactMs == null ? Infinity : now - shot.start - shot.result.impactMs;
        const celebration = shot?.lastCount > 0 && impactAge >= 230 && impactAge < 1040;
        if (resultSign.hidden === celebration) {
            resultSign.textContent = celebration ? latest : '';
            resultSign.hidden = !celebration;
        }
        const mask = table()?.mask ?? rules.fullRack;
        const rack = frame?.pins ?? rules.pins.map((p,i) => mask & (1<<i) ? p : null);
        ctx.save();ctx.beginPath();ctx.rect(36,54,76,189);ctx.clip();
        for (let i = rack.length-1; i >= 0; i--) {
            const p = rack[i]; if (!p || p.fall > 42) continue;
            const pose = Math.min(4,Math.floor((p.fall || 0)/3));
            const x = screenX(p.x), y = screenY(p.y);
            ctx.fillStyle = '#66484a';ctx.fillRect(x-3,y-1,7,2);
            sprite(0,pose,x,y-6+(pose ? 2 : 0),p.dir < 0);
        }
        const ball = frame?.ball ?? {x:position()*.25,y:198};
        if (!frame && mine() && phase !== 'roll') {
            ctx.fillStyle = '#fff5c9';
            for (let dy = 8; dy <= 48; dy += 8) ctx.fillRect(screenX(ball.x+dy*sightAt(now)*.0017),screenY(ball.y-dy),2,2);
        }
        if (frame || mine()) sprite(1,frame ? Math.floor(index/3)%4 : 0,screenX(ball.x),screenY(ball.y));
        if (!reducedMotion.matches && impactAge >= 0 && impactAge < 240) {
            const contact = shot.result.frames[Math.floor(shot.result.impactMs / rules.stepMs)].ball;
            const travel = Math.floor(impactAge / 18);
            const count = Math.min(7, 2 + shot.lastCount);
            for (let i = 0; i < count; i++) {
                const angle = i * 2.4;
                ctx.fillStyle = i % 2 ? '#f5bc67' : '#fff3bc';
                ctx.fillRect(Math.round(screenX(contact.x) + Math.cos(angle) * (4 + travel)),
                    Math.round(screenY(contact.y) + Math.sin(angle) * travel * .70), 2, 2);
            }
        }
        ctx.restore();
        if (phase === 'charge') id('power').value = powerAt(now);
        else if (phase === 'aim') id('power').value = 0;
        requestAnimationFrame(draw);
    }
    try {
        await Promise.all([guest.connect({standaloneAvatar:false}),art.decode(),pieces.decode()]);
        if (window.parent === window) {
            id('modes').hidden = true; id('status').textContent = 'Visit lane one in the Nexus Arcade';
        }
        requestAnimationFrame(draw); guest.send('loaded');
    } catch { guest.send('error'); }
})();
