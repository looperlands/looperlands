(function () {
    'use strict';
    const colors = ['#ff6187', '#60edda', '#ffda60', '#b698ff'];
    const gold = '#ffda75';
    const tau = Math.PI * 2;
    const slice = tau / 20;
    const {rings, sectors} = Darts;
    const canvas = document.getElementById('board');
    const ctx = canvas.getContext('2d');
    const looper = document.getElementById('looper').getContext('2d');
    const plate = document.createElement('canvas');
    plate.width = plate.height = canvas.width;
    const radius = 135;
    const scale = canvas.width / (radius * 2);
    const reduced = matchMedia('(prefers-reduced-motion: reduce)');
    let sprite, config, lastCall = -1;

    function circle(c, size, fill, stroke, width = 1) {
        c.beginPath();
        c.arc(0, 0, size, 0, tau);
        if (fill) {
            c.fillStyle = fill;
            c.fill();
        }
        if (stroke) {
            c.lineWidth = width;
            c.strokeStyle = stroke;
            c.stroke();
        }
    }

    function sector(c, inner, outer, color) {
        const left = -Math.PI / 2 - slice / 2;
        c.beginPath();
        c.arc(0, 0, outer, left, left + slice);
        c.arc(0, 0, inner, left + slice, left, true);
        c.closePath();
        c.fillStyle = color;
        c.fill();
        c.strokeStyle = '#997356';
        c.lineWidth = 0.48;
        c.stroke();
    }

    function face(call) {
        const c = plate.getContext('2d');
        c.setTransform(scale, 0, 0, scale, canvas.width / 2, canvas.width / 2);
        circle(c, 129, '#150f20', '#100b15', 2);
        const brass = c.createLinearGradient(-70, -120, 84, 110);
        for (const [stop, color] of [[0, '#a25c3a'], [.18, '#ffde8c'], [.5, '#904333'], [.8, '#f4be70'], [1, '#653333']]) {
            brass.addColorStop(stop, color);
        }
        circle(c, 125, '#462536', brass, 4);
        circle(c, 120, '#201929', '#ffc47b', .75);
        circle(c, 102, '#100d1a', '#744448', .7);
        c.textAlign = 'center';
        c.textBaseline = 'middle';
        c.font = '12px GraphicPixel, monospace';
        sectors.forEach((n, i) => {
            const active = n === call;
            c.save();
            c.rotate(i * slice);
            const single = i % 2 ? '#f1dcb3' : '#282332';
            const band = i % 2 ? '#239887' : '#d7445b';
            sector(c, rings.bull, rings.triple, single);
            sector(c, rings.triple, rings.tripleEnd, band);
            sector(c, rings.tripleEnd, rings.double, single);
            sector(c, rings.double, rings.edge, band);
            if (active) {
                sector(c, rings.bull, rings.edge, '#ffcd472a');
                c.lineWidth = 1.1;
                c.strokeStyle = gold;
                c.stroke();
            }
            c.fillStyle = active ? '#ffe774' : i % 2 ? '#4ce3b4' : '#ff6f88';
            c.shadowColor = c.fillStyle;
            c.shadowBlur = active ? 22 : 8;
            c.fillRect(-3.5, -123.5, 7, 1.8);
            c.translate(0, -111);
            if (active) circle(c, 9.2, gold);
            c.shadowBlur = 0;
            c.rotate(-i * slice);
            c.fillStyle = active ? '#231325' : '#fff0d3';
            c.fillText(n, 0, 0.6);
            c.restore();
        });
        // Fixed flecks give the scoring surface a woven texture without redrawing it each frame.
        let seed = 17;
        const random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
        for (let i = 0; i < 14500; i++) {
            const x = random() * 200 - 100, y = random() * 200 - 100;
            if (x * x + y * y > 10000) continue;
            c.fillStyle = i % 2 ? '#fffacf18' : '#130e2326';
            c.fillRect(x, y, .4, .9);
        }
        circle(c, rings.bull, '#209983', call === 25 ? gold : '#c39469', call === 25 ? 1.3 : .5);
        circle(c, rings.inner, '#ed495e', '#ffbb91', .6);
        lastCall = call;
    }

    function dart(x, y, color, index, zoom = 1) {
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate([.68, -.72, .18, -1.1][index]);
        ctx.scale(zoom, zoom);
        ctx.shadowColor = '#100d21a8';
        ctx.shadowOffsetX = 4;
        ctx.shadowOffsetY = 5;
        ctx.fillStyle = '#17121e';
        ctx.fillRect(-1.5, -29, 3, 30);
        ctx.fillRect(-2.5, -18, 5, 13);
        ctx.shadowOffsetX = ctx.shadowOffsetY = 0;
        ctx.fillStyle = '#fff7db';
        ctx.fillRect(-.55, -28, 1, 28);
        ctx.fillStyle = '#db8d44';
        ctx.fillRect(-1.7, -17, 3.4, 11);
        ctx.fillStyle = '#ffdc8c';
        for (let i = 7; i < 17; i += 2.5) ctx.fillRect(-1.6, -i, 2.7, 1.1);
        ctx.beginPath();
        ctx.moveTo(0, -21);
        for (const [a, b] of [[-5, -27], [-5, -35], [-1, -32], [0, -36], [2, -33], [5, -35], [5, -27]]) ctx.lineTo(a, b);
        ctx.closePath();
        ctx.lineWidth = 1.2;
        ctx.strokeStyle = '#211321';
        ctx.stroke();
        ctx.fillStyle = color;
        ctx.fill();
        ctx.fillStyle = '#ffffffa0';
        ctx.fillRect(-3.8, -32, 1.5, 5);
        ctx.fillRect(-.5, -33, 1, 10);
        ctx.restore();
    }

    function sight(aim, release) {
        ctx.save();
        ctx.translate(aim.x + (release?.dx || 0), aim.y);
        const color = release && Math.abs(release.error) < .24 ? '#72ffcb' : '#fff8d4';
        circle(ctx, 8, null, '#100b1d', 2.5);
        circle(ctx, 8, null, gold, 1.25);
        if (release) {
            const ring = 8 - release.error * (release.error < 0 ? 25 : 7);
            circle(ctx, ring, null, '#161323', 2.2);
            circle(ctx, ring, null, color, 1.3);
        }
        for (let i = 0; i < 4; i++) {
            ctx.fillStyle = '#171221';
            ctx.fillRect(-1.7, -12.5, 3.4, 8);
            ctx.fillStyle = color;
            ctx.fillRect(-.75, -12, 1.5, 7);
            ctx.rotate(Math.PI / 2);
        }
        circle(ctx, 1.35, '#fff', '#160e25', .8);
        ctx.restore();
    }

    function spark(mark, age) {
        const t = age / 440;
        ctx.globalAlpha = 1 - t;
        ctx.save();
        ctx.translate(mark.x, mark.y);
        for (let i = 0; i < 12; i++) {
            ctx.rotate(tau / 12);
            ctx.fillStyle = i % 2 ? '#fff7dc' : gold;
            ctx.fillRect(-.8, 4 + t * (i % 3 ? 19 : 32), 1.6, 4 - 2 * t);
        }
        ctx.restore();
        ctx.globalAlpha = 1;
    }

    function victoryLights(age) {
        ctx.save();
        ctx.rotate(age / 600);
        for (let i = 0; i < 40; i++) {
            ctx.rotate(tau / 40);
            ctx.fillStyle = i % 2 ? '#fff1bf' : colors[i % 4];
            ctx.shadowColor = ctx.fillStyle;
            ctx.shadowBlur = 12;
            ctx.fillRect(-4, -128, 8, 3);
        }
        ctx.restore();
    }

    function setAvatar(avatar) {
        if (!avatar || sprite?.getAttribute('src') === avatar.src) return;
        sprite = new Image();
        sprite.onload = () => drawAvatar(false, Infinity);
        sprite.src = avatar.src;
        config = avatar.config;
    }

    function drawAvatar(charging, age) {
        if (!sprite?.naturalWidth) return;
        const {width, height, animations} = config;
        const idle = animations.idle_up || animations.idle_down || Object.values(animations)[0];
        const playing = !reduced.matches && age >= 0 && age < 550;
        const pose = playing && animations.atk_up || idle;
        if (!pose) return;
        const frame = playing ? Math.floor(age / 550 * pose.length) : 0;
        const factor = 64 / Math.max(width, height);
        looper.clearRect(0, 0, 64, 64);
        looper.save();
        looper.imageSmoothingEnabled = false;
        looper.translate(32 + (playing ? Math.round(Math.sin(age / 175) * 9) : 0), 64);
        if (charging && !reduced.matches) looper.rotate(-.13);
        looper.drawImage(sprite, frame * width, pose.row * height, width, height,
            -width * factor / 2, -height * factor, width * factor, height * factor);
        looper.restore();
    }

    function draw({call, aim, release, game, age, celebrating}) {
        if (lastCall !== call) face(call);
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(plate, 0, 0);
        ctx.save();
        ctx.translate(canvas.width / 2, canvas.width / 2);
        ctx.scale(scale, scale);
        if (celebrating && age >= 260 && age < 1600 && !reduced.matches) victoryLights(age);
        const flying = !reduced.matches && age >= 0 && age < 260;
        game.marks.forEach((mark, i) => {
            const color = colors[game.phase === 'solo' ? i : mark.seat];
            if (mark.name === 'Miss' && (!flying || i !== game.marks.length - 1)) return;
            if (i !== game.marks.length - 1) return dart(mark.x, mark.y, color, i);
            if (flying) {
                const t = age / 260;
                dart(mark.x * t, mark.y * t + 144 * (1 - t) - Math.sin(Math.PI * t) * 30, color, i, 2 - t);
            } else {
                dart(mark.x, mark.y, color, i);
                if (!reduced.matches && age >= 260 && age < 700) spark(mark, age - 260);
            }
        });
        if (aim && !flying) sight(aim, release);
        ctx.restore();
        drawAvatar(!!release, age);
    }

    function position(event) {
        const rect = canvas.getBoundingClientRect();
        return {x: (event.clientX - rect.left) * radius * 2 / rect.width - radius,
            y: (event.clientY - rect.top) * radius * 2 / rect.height - radius};
    }

    document.fonts.ready.then(() => { lastCall = -1; });
    window.DartsBoard = {draw, position, setAvatar, colors};
})();
