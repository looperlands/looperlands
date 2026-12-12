// Deterministic weather driven by the shared world clock; used in game and Toolkit.
(function (root, factory) {
    if (typeof module === 'object' && module.exports) module.exports = factory(() => require('./parallax-renderer-worker')());
    else root.SceneWeather = factory(() => {
        if (!root.createSceneParallax && typeof importScripts === 'function') importScripts('parallax-renderer-worker.js');
        return root.createSceneParallax();
    });
})(typeof self !== 'undefined' ? self : null, function (createParallax) {
    let clouds;
    const mod = (value, divisor) => ((value % divisor) + divisor) % divisor;
    const clamp = value => Math.max(0, Math.min(1, value));
    const smooth = value => {value = clamp(value); return value * value * (3 - 2 * value);};
    function sample(config, milliseconds, daylight = 1) {
        const result = {clearSky: 0, rain: 0, snow: 0, sunrays: 0, cloudy: 0, wind: config?.wind || 0, darkness: 0, directLight: 1};
        if (!config) return result;
        let phases = [{type: config.type, intensity: config.intensity, weight: 1}];
        if (config.mode === 'cycle' && config.sequence?.length) {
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
            else if (phase.type === 'rain' || phase.type === 'snow' || phase.type === 'sunrays' || phase.type === 'cloudy') {
                result[phase.type] += clamp(phase.intensity) * phase.weight;
            }
        }
        result.sunrays *= clamp(daylight);
        const dominant = phases[0].weight > .5 ? phases[0].type : phases[1].type;
        result.phase = result[dominant] > 0 ? dominant : 'clear';
        result.darkness = result.rain * .13 + result.cloudy * .08;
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
        const driftX = seconds * (6 + 9 * (weather.wind || 0)), driftY = seconds * 1.8;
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
            clouds ||= createParallax();
            // Use a shared world origin so crossing outdoor scene boundaries cannot
            // reposition the cloud field. The enclosing weather pass clips the scene.
            const wind = weather.wind || 0;
            const layers = [
                {width:512,height:384,factorX:.82,factorY:.88,opacity:.12,driftX:.55,driftY:.12},
                {width:384,height:320,factorX:1.28,factorY:1.2,opacity:.38,driftX:1.1,driftY:.22,offsetX:96,offsetY:64}
            ].map(layer=>({...layer,image:'/img/parallax/clouds.png',plane:'foreground',nightOpacity:1,
                opacity:layer.opacity*weather.cloudy*haze,driftX:layer.driftX+wind*2}));
            clouds.foreground(ctx,{scenes:[{x:0,y:0,w:65536,h:65536,layers}]},view);
        }
        if (weather.sunrays > .001) sunbeams(ctx, view, time, weather.sunrays);
        if (weather.rain > .001 && !view.reducedMotion) drawRain(ctx, weather, view, time, scale, width, height);
        if (weather.snow > .001 && !view.reducedMotion) drawSnow(ctx, weather, view, time, scale, width, height);
        ctx.restore();
    }

    function drawRain(ctx, weather, view, time, scale, width, height) {
        // Two batched depths. Cap at 23 × 13 cells each, without starving the
        // bottom of a large viewport. Each drop keeps its world-space seed.
        const cell = Math.max(32, Math.ceil((width + 32) / 22), Math.ceil((height + 32) / 12));
        const columns = Math.ceil((width + 32) / cell), rows = Math.ceil((height + 32) / cell);
        const wind = weather.wind || 0;
        for (let layer = 0; layer < 2; layer++) {
            const seed = layer * 23;
            const velocityY = layer ? 205 : 135, velocityX = wind * velocityY * .48;
            // Integrate the gust as a small offset. Multiplying a changing
            // velocity by an epoch timestamp would reshuffle every drop.
            const gust = time * .85 + layer * .3;
            const shiftX = time * velocityX + wind * 22 * Math.sin(gust), shiftY = time * velocityY;
            const slope = (velocityX + wind * 22 * .85 * Math.cos(gust)) / velocityY;
            const startX = Math.floor((view.cameraX - shiftX - 16) / cell), startY = Math.floor((view.cameraY - shiftY - 16) / cell);
            ctx.strokeStyle = layer ? 'rgba(207,239,255,.62)' : 'rgba(162,209,246,.39)';
            ctx.lineWidth = Math.max(1, scale * (layer ? .85 : .55));
            ctx.beginPath();
            for (let row = startY; row <= startY + rows; row++) for (let col = startX; col <= startX + columns; col++) {
                if (hash(col, row, seed + 1) > weather.rain) continue;
                const x = col * cell + hash(col, row, seed + 17) * cell + shiftX - view.cameraX;
                const y = row * cell + hash(col, row, seed + 37) * cell + shiftY - view.cameraY;
                const length = 4 + layer * 4 + hash(col, row, seed + 57) * 6;
                ctx.moveTo(x * scale, y * scale); ctx.lineTo((x + length * slope) * scale, (y + length) * scale);
            }
            ctx.stroke();
        }
    }

    function drawSnow(ctx, weather, view, time, scale, width, height) {
        const cell = 36, margin = 12;
        const columns = Math.ceil((width + 2 * margin) / cell);
        const rows = Math.ceil((height + 2 * margin) / cell);
        for (const layer of [0, 1]) {
            const seed = 91 + layer * 23;
            const shiftX = (weather.wind || 0) * (time * (10 + layer * 8) + Math.sin(time * .75) * 11);
            const shiftY = time * (12 + layer * 12);
            const startX = Math.floor((view.cameraX - shiftX - margin) / cell);
            const startY = Math.floor((view.cameraY - shiftY - margin) / cell);
            ctx.fillStyle = layer ? 'rgba(250,255,255,.83)' : 'rgba(206,229,251,.55)';
            for (let row = startY; row <= startY + rows; row++) {
                for (let col = startX; col <= startX + columns; col++) {
                    if (hash(col, row, seed) > weather.snow) continue;
                    const phase = hash(col, row, seed + 1);
                    const sway = Math.sin(time * (1 + phase) + phase * 6.28) * (3 + layer * 3);
                    const x = col * cell + phase * cell + shiftX + sway - view.cameraX;
                    const y = row * cell + hash(col, row, seed + 2) * cell + shiftY - view.cameraY;
                    const px = Math.round(x * scale), py = Math.round(y * scale);
                    if (layer && phase < .18) {
                        ctx.fillRect(px - scale, py, 3 * scale, scale);
                        ctx.fillRect(px, py - scale, scale, 3 * scale);
                    } else {
                        const size = (1 + layer) * scale;
                        ctx.fillRect(px, py, size, size);
                    }
                }
            }
        }
    }
    return {sample, draw, sunbeams, prepareCloudLight, cloudCoverAt, drawCloudLight};
});
