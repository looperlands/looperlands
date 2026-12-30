(function (root, factory) {
    if (typeof define === 'function' && define.amd) define(factory);
    else if (typeof module === 'object' && module.exports) module.exports = factory();
    else root.WaterSurfaces = factory();
}(typeof self !== 'undefined' ? self : this, function () {
    'use strict';
    const tile = 16;
    const maxScenerySize = 12;
    const actorMirror = {width:64, height:14};
    const mobWaterPoses = ['wade', 'surface', 'airborne'];
    const currentSpeed = 12; // Native pixels per second.
    const currents = {east: [1, 0], west: [-1, 0], north: [0, -1], south: [0, 1]};
    function validate(areas, map) {
        const fail = message => { throw Object.assign(new Error(message), {status: 400}); };
        if (!Array.isArray(areas) || areas.length > 100) fail('Choose up to 100 water areas.');
        const ids = new Set();
        for (const a of areas) {
            if (!a || !['pond', 'stream', 'ocean', 'dry', 'reflection'].includes(a.kind)) fail('Choose a valid water area type.');
            const wet = a.kind === 'pond' || a.kind === 'stream';
            const keys = ['id', 'name', 'kind', 'x', 'y', 'width', 'height'];
            if (wet) keys.push('depth', 'paint');
            if (a.kind === 'ocean') keys.push('tiles');
            else if (a.kind !== 'reflection') keys.push('shape');
            if (a.kind === 'stream' || a.kind === 'ocean') keys.push('flow');
            if (Object.keys(a).some(k => !keys.includes(k))) fail('Unsupported water area field.');
            if (typeof a.id !== 'string' || !/^[a-zA-Z][a-zA-Z0-9_-]{0,63}$/.test(a.id) || ids.has(a.id)) fail('Water areas need unique IDs.');
            ids.add(a.id);
            if (typeof a.name !== 'string' || !a.name.trim() || a.name.length > 100 || /[<>\x00-\x1f]/.test(a.name)) fail('Give each water area a plain-text name.');
            if (![a.x,a.y,a.width,a.height].every(Number.isSafeInteger) || a.x < 0 || a.y < 0 || a.width < 1 || a.height < 1 ||
                a.x + a.width > map.width || a.y + a.height > map.height) fail('Draw the water area within the map.');
            if (a.kind === 'reflection' && (a.width > maxScenerySize || a.height > maxScenerySize)) fail('Choose scenery up to 12 by 12 tiles for each reflection.');
            if (a.shape !== undefined && !['natural','oval','rect'].includes(a.shape)) fail('Choose a natural shoreline, oval or rectangle.');
            if (wet && (!['swim','wade'].includes(a.depth) || typeof a.paint !== 'boolean')) fail('Choose the water depth and artwork.');
            if ((a.kind === 'stream' || a.flow !== undefined) && (typeof a.flow !== 'string' || !Object.hasOwn(currents, a.flow))) {
                fail('Choose a valid current direction.');
            }
            if (a.kind === 'ocean' && (!Array.isArray(a.tiles) || !a.tiles.length || a.tiles.length > 256 ||
                a.tiles.some(gid => !Number.isSafeInteger(gid) || gid <= 0) || new Set(a.tiles).size !== a.tiles.length)) {
                fail('Choose between 1 and 256 distinct ocean tile IDs.');
            }
        }
    }

    // A cross section of the bank. The rendered outline and foot sampling use the same curve.
    function bankRow(a, y, inset = 0) {
        const rx = a.width * tile / 2 - inset, ry = a.height * tile / 2 - inset;
        const cx = (a.x + a.width / 2) * tile, cy = (a.y + a.height / 2) * tile;
        const v = (y - cy) / ry;
        if (rx <= 0 || ry <= 0 || Math.abs(v) >= 1) return null;
        const natural = a.shape === 'natural';
        const center = cx + (natural ? rx * (.13 * Math.sin(v * 4 + .8) + .04 * Math.sin(v * 9)) : 0);
        const radius = rx * Math.sqrt(1 - v * v) * (natural ? .87 + .07 * Math.sin(v * 7 - .6) : 1);
        return {left: Math.max(cx - rx, center - radius), right: Math.min(cx + rx, center + radius)};
    }

    function topTile(stack, foreground) {
        if (!Array.isArray(stack)) return stack;
        // Several plants can overlap. Stop at the first supporting tile so
        // a deck under the plants still blocks the water beneath it.
        let index = stack.length - 1;
        while (index >= 0 && foreground?.has(stack[index])) index--;
        return stack[index];
    }

    // Each row contains local [start, end) pairs. A dock drawn over the ocean breaks the run.
    function oceanRows(area, tiles, columns, foreground) {
        const allowed = new Set(area.tiles), rows = [];
        for (let y = 0; y < area.height; y++) {
            const row = [], offset = (area.y + y) * columns + area.x;
            for (let x = 0; x < area.width; x++) {
                if (!allowed.has(topTile(tiles[offset + x], foreground))) continue;
                if (row.length && row[row.length - 1] === x) row[row.length - 1]++;
                else row.push(x, x + 1);
            }
            rows.push(row);
        }
        return rows;
    }

    const swimDepth = 18;
    function oceanShore(area, x, y) {
        x -= area.x * tile;
        y -= area.y * tile;
        const tileY = Math.floor(y / tile);
        if (x < 0 || y < 0 || x >= area.width * tile || tileY >= area.height) return -tile;
        // Only dry ground within the wading distance can affect the waterline.
        let nearest = swimDepth;
        for (let row = Math.floor((y - swimDepth) / tile); row <= Math.floor((y + swimDepth) / tile); row++) {
            const spans = area.rows[row] || [];
            let horizontal = 0;
            for (let i = 0; i < spans.length; i += 2) {
                const left = spans[i] * tile, right = spans[i + 1] * tile;
                if (x < left) break;
                if (x < right) { horizontal = Math.min(x - left, right - x); break; }
            }
            if (row === tileY && horizontal === 0) return 0;
            const vertical = Math.max(0, row * tile - y, y - (row + 1) * tile);
            nearest = Math.min(nearest, Math.hypot(horizontal, vertical));
        }
        return nearest;
    }

    function shore(a, x, y) {
        if (a.rows) return oceanShore(a, x, y);
        const rx = a.width * tile / 2, ry = a.height * tile / 2;
        const dx = Math.abs(x - a.x * tile - rx), dy = Math.abs(y - a.y * tile - ry);
        if (a.shape === 'natural') {
            const span = bankRow(a, y);
            return span ? Math.min(x - span.left, span.right - x, ry - dy) : Math.min(rx - dx, ry - dy);
        }
        if (a.shape === 'oval') return (1 - Math.hypot(dx / rx, dy / ry)) * Math.min(rx, ry);
        return Math.min(rx - dx, ry - dy);
    }

    class Field {
        constructor(areas, map, foreground) {
            this.wet = [];
            for (const area of areas) {
                if (area.kind === 'ocean') this.wet.push({...area, rows: area.rows ?? oceanRows(area, map.data, map.width, foreground)});
                else if (area.kind === 'pond' || area.kind === 'stream') this.wet.push(area);
            }
            this.dry = areas.filter(a => a.kind === 'dry');
            this.scenery = areas.filter(a => a.kind === 'reflection');
        }
        sample(x, y) {
            // When zones overlap the last water area wins. A deck always supports dry feet.
            for (let i = this.wet.length - 1; i >= 0; i--) {
                const area = this.wet[i];
                let distance = shore(area, x, y);
                if (distance <= 0) continue;
                for (const deck of this.dry) distance = Math.min(distance, -shore(deck, x, y));
                if (distance <= 0) return null;
                return {area, depth: Math.min(1, distance / swimDepth) * (area.depth === 'wade' ? .3 : 1)};
            }
            return null;
        }
        reflectionSources(map) {
            return this.scenery.map(area => {
                const cells = [];
                for (let y = 0; y < area.height; y++) for (let x = 0; x < area.width; x++) {
                    const stack = map.data[(area.y + y) * map.width + area.x + x];
                    // Map exports store the ground first, then the prop layers in paint order.
                    const layers = Array.isArray(stack) ? stack.slice(1) : map.high?.includes(stack) ? [stack] : [];
                    if (layers.length) cells.push({x, y, layers});
                }
                return {area, cells};
            });
        }
    }

    // Measure the standing frame, so neither attack frames nor gear can move
    // the waterline. The renderer and the mob editor use the same source pixels.
    function standingWaist(canvas, sprite, groundOffset = 0) {
        const {image, animationData, width, height, sourceScale = 1, offsetY} = sprite;
        if (!image || !animationData?.idle_down) return 10;
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d', {willReadFrequently:true});
        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(image, 0, animationData.idle_down.row * height * sourceScale,
            width * sourceScale, height * sourceScale, 0, 0, width, height);
        const rgba = ctx.getImageData(0,0,width,height).data;
        let top = height, bottom = -1;
        for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
            if (rgba[(y * width + x) * 4 + 3] < 32) continue;
            top = Math.min(top, y); bottom = y; break;
        }
        return bottom > top ? Math.max(0, 15 - offsetY - groundOffset - (top + bottom + 1) / 2) : 10;
    }

    // All equipped layers share the standing foot anchor, including flipped facing and recoil.
    function immerse(actor, depth, scale, bob, waistDrop = 10, submerged) {
        const sign = actor.scaleY === -1 ? -1 : 1;
        const line = (actor.waterY - actor.translateY / scale) * scale * sign;
        const sink = Math.round(waistDrop * depth + bob) * scale * sign;
        actor.drawData = actor.drawData.filter(part => {
            if (part.renderAbove) return true;
            if (part.spriteName === 'shadow16') return false;
            delete part.shadowBody;
            part.dy += sink;
            const top = sign === 1 ? 0 : Math.max(0, line - part.dy);
            const end = sign === 1 ? Math.min(part.dH, line - part.dy) : part.dH;
            // Preserve the uncut sprite for the refracted view below the same waterline.
            if (submerged) submerged.push({...part});
            if (end <= top || part.dH <= 0) return false;
            const ratio = part.sH / part.dH;
            part.dy += top;
            part.sy += top * ratio;
            part.sH = (end - top) * ratio;
            part.dH = end - top;
            return true;
        });
    }
    return {tile, maxScenerySize, actorMirror, mobWaterPoses, currents, currentSpeed, validate, bankRow, shore, topTile, oceanRows, Field, standingWaist, immerse};
}));
