define(['pinball-tables'], function ({BOARD_WIDTH, BOARD_HEIGHT}) {
    const W = BOARD_WIDTH;
    const H = BOARD_HEIGHT;
    const TAU = Math.PI * 2;
    const BUMPER_CAP_SIZE = 13;
    const BUMPER_CAPS = {orbit: 0, forge: 1, undertow: 2};
    const bursts = {
        bumper: [18, 5], sling: [12, 3], target: [12, 2], lane: [10, 1], 'flip-hit': [6, 0],
        mode: [34, 3], nudge: [6, 6], tilt: [20, 7], save: [20, 3],
        launch: [12, 1], drain: [9, 3]
    };

    function shape(ctx, vertices, fill) {
        ctx.beginPath();
        ctx.moveTo(...vertices[0]);
        for (const point of vertices.slice(1)) ctx.lineTo(...point);
        ctx.closePath();
        ctx.fillStyle = fill;
        ctx.fill();
    }

    function line(ctx, x, y, x2, y2, width, color) {
        ctx.strokeStyle = color;
        ctx.lineWidth = width;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x2, y2);
        ctx.stroke();
    }

    function disc(ctx, x, y, r, color) {
        ctx.beginPath();
        ctx.arc(x, y, r, 0, TAU);
        ctx.fillStyle = color;
        ctx.fill();
    }

    function ring(ctx, x, y, r, width, color, start = 0, end = TAU) {
        ctx.beginPath();
        ctx.arc(x, y, r, start, end);
        ctx.lineWidth = width;
        ctx.strokeStyle = color;
        ctx.stroke();
    }

    function circleGlow(ctx, x, y, r, color, strength) {
        const glow = ctx.createRadialGradient(x, y, 0, x, y, r);
        glow.addColorStop(0, color);
        glow.addColorStop(1, color + '00');
        ctx.save();
        ctx.globalAlpha = strength;
        disc(ctx, x, y, r, glow);
        ctx.restore();
    }

    function drawRail(ctx, {x1, y1, x2, y2, kind}, {rail, accent}) {
        if (kind === 'gate') {
            line(ctx, x1, y1, x2, y2, 4, '#21162b');
            line(ctx, x1, y1, x2, y2, 2, rail);
            disc(ctx, x2, y2, 3, accent);
            return;
        }
        const sling = kind === 'sling';
        line(ctx, x1 + 2, y1 + 3, x2 + 2, y2 + 3, sling ? 12 : 8, '#090810b8');
        line(ctx, x1, y1, x2, y2, sling ? 9 : 6, '#100f1b');
        line(ctx, x1, y1, x2, y2, sling ? 6 : 4, sling ? accent : rail);
        line(ctx, x1 - 1, y1 - 1, x2 - 1, y2 - 1, 1, '#fff0d6aa');
        if (sling) {
            disc(ctx, x1, y1, 5.5, '#141221');
            disc(ctx, x2, y2, 5.5, '#141221');
            disc(ctx, x1, y1, 2, '#fff0d2');
            disc(ctx, x2, y2, 2, '#fff0d2');
        }
    }

    function drawCabinetDetails(ctx, colors) {
        const glow = ctx.createLinearGradient(0, 0, 0, H);
        glow.addColorStop(0, '#10092230');
        glow.addColorStop(.83, '#10092200');
        glow.addColorStop(1, '#08060fc0');
        ctx.fillStyle = glow;
        ctx.fillRect(0, 0, W, H);
        ctx.fillStyle = '#0a0a15ca';
        ctx.fillRect(282, 102, 20, 405);
        ctx.fillStyle = colors.secondary + '5c';
        ctx.fillRect(288, 108, 8, 400);
        for (let y = 116; y < 498; y += 14) {
            ctx.fillRect(289, y, 6, 2);
        }
        ctx.fillStyle = '#09071488';
        ctx.fillRect(10, H - 24, 268, 24);
        for (const x of [16, 274, W - 12]) {
            for (const y of [26, H - 13]) {
                ctx.fillStyle = '#080611';
                ctx.fillRect(x - 2, y - 2, 5, 5);
                ctx.fillStyle = colors.rail;
                ctx.fillRect(x - 1, y - 2, 3, 3);
            }
        }
    }

    class PinballView {
        constructor(canvas, table, reducedMotion) {
            this.canvas = canvas;
            this.ctx = canvas.getContext('2d');
            this.table = table;
            this.reducedMotion = reducedMotion;
            this.base = document.createElement('canvas');
            this.base.width = canvas.width = W;
            this.base.height = canvas.height = H;
            this.particles = [];
            this.popups = [];
            this.trail = [];
            this.flares = [];
            this.shake = 0;
            this.time = 0;
            this.art = new Image();
            this.art.onload = () => this.cacheTable();
            this.art.src = new URL('img/pinball/' + table.id.split('.')[1] + '.png', document.baseURI).href;
            this.bumperCaps = new Image();
            this.bumperCaps.src = new URL('img/pinball/bumper-caps.png', document.baseURI).href;
            this.cacheTable();
        }

        close() {
            this.art.onload = null;
        }

        cacheTable() {
            const ctx = this.base.getContext('2d');
            const {colors, walls} = this.table;
            ctx.imageSmoothingEnabled = false;
            ctx.fillStyle = colors.field;
            ctx.fillRect(0, 0, W, H);
            if (this.art.naturalWidth) ctx.drawImage(this.art, 0, 0, W, H);
            drawCabinetDetails(ctx, colors);
            ctx.lineCap = 'round';
            for (const wall of walls) drawRail(ctx, wall, colors);
        }

        event(event) {
            if (['launch', 'drain', 'save', 'restart'].includes(event.type)) this.trail.length = 0;
            if (event.type === 'restart') {
                this.particles.length = this.popups.length = this.flares.length = 0;
                this.shake = 0;
            }
            const {type, x, y, points} = event;
            if (!bursts[type] || !Number.isFinite(x) || !Number.isFinite(y)) return;
            const [count, kick] = bursts[type];
            const {accent, secondary} = this.table.colors;
            const color = type === 'tilt' || type === 'drain' ? '#ff7b76' : accent;
            this.shake = Math.min(9, this.shake + kick);
            this.flares.push({x, y, color, life: .24, type});
            if (points > 0) this.popups.push({x, y, points, life: .64, color});
            for (let i = 0; i < (this.reducedMotion ? 4 : count); i++) {
                const angle = Math.random() * TAU;
                const speed = 26 + Math.random() * 148;
                this.particles.push({x, y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed,
                    life: .18 + Math.random() * .28, color: [color, secondary, '#fff4cb'][i % 3], size: i % 4 === 0 ? 3 : 2});
            }
            if (this.particles.length > 200) this.particles.splice(0, this.particles.length - 200);
        }

        draw(engine, dt) {
            this.time += dt;
            this.shake *= Math.exp(-13 * dt);
            const {ctx} = this;
            const {colors} = this.table;
            ctx.fillStyle = colors.background;
            ctx.fillRect(0, 0, W, H);
            ctx.save();
            if (!this.reducedMotion) {
                ctx.translate(Math.round(Math.sin(this.time * 155) * this.shake),
                    Math.round(Math.cos(this.time * 124) * this.shake * .65));
            }
            ctx.drawImage(this.base, 0, 0);
            if (engine.modeTime > 0) this.drawMode(colors);
            this.drawFixtures(engine);
            this.drawPlunger(engine);
            this.drawApron(engine, colors);
            for (const flipper of engine.flippers) this.drawFlipper(flipper, colors);
            this.drawEffects(dt);
            if (engine.phase !== 'over') this.drawBall(engine.ball, colors, engine.phase === 'playing', dt);
            ctx.restore();
        }

        drawMode(colors) {
            const {ctx} = this;
            ctx.save();
            ctx.globalAlpha = this.reducedMotion ? .6 : .5 + Math.sin(this.time * 11) * .32;
            ctx.strokeStyle = colors.accent;
            ctx.lineWidth = 3;
            ctx.strokeRect(7, 7, W - 14, H - 14);
            ctx.restore();
        }

        drawApron({ballSave, tilted, modeTime}, {accent, secondary}) {
            const {ctx} = this;
            const active = ballSave > 0 || tilted || modeTime > 0;
            const color = tilted ? '#ff8b79' : modeTime > 0 ? secondary : accent;
            const x = 155, y = H - 19;
            const text = tilted ? 'TILT' : modeTime > 0 ? this.table.modeName.toUpperCase() : 'BALL SAVE';
            const plate = [[x - 49, y], [x + 49, y], [x + 45, y + 13], [x - 45, y + 13]];
            shape(ctx, plate, active ? color : '#67576c');
            shape(ctx, [[x - 47, y + 1], [x + 47, y + 1], [x + 44, y + 12], [x - 44, y + 12]], '#120e1c');
            ctx.fillStyle = active ? color : '#81758e';
            ctx.font = 'bold 8px monospace';
            ctx.textAlign = 'center';
            ctx.fillText(text, x, y + 10);
        }

        drawFixtures(engine) {
            const {ctx, table} = this;
            const {accent, secondary, rail, glow} = table.colors;
            table.lanes.forEach(({x, y, radius, label}, index) => {
                const lit = engine.laneHits.has(index);
                const r = Math.min(13, radius);
                if (lit) circleGlow(ctx, x, y, 22, glow, .57);
                shape(ctx, [[x, y - r], [x + 8, y], [x, y + r], [x - 8, y]], lit ? accent : '#1a1b29');
                shape(ctx, [[x, y - r + 3], [x + 5, y], [x, y + r - 3], [x - 5, y]], lit ? '#fff1c8' : rail + 'b8');
                if (label) {
                    ctx.fillStyle = lit ? '#fff7df' : '#e3d9d4';
                    ctx.font = 'bold 8px monospace';
                    ctx.textAlign = 'center';
                    ctx.fillText(label, x, y + r + 9);
                }
            });
            table.targets.forEach(({x, y, radius}, index) => {
                const lit = engine.targetHits.has(index);
                const dropped = table.theme === 'forge' && lit;
                const treasure = table.theme === 'undertow' && index === 0;
                const armed = treasure && engine.laneHits.size === table.lanes.length;
                if (lit || armed) circleGlow(ctx, x, y, 21, secondary, .52);
                ctx.fillStyle = '#080713';
                ctx.fillRect(x - radius, y - 6, radius * 2, 13);
                if (dropped) {
                    ctx.fillStyle = secondary + '88';
                    ctx.fillRect(x - radius + 3, y + 1, radius * 2 - 6, 4);
                    return;
                }
                ctx.fillStyle = lit || treasure ? secondary : rail;
                ctx.fillRect(x - radius + 1, y - 5, radius * 2 - 2, 7);
                ctx.fillStyle = lit ? '#fff5c3' : '#f7e6c6a8';
                ctx.fillRect(x - radius + 3, y - 5, radius * 2 - 6, 2);
                ctx.fillStyle = lit ? '#fff1bd' : '#151221';
                ctx.fillRect(x - 2, y + 3, 4, 2);
            });
            table.bumpers.forEach(({x, y, radius}, index) => this.drawBumper(x, y, radius, index, table.colors));
        }

        drawBumper(x, y, r, index, colors) {
            const {ctx} = this;
            const pulse = this.flares.find(f => f.type === 'bumper' && f.x === x && f.y === y);
            const hot = pulse ? pulse.life / .24 : 0;
            const blink = this.reducedMotion ? .45 : .42 + Math.sin(this.time * 4 + index * 2) * .19;
            circleGlow(ctx, x, y, r + 10 + hot * 8, colors.glow, blink + hot * .33);
            disc(ctx, x + 2, y + 4, r + 1, '#070510bd');
            disc(ctx, x, y, r, '#151020');
            ring(ctx, x, y, r - 2, 2, hot ? '#fff5d5' : colors.rail);
            disc(ctx, x, y, r - 4, hot ? colors.accent : colors.field);
            for (let segment = 0; segment < 6; segment++) {
                const start = segment * TAU / 6 + this.time * (this.reducedMotion ? 0 : .35);
                ring(ctx, x, y, r - 6, 2, segment % 2 ? colors.secondary : colors.accent, start, start + .75);
            }
            const cap = BUMPER_CAPS[this.table.theme];
            if (this.bumperCaps.naturalWidth && cap !== undefined) {
                const size = BUMPER_CAP_SIZE;
                ctx.drawImage(this.bumperCaps, cap * size, 0, size, size, x - 6, y - 6, size, size);
            } else {
                shape(ctx, [[x, y - 6], [x + 6, y], [x, y + 6], [x - 6, y]], hot ? '#ffffea' : colors.accent);
                ctx.fillStyle = '#fff8d7';
                ctx.fillRect(x - 1, y - 2, 2, 2);
            }
        }

        drawPlunger({charge, phase, ball}) {
            const {ctx, table} = this;
            const {accent, rail} = table.colors;
            const x = 292;
            const pull = charge * 14;
            const y = phase === 'ready' ? Math.min(H - 25, ball.y + 8) : H - 33;
            ctx.fillStyle = '#080814';
            ctx.fillRect(x - 7, y, 14, H - y);
            ctx.fillStyle = rail;
            ctx.fillRect(x - 2, y + pull, 4, H - y - pull);
            for (let row = y + pull + 4; row < H - 2; row += 4) {
                ctx.fillRect(x - 4, row, 8, 2);
            }
            ctx.fillStyle = accent;
            ctx.fillRect(x - 5, y + pull, 10, 4);
            if (phase === 'ready') {
                ctx.fillStyle = '#101020';
                ctx.fillRect(304, H - 90, 6, 68);
                ctx.fillStyle = accent;
                ctx.fillRect(305, H - 23 - 66 * charge, 4, 66 * charge);
            }
        }

        drawFlipper({x, y, x2, y2, radius, held}, {accent, secondary}) {
            const {ctx} = this;
            ctx.lineCap = 'round';
            line(ctx, x + 2, y + 5, x2 + 2, y2 + 5, radius * 2 + 4, '#06070fbd');
            line(ctx, x, y, x2, y2, radius * 2 + 2, '#100b19');
            line(ctx, x, y, x2, y2, radius * 2 - 1, held ? '#fff3d3' : accent);
            line(ctx, x, y + 2, x2, y2 + 2, radius, secondary);
            line(ctx, x, y - 2, x2, y2 - 2, 2, '#fff4dfc9');
            disc(ctx, x, y, 3.5, '#27223c');
            disc(ctx, x - 1, y - 1, 1, '#fff6e2');
        }

        drawEffects(dt) {
            const {ctx} = this;
            for (const flare of this.flares) {
                flare.life -= dt;
                if (flare.life <= 0) continue;
                const charge = flare.life / .24;
                ctx.save();
                ctx.globalAlpha = charge * (this.reducedMotion ? .36 : .85);
                ring(ctx, flare.x, flare.y, 6 + (1 - charge) * 25, 2, flare.color);
                ctx.restore();
            }
            this.flares = this.flares.filter(flare => flare.life > 0);
            for (const particle of this.particles) {
                particle.life -= dt;
                particle.x += particle.vx * dt;
                particle.y += particle.vy * dt;
                particle.vy += 148 * dt;
                ctx.globalAlpha = Math.max(0, Math.min(1, particle.life * 5));
                ctx.fillStyle = particle.color;
                ctx.fillRect(Math.round(particle.x), Math.round(particle.y), particle.size, particle.size);
            }
            this.particles = this.particles.filter(particle => particle.life > 0);
            for (const popup of this.popups) {
                popup.life -= dt;
                const y = popup.y - 20 - (this.reducedMotion ? 0 : (.64 - popup.life) * 31);
                ctx.globalAlpha = Math.max(0, Math.min(1, popup.life * 4));
                ctx.font = 'bold 11px monospace';
                ctx.textAlign = 'center';
                ctx.strokeStyle = '#0c0817';
                ctx.lineWidth = 3;
                ctx.strokeText('+' + popup.points.toLocaleString(), popup.x, y);
                ctx.fillStyle = popup.color;
                ctx.fillText('+' + popup.points.toLocaleString(), popup.x, y);
            }
            this.popups = this.popups.filter(popup => popup.life > 0);
            ctx.globalAlpha = 1;
        }

        drawBall({x, y, vx, vy}, {accent}, moving, dt) {
            const {ctx} = this;
            if (!this.reducedMotion && moving && Math.hypot(vx, vy) > 250 && dt > 0) {
                this.trail.unshift({x, y});
                this.trail.length = Math.min(5, this.trail.length);
                for (let i = 1; i < this.trail.length; i++) {
                    const from = this.trail[i - 1], to = this.trail[i];
                    if (Math.hypot(to.x - from.x, to.y - from.y) > 44) break;
                    ctx.globalAlpha = .43 * (1 - i / this.trail.length);
                    line(ctx, from.x, from.y, to.x, to.y, 6 - i, accent);
                }
                ctx.globalAlpha = 1;
            } else {
                this.trail.length = 0;
            }
            disc(ctx, x + 2, y + 3, 6, '#04060b9c');
            disc(ctx, x, y, 5.7, '#221f39');
            const chrome = ctx.createLinearGradient(x - 3, y - 4, x + 4, y + 5);
            chrome.addColorStop(0, '#faffff');
            chrome.addColorStop(.43, '#c2d9e7');
            chrome.addColorStop(.6, '#657d97');
            chrome.addColorStop(1, '#e1cce9');
            disc(ctx, x, y, 4.8, chrome);
            ctx.fillStyle = '#fffef3';
            ctx.fillRect(Math.round(x - 2), Math.round(y - 3), 2, 2);
        }
    }

    return PinballView;
});
