define(['pinball-tables'], function ({BOARD_WIDTH, BOARD_HEIGHT}) {
    const W = BOARD_WIDTH;
    const H = BOARD_HEIGHT;
    const TAU = Math.PI * 2;
    const BUMPER_CAP_SIZE = 13;
    const BUMPER_CAPS = {orbit: 0, forge: 1, undertow: 2};
    const bursts = {
        bumper: [18, 5], sling: [12, 3], target: [12, 2], lane: [10, 1], 'flip-hit': [6, 0],
        'flipper-contact': [3, 0], route: [9, 1], special: [34, 4], 'skill-shot': [24, 2],
        light: [5, 0], gate: [5, 0], mode: [28, 3], nudge: [6, 6], tilt: [20, 7], save: [20, 3],
        launch: [12, 1], drain: [9, 3]
    };
    const featureHits = new Set(['mode', 'special', 'skill-shot']);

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

    function trackLine(ctx, points, width, color) {
        if (points.length < 2) return;
        ctx.strokeStyle = color;
        ctx.lineWidth = width;
        ctx.beginPath();
        ctx.moveTo(...points[0]);
        for (const point of points.slice(1)) ctx.lineTo(...point);
        ctx.stroke();
    }

    function polygon(ctx, x, y, r, color, sides) {
        const corners = Array.from({length: sides}, (_, i) => {
            const heading = i * TAU / sides;
            return [x + Math.cos(heading) * r, y + Math.sin(heading) * r];
        });
        shape(ctx, corners, color);
    }

    function lettering(ctx, text, x, y, font, color, maxWidth = W) {
        ctx.font = font;
        ctx.textAlign = 'center';
        ctx.strokeStyle = '#090713';
        ctx.lineWidth = 3;
        ctx.strokeText(text, x, y, maxWidth);
        ctx.fillStyle = color;
        ctx.fillText(text, x, y, maxWidth);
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

    function createTrack(route, color) {
        const path = route.path || route.shots.map(({x, y}) => [x, y]);
        const stops = route.shots.map(({x, y}) => {
            let distance = Infinity;
            let stop = 0;
            path.forEach(([px, py], index) => {
                const candidate = Math.hypot(px - x, py - y);
                if (candidate < distance) {
                    distance = candidate;
                    stop = index;
                }
            });
            return stop;
        });
        return {...route, path, color, stops};
    }

    function drawTrackBed(ctx, {path, color}, theme) {
        ctx.save();
        trackLine(ctx, path, theme === 'forge' ? 16 : 13, '#090712cc');
        trackLine(ctx, path, theme === 'forge' ? 12 : 10, color + '60');
        trackLine(ctx, path, theme === 'forge' ? 9 : 7, '#100f20d9');
        ctx.setLineDash(theme === 'undertow' ? [2, 6] : theme === 'forge' ? [4, 4] : [11, 5]);
        trackLine(ctx, path, 2, color + '75');
        ctx.restore();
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
            this.feature = null;
            this.tracks = (table.routes || []).map((route, index) => createTrack(route,
                index % 2 ? table.colors.secondary : table.colors.accent));
            this.shake = 0;
            this.time = 0;
            this.art = new Image();
            this.art.onload = () => this.cacheTable();
            this.art.src = new URL('img/pinball/' + table.id.split('.')[1] + '.png', document.baseURI).href;
            this.bumperCaps = new Image();
            this.bumperCaps.src = new URL('img/pinball/bumper-caps.png', document.baseURI).href;
            this.checkmarks = new Image();
            this.checkmarks.src = new URL('img/common/checkmarks.png', document.baseURI).href;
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
            ctx.lineJoin = 'round';
            for (const track of this.tracks) drawTrackBed(ctx, track, this.table.theme);
            for (const wall of walls) drawRail(ctx, wall, colors);
        }

        event(event) {
            if (['launch', 'drain', 'save', 'restart'].includes(event.type)) this.trail.length = 0;
            if (event.type === 'restart') {
                this.particles.length = this.popups.length = this.flares.length = 0;
                this.feature = null;
                this.shake = 0;
            }
            const {type, x, y, points, index, label} = event;
            if (!bursts[type] || !Number.isFinite(x) || !Number.isFinite(y)) return;
            const [count, kick] = bursts[type];
            const {accent, secondary} = this.table.colors;
            const featured = featureHits.has(type);
            const routeColor = type === 'route' ? this.tracks[index]?.color : null;
            const color = type === 'tilt' || type === 'drain' ? '#ff7b76' : featured ? secondary : routeColor || accent;
            const duration = featured ? .52 : .24;
            this.shake = Math.min(9, this.shake + kick);
            this.flares.push({x, y, color, duration, life: duration, type});
            if (type === 'special' || type === 'skill-shot') {
                this.feature = {name: label || 'Skill Shot', life: 1.8};
            }
            if (points > 0) {
                const nearby = this.popups.find(popup => popup.life > .52 && Math.hypot(popup.x - x, popup.y - y) < 20);
                if (nearby) {
                    nearby.points += points;
                    if (featured) nearby.color = color;
                } else {
                    this.popups.push({x, y, points, life: .64, color});
                }
            }
            for (let i = 0; i < (this.reducedMotion ? Math.min(4, count) : count); i++) {
                const angle = Math.random() * TAU;
                const speed = 26 + Math.random() * (featured ? 184 : 148);
                this.particles.push({x, y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed,
                    life: .18 + Math.random() * .28, color: [color, secondary, '#fff4cb'][i % 3], size: i % 4 === 0 ? 3 : 2});
            }
            if (this.particles.length > 200) this.particles.splice(0, this.particles.length - 200);
        }

        draw(engine, dt) {
            this.time += dt;
            this.shake *= Math.exp(-13 * dt);
            if (this.feature) {
                this.feature.life -= dt;
                if (this.feature.life <= 0) this.feature = null;
            }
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
            if (engine.modeTime > 0 || engine.special) this.drawMode(colors, engine.special);
            this.drawRoutes(engine);
            this.drawFixtures(engine);
            this.drawPlunger(engine);
            this.drawApron(engine, colors);
            for (const flipper of engine.flippers) this.drawFlipper(flipper, colors);
            this.drawEffects(dt);
            if (engine.phase !== 'over') this.drawBall(engine.ball, colors, engine.phase === 'playing', dt);
            ctx.restore();
        }

        drawMode({accent, secondary}, special) {
            const {ctx} = this;
            ctx.save();
            ctx.globalAlpha = this.reducedMotion ? .55 : .5 + Math.sin(this.time * 8) * .22;
            ctx.strokeStyle = special ? secondary : accent;
            ctx.lineWidth = 2;
            ctx.strokeRect(8, 8, W - 16, H - 16);
            ctx.restore();
        }

        drawRoutes({routeStates, special, tilted}) {
            const {ctx, table} = this;
            const pulse = this.reducedMotion ? .67 : .64 + Math.sin(this.time * 5) * .13;
            this.tracks.forEach(({path, shots, stops, color, reward, window}, index) => {
                const {next = 0, remaining = 0} = routeStates?.[index] || {};
                const running = !tilted && next > 0;
                const won = !tilted && special?.name === reward.name;
                ctx.save();
                ctx.lineCap = 'round';
                if (running || won) {
                    const litPath = won ? path : path.slice(0, stops[next] + 1);
                    trackLine(ctx, litPath, 8, color + '77');
                    ctx.setLineDash(table.theme === 'forge' ? [5, 5] : [8, 7]);
                    ctx.lineDashOffset = this.reducedMotion ? 0 : -this.time * 26;
                    trackLine(ctx, litPath, 2, color);
                }
                ctx.restore();
                shots.forEach(({x, y}, step) => {
                    const ready = !tilted && !won && step === next;
                    const clear = won || step < next && !tilted;
                    if (ready) {
                        circleGlow(ctx, x, y, 22, color, pulse);
                        if (running && remaining > 0) {
                            const angle = TAU * remaining / window;
                            ring(ctx, x, y, 12, 1, color, -Math.PI / 2, angle - Math.PI / 2);
                        }
                    }
                    if (table.theme === 'orbit') {
                        disc(ctx, x, y, 9.5, '#141023');
                        ring(ctx, x, y, 8, 2, ready || clear ? color : color + '76');
                    } else {
                        const sides = table.theme === 'forge' ? 6 : 8;
                        polygon(ctx, x, y, 10, ready || clear ? color : color + '80', sides);
                        polygon(ctx, x, y, 8, '#13121e', sides);
                    }
                    if (ready || clear) disc(ctx, x, y, 5.5, color + (clear ? 'a9' : '60'));
                    if (clear && this.checkmarks.naturalWidth) {
                        ctx.drawImage(this.checkmarks, 0, 0, 10, 10, Math.round(x) - 5, Math.round(y) - 5, 10, 10);
                    } else {
                        lettering(ctx, String(step + 1), x, y + 3, 'bold 9px monospace', ready || clear ? '#fff7dd' : '#bbb9c9');
                    }
                });
            });
        }

        drawApron(engine, {accent, secondary}) {
            const {ctx} = this;
            const {ballSave, tilted, modeTime, special, routeStates} = engine;
            const traveling = this.tracks.findIndex((_, index) => routeStates?.[index]?.remaining > 0);
            let label = 'Ball Save';
            let remaining = 0;
            let duration = 0;
            let color = ballSave > 0 ? accent : '#ad9fb5';
            if (tilted) {
                label = 'Tilt';
                color = '#ff927e';
            } else if (engine.phase === 'ready') {
                label = engine.launchHeld ? 'Release to shoot' : 'Ready to shoot';
                color = accent;
            } else if (special) {
                ({name: label, remaining, duration} = special);
                color = secondary;
            } else if (this.feature) {
                label = this.feature.name;
                color = secondary;
            } else if (modeTime > 0) {
                label = this.table.modeName;
                remaining = modeTime;
                duration = this.table.mode.duration;
                color = secondary;
            } else if (traveling >= 0) {
                label = this.tracks[traveling].name;
                remaining = routeStates[traveling].remaining;
                duration = this.tracks[traveling].window;
                color = accent;
            }
            const x = 155, y = H - 19;
            const text = label.toUpperCase() + (remaining > 0 ? ' · ' + Math.ceil(remaining) + 'S' : '');
            shape(ctx, [[x - 69, y], [x + 69, y], [x + 65, y + 13], [x - 65, y + 13]], color);
            shape(ctx, [[x - 67, y + 1], [x + 67, y + 1], [x + 64, y + 12], [x - 64, y + 12]], '#120e1c');
            if (duration > 0) {
                ctx.fillStyle = color;
                ctx.fillRect(x - 58, y + 11, 116 * remaining / duration, 1);
            }
            lettering(ctx, text, x, y + 9, 'bold 8px monospace', color, 114);
            disc(ctx, x - 61, y + 6, 1.6, color);
            disc(ctx, x + 61, y + 6, 1.6, color);
            this.drawObjectiveLamps(engine, accent, y);
            this.drawTiltMeter(engine, y);
        }

        drawObjectiveLamps({progress = 0, progressGoal = this.table.progressGoal, comboTime = 0}, color, y) {
            const {ctx} = this;
            const x = 49;
            const suffix = comboTime > 0 ? ' · ' + Math.ceil(comboTime) + 'S' : '';
            lettering(ctx, this.table.progressLabel.toUpperCase() + suffix, x, y + 5, 'bold 7px monospace', '#e3d8e6', 68);
            for (let index = 0; index < progressGoal; index++) {
                const center = x + (index - (progressGoal - 1) / 2) * 10;
                const lit = index < progress;
                disc(ctx, center, y + 11, 3.2, lit ? color : '#534660');
                disc(ctx, center, y + 11, 1.8, lit ? '#fff0d6' : '#1f162a');
            }
        }

        drawTiltMeter({tilt = 0, tilted}, y) {
            const {ctx} = this;
            const color = tilted || tilt >= .65 ? '#ff927e' : tilt >= .34 ? '#ffd178' : '#bbcfda';
            lettering(ctx, 'TILT RISK', 251, y + 5, 'bold 7px monospace', color);
            for (let index = 0; index < 5; index++) {
                const x = 232 + index * 8;
                ctx.fillStyle = '#514357';
                ctx.fillRect(x, y + 9, 6, 4);
                ctx.fillStyle = color;
                ctx.fillRect(x, y + 9, 6 * Math.max(0, Math.min(1, tilt * 5 - index)), 4);
            }
        }

        drawFixtures(engine) {
            const {ctx, table} = this;
            const {accent, secondary, rail, glow} = table.colors;
            table.lanes.forEach(({x, y, radius, label, labelAbove}, index) => {
                const lit = engine.laneHits.has(index);
                const skill = table.skillShot?.lane === index && !engine.tilted
                    && (engine.phase === 'ready' || engine.skillShotTime > 0);
                const laneColor = skill ? secondary : accent;
                const r = Math.min(13, radius);
                if (lit || skill) circleGlow(ctx, x, y, 22, skill ? secondary : glow, .57);
                if (skill) {
                    const duration = table.skillShot.seconds;
                    const angle = engine.phase === 'ready' ? TAU : TAU * engine.skillShotTime / duration;
                    ring(ctx, x, y, r + 3, 1.5, secondary, -Math.PI / 2, angle - Math.PI / 2);
                }
                shape(ctx, [[x, y - r], [x + 8, y], [x, y + r], [x - 8, y]], lit || skill ? laneColor : '#1a1b29');
                shape(ctx, [[x, y - r + 3], [x + 5, y], [x, y + r - 3], [x - 5, y]], lit || skill ? '#fff1c8' : rail + 'b8');
                if (label || skill) {
                    const labelY = labelAbove ? y - r - 5 : y + r + 10;
                    lettering(ctx, skill ? 'SKILL SHOT' : label, x, labelY, 'bold 8px monospace', skill ? secondary : '#e3d9d4');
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
            const {theme} = this.table;
            disc(ctx, x + 2, y + 4, r + 1, '#070510bd');
            disc(ctx, x, y, r, '#151020');
            const edge = hot ? '#fff5d5' : colors.rail;
            if (theme === 'forge') {
                polygon(ctx, x, y, r, edge, 6);
                polygon(ctx, x, y, r - 3, '#3c2030', 6);
                for (const sign of [-1, 1]) {
                    disc(ctx, x + sign * (r - 3), y, 1.5, colors.secondary);
                }
            } else {
                ring(ctx, x, y, r - 2, 2, edge);
            }
            disc(ctx, x, y, r - 4, hot ? colors.accent : colors.field);
            const count = theme === 'undertow' ? 4 : 6;
            const sweep = theme === 'orbit' && !this.reducedMotion ? this.time * .35 : 0;
            for (let segment = 0; segment < count; segment++) {
                const start = segment * TAU / count + sweep;
                ring(ctx, x, y, r - 5, 2, segment % 2 ? colors.secondary : colors.accent, start, start + TAU / count * .72);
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
                const charge = flare.life / flare.duration;
                const radius = 6 + (1 - charge) * (featureHits.has(flare.type) ? 58 : 25);
                ctx.save();
                ctx.globalAlpha = charge * (this.reducedMotion ? .36 : .85);
                ring(ctx, flare.x, flare.y, radius, 2, flare.color);
                if (featureHits.has(flare.type) && !this.reducedMotion) {
                    ring(ctx, flare.x, flare.y, Math.max(2, radius - 5), 1, '#fff2d6');
                }
                ctx.restore();
            }
            this.flares = this.flares.filter(flare => flare.life > 0);
            const {theme} = this.table;
            for (const particle of this.particles) {
                particle.life -= dt;
                if (particle.life <= 0) continue;
                particle.x += particle.vx * dt;
                particle.y += particle.vy * dt;
                particle.vy += (theme === 'undertow' ? -65 : 148) * dt;
                ctx.globalAlpha = Math.min(1, particle.life * 5);
                if (theme === 'undertow') {
                    ring(ctx, particle.x, particle.y, particle.size, 1, particle.color);
                } else if (theme === 'forge' && !this.reducedMotion) {
                    line(ctx, particle.x, particle.y, particle.x - particle.vx * .032,
                        particle.y - particle.vy * .032, particle.size - 1, particle.color);
                } else {
                    ctx.fillStyle = particle.color;
                    ctx.fillRect(Math.round(particle.x), Math.round(particle.y), particle.size, particle.size);
                }
            }
            this.particles = this.particles.filter(particle => particle.life > 0);
            for (const popup of this.popups) {
                popup.life -= dt;
                const y = Math.max(15, popup.y - 20 - (this.reducedMotion ? 0 : (.64 - popup.life) * 31));
                const x = Math.max(30, Math.min(W - 30, popup.x));
                ctx.globalAlpha = Math.max(0, Math.min(1, popup.life * 4));
                lettering(ctx, '+' + popup.points.toLocaleString(), x, y, 'bold 11px monospace', popup.color);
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
