// The pond belongs to the lit world. Quest cues and shutter framing stay in the foreground.
importScripts('burrwoodsky-worker.js');
importScripts('burrwood-sky-art-worker.js');
(() => {
    const {RendererExtensions, BurrwoodSky: Sky, BurrwoodSkyArt: art} = self;
    const {round, sin, cos, PI} = Math;
    const step = (x, start, end) => .5 - .5 * cos(PI * Math.max(0, Math.min(1, (x - start) / (end - start))));
    const put = (ctx, stamp, x, y) => ctx.drawImage(stamp, round(x - stamp.width / 2), round(y - stamp.height / 2));
    function glow(ctx, x, y, radius, colour) {
        const halo = ctx.createRadialGradient(x, y, 0, x, y, radius);
        halo.addColorStop(0, colour);
        halo.addColorStop(1, colour.slice(0, 7) + '00');
        ctx.fillStyle = halo;
        ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2);
    }

    function spark(ctx, x, y, colour = '#ffdb69') {
        x = round(x); y = round(y);
        ctx.fillStyle = colour;
        ctx.fillRect(x - 2, y, 5, 1);
        ctx.fillRect(x, y - 3, 1, 7);
        ctx.fillStyle = '#fffdf1';
        ctx.fillRect(x, y - 1, 1, 3);
    }

    function wings(ctx, stamp, x, y, width, height) {
        ctx.save();
        ctx.translate(round(x), round(y));
        ctx.drawImage(stamp, 0, -height, width, height);
        ctx.scale(-1, 1);
        ctx.drawImage(stamp, 0, -height, width, height);
        ctx.restore();
    }

    function butterfly(ctx, x, y, wing, time, landed) {
        x = round(x); y = round(y);
        const blue = wing === art.blue;
        glow(ctx, x, y, blue ? 15 : 10, blue ? '#55e8ffca' : '#ffc35691');
        const flap = landed ? 5 + sin(time / 300) : 6 + 2 * cos(time / 84);
        wings(ctx, wing, x, y + 5, round(flap), 10);
        ctx.fillStyle = '#241934';
        ctx.fillRect(x - 1, y - 3, 2, 7);
        ctx.fillRect(x - 2, y - 4, 1, 1);
        ctx.fillRect(x + 1, y - 4, 1, 1);
        ctx.fillStyle = '#ffffcf';
        ctx.fillRect(x - 1, y - 2, 1, 4);
    }

    function dive(ctx, {phase, ready, prepared, weather, time}) {
        if (!prepared) return;
        const leap = step(phase, .38, .56) - step(phase, .61, .7);
        put(ctx, art.fish, 7 + 4 * sin(time / 400), 3 - leap * 5);
        ctx.fillStyle = '#b8fff5';
        for (const dir of [-1, 1]) ctx.fillRect(6 + dir * (6 + round(leap * 6)), 5, 4, 1);
        if (!weather) return;
        ctx.globalAlpha = step(phase, 0, .13) - step(phase, .87, 1);
        const inFlight = step(phase, .12, .4), plunge = step(phase, .4, .69), rise = step(phase, .69, .97);
        const x = -59 + inFlight * 49 + plunge * 13 + rise * 72;
        const y = -40 + inFlight * 18 + plunge * 18 - rise * 54;
        glow(ctx, x, y, 18, '#ffe577b0');
        put(ctx, art.kingfisher, x, y);
        const flap = round(3 * sin(time / 91));
        put(ctx, art.goldWing, x - 5, y - 6 - flap);
        if (ready) spark(ctx, x - 14, y - 9 - flap);
        const splash = step(phase, .67, .78);
        if (splash > 0 && splash < 1) {
            for (const dir of [-1, 1]) {
                ctx.fillStyle = '#e0ffff';
                ctx.fillRect(round(5 + dir * splash * 13), round(1 - 10 * sin(splash * PI)), 2, 2);
            }
        }
    }

    function frogs(ctx, {phase, ready, prepared, weather, time}) {
        for (let i = 0; i < 3; i++) {
            const x = (i - 1) * 27, y = (i === 1 ? 18 : 25) + round(sin(time / 300 + i));
            put(ctx, art.pad, x, y + 5);
            if (i >= prepared || !weather) continue;
            const singing = ready || Math.floor(phase * 9) % 3 === i;
            put(ctx, art.frog, x, y);
            if (singing) {
                put(ctx, art.throat, x, y + 2);
                put(ctx, art.note, x + 7, y - 9 + 2 * sin(time / 190 + i));
            }
        }
    }

    function kites(ctx, {phase, ready, prepared, weather, time}) {
        // The three letter kites are already part of Kite Crossing's sign.
        for (let i = 0; i < prepared; i++) {
            const x = -32 + i * 24, y = i === 1 ? -43 : -27;
            glow(ctx, x, y, 12, '#ffc24a90');
            spark(ctx, x + 7, y - 4);
        }
        if (prepared !== 3 || !weather) return;
        ctx.globalAlpha = step(phase, 0, .1) - step(phase, .9, 1);
        const x = -99 + 81 * step(phase, .06, .4) + 20 * step(phase, .4, .65) + 92 * step(phase, .65, .96);
        const y = (ready ? 2 : 2 - 33 * Math.max(0, Math.abs(phase - .525) - .125)) + 2 * sin(time / 300);
        const height = round(12 + 3 * sin(time / 175));
        glow(ctx, x, y, 18, '#90caffaa');
        wings(ctx, art.owlWing, x, y + 2, 23, height);
        put(ctx, art.owl, x, y);
        put(ctx, art.letter, x, y + 9);
    }

    function landing(ctx, {phase, ready, prepared, weather, time}) {
        if (prepared !== 4 || !weather) return;
        const x = 48 * (step(phase, 0, .16) - step(phase, .16, .4)
            - step(phase, .65, .85) + step(phase, .85, 1));
        const height = 1 - step(phase, 0, .4) + step(phase, .65, 1);
        const y = -16 - 29 * height + (ready ? 0 : 4 * sin(time / 350));
        butterfly(ctx, x, y, art.blue, time, ready);
        if (ready) spark(ctx, 10, -23, '#96fffe');
    }

    function friends(ctx, {phase, ready, time}) {
        const arc = ready ? 0 : step(phase, .65, 1) + 1 - step(phase, 0, .4);
        butterfly(ctx, arc * 29, -22 - arc * 15 + 2 * sin(time / 350), art.copper, time, false);
    }

    function preparation(ctx, scene, state, showMarker) {
        scene.preps.forEach(({x, y}, index) => {
            const dx = (x - scene.x) * 16, dy = (y - scene.y) * 16;
            if (scene.id === 'blue') {
                const open = index < state.prepared;
                if (!index && open) return;
                if (open || !index) glow(ctx, dx, dy - 7, 17, index ? '#72b7ffe0' : '#ffe97fb0');
                put(ctx, open || !index ? art.bloom : art.bud, dx, dy - 6);
            }
            if (showMarker && index === state.prepared) {
                const lift = round(2 * sin(state.time / 240));
                glow(ctx, dx, dy - 15, 11, '#ffb338cf');
                spark(ctx, dx, dy - 15 + lift);
            }
        });
    }

    function portrait(ctx, view, scene, time) {
        // Attach props to the live actors. Keep the actual NPCs and their
        // silhouettes in the frame, including as they leave for home.
        const actor = name => view.entityData.find(row => row.photoActor &&
            row.drawData.some(part => part.spriteName === 'burrwood_' + name))?.photoActor;
        const names = scene.id === 'tea' ? ['kip', 'oona'] : ['conker'];
        for (const name of names) {
            const person = actor(name);
            if (!person) continue;
            const x = person.x - scene.x * 16 - 8, y = person.y - scene.y * 16 - 8;
            if (Math.abs(x) > 64 || Math.abs(y) > 36) continue;
            if (name === 'conker') {
                const bob = round(1.5 * sin(time / 350));
                ctx.strokeStyle = '#623528';
                ctx.lineWidth = 2;
                ctx.beginPath(); ctx.moveTo(x - 3, y + 6); ctx.lineTo(x - 22, y - 10); ctx.stroke();
                ctx.strokeStyle = '#fff4bd';
                ctx.lineWidth = .85;
                ctx.beginPath(); ctx.moveTo(x - 22, y - 10); ctx.quadraticCurveTo(-55, 10, -96, 7 + bob); ctx.stroke();
                ctx.fillStyle = '#d43e2d'; ctx.fillRect(-98, 5 + bob, 4, 4);
                ctx.fillStyle = '#fff4bd'; ctx.fillRect(-98, 5 + bob, 4, 2);
            } else {
                const side = x < 0 ? 5 : -5;
                put(ctx, art.cup, x + side, y + 4);
                ctx.fillStyle = '#fff4daba';
                for (let i = 0; i < 3; i++) ctx.fillRect(round(x + side + sin(time / 220 + i)), y - i * 2, 1, 1);
            }
        }
    }

    const subjects = {dive, kites, blue: landing, friends};
    function paint(ctx, view, scene, state) {
        if (scene.preps.length) preparation(ctx, scene, state, !view.photoSubjects);
        const {id} = scene;
        if (subjects[id]) subjects[id](ctx, state);
        else if (id === 'tea' || id === 'conker') portrait(ctx, view, scene, state.time);
        else if (id === 'telescope' && state.weather) {
            glow(ctx, 31, -42, 18, '#91c6ffbd');
            put(ctx, art.moon, 31, -42);
            spark(ctx, 16, -14, '#a4f5ff');
        } else if (id === 'glider' && state.weather) {
            for (const side of [-1, 1]) {
                glow(ctx, side * 65, -38, 40, '#ffd0587a');
                spark(ctx, side * (55 + 12 * sin(state.time / 870)), -38);
            }
        } else if (id === 'crown') {
            const t = state.time % 3600 / 3600;
            if (t < .85) put(ctx, art.letter, 9 * sin(t * PI * 4), -2 + t * 43);
        }
    }

    function frame(scale, scene, x, y, distance) {
        const {id, preps} = scene, box = Sky.boxes[id];
        const focus = {x: (x + box.x) * scale, y: (y + box.y) * scale};
        const whole = preps.length > 0 || ['conker', 'friends', 'tea', 'market'].includes(id);
        const points = [];
        for (const dx of [-.5, 0, .5]) for (const dy of [-.5, 0, .5]) {
            points.push(focus.x + dx * box.width * scale, focus.y + dy * box.height * scale);
        }
        return {id: 'sky:' + id, points, whole, ...(distance <= Sky.focusRange ? {focus} : {})};
    }

    function scenePose({id, condition}, sky, view) {
        const prepared = sky.preparations[id] || 0;
        const {phase, ready} = Sky.pose(id, view.worldTime, prepared, sky.conditions);
        return {prepared, ready, weather: !condition || sky.conditions[condition],
            phase: view.reducedMotion ? (ready ? .52 : .2) : phase,
            time: view.reducedMotion ? 0 : view.worldTime};
    }

    const pond = Sky.scenes.find(scene => scene.id === 'frogs');
    RendererExtensions.register('burrwood-sky', {
        layer: 'foreground',
        drawGround(ctx, sky, view) {
            if (!sky.active || view.mapId !== 'burrwood' || view.sceneId !== 4) return;
            const x = pond.x * 16 + 8 - view.cameraX, y = pond.y * 16 + 8 - view.cameraY;
            if (x < -56 || y < -40 || x > ctx.canvas.width + 56 || y > ctx.canvas.height + 40) return;
            const state = scenePose(pond, sky, view);
            ctx.translate(x, y);
            pond.preps.forEach((reed, index) => {
                if (index < state.prepared) put(ctx, art.reed, (reed.x - pond.x) * 16, (reed.y - pond.y) * 16);
            });
            frogs(ctx, state);
        },
        draw(ctx, sky, view) {
            if (view.mapId !== 'burrwood' || !sky.active) return;
            const scale = view.displayScale ?? view.scale;
            const width = view.displayWidth == null ? ctx.canvas.width / view.scale : view.displayWidth / scale;
            const height = view.displayHeight == null ? ctx.canvas.height / view.scale : view.displayHeight / scale;
            const bounds = view.scene;
            ctx.imageSmoothingEnabled = false;
            ctx.scale(view.scale, view.scale);
            let target, nearest = Infinity;
            for (const scene of Sky.scenes) {
                if (bounds?.width && (scene.x < bounds.x || scene.x >= bounds.x + bounds.width ||
                    scene.y < bounds.y || scene.y >= bounds.y + bounds.height)) continue;
                const {id} = scene;
                const x = round(scene.x * 16 + 8 - view.cameraX), y = round(scene.y * 16 + 8 - view.cameraY);
                if (x < -105 || y < -105 || x > width + 105 || y > height + 105) continue;
                ctx.save();
                ctx.translate(x, y);
                paint(ctx, view, scene, scenePose(scene, sky, view));
                ctx.restore();
                if (!view.photoSubjects || !view.player || sky.done.includes(id)) continue;
                const box = Sky.boxes[id];
                if (x + box.x < 0 || x + box.x >= width || y + box.y < 0 || y + box.y >= height) continue;
                const distance = Math.hypot(view.player.x / 16 - scene.stand.x, view.player.y / 16 - scene.stand.y);
                if (distance < nearest) {
                    nearest = distance;
                    target = frame(scale, scene, x, y, distance);
                }
            }
            if (target) view.photoSubjects.unshift(target);
        }
    });

    let flight;
    RendererExtensions.register('burrwood-blue', {
        layer: 'entities',
        entries({flower}, view) {
            const player = view.entityData.find(actor => actor.localPlayer);
            const alpha = player?.dissolve?.visible ?? player?.globalAlpha ?? 1;
            if (!player || alpha <= 0) {
                flight = null;
                return [];
            }
            const {x, y} = player.localPlayer, now = view.parallaxTime;
            const shoulderX = x + 15, shoulderY = y + 1;
            if (!flight || flight.map !== view.mapId || Math.hypot(x - flight.x, y - flight.y) > 80) {
                flight = {x, y, map: view.mapId, moved: now, last: now, left: shoulderX, top: shoulderY};
            }
            if (flight.x !== x || flight.y !== y) Object.assign(flight, {x, y, moved: now});
            const idle = now - flight.moved;
            const visit = flower && view.mapId === 'burrwood' && idle > 350 && idle < 2600;
            const perched = view.reducedMotion || idle >= (flower ? 2600 : 1550);
            const goalX = perched ? shoulderX : visit ? flower.x : x + 10 + 15 * cos(now / 580);
            const goalY = perched ? shoulderY : visit ? flower.y - 5 : y - 12 + 6 * sin(now / 235);
            const ease = view.reducedMotion ? 1 : 1 - Math.exp(-Math.min(now - flight.last, 120) / 180);
            flight.left += (goalX - flight.left) * ease;
            flight.top += (goalY - flight.top) * ease;
            flight.last = now;
            // Equal depths paint before the actor. Sort just behind its feet
            // in the draw list, keeping both wings and glow under overhead tiles.
            // The stencil can replay this draw, so freeze the pose here.
            const left = flight.left - view.cameraX, top = flight.top - view.cameraY;
            return [{y: player.depthY + .01, draw(ctx) {
                ctx.globalAlpha = alpha;
                ctx.imageSmoothingEnabled = false;
                ctx.scale(view.scale, view.scale);
                butterfly(ctx, left, top, art.blue, view.reducedMotion ? 0 : now, perched || visit && idle > 1100);
            }}];
        }
    });
})();
