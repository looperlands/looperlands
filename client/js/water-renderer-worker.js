// Water is drawn on the native world canvas. Positions, wake spacing and reflection bands are art pixels.
(function (root) {
    'use strict';
    const {tile, actorMirror, currents, currentSpeed, bankRow, shore, immerse} = root.WaterSurfaces;
    const bounds = a => ({x: a.x * tile, y: a.y * tile, w: a.width * tile, h: a.height * tile});
    const overlaps = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
    const grain = (x, y) => (Math.imul(x + 31, 73856093) ^ Math.imul(y + 17, 19349663)) >>> 0;
    const wrap = (value, span) => ((value % span) + span) % span;
    const actorOpacity = actor => Number.isFinite(actor.globalAlpha) ? actor.globalAlpha : 1;
    // Terrain rounds the translation, which matters at half pixels. Snap
    // swimmers in screen space, then return to the water clip's world space.
    const terrainOrigin = camera => -Math.round(-camera);
    const waterAnchor = (pixel, camera = 0) => Math.round(pixel - camera) + terrainOrigin(camera);
    const mirrorBounds = (actor, view = {}) => ({
        x: waterAnchor(actor.waterX, view.cameraX) - actorMirror.width / 2,
        y: waterAnchor(actor.waterY, view.cameraY), w: actorMirror.width, h: actorMirror.height
    });
    const reflectedTint = 'rgba(30,93,119,.34)';
    const reflectionClarity = roughness => 1 - .42 * roughness;
    const reflectionPadding = 32, maxReflectionLayers = 3, maxLayerPixels = 1536 * 1024;

    // The same pair of crossing waves bends every reflected silhouette. Sample
    // in world rows so adjacent props agree, keeping their waterlines attached.
    function reflectionShift(y, row, tick, roughness) {
        if (row < 2) return 0;
        const swell = Math.sin(y * .31 + tick * .24);
        const ripple = Math.sin(y * .83 - tick * .42);
        return Math.round((swell + (.38 + roughness) * ripple) * Math.min(1, row / 6));
    }

    // Narrow, broken specular streaks on the crest, softer sky on the slopes.
    // Bake each colour once and reuse the drifting surface cells below.
    let sunGlint, moonGlint;
    function bakeGlint(color) {
        const canvas = new OffscreenCanvas(40, 14), ink = canvas.getContext('2d', {willReadFrequently: true});
        drawGlint(ink, color);
        return canvas;
    }
    function drawGlint(ink, color) {
        ink.fillStyle = '#91f5ff';
        ink.globalAlpha = .10;
        ink.fillRect(5, 3, 24, 6);
        ink.fillRect(0, 5, 40, 3);
        ink.fillRect(16, 1, 11, 12);
        ink.fillRect(11, 4, 21, 6);
        ink.fillStyle = color;
        ink.globalAlpha = .38;
        ink.fillRect(5, 4, 12, 1);
        ink.fillRect(19, 2, 9, 1);
        ink.fillRect(3, 6, 34, 1);
        ink.fillRect(13, 11, 6, 1);
        ink.globalAlpha = .94;
        ink.fillRect(14, 6, 12, 1);
        ink.fillRect(20, 5, 2, 3);
        ink.fillRect(22, 9, 7, 1);
    }

    function reflectedSky(view) {
        const sun = view.sunlight || 0;
        const moon = (1 - (view.daylight ?? 1)) * (view.clearSky ?? 1);
        if (sun > moon) return {glint: sunGlint ||= bakeGlint('#fff6bf'), strength: sun};
        if (moon) return {glint: moonGlint ||= bakeGlint('#b1e4ff'), strength: .8 * moon};
    }

    // One half of the splash, bottom aligned. Bake both wings once at native resolution.
    const foam = [
        ['.....ww', '...wwwwa', '.waaabbb', '..bbb'],
        ['........w', '.....w..wa', '.....aw.ww', '.....wawwaa', '...wwaaabb', '....bbbb'],
        ['..........w', '..........a', '.......w', '.......ww...w', '.......bwa.wa', '.........www', '......wwwaaaa', '.....waaabbb', '......bbb'],
        ['.............w', '.............a', '.........w', '..........a....w', '...............a', '...........w', '...........aa.w', '........wwwwwa', '.......aaabbb', '........bb'],
        ['...............w', '...............a', '...........w', '.................w', '.............a', '..........ww..ww', '........aaaaabb', '.........bbb'],
        ['................w', '.............a', '..................w', '............ww..aa', '.........aaa..bb'],
        ['...............ww', '...........aa....a'],
    ];
    const frameWidth = 38, frameHeight = 10, frameMs = 60;
    let splashSheet;
    function bakeSplash() {
        const sheet = new OffscreenCanvas(frameWidth * foam.length, frameHeight);
        const ink = sheet.getContext('2d');
        drawSplash(ink);
        return sheet;
    }
    function drawSplash(ink) {
        const colors = {w:'#f0fff2', a:'#88e5eb', b:'#347da6'};
        foam.forEach((rows, frame) => {
            const middle = frameWidth * frame + frameWidth / 2;
            rows.forEach((row, i) => {
                const y = frameHeight - rows.length + i;
                for (let x = 0; x < row.length; x++) {
                    if (row[x] === '.') continue;
                    ink.fillStyle = colors[row[x]];
                    ink.fillRect(middle + x, y, 1, 1);
                    ink.fillRect(middle - x - 1, y, 1, 1);
                }
            });
        });
    }

    function oceanPath(area, left, top, right, bottom) {
        const path = new Path2D();
        let wet = false;
        for (let y = Math.max(0, top - area.y); y < Math.min(area.height, bottom - area.y); y++) {
            const row = area.rows[y];
            for (let i = 0; i < row.length; i += 2) {
                const start = Math.max(left, area.x + row[i]), end = Math.min(right, area.x + row[i + 1]);
                if (end <= start) continue;
                path.rect(start * tile, (area.y + y) * tile, (end - start) * tile, tile);
                wet = true;
            }
        }
        return wet ? path : null;
    }

    // A current can cover part of another ocean. Resolve tile-aligned holes once
    // instead of stacking map-sized even-odd clips on every draw in the worker.
    function paintMask(area, above) {
        if (!above.length) return area;
        const cells = new Uint8Array(area.width);
        const rows = area.rows.map((row, y) => {
            if (!row.length) return row;
            cells.fill(0);
            for (let i = 0; i < row.length; i += 2) cells.fill(1, row[i], row[i + 1]);
            for (const other of above) {
                const spans = other.rows[area.y + y - other.y];
                if (!spans) continue;
                const dx = other.x - area.x;
                for (let i = 0; i < spans.length; i += 2) {
                    cells.fill(0, Math.max(0, dx + spans[i]), Math.max(0, dx + spans[i + 1]));
                }
            }
            const result = [];
            for (let i = 0; i < cells.length; i++) {
                if (cells[i] !== (cells[i - 1] || 0)) result.push(i);
            }
            if (cells.at(-1)) result.push(cells.length);
            return result;
        });
        return {...area, rows};
    }

    // Test the whole footprint (including tails, glints and current trails).
    // Main's moving tide can paint outside the tile mask, so keep its wider clip.
    function wetPixels(area) {
        if (!area.rows || area.edges?.length) return;
        const x0 = area.x * tile, y0 = area.y * tile;
        return (x, y, w, h) => {
            const first = Math.max(0, Math.floor((y - y0) / tile));
            const end = Math.min(area.height, Math.ceil((y + h - y0) / tile));
            for (let row = first; row < end; row++) {
                const spans = area.rows[row];
                for (let i = 0; i < spans.length; i += 2) {
                    if (x + w <= x0 + spans[i] * tile) break;
                    if (x < x0 + spans[i + 1] * tile) return true;
                }
            }
            return false;
        };
    }

    function visiblePath(surface, screen) {
        if (!surface.area.rows) return surface.path;
        // A map-wide ocean can have dry screens. Only include neighbouring
        // tiles when sand and cliffs extend the artwork past the waterline.
        const margin = surface.area.edges?.length ? 1 : 0;
        const left = Math.floor(screen.x / tile) - margin, top = Math.floor(screen.y / tile) - margin;
        const right = Math.ceil((screen.x + screen.w) / tile) + margin, bottom = Math.ceil((screen.y + screen.h) / tile) + margin;
        const cached = surface.clip;
        if (cached && cached.left === left && cached.top === top && cached.right === right && cached.bottom === bottom) return cached.path;
        const path = oceanPath(surface.mask, left, top, right, bottom);
        surface.clip = {left, top, right, bottom, path};
        return path;
    }

    function footprint(area, inset = 0) {
        if (area.rows) return oceanPath(area, area.x, area.y, area.x + area.width, area.y + area.height) || new Path2D();
        const p = new Path2D(), box = bounds(area);
        const x = box.x + inset, y = box.y + inset, w = box.w - 2 * inset, h = box.h - 2 * inset;
        if (w <= 0 || h <= 0) return p;
        if (!['oval', 'natural'].includes(area.shape)) p.rect(x, y, w, h);
        else {
            // Whole-pixel scan lines keep the shore and its clip crisp at every zoom.
            for (let row = 0; row < h; row++) {
                const span = bankRow(area, y + row + .5, inset);
                const left = Math.ceil(span.left - .5), right = Math.ceil(span.right - .5);
                p.rect(left, y + row, right - left, 1);
            }
        }
        return p;
    }

    function reflectionBitmap(source, sheet, columns) {
        const {area, cells} = source, w = area.width * tile, h = area.height * tile;
        const image = new OffscreenCanvas(w, h), ctx = image.getContext('2d');
        const size = columns ? sheet.width / columns : tile;
        const stride = columns || Math.floor(sheet.width / size);
        ctx.imageSmoothingEnabled = false;
        for (const cell of cells) for (const gid of cell.layers) {
            const index = gid - 1;
            ctx.drawImage(sheet, index % stride * size, Math.floor(index / stride) * size, size, size,
                cell.x * tile, cell.y * tile, tile, tile);
        }
        ctx.globalCompositeOperation = 'source-atop';
        ctx.fillStyle = reflectedTint;
        ctx.fillRect(0, 0, w, h);
        const mirror = new OffscreenCanvas(w, h / 2), out = mirror.getContext('2d');
        out.imageSmoothingEnabled = false;
        out.translate(0, h / 2);
        out.scale(1, -.5);
        out.drawImage(image, 0, 0);
        // Scale on the original backend to preserve which pixel rows survive
        // the flip. Copy once so software rendering can sample every band locally.
        const bands = new OffscreenCanvas(w, h / 2);
        bands.getContext('2d', {willReadFrequently: true}).drawImage(mirror, 0, 0);
        return bands;
    }

    class Painter {
        constructor({wet, dry, sources, columns}) {
            this.columns = columns;
            const areas = wet.concat(dry);
            const width = Math.max(0, ...areas.map(a => (a.x + a.width) * tile));
            const height = Math.max(0, ...areas.map(a => (a.y + a.height) * tile));
            const paths = new Map(areas.map(a => [a, footprint(a)])), exclusions = new Map();
            function outside(area) {
                if (!exclusions.has(area)) {
                    const inverse = new Path2D(paths.get(area));
                    inverse.rect(0, 0, width, height);
                    exclusions.set(area, inverse);
                }
                return exclusions.get(area);
            }
            this.surfaces = wet.map((area, i) => {
                const box = bounds(area);
                const excluded = dry.concat(wet.slice(i + 1)).filter(other => overlaps(box, bounds(other)));
                const above = area.rows && !area.edges?.length ? excluded.filter(other => other.rows) : [];
                const mask = paintMask(area, above);
                const holes = excluded.filter(other => !above.includes(other)).map(outside);
                const path = mask === area ? paths.get(area) : footprint(mask);
                return {area, box, mask, wetPixels: wetPixels(mask), path, holes,
                    shelves: area.paint ? [1, 3, 7].map(n => footprint(area, n)) : []};
            });
            this.sources = sources.map(s => ({...s, box: {x: s.area.x * tile, y: (s.area.y + s.area.height) * tile,
                w: s.area.width * tile, h: s.area.height * tile / 2}}));
            this.reflectionLayers = new Map();
            this.byId = new Map(this.surfaces.map(s => [s.area.id, s]));
            this.waists = new WeakMap();
            this.actors = new Map();
            this.stoneImpacts = new Map();
            this.marks = [];
        }
        standingWaist(sprite, groundOffset) {
            if (!sprite?.image || !sprite.animationData?.idle_down) return 10;
            if (this.waists.has(sprite)) return this.waists.get(sprite);
            let drop = 10;
            try {
                const canvas = this.measureCanvas ||= new OffscreenCanvas(1,1);
                drop = root.WaterSurfaces.standingWaist(canvas, sprite, groundOffset);
            } catch (_) { /* A cross-origin sheet can still render with the standard Looper waist. */ }
            this.waists.set(sprite, drop);
            return drop;
        }
        prepare(view, sprites) {
            const bob = !view.reducedMotion && Math.sin(view.healthTime / 290) > .4 ? 1 : 0;
            for (const actor of view.entityData) if (actor.immersion !== undefined) {
                const waist = this.standingWaist(sprites[actor.waterBody], actor.groundOffsetY || 0);
                if (view.waterEffects?.refraction !== false) actor.submerged = [];
                immerse(actor, actor.immersion, view.scale, actor.immersion > .75 ? bob : 0, waist, actor.submerged);
            }
        }
        mark(type, x, y, now, dx = 0, dy = 0) {
            this.marks.push({type, x, y, now, dx, dy});
            if (this.marks.length > 96) this.marks.shift();
        }
        track(actors, now, reduced) {
            if (reduced) { this.marks.length = 0; this.actors.clear(); return; }
            const seen = new Set();
            this.marks = this.marks.filter(m => now >= m.now && now - m.now < 950);
            for (const actor of actors) {
                if (actor.waterActor == null) continue;
                // A sprite with its own painted waterline still leaves a wake.
                const id = actor.waterActor, x = actor.waterX, y = actor.waterY, wet = actor.waterArea != null;
                seen.add(id);
                const last = this.actors.get(id), dx = x - (last?.x ?? x), dy = y - (last?.y ?? y);
                const distance = Math.hypot(dx, dy);
                const next = {x, y, wet, now, travel: 0, lastMark: now};
                if (last && now >= last.now && now - last.now < 250 && distance <= 24) {
                    next.lastMark = last.lastMark;
                    if (wet !== last.wet) {
                        // Point the crest into the water on entry and exit, leaving the ring at contact.
                        const direction = distance ? (wet ? 1 : -1) / distance : 0;
                        this.mark('splash', wet ? x : last.x, wet ? y : last.y, now, dx * direction, dy * direction);
                        next.lastMark = now;
                    } else if (wet && distance > 0) {
                        next.travel = last.travel + distance;
                        if (next.travel >= 7) {
                            this.mark('wake', x, y, now, dx / distance, dy / distance);
                            next.travel %= 7;
                            next.lastMark = now;
                        }
                    } else if (wet && now - last.lastMark > 1550) {
                        this.mark('idle', x, y, now);
                        next.lastMark = now;
                    } else next.travel = last.travel;
                }
                this.actors.set(id, next);
            }
            for (const id of this.actors.keys()) if (!seen.has(id)) this.actors.delete(id);
        }
        stone(arcs, now, reduced, id = 'local') {
            if (!arcs?.length) return;
            let progress = this.stoneImpacts.get(id);
            if (progress?.start !== arcs[0].start) {
                progress = {start: arcs[0].start, impacts: 0};
                this.stoneImpacts.set(id, progress);
            }
            // Advance by timestamps so even a skipped render frame emits each impact just once.
            while (progress.impacts < arcs.length && arcs[progress.impacts].end <= now) {
                const {endX, endY, end} = arcs[progress.impacts++];
                if (!reduced && now - end < 950) this.mark('splash', endX, endY, end);
            }
            const arc = arcs[progress.impacts];
            if (!arc || now < arc.start) return;
            const p = (now - arc.start) / (arc.end - arc.start);
            return {x: Math.round(arc.x + (arc.endX - arc.x) * p), y: Math.round(arc.y + (arc.endY - arc.y) * p),
                height: reduced ? 0 : Math.round(arc.height * 4 * p * (1 - p))};
        }
        // A slow frame elsewhere (or a background tab) isn't a reason to
        // change the ocean. Require two slow seconds with measurable ocean
        // work, and a longer run near the 60 Hz target before restoring it.
        sampleOcean(time, cost) {
            const q = this.quality;
            if (!q || time <= q.last || time - q.last > 250) {
                this.quality = {start: time, last: time, frames: 0, cost: 0, streak: 0, low: false};
                return;
            }
            q.last = time;
            q.frames++;
            q.cost += Math.min(cost, 16);
            const elapsed = time - q.start;
            if (elapsed < 1000) return;
            const fps = q.frames * 1000 / elapsed;
            const change = q.low ? fps >= 55 : fps < 45 && q.cost / q.frames >= 1;
            q.streak = change ? q.streak + 1 : 0;
            if (q.streak >= (q.low ? 8 : 2)) {
                q.low = !q.low;
                q.streak = 0;
            }
            q.start = time;
            q.frames = q.cost = 0;
        }
        ground(ctx, view, sheet, drawPart, externalOcean = false) {
            const screen = {x: terrainOrigin(view.cameraX), y: terrainOrigin(view.cameraY), w: ctx.canvas.width, h: ctx.canvas.height};
            const visible = this.surfaces.filter(surface => overlaps(screen, surface.box));
            if (!visible.length) {
                this.releaseUnusedReflections(screen);
                this.quality = null;
                this.actors.clear();
                this.marks.length = 0;
                return;
            }
            const now = view.healthTime, tick = view.reducedMotion ? 0 : Math.floor(now / 125);
            const options = view.waterEffects || {};
            const reflect = options.reflections !== false;
            const sky = reflect && view.ambienceEnabled !== false && reflectedSky(view);
            // Leave explicit Living World comparisons and frozen frames alone.
            const clock = !view.waterEffects && !view.reducedMotion && root.performance;
            let oceanCost = null;
            this.track(options.wakes === false ? [] : view.entityData, now, view.reducedMotion);
            const stones = view.stones || [];
            const activeStones = new Set(stones.map(([id]) => id));
            for (const id of this.stoneImpacts.keys()) if (!activeStones.has(id)) this.stoneImpacts.delete(id);
            const flyingStones = stones.map(([id, arcs]) => this.stone(arcs, now, view.reducedMotion, id));

            ctx.save();
            ctx.translate(-screen.x, -screen.y);
            for (const surface of visible) {
                const {area, box, holes, shelves} = surface;
                const path = visiblePath(surface, screen);
                if (!path) continue;
                const replaced = externalOcean && area.kind === 'ocean';
                const ocean = !replaced && area.kind === 'ocean' && (this.ocean ||= new root.Ocean());
                const start = ocean && clock && clock.now();
                const low = Boolean(ocean && clock && this.quality?.low);
                // Atlases without matching shore art keep their original animated
                // ocean beneath the fish, caustics and reflections.
                const coast = ocean && options.tide !== false && area.edges?.length > 0;
                ctx.save();
                ctx.clip(coast ? ocean.withEdges(surface, path) : path);
                for (const hole of holes) ctx.clip(hole, 'evenodd');
                if (area.paint) {
                    ctx.fillStyle = '#4e7869'; ctx.fill(path);
                    ctx.fillStyle = '#78af9d'; ctx.fill(shelves[0]);
                    ctx.fillStyle = '#67a8ac'; ctx.fill(shelves[1]);
                    ctx.fillStyle = '#4f94ab'; ctx.fill(shelves[2]);
                    // Broken sky bands give the pool depth, with the darkest water under the far bank.
                    ctx.save(); ctx.clip(shelves[1]);
                    const bandLeft = Math.max(box.x, Math.floor(screen.x / 4) * 4), bandRight = Math.min(box.x + box.w, screen.x + screen.w);
                    for (let x = bandLeft; x < bandRight; x += 4) {
                        const d = Math.round(2 * Math.sin(x / 13) + Math.sin(x / 6));
                        ctx.fillStyle = '#43869e'; ctx.fillRect(x, box.y, 4, Math.round(box.h * .51) + d);
                        ctx.fillStyle = '#3d7d95'; ctx.fillRect(x, box.y, 4, Math.round(box.h * .23) + d);
                    }
                    ctx.restore();
                }
                if (ocean) ocean.draw(ctx, surface, screen, view, this.marks, coast, low);
                const roughness = Math.min(1, (area.flow ? .45 : 0) + (view.rain || 0));
                if (reflect) this.drawScenery(ctx, box, screen, sheet, tick, roughness, surface.wetPixels);
                for (const actor of view.entityData) {
                    if (!(actor.waterMirror && reflect) && !actor.submerged?.length) continue;
                    const silhouette = mirrorBounds(actor, view);
                    if (overlaps(silhouette, box)) this.drawMirror(ctx, actor, view.scale, tick, drawPart, reflect, roughness, silhouette);
                }
                if (!replaced) this.surfaceDetails(ctx, area, box, screen, tick, view.reducedMotion ? 0 : view.parallaxTime, surface.wetPixels, low, sky);
                if (options.refraction !== false) this.ripples(ctx, screen, area, now);
                for (const mark of this.marks) {
                    if (options.wakes !== false || mark.type === 'splash') this.drawMark(ctx, mark, area, now);
                }
                if (coast) ocean.drawEdges(ctx, area.edges, screen, sheet, this.columns, view);
                ctx.restore();
                if (ocean && clock) oceanCost = (oceanCost ?? 0) + (clock.now() - start);
            }
            this.releaseUnusedReflections(screen);
            if (oceanCost === null) this.quality = null;
            else this.sampleOcean(view.parallaxTime, oceanCost);
            for (const stone of flyingStones) {
                if (!stone) continue;
                const {x, y, height} = stone;
                ctx.fillStyle = '#15396999'; ctx.fillRect(x - 2, y, 5, 1);
                ctx.fillStyle = '#283248'; ctx.fillRect(x - 2, y - height - 2, 5, 3);
                ctx.fillStyle = '#f9f4d0'; ctx.fillRect(x - 1, y - height - 2, 3, 1);
            }
            ctx.restore();
        }
        // Refract the scene under the moving front, including other ripples. Take
        // a small, bounded copy per impact, never a full viewport or CPU readback.
        ripples(ctx, screen, area, now) {
            let count = 0;
            for (let i = this.marks.length - 1; i >= 0 && count < 6; i--) {
                const m = this.marks[i];
                if (m.type !== 'splash' || shore(area, m.x, m.y) < -1) continue;
                const p = (now - m.now) / 950;
                const r = Math.round(4 + 30 * p), cx = Math.round(m.x), cy = Math.round(m.y);
                if (cx + r < screen.x || cy + r < screen.y || cx - r >= screen.x + screen.w || cy - r >= screen.y + screen.h) continue;
                count++;
                const patch = this.patch ||= new OffscreenCanvas(80, 48);
                const ink = patch.getContext('2d');
                ink.clearRect(0, 0, 80, 48);
                ink.drawImage(ctx.canvas, cx - screen.x - 40, cy - screen.y - 24, 80, 48, 0, 0, 80, 48);
                // Keep the distortion beside its source. Cross the world canvas
                // boundary once per ring, even if the two canvases use different backends.
                const ring = this.ring ||= new OffscreenCanvas(80, 48);
                const ripple = ring.getContext('2d');
                ripple.clearRect(0, 0, 80, 48);
                ripple.globalAlpha = 1 - p;
                for (let y = -Math.floor(r / 2); y <= r / 2; y++) {
                    const edge = Math.round(Math.sqrt(r * r - 4 * y * y));
                    const w = Math.min(r, 4 + Math.round(10 / (edge + 1)));
                    for (const side of [-1, 1]) {
                        const x = side * edge - Math.floor(w / 2);
                        ripple.drawImage(patch, 40 + x - side * 2, 24 + y - Math.sign(y), w, 1, 40 + x, 24 + y, w, 1);
                        ripple.fillStyle = y < 0 ? '#99fffb99' : '#13589080';
                        ripple.fillRect(40 + edge * side, 24 + y, 2, 1);
                    }
                }
                ctx.drawImage(ring, cx - 40, cy - 24);
            }
        }
        releaseUnusedReflections(screen) {
            for (const [box, layer] of this.reflectionLayers) {
                if (layer.screen === screen) continue;
                layer.canvas.width = layer.canvas.height = 0;
                this.reflectionLayers.delete(box);
            }
        }
        drawScenery(ctx, box, screen, sheet, tick, roughness = 0, wet) {
            if (this.sheet !== sheet) {
                for (const s of this.sources) s.image = null;
                this.sheet = sheet;
            }
            // Only pad the raster. Keep offscreen sources from rippling into
            // view before their banks appear.
            const sources = this.sources.filter(s => overlaps(screen, s.box) && overlaps(box, s.box));
            ctx.globalAlpha = 1;
            if (!sources.length) return;
            const width = screen.w + 2 * reflectionPadding, height = screen.h + 2 * reflectionPadding;
            let layer = this.reflectionLayers.get(box);
            // Small reflections cost fewer draws than a viewport-sized layer.
            // Wakes and splashes change individual rows between ripple ticks.
            if (sources.reduce((bands, s) => bands + s.box.h / 2, 0) < 16 || this.marks.some(m => m.type !== 'idle') ||
                width * height > maxLayerPixels || (!layer && this.reflectionLayers.size >= maxReflectionLayers)) {
                return this.paintScenery(ctx, sources, tick, roughness, wet);
            }
            if (!layer) {
                const canvas = new OffscreenCanvas(width, height);
                layer = {canvas, ink: canvas.getContext('2d', {willReadFrequently: true})};
                this.reflectionLayers.set(box, layer);
            }
            const {canvas, ink} = layer;
            if (layer.tick !== tick || layer.sheet !== sheet || layer.roughness !== roughness ||
                canvas.width !== width || canvas.height !== height ||
                screen.x < layer.x || screen.x + screen.w > layer.x + width ||
                screen.y < layer.y || screen.y + screen.h > layer.y + height ||
                layer.sources.length !== sources.length || sources.some((s, i) => layer.sources[i] !== s)) {
                if (canvas.width !== width) canvas.width = width;
                if (canvas.height !== height) canvas.height = height;
                const x = screen.x - reflectionPadding, y = screen.y - reflectionPadding;
                ink.clearRect(0, 0, width, height);
                ink.imageSmoothingEnabled = false;
                ink.save();
                ink.translate(-x, -y);
                const painted = this.paintScenery(ink, sources, tick, roughness, wet);
                ink.restore();
                Object.assign(layer, {x, y, tick, sheet, roughness, sources, painted});
            }
            layer.screen = screen;
            if (layer.painted) ctx.drawImage(canvas, layer.x, layer.y);
        }
        paintScenery(ctx, sources, tick, roughness, wet) {
            let painted = false;
            for (const source of sources) {
                const {x, y, w, h} = source.box;
                for (let row = 0; row < h; row += 2) {
                    const disturbed = this.marks.some(m => m.type !== 'idle' && Math.abs(m.y - y - row) < 6 && m.x >= x - 5 && m.x < x + w + 5);
                    const chop = disturbed ? 1 : roughness;
                    const offset = reflectionShift(y + row, row, tick, chop);
                    const band = row > 6 && (y + row) % 10 === 0 ? 1 : 2;
                    // A current can cover the underlying water. Test the displaced
                    // strip so even one pixel rippling past a bank still appears.
                    if (wet && !wet(x + offset, y + row, w, band)) continue;
                    const image = source.image ||= reflectionBitmap(source, this.sheet, this.columns);
                    ctx.globalAlpha = (.84 - .50 * row / h) * reflectionClarity(chop);
                    ctx.drawImage(image, 0, row, w, band, x + offset, y + row, w, band);
                    painted = true;
                }
            }
            ctx.globalAlpha = 1;
            return painted;
        }
        drawMirror(ctx, actor, scale, tick, drawPart, reflect = true, roughness = 0, {x, y} = mirrorBounds(actor)) {
            const depth = actor.immersion ?? 0;
            const opacity = actorOpacity(actor) * (.48 - .32 * depth) * reflectionClarity(roughness);
            if (opacity === 0) return;
            const canvas = this.actorMirror ||= new OffscreenCanvas(64, 84), ink = canvas.getContext('2d', {willReadFrequently: true});
            ink.clearRect(0, 0, 64, 84);
            ink.save();
            ink.imageSmoothingEnabled = false;
            ink.translate(32 + actor.translateX / scale - actor.waterX, 60 + actor.translateY / scale - actor.waterY);
            ink.scale((actor.scaleX || 1) / scale, (actor.scaleY || 1) / scale);
            for (const part of actor.submerged || actor.drawData) {
                if (!part.renderAbove && part.spriteName !== 'shadow16') drawPart(ink, actor, part, scale);
            }
            ink.restore();
            ink.globalCompositeOperation = 'source-atop';
            ink.fillStyle = reflectedTint;
            ink.fillRect(0, 0, 64, 84);
            ink.globalCompositeOperation = 'source-over';
            // Close to the surface, only the nearest few pixels show through the swimmer's ripples.
            const length = reflect ? Math.round(actorMirror.height * (1 - .65 * depth)) : 0;
            for (let row = 0; row < length; row++) {
                if (row > 5 && row % 4 === 1) continue;
                ctx.globalAlpha = opacity * (1 - row / length);
                const shift = reflectionShift(y + row, row, tick, roughness);
                ctx.drawImage(canvas, 0, 58 - row * 2, 64, 2, x + shift, y + row, 64, 1);
            }
            if (actor.submerged?.length) for (let row = 0; row < 12; row++) {
                ctx.globalAlpha = actorOpacity(actor) * (.58 - row * .045);
                const drift = Math.round(Math.sin(row * .72 + tick * .6) * (1 + row * .12));
                ctx.drawImage(canvas, 0, 60 + row, 64, 1, x + drift, y + row, 64, 1);
            }
            ctx.globalAlpha = 1;
        }
        surfaceDetails(ctx, area, box, screen, tick, time, wet, low, sky) {
            const flow = currents[area.flow];
            const [dx, dy] = flow || [0, 0];
            const cell = flow ? 20 : 26;
            const distance = flow ? Math.floor(time * currentSpeed / 1000) : 0;
            const offsetX = dx * distance, offsetY = dy * distance;
            const left = Math.max(box.x, screen.x), top = Math.max(box.y, screen.y);
            const right = Math.min(box.x + box.w, screen.x + screen.w), bottom = Math.min(box.y + box.h, screen.y + screen.h);
            // Include partial crests and current tails outside the viewport.
            const margin = sky && !low ? 22 : 10;
            const firstX = Math.floor((left - offsetX - margin) / cell);
            const firstY = Math.floor((top - offsetY - margin) / cell);
            for (let gy = firstY; gy * cell + offsetY < bottom + margin; gy++) {
                for (let gx = firstX; gx * cell + offsetX < right + margin; gx++) {
                    const seed = grain(gx, gy);
                    if (low && seed % 3) continue;
                    const light = wrap(tick + seed % 57, 24);
                    if (!flow && !area.paint && light >= 8) continue;
                    const x = gx * cell + seed % (cell - 3) + offsetX;
                    const y = gy * cell + (seed >>> 8) % (cell - 3) + offsetY;
                    const glint = sky && !low && light < 8;
                    if (wet) {
                        const visible = glint ? wet(x - 18, y - 7, 40, 16)
                            : flow ? wet(x - 7, y - 7, 18, 16) : wet(x, y, 5, 2);
                        if (!visible) continue;
                    }
                    if (area.paint && !flow) {
                        const edge = shore(area, x + .5, y + .5);
                        if (edge > 1 && edge < 8) {
                            ctx.fillStyle = '#4e8c90'; ctx.fillRect(x, y, 4, 2);
                            ctx.fillStyle = '#83b4aa'; ctx.fillRect(x + 1, y, 2, 1);
                            ctx.fillStyle = '#76aaa2'; ctx.fillRect(x + 5, y - 2, 2, 1);
                        }
                    }
                    if (flow) {
                        // Thin, broken wakes behind the brighter tips. Keep surface glints
                        // horizontal even where the current runs towards the camera.
                        const trail = 4 + seed % 4;
                        ctx.fillStyle = 'rgba(126,232,213,.38)';
                        ctx.fillRect(x - dx * trail, y - dy * trail, dy ? 2 : 4, 1);
                        ctx.fillRect(x - dx * 3 + 1, y - dy * 3 + 1, 1, 1);
                    }
                    if (flow && seed % 7 === 0) {
                        ctx.fillStyle = '#bfc277'; ctx.fillRect(x, y, 3, 1);
                        ctx.fillStyle = '#819653'; ctx.fillRect(x + 1, y - 1, 2, 1);
                    } else if (light < 8 || flow) {
                        if (glint) {
                            const peak = 1 - Math.abs(light - 3.5) / 4;
                            const reach = 6 + (seed >>> 4) % 9 + Math.round(peak * 6);
                            ctx.globalAlpha = sky.strength * peak;
                            ctx.drawImage(sky.glint, x + 2 - reach, y - 6, 2 * reach, 14);
                            ctx.globalAlpha = 1;
                        }
                        ctx.fillStyle = flow ? 'rgba(187,229,216,.68)' : 'rgba(190,230,210,.58)';
                        ctx.fillRect(x, y, light < 4 ? 5 : 3, 1);
                        if (light < 3) ctx.fillRect(x + 2, y + 1, 1, 1);
                    }
                }
            }
        }
        drawMark(ctx, mark, area, now, splash) {
            if (shore(area, mark.x, mark.y) < -1) return;
            const p = (now - mark.now) / 950, flow = currents[area.flow] || [0, 0];
            const x = Math.round(mark.x + flow[0] * p * 5), y = Math.round(mark.y + flow[1] * p * 5);
            if (mark.type === 'splash' && now - mark.now < frameMs * foam.length) {
                const frame = Math.floor((now - mark.now) / frameMs);
                const reach = Math.min(7, 2 + frame * 2);
                ctx.drawImage(splash || (splashSheet ||= bakeSplash()), frame * frameWidth, 0, frameWidth, frameHeight,
                    x + Math.round(mark.dx * reach) - frameWidth / 2, y + Math.round(mark.dy * reach) - frameHeight + 2,
                    frameWidth, frameHeight);
            }
            ctx.fillStyle = 'rgba(211,240,222,' + ((1 - p) * .8) + ')';
            if (mark.type === 'wake') {
                for (const side of [-1, 1]) for (let i = 1; i < 5; i++) {
                    const back = i + p * 3, spread = side * (i + 2 + 4 * p);
                    ctx.fillRect(x + Math.round(-mark.dx * back - mark.dy * spread),
                        y + Math.round(-mark.dy * back + mark.dx * spread * .65), 2, 1);
                }
            } else {
                const radius = (mark.type === 'splash' ? 4 : 2) + Math.round(p * (mark.type === 'splash' ? 11 : 7));
                for (let i = 0; i < 24; i++) {
                    if ((i + radius) % 7 < 2) continue;
                    const angle = i * Math.PI / 12;
                    ctx.fillRect(x + Math.round(Math.cos(angle) * radius), y + Math.round(Math.sin(angle) * radius * .47), 2, 1);
                }
            }
        }
        contact(ctx, actor, view) {
            const x = waterAnchor(actor.waterX, view.cameraX), y = waterAnchor(actor.waterY, view.cameraY);
            ctx.save();
            ctx.scale(view.scale, view.scale);
            ctx.translate(-terrainOrigin(view.cameraX), -terrainOrigin(view.cameraY));
            const surface = this.byId.get(actor.waterArea);
            if (surface && actor.immersion < .55) {
                ctx.clip(surface.clip?.path || surface.path);
                for (const hole of surface.holes) ctx.clip(hole, 'evenodd');
            }
            ctx.globalAlpha = actorOpacity(actor) * Math.min(1, actor.immersion * 3);
            ctx.fillStyle = '#427f8d'; ctx.fillRect(x - 5, y, 10, 1);
            ctx.fillStyle = '#c0e4d6'; ctx.fillRect(x - 4, y, 3, 1); ctx.fillRect(x + 2, y, 3, 1);
            ctx.fillRect(x - 6, y - 1, 2, 1); ctx.fillRect(x + 5, y - 1, 2, 1);
            ctx.restore();
        }
    }
    Painter.art = {drawGlint, drawSplash, splashWidth:frameWidth * foam.length, splashHeight:frameHeight, reflectionShift};
    root.WaterPainter = Painter;
}(self));
