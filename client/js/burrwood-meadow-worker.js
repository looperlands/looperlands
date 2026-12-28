// Native-pixel ground cover on Burrwood's outdoor grass and fern floors.
(function (root, factory) {
    if (typeof module === 'object' && module.exports) module.exports = () => factory(require('./burrwood-light-worker'));
    else {
        if (!root.BurrwoodLight) importScripts('burrwood-light-worker.js');
        root.RendererExtensions.register('burrwood-meadow', factory(root.BurrwoodLight));
    }
})(typeof self !== 'undefined' ? self : null, function (light) {
    const flowers = [
        ['#bb9292', '#fff6db', '#fffef3', '#f7bc42'],
        ['#c37838', '#ffde6e', '#fff6ae', '#f7a43a'],
        ['#675399', '#b69bff', '#e7dcff', '#ffdec0'],
        ['#b65567', '#ff9988', '#ffdbc1', '#fff1aa']
    ];
    const warmLeaves = ['#296449', '#41864e', '#68a840', '#a8cf53', '#d2ea79'];
    const coolLeaves = ['#205947', '#2c8061', '#48a560', '#80c469', '#beea82'];
    const grasses = 8, variants = 6;

    // Bake three wind poses from the same seed. Only the tips bend, so roots,
    // dappled shadows and low leaves stay planted when the wind changes.
    function sprig(ctx, column, wind) {
        let seed = column + 1;
        const pick = n => {
            seed = Math.imul(seed, 1664525) + 1013904223;
            return (seed >>> 8) % n;
        };
        const dot = (x, y, color, w = 1) => {
            if (x + w <= 0 || x >= 16 || y < 0 || y >= 16) return;
            ctx.fillStyle = color;
            ctx.fillRect(column * 16 + Math.max(x, 0), (wind + 1) * 16 + y,
                Math.min(16, x + w) - Math.max(x, 0), 1);
        };
        const x = 5 + pick(6), y = 9 + pick(6);
        const petals = column < grasses ? null : flowers[Math.floor((column - grasses) / variants)];
        const leaves = column % 4 < 2 ? coolLeaves : warmLeaves;
        const broad = !petals && column % 2;
        for (let i = 0; i < 10; i++) {
            dot(x - 7 + pick(10), y + pick(4) - 2, '#25494047', 2 + pick(5));
        }
        for (let i = 0; i < 17; i++) {
            const dx = pick(11) - 5, base = y + pick(3) - 1;
            const height = 2 + pick(broad ? 8 : 5);
            const tint = pick(2);
            for (let j = 0; j < height; j++) {
                const t = j / height;
                const px = x + dx + Math.round((dx * .5 + wind) * t * t);
                dot(px, base - j, leaves[tint + Math.floor(t * 4)], j === height - 1 ? 1 : 2);
                if (broad && j > 0 && j < height - 1) dot(px - 1, base - j, leaves[1 + tint]);
            }
        }
        if (!petals) return;
        const [shadow, petal, light, pollen] = petals;
        const heads = 4 + pick(4);
        for (let i = 0; i < heads; i++) {
            const dx = i ? pick(11) - 5 : 0;
            const height = i ? 3 + pick(5) : 7 + pick(2);
            const tip = x + dx + wind, top = y - height;
            for (let j = 0; j < height; j++) {
                const px = x + Math.round(dx * .6 + (dx * .4 + wind) * j / height);
                dot(px, y - j, j > 2 ? leaves[1] : leaves[0]);
                if (j === 2) dot(px - 1, y - 3, leaves[3], 2);
            }
            dot(tip - 1, top + 1, shadow, 2);
            dot(tip - 1, top, petal, i < 2 ? 3 : 2);
            dot(tip, top - 1, light);
            if (i < 2) {
                dot(tip, top, pollen);
                dot(tip, top + 1, petal);
                if (i === 0) dot(tip - 1, top - 1, light);
            }
        }
    }

    function makeSheet() {
        const columns = grasses + variants * flowers.length;
        const image = new OffscreenCanvas(columns * 16, 48);
        const ctx = image.getContext('2d');
        for (let i = 0; i < columns; i++) {
            for (let wind = -1; wind <= 1; wind++) sprig(ctx, i, wind);
        }
        return image;
    }

    function planting(tiles, walkable) {
        // Burrwood's zero-based grass, meadow and fern floors. Reject stacked
        // props and path trims even where the cell itself is walkable.
        const clear = new Set(), occupied = new Set();
        for (const {tileid, cellid, decoration} of tiles) {
            if (occupied.has(cellid) || decoration || !walkable.cells.has(cellid)
                || !(tileid >= 0 && tileid <= 13 || tileid >= 112 && tileid <= 118)) {
                clear.delete(cellid);
            } else clear.add(cellid);
            occupied.add(cellid);
        }
        const plants = [];
        const width = walkable.columns;
        for (const cell of clear) {
            const x = cell % width, y = Math.floor(cell / width);
            const seed = Math.imul(cell ^ (cell >>> 6), 0x9e3779b1) >>> 0;
            // Irregular drifts of one dominant colour across neighbouring cells.
            const wave = Math.sin(x * .75 + Math.cos(y * .84)) + Math.cos(y * .83 + x * .26);
            const hue = Math.min(flowers.length - 1, Math.floor(2 + wave));
            const flowering = (seed >>> 24) < 161;
            const bloom = grasses + hue * variants + (seed >>> 9) % variants;
            const grass = (seed >>> 13) % grasses;
            // Stagger clusters across the grid only where the neighbouring
            // cells are clear too. No stray petals across the path or water.
            const place = (column, dx, dy) => {
                const row = Math.sign(dy) * width, side = Math.sign(dx);
                if (x + side < 0 || x + side >= width || !clear.has(cell + side)) dx = 0;
                if (!clear.has(cell + row) || (dx && !clear.has(cell + row + side))) dy = 0;
                const px = x * 16 + dx, py = y * 16 + dy;
                plants.push({x: px, y: py, source: column * 16, phase: px * .04 + py * .02,
                    butterfly: column === bloom && seed % 11 === 0});
            };
            const dx = (seed & 15) - 7, dy = ((seed >>> 4) & 15) - 7;
            place(flowering ? bloom : grass, dx, dy);
            if (flowering && clear.has(cell - 1) && x > 0) place(seed % grasses, -8, 3);
            if (clear.has(cell + width)) {
                const companion = flowering && (seed >>> 20) % 4
                    ? grasses + hue * variants + (seed >>> 17) % variants : seed % grasses;
                place(companion, -dx, dy > 0 ? -7 : 8);
            }
        }
        return plants.sort((a, b) => a.y - b.y);
    }

    // Small cream wings distinguish these insects from Burrwood's blue quest butterfly.
    function flutter(ctx, x, y, t) {
        const lift = Math.max(0, Math.sin(t * .93));
        x += Math.round(7 + lift * (15 * Math.cos(t) + 4 * Math.sin(t * 3)));
        y += Math.round(4 - lift * (10 + 3 * Math.sin(t * 4)));
        const span = Math.round(2 + Math.sin(t * (lift ? 17 : 3)));
        ctx.fillStyle = '#724535';
        ctx.fillRect(x, y, 1, 3);
        for (const dx of [-span, 1]) {
            ctx.fillStyle = '#ffa950';
            ctx.fillRect(x + dx, y, span, 2);
            ctx.fillStyle = '#fff9dc';
            ctx.fillRect(x + dx, y - 1, span, 2);
        }
    }

    let sheet, previous, plants;
    return {
        layer: 'ground',
        draw(ctx, settings, view) {
            if (view.ambienceEnabled === false || view.mapId !== settings.mapId ||
                !settings.sceneIds.includes(Number(view.sceneId)) || view.daylight == null) return;
            const opacity = (1 - light.nightOpacity(view.daylight)) * (1 - (view.snowDepth || 0));
            if (opacity <= 0) return;
            const {tiles, walkable} = view.sources;
            if (!tiles?.length || !walkable?.cells) return;
            if (tiles !== previous) {
                plants = planting(tiles, walkable);
                previous = tiles;
            }
            if (!plants.length) return;
            sheet ??= makeSheet();
            const {width, height} = ctx.canvas;
            ctx.globalAlpha = opacity;
            const still = view.reducedMotion;
            const visitors = !still && view.sunlight > .45 && view.clearSky > .5;
            for (const plant of plants) {
                const x = plant.x - view.cameraX, y = plant.y - view.cameraY;
                if (x + 16 <= 0 || x >= width || y + 16 <= 0 || y >= height) continue;
                const wind = still ? 0 : Math.round(Math.sin(view.parallaxTime * .0019 + plant.phase) * .75);
                ctx.drawImage(sheet, plant.source, (1 + wind) * 16, 16, 16, x, y, 16, 16);
                if (visitors && plant.butterfly) flutter(ctx, x, y, view.parallaxTime / 1000 + plant.phase);
            }
        }
    };
});
