(function () {
    'use strict';
    const colors = ['#ed3457', '#23c49f', '#ffba55', '#b395ff'];
    const canvas = document.getElementById('board');
    const ctx = canvas.getContext('2d');
    const looper = document.getElementById('looper').getContext('2d');
    const reduced = matchMedia('(prefers-reduced-motion: reduce)');
    const board = new Image(), sprites = new Image();
    board.src = 'board.png';
    sprites.src = 'sprites.png';
    const ready = Promise.all([board.decode(), sprites.decode()]);
    ctx.imageSmoothingEnabled = false;
    const center = 91;
    const pixel = value => center + Math.round(value / Darts.unitsPerPixel);
    const tips = [[4, 28], [27, 28], [13, 28], [28, 21]];
    let sprite, config;

    function rect(x, y, w, h, fill) {
        ctx.fillStyle = fill;
        ctx.fillRect(x, y, w, h);
    }

    function flight(x, y, color, index) {
        const [tipX, tipY] = tips[index];
        ctx.drawImage(sprites, index * 32, color * 32, 32, 32, x - tipX, y - tipY, 32, 32);
    }

    function sparkle(x, y) {
        ctx.drawImage(sprites, 131, 84, 9, 9, x - 4, y - 4, 9, 9);
    }

    const labels = new InfoManager({currentTime: 0, app: {settings: {
        getReducedMotion: () => reduced.matches,
        isCombatInfoVisible: type => visibility?.[type] !== false
    }}});
    let visibility, impact;

    function announce(game, options) {
        visibility = options;
        labels.clear();
        const {x, y} = game.lastThrow;
        impact = DartsFeedback.impact(game);
        const anchorX = Math.max(34, Math.min(150, pixel(x)));
        const anchorY = Math.max(45, Math.min(152, pixel(y)));
        DartsFeedback.show(labels, impact, anchorX, anchorY);
        return impact;
    }

    function drawInfo(info) {
        if (info.opacity <= 0) return;
        const praise = info.type === 'comboPraise';
        const size = praise ? 11 : impact.tier === 3 ? 22 : 17;
        const scale = info.textScale;
        ctx.save();
        ctx.font = size + 'px AdvoCut, monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        const width = Math.min(ctx.measureText(info.value).width * scale, 161);
        const left = width / 2 + 7;
        const x = Math.max(left, Math.min(184 - left, info.x + 4));
        const y = info.y + (praise ? 9 + 3 * impact.tier : 0);
        ctx.translate(Math.round(x), Math.round(y));
        ctx.rotate(info.rotation);
        ctx.scale(scale, scale);
        ctx.globalAlpha = info.opacity;
        ctx.lineJoin = 'round';
        ctx.lineWidth = praise ? 3 : 3.5;
        ctx.strokeStyle = '#120e20';
        ctx.strokeText(info.value, 0, 1, 161 / scale);
        ctx.strokeText(info.value, 0, 0, 161 / scale);
        ctx.fillStyle = info.fillColor;
        ctx.fillText(info.value, 0, 0, 161 / scale);
        ctx.restore();
    }

    function burst(x, y, elapsed) {
        if (reduced.matches || !impact.tier) return;
        const tier = impact.tier;
        const t = elapsed / impact.duration;
        const count = [0, 6, 16, 28][tier];
        if (t < .58) {
            for (let i = 0; i < count; i++) {
                const angle = i * Math.PI * 2 / count;
                const distance = 6 + (1 - (1 - t) ** 3) * (9 + 13 * tier + (i % 3) * 4);
                const dx = Math.round(x + Math.cos(angle) * distance);
                const dy = Math.round(y + Math.sin(angle) * distance);
                if (tier > 1 && i % 3 === 0 && t < .4) sparkle(dx, dy);
                else rect(dx, dy, 2, 2, i % 2 ? '#fff2bf' : impact.color);
            }
        }
        if (tier < 2) return;
        for (let i = 0; i < count; i++) {
            const angle = i * Math.PI * 2 / count + t * 2;
            const dx = center + Math.round(Math.cos(angle) * 83), dy = center + Math.round(Math.sin(angle) * 83);
            if (i % 4 === 0) sparkle(dx, dy);
            else rect(dx, dy, 2, 2, colors[i % 4]);
            if (tier === 3) {
                const fall = Math.round(210 * t - i * 13 % 50);
                rect(12 + (i * 97) % 153 + Math.round(Math.sin(t * 15 + i) * 4), fall, 2, 4, colors[i % 4]);
            }
        }
    }

    // The track and the dotted sight share the board's native pixel grid.
    function track(vertical, target, position, active) {
        const rail = 190;
        const start = center - Darts.halfTrack;
        const length = 2 * Darts.halfTrack + 1;
        const strip = (at, offset, width, height, color) => {
            if (vertical) rect(rail + offset, at, height, width, color);
            else rect(at, rail + offset, width, height, color);
        };
        strip(start - 4, -6, length + 8, 13, '#100d20');
        strip(start - 3, -5, length + 6, 11, active ? '#ffc464' : '#755167');
        strip(start - 3, 4, length + 6, 2, active ? '#a25439' : '#46354e');
        strip(start - 1, -4, length + 2, 9, '#211932');
        strip(start, -3, length, 6, active ? '#58374c' : '#392840');
        for (let i = 0; i < length; i += 6) strip(start + i, -3, 1, i % 24 ? 2 : 5, '#211932');
        const goal = pixel(target);
        strip(goal - 7, -3, 15, 7, active ? '#35cb94' : '#29796c');
        strip(goal - 7, -3, 15, 1, active ? '#a2ffcf' : '#54b496');
        strip(goal - 2, -3, 5, 7, active ? '#ffcf57' : '#ae7951');
        strip(goal, -3, 1, 7, active ? '#fff9c3' : '#efbb76');
        if (position === null) return;
        const at = pixel(position);
        if (!active) {
            ctx.drawImage(sprites, 131, 67, 9, 11, at - 4, rail - 5, 9, 11);
        } else if (vertical) {
            ctx.drawImage(sprites, 131, 47, 16, 11, rail - 9, at - 5, 16, 11);
        } else {
            ctx.drawImage(sprites, 131, 26, 11, 16, at - 5, rail - 9, 11, 16);
        }
    }

    function guideLine(at, horizontal, locked) {
        for (let i = center - Darts.halfTrack; i <= 181; i += 5) {
            const x = horizontal ? i : at, y = horizontal ? at : i;
            rect(x - 1, y - 1, horizontal ? 5 : 3, horizontal ? 3 : 5, '#110e2099');
            rect(x, y, horizontal ? 3 : 1, horizontal ? 1 : 3, locked ? '#57ffce' : '#ffef97');
        }
    }

    function sight(aim, guide) {
        const locked = aim.y !== null;
        track(false, guide.x, aim.x, !locked);
        track(true, guide.y, aim.y, locked);
        const x = pixel(aim.x);
        guideLine(x, false, locked);
        if (locked) {
            const y = pixel(aim.y);
            guideLine(y, true, false);
            ctx.drawImage(sprites, 131, 3, 17, 17, x - 8, y - 8, 17, 17);
        }
    }

    function setAvatar(avatar) {
        if (!avatar || sprite?.getAttribute('src') === avatar.src) return;
        sprite = new Image();
        sprite.onload = () => drawAvatar(false, Infinity);
        sprite.src = avatar.src;
        config = avatar.config;
    }

    function drawAvatar(locked, age) {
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
        if (locked && !reduced.matches) looper.rotate(-.13);
        looper.drawImage(sprite, frame * width, pose.row * height, width, height,
            -width * factor / 2, -height * factor, width * factor, height * factor);
        looper.restore();
    }

    function draw({call, aim, guide, game, age}) {
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        const face = game.phase === 'solo' ? Darts.calls.indexOf(call) + 1 : 0;
        ctx.drawImage(board, 181 * face, 0, 181, 181, 1, 1, 181, 181);
        const flying = !reduced.matches && age >= 0 && age < 260;
        const marks = flying && !game.marks.length && game.lastThrow ? [game.lastThrow] : game.marks;
        marks.forEach((mark, i) => {
            const color = game.phase === 'solo' ? i : mark.seat;
            const x = pixel(mark.x), y = pixel(mark.y);
            if (flying && i === marks.length - 1) {
                const t = age / 260;
                flight(Math.round(center + (x - center) * t), Math.round(y * t + 192 * (1 - t) - Math.sin(Math.PI * t) * 20), color, i);
            } else if (mark.name !== 'Miss') flight(x, y, color, i);
        });
        if (aim) sight(aim, guide);
        const elapsed = age - 260;
        if (impact && game.lastThrow && elapsed >= 0 && elapsed < impact.duration + 70) {
            if (elapsed < impact.duration) burst(pixel(game.lastThrow.x), pixel(game.lastThrow.y), elapsed);
            labels.update(elapsed);
            labels.forEachInfo(drawInfo);
        }
        drawAvatar(aim && aim.y !== null, age);
    }

    window.DartsBoard = {draw, setAvatar, colors, ready, announce};
})();
