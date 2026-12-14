// Deterministic weather driven by the shared world clock; used in game and Toolkit.
(function (root, factory) {
    if (typeof module === 'object' && module.exports) module.exports = factory(() => require('./parallax-renderer-worker')());
    else root.SceneWeather = factory(() => {
        if (!root.createSceneParallax && typeof importScripts === 'function') importScripts('parallax-renderer-worker.js');
        return root.createSceneParallax();
    });
})(typeof self !== 'undefined' ? self : null, function (createParallax) {
    let parallax;
    const effects = {rain: 0, storm: 0, snow: 0, blizzard: 0, fog: 0, sunrays: 0, cloudy: 0};
    const mod = (value, divisor) => ((value % divisor) + divisor) % divisor;
    const clamp = value => Math.max(0, Math.min(1, value));
    const smooth = value => {value = clamp(value); return value * value * (3 - 2 * value);};
    // Random access keeps late arrivals, clock scrubbing and ground history in sync.
    // Reuse cycle durations as weights to preserve the long-run mix when switching modes.
    function pick(sequence, slot, total) {
        let ticket = hash(slot, 0, 713) * total;
        for (const phase of sequence) {
            ticket -= phase.duration;
            if (ticket < 0) return phase;
        }
        return sequence[sequence.length - 1];
    }
    const weightedPeriodSeconds = 5 * 60;
    function sample(config, milliseconds, daylight = 1) {
        const result = {...effects, clearSky: 0, wind: config?.wind || 0, darkness: 0, directLight: 1};
        if (!config) return result;
        let phases = [{type: config.type, intensity: config.intensity, weight: 1}];
        if (config.mode === 'weighted' && config.sequence?.length) {
            const seconds = milliseconds / 1000, slot = Math.floor(seconds / weightedPeriodSeconds);
            const blend = smooth(mod(seconds, weightedPeriodSeconds) / config.transition);
            const total = config.sequence.reduce((sum, phase) => sum + phase.duration, 0);
            const strength = .45 + .55 * noise(seconds / 12, 0, 781);
            phases = [slot - 1, slot].map((index, i) => {
                const phase = pick(config.sequence, index, total);
                return {type: phase.type, intensity: phase.intensity * strength, weight: i ? blend : 1 - blend};
            });
            // Integrate the two gust waves analytically. Multiplying instantaneous
            // wind by epoch time would teleport every particle on each frame.
            const bias = result.wind, range = 1 - Math.abs(bias);
            result.wind += range * (.75 * Math.cos(seconds / 19) + .25 * Math.cos(seconds / 3));
            result.windTravel = bias * seconds + range * (.75 * 19 * Math.sin(seconds / 19) + .25 * 3 * Math.sin(seconds / 3));
        } else if (config.mode === 'cycle' && config.sequence?.length) {
            const sequence = config.sequence, total = sequence.reduce((sum, phase) => sum + phase.duration, 0);
            let seconds = mod(milliseconds / 1000, total), index = 0;
            while (index < sequence.length - 1 && seconds >= sequence[index].duration) seconds -= sequence[index++].duration;
            const blend = smooth(seconds / config.transition);
            phases = [{...sequence[mod(index - 1, sequence.length)], weight: 1 - blend}, {...sequence[index], weight: blend}];
        }
        for (const phase of phases) {
            // Clear phases have zero precipitation intensity. Keep their blend
            // weight so scenery can fade out as the next weather fades in.
            if (phase.type === 'clear') result.clearSky += phase.weight;
            else if (Object.hasOwn(effects, phase.type)) {
                result[phase.type] += clamp(phase.intensity) * phase.weight;
            }
        }
        // Keep precipitation continuous as showers intensify or a blizzard eases.
        // Ground accumulation and cloud cover consume these totals.
        result.rain += result.storm;
        result.snow += result.blizzard;
        result.sunrays *= clamp(daylight);
        const dominant = phases[0].weight > .5 ? phases[0].type : phases[1].type;
        result.phase = result[dominant] > 0 ? dominant : 'clear';
        result.darkness = result.rain * .13 + result.storm * .12 + result.cloudy * .08 + result.blizzard * .1;
        // Match the enhanced renderer's warm bounce and rim light to the sky.
        // Bright gaps in broken clouds let through more sun than a rain front.
        result.directLight = 1 - clamp(result.rain + result.snow * .9 + result.cloudy * .55);
        const night = Number.isFinite(config.nightOpacity) ? clamp(config.nightOpacity) : .45;
        result.opacity = night + (1 - night) * clamp(daylight);
        return result;
    }
    function hash(x, y, seed) {
        let n = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(seed, 1274126177);
        n = Math.imul(n ^ (n >>> 13), 1274126177);
        return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
    }
    const mix = (a, b, t) => a + (b - a) * t;
    function noise(x, y, seed) {
        const col = Math.floor(x), row = Math.floor(y);
        const u = smooth(x - col), v = smooth(y - row);
        return mix(mix(hash(col, row, seed), hash(col + 1, row, seed), u),
            mix(hash(col, row + 1, seed), hash(col + 1, row + 1, seed), u), v);
    }
    function cloudBank(x, y) {
        const large = noise(x / 125, y / 95, 51);
        const lobes = noise(x / 55, y / 46, 19);
        const edge = noise(x / 27, y / 31, 32);
        return smooth((.59 * large + .32 * lobes + .09 * edge - .34) / .32);
    }
    const cloudStep = 12;
    let cloudField;
    function prepareCloudLight(viewport, weather, daylight, milliseconds, reducedMotion) {
        const density = clamp((weather?.cloudy || 0) + (weather?.rain || 0) * .85);
        const strength = Math.round(255 * clamp(daylight) * density);
        if (!strength || !viewport.width || !viewport.height) return null;
        const seconds = reducedMotion ? 0 : milliseconds / 1000;
        const driftX = reducedMotion ? 0 : seconds * 6 + 9 * (weather.windTravel ?? seconds * (weather.wind || 0)), driftY = seconds * 1.8;
        // The samples travel with the clouds. Between cell crossings the exact
        // same small bitmap slides; cameras sampling a shared world point agree.
        const col = Math.floor((viewport.x - driftX) / cloudStep) - 1;
        const row = Math.floor((viewport.y - driftY) / cloudStep) - 1;
        const width = Math.ceil(viewport.width / cloudStep) + 4;
        const height = Math.ceil(viewport.height / cloudStep) + 4;
        let field = cloudField;
        if (!field || width !== field.width || height !== field.height) {
            field = cloudField = {width, height, step: cloudStep, bank: new Uint8Array(width * height),
                values: new Uint8Array(width * height)};
        }
        field.x = col * cloudStep + driftX; field.y = row * cloudStep + driftY;
        field.daylight = clamp(daylight);
        const moved = field.col !== col || field.row !== row;
        if (moved) {
            for (let y = 0, i = 0; y < height; y++) for (let x = 0; x < width; x++, i++) {
                field.bank[i] = Math.round(255 * cloudBank((col + x) * cloudStep, (row + y) * cloudStep));
            }
            field.col = col; field.row = row;
        }
        if (moved || strength !== field.strength) {
            for (let i = 0; i < field.values.length; i++) field.values[i] = Math.round(field.bank[i] * strength / 255);
            field.strength = strength;
            field.paintDirty = true;
        }
        // A cloud-to-rain transition can change the sky colour at equal density.
        const rain = Math.round(255 * clamp((weather.rain || 0) * .85 / density));
        if (field.rain !== rain) {
            field.rain = rain;
            field.paintDirty = true;
        }
        return field;
    }
    function cloudCoverAt(field, worldX, worldY) {
        if (!field) return 0;
        const {x, y, width, height, step, values} = field;
        const u = Math.max(0, Math.min(width - 1, (worldX - x) / step));
        const v = Math.max(0, Math.min(height - 1, (worldY - y) / step));
        const col = Math.floor(u), row = Math.floor(v), next = Math.min(col + 1, width - 1);
        const i = row * width, j = Math.min(row + 1, height - 1) * width;
        return mix(mix(values[i + col], values[i + next], u - col),
            mix(values[j + col], values[j + next], u - col), v - row) / 255;
    }
    function drawCloudLight(ctx, field, cameraX, cameraY, operation = 'source-over') {
        if (!field) return;
        if (!field.canvas) {
            field.canvas = new OffscreenCanvas(field.width, field.height);
            field.context = field.canvas.getContext('2d');
            field.pixels = field.context.createImageData(field.width, field.height);
        }
        if (field.paintDirty) {
            const pixels = field.pixels.data;
            const rain = field.rain / 255;
            const red = mix(255, 74, rain), green = mix(216, 125, rain), blue = mix(143, 169, rain);
            for (let i = 0, p = 0; i < field.bank.length; i++, p += 4) {
                const bank = field.bank[i] / 255;
                const shade = .48 * smooth((bank - .14) / .82);
                const sun = .22 * (1 - smooth((bank - .02) / .57));
                const alpha = shade + sun, gap = sun / alpha;
                pixels[p] = mix(18, red, gap);
                pixels[p + 1] = mix(31, green, gap);
                pixels[p + 2] = mix(55, blue, gap);
                pixels[p + 3] = alpha * field.strength;
            }
            field.context.putImageData(field.pixels, 0, 0); field.paintDirty = false;
        }
        ctx.save();
        ctx.globalCompositeOperation = operation;
        ctx.imageSmoothingEnabled = true;
        // The weather grid's nodes coincide with texel centers.
        ctx.drawImage(field.canvas, field.x - cameraX - field.step / 2, field.y - cameraY - field.step / 2,
            field.width * field.step, field.height * field.step);
        ctx.restore();
    }
    // The ribbons step one art pixel every two rows. Quantised light bands
    // and a broken edge keep the canopy gaps crisp at every display scale.
    function sunbeams(ctx, view, time, intensity) {
        const scale = view.scale || 1, width = ctx.canvas.width / scale, height = ctx.canvas.height / scale;
        const anchor = Math.round(view.cameraX * .25 + view.cameraY * .125);
        const spacing = 164, start = Math.floor(anchor / spacing);
        const end = Math.ceil((anchor + width + height / 2) / spacing);
        ctx.save();
        ctx.globalCompositeOperation = 'screen';
        const opacity = ctx.globalAlpha * intensity;
        for (let i = start; i <= end; i++) {
            const phase = hash(i, 2, 8) * 6.28;
            const sway = Math.sin(time * .35 + phase);
            const opening = .5 + .5 * Math.sin(time * .6 + phase);
            const origin = i * spacing - anchor + Math.round(hash(i, 3, 8) * 44 + sway * 7);
            const breadth = Math.round(12 + hash(i, 4, 8) * 10 + opening * 6);
            const length = Math.floor(height * (.62 + hash(i, 1, 8) * .27 + opening * .11));
            for (let level = 0; level < 6; level++) {
                ctx.globalAlpha = opacity * (6 - level) * (.027 + opening * .023);
                ctx.fillStyle = level < 3 ? '#ffeb9c' : '#ffe499';
                ctx.beginPath();
                const from = 2 * Math.floor(length * level / 12), to = 2 * Math.floor(length * (level + 1) / 12);
                for (let y = from; y < to; y += 2) {
                    const x = origin - y / 2, fringe = (y / 2 + i) & 3;
                    ctx.rect(x * scale, y * scale, (breadth + fringe) * scale, 2 * scale);
                    ctx.rect((x + breadth + 6) * scale, y * scale, 4 * scale, 2 * scale);
                    if (level < 4) ctx.rect((x + breadth + 20) * scale, y * scale, 9 * scale, 2 * scale);
                    if (fringe === 1) ctx.rect((x - 3) * scale, y * scale, scale, scale);
                }
                ctx.fill();
            }
        }
        ctx.restore();
    }
    function drawLayers(ctx, view, layers, travel) {
        if (travel !== undefined && !view.reducedMotion) {
            for (const layer of layers) {
                layer.offsetX = (layer.offsetX || 0) + mod(travel * layer.windScale, layer.width);
                layer.driftX = layer.baseDrift || 0;
            }
        }
        parallax ||= createParallax();
        // A shared world origin keeps banks aligned across outdoor scene boundaries.
        // The enclosing weather pass already clips to the active scene.
        parallax.foreground(ctx, {scenes: [{x: 0, y: 0, w: 65536, h: 65536, layers}]}, view);
    }

    function draw(ctx, weather, view, milliseconds) {
        if (!weather || !view || view.enabled === false) return;
        const scale = view.scale || 1, width = ctx.canvas.width / scale, height = ctx.canvas.height / scale;
        const time = view.reducedMotion ? 0 : milliseconds / 1000;
        ctx.save();
        ctx.globalAlpha *= weather.opacity ?? 1;
        if (view.bounds) {
            const b = view.bounds;
            ctx.beginPath(); ctx.rect((b.x - view.cameraX) * scale, (b.y - view.cameraY) * scale, b.w * scale, b.h * scale); ctx.clip();
        }
        // As direct daylight takes over, the shadow of the bank replaces the
        // old foreground haze. Fade through dawn rather than popping it off.
        const haze = weather.cloudLight ? 1 - smooth(weather.cloudLight.daylight / .4) : 1;
        if (weather.cloudy * haze > .001) {
            const wind = weather.wind || 0;
            const layers = [
                {width:512,height:384,factorX:.82,factorY:.88,opacity:.12,driftX:.55,driftY:.12},
                {width:384,height:320,factorX:1.28,factorY:1.2,opacity:.38,driftX:1.1,driftY:.22,offsetX:96,offsetY:64}
            ].map(layer=>({...layer,image:'/img/parallax/clouds.png',plane:'foreground',nightOpacity:1,
                opacity:layer.opacity*weather.cloudy*haze,baseDrift:layer.driftX,windScale:2,driftX:layer.driftX+wind*2}));
            drawLayers(ctx, view, layers, weather.windTravel);
        }
        if (weather.fog > .001 || weather.blizzard > .001) {
            const mist = (weather.fog || 0) + (weather.blizzard || 0) * .75;
            ctx.fillStyle = 'rgba(190,213,225,' + mist * .16 + ')';
            ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height);
            const bank = {image: '/img/parallax/mist.png', plane: 'foreground', nightOpacity: 1};
            const wind = weather.wind || 0;
            drawLayers(ctx, view, [
                {...bank, width: 448, height: 304, factorX: .92, factorY: .92, opacity: mist * .6,
                    windScale: 12, driftX: wind * 12, driftY: .55},
                {...bank, width: 352, height: 176, factorX: 1.12, factorY: 1.12, opacity: mist * .49,
                    windScale: 24, driftX: wind * 24, driftY: -.3, offsetX: 129, offsetY: 53}
            ], weather.windTravel);
        }
        if (weather.sunrays > .001) sunbeams(ctx, view, time, weather.sunrays);
        if (weather.storm > .001) {
            ctx.fillStyle = 'rgba(25,41,81,' + weather.storm * .18 + ')';
            ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height);
        }
        // Crossfade fixed-speed fields. Scaling velocity by a changing intensity
        // would jump particles across the map at server-epoch timestamps.
        if (weather.rain > .001 && !view.reducedMotion) {
            if (view.rainSurface) {
                surfaceRain(ctx, view, time, weather);
            } else {
                const travel = weather.windTravel ?? time * weather.wind;
                drawRain(ctx, view, time, weather.rain, weather.wind * 42, 110, travel * 42, 3, 0);
                drawRain(ctx, view, time, weather.rain, weather.wind * 65, 165, travel * 65, 3, 3);
                if (weather.storm > .001) {
                    const speed = weather.windTravel === undefined ? drivingWind(weather.wind) : weather.wind * 180;
                    drawRain(ctx, view, time, weather.storm, speed, 235, weather.windTravel === undefined ? time * speed : travel * 180, 6, 6);
                }
            }
        }
        if (weather.snow > .001 && !view.reducedMotion) drawSnow(ctx, weather, view, time, scale, width, height);
        ctx.restore();
    }

    const drivingWind = wind => (wind < 0 ? -1 : 1) * (90 + Math.abs(wind) * 90);

    // Opaque clouds and distant branches painted into Burrwood's Clouds
    // layer are part of the view below the canopy bridges.
    function burrwoodBackdrop(gid) {
        return gid >= 1698 && gid <= 1700 || gid >= 3009 && gid <= 3470 && (gid - 1) % 64 < 14;
    }

    // A bridge or grass lip can cover just part of a sky cutout. Merge the
    // 16-bit rows once per retained cell without altering shared tile masks.
    function rainContacts(mapId, columns) {
        const cells = new Map();
        return {
            add(cell, gid, rows) {
                if (mapId === 'burrwood' && burrwoodBackdrop(gid)) return;
                const existing = cells.get(cell);
                if (!existing) cells.set(cell, rows.slice());
                else for (let i = 0; i < 16; i++) existing[i] |= rows[i];
            },
            has(x, y) {
                const cell = Math.floor(y / 16) * columns + Math.floor(x / 16);
                const rows = cells.get(cell);
                return !rows || Boolean(rows[y % 16] & (1 << (x % 16)));
            }
        };
    }

    // Anchor a short flight to its landing pixel. The same world cell and
    // impact time drive both the falling streak and its crown of droplets.
    function surfaceRain(ctx, view, time, weather) {
        const {face, width: stride, x: left, y: top} = view.rainSurface;
        const {cameraX, cameraY, scale = 1} = view;
        const width = ctx.canvas.width / scale, height = ctx.canvas.height / scale;
        const reach = weather.storm > .001 ? 100 : 44;
        const cell = Math.max(14, Math.ceil(Math.sqrt((width + 2 * reach) * (height + 120) / 550)));
        const firstX = Math.floor((cameraX - reach) / cell), lastX = Math.floor((cameraX + width + reach) / cell);
        const firstY = Math.floor((cameraY - 5) / cell), lastY = Math.floor((cameraY + height + 120) / cell);
        const period = .78, flight = .55;
        ctx.lineWidth = Math.max(1, scale * .5);
        for (let layer = 0; layer < (weather.storm > .001 ? 2 : 1); layer++) {
            const intensity = layer ? weather.storm : weather.rain;
            const speed = layer ? 215 : 155, wind = weather.wind * (layer ? 160 : 65);
            ctx.strokeStyle = layer ? 'rgba(204,230,255,.55)' : 'rgba(186,221,248,.42)';
            ctx.beginPath();
            for (let row = firstY; row <= lastY; row++) for (let col = firstX; col <= lastX; col++) {
                const phase = time / period + hash(col, row, 413 + layer);
                const seed = Math.floor(phase) * 8 + layer * 4;
                if (hash(col, row, seed) > intensity) continue;
                const x = col * cell + Math.floor(hash(col, row, seed + 1) * cell);
                const y = row * cell + Math.floor(hash(col, row, seed + 2) * cell);
                const at = (y - top) * stride + x - left, z = face[at] || 0;
                // On vertical walls screen Y + elevation is constant. Only
                // exposed rims, slopes, flat tops and open ground catch rain.
                if (z && face[at - 3 * stride] >= z + 3) continue;
                const age = (phase - Math.floor(phase)) * period - flight;
                const px = x - cameraX, py = y - cameraY;
                if (age < 0) {
                    const vx = px + wind * age, vy = py + speed * age;
                    const head = (Math.floor(y + speed * age) - top) * stride + Math.floor(x + wind * age) - left;
                    if (face[head] > z - speed * age) continue;
                    const length = Math.min(flight + age, .035 + hash(col, row, seed + 3) * .035);
                    ctx.moveTo((vx - wind * length) * scale, (vy - speed * length) * scale);
                    ctx.lineTo(vx * scale, vy * scale);
                } else if (age < .18) {
                    if (!z && view.rainGroundAt?.(x, y) === false) continue;
                    const t = age / .18, spread = Math.round(1 + t * 4);
                    const lift = Math.round(4 * t * (1 - t) * (z ? 4 : 2));
                    const cx = Math.round(px), cy = Math.round(py);
                    ctx.fillStyle = 'rgba(208,239,255,' + ((z ? .94 : .62) * (1 - t)) + ')';
                    if (t < .45) ctx.fillRect((cx - 1) * scale, cy * scale, 3 * scale, scale);
                    ctx.fillRect((cx - spread) * scale, (cy - lift) * scale, scale, scale);
                    ctx.fillRect((cx + spread) * scale, (cy - lift) * scale, scale, scale);
                }
            }
            ctx.stroke();
        }
    }

    function drawRain(ctx, view, time, intensity, velocityX, velocityY, shiftX, count, seed) {
        const scale = view.scale || 1;
        const width = ctx.canvas.width / scale + 40, height = ctx.canvas.height / scale + 40;
        // Spread the same drop budget over wide views instead of cutting off the bottom.
        const cell = Math.max(64, Math.ceil(Math.sqrt(width * height / 70)));
        const shiftY = time * velocityY;
        const startX = Math.floor((view.cameraX - shiftX - 20) / cell), startY = Math.floor((view.cameraY - shiftY - 20) / cell);
        const columns = Math.ceil(width / cell), rows = Math.ceil(height / cell);
        ctx.strokeStyle = 'rgba(183,211,232,' + ((seed ? .16 : .07) + intensity * (seed ? .28 : .16)) + ')';
        ctx.lineWidth = Math.max(1, scale * (seed ? .85 : .55));
        ctx.beginPath(); let drawn = 0;
        for (let row = startY; row <= startY + rows; row++) for (let col = startX; col <= startX + columns; col++) {
            for (let n = seed; n < seed + count; n++) {
                if (hash(col, row, n + 1) > intensity || drawn++ >= count * 100) continue;
                const x = col * cell + hash(col, row, n + 17) * cell + shiftX - view.cameraX;
                const y = row * cell + hash(col, row, n + 37) * cell + shiftY - view.cameraY;
                const streak = (5 + hash(col, row, n + 57) * 7) / 150;
                ctx.moveTo(x * scale, y * scale); ctx.lineTo((x + streak * velocityX) * scale, (y + streak * velocityY) * scale);
            }
        }
        ctx.stroke();
    }

    function drawSnow(ctx, weather, view, time, scale, width, height) {
        const margin = 12;
        for (let layer = 0; layer < (weather.blizzard > .001 ? 3 : 2); layer++) {
            const gust = layer === 2;
            const cell = gust ? 22 : 36;
            const columns = Math.ceil((width + 2 * margin) / cell);
            const rows = Math.ceil((height + 2 * margin) / cell);
            const seed = 91 + layer * 23;
            const shiftX = weather.windTravel !== undefined ? weather.windTravel * (gust ? 180 : 10 + layer * 8)
                : time * (gust ? drivingWind(weather.wind) : weather.wind * (10 + layer * 8));
            const shiftY = time * (gust ? 56 : 12 + layer * 12);
            const startX = Math.floor((view.cameraX - shiftX - margin) / cell);
            const startY = Math.floor((view.cameraY - shiftY - margin) / cell);
            ctx.fillStyle = layer ? 'rgba(250,255,255,.83)' : 'rgba(206,229,251,.55)';
            for (let row = startY; row <= startY + rows; row++) {
                for (let col = startX; col <= startX + columns; col++) {
                    if (hash(col, row, seed) > (gust ? weather.blizzard : weather.snow)) continue;
                    const phase = hash(col, row, seed + 1);
                    const sway = Math.sin(time * (1 + phase) + phase * 6.28) * (3 + layer * 3);
                    const x = col * cell + phase * cell + shiftX + sway - view.cameraX;
                    const y = row * cell + hash(col, row, seed + 2) * cell + shiftY - view.cameraY;
                    const size = gust ? 1 : 1 + layer;
                    ctx.fillRect(Math.round(x * scale), Math.round(y * scale), (gust ? 3 : size) * scale, size * scale);
                    if (gust) ctx.fillRect(Math.round(x * scale) + (weather.wind < 0 ? -1 : 2) * scale,
                        Math.round(y * scale) + scale, 2 * scale, scale);
                }
            }
        }
    }
    return {sample, draw, sunbeams, prepareCloudLight, cloudCoverAt, drawCloudLight, rainContacts};
});
