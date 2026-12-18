(function (factory) {
    if (typeof module === 'object' && module.exports) module.exports = factory();
    else define([], factory);
})(function () {
    const radius = 95;
    const rad = Math.PI / 180;
    const rim = Array.from({length: 360}, (_, angle) => point(angle, radius));

    function point(angle, distance) {
        return {angle, radius: distance, x: Math.sin(angle * rad) * distance, y: -Math.cos(angle * rad) * distance};
    }

    // Clockwise degrees from twelve o'clock. Each row gives the two berry
    // varieties, then one order per guest. Unspecified berries are welcome.
    function pie(blue, red, ...orders) {
        const berries = [];
        for (const [kind, angles] of Object.entries({blue, red})) {
            for (const angle of angles) {
                // Stagger the fruit radially without changing which cut takes it.
                const radii = [50, 29, 70];
                const start = berries.length % radii.length;
                const radius = radii.slice(start).concat(radii.slice(0, start)).find(r =>
                    berries.every(b => r*r + b.radius*b.radius - 2*r*b.radius*Math.cos((angle-b.angle)*Math.PI/180) >= 17*17));
                if (!radius) throw new Error('Overlapping berries at ' + angle);
                berries.push({kind, ...point(angle, radius)});
            }
        }
        return {berries, orders};
    }

    const levels = [
        pie([28, 73, 99], [154, 222, 302], {blue: 3}, {}, {}),
        pie([14, 62, 120, 214], [39, 196, 275], {}, {blue: 0}, {}),
        pie([42, 227], [17, 81, 132, 169, 257, 305], {}, {}, {red: 3}),

        pie([175, 206, 259], [14, 86, 146, 192, 240, 312], {blue: 3}, {blue: 0}, {}),
        pie([32, 99, 155, 209, 328], [6, 126, 179, 234], {red: 0}, {}, {blue: 2}),
        pie([16, 95, 183, 223, 284], [51, 142, 204, 258, 348], {}, {total: 4}, {red: 1}),
        pie([44, 149, 190, 235, 280, 343], [6, 87, 125, 216, 312], {blue: 1}, {blue: 3}, {}),

        pie([14, 86, 131, 167, 229, 321], [30, 65, 155, 240, 278, 349], {red: 2}, {blue: 2}, {}, {blue: 1}),
        pie([4, 33, 56, 114, 198, 246], [25, 82, 147, 177, 221, 294], {blue: 2}, {red: 2}, {total: 3}, {total: 2}),
        pie([25, 82, 139, 158, 215, 287, 343], [9, 52, 126, 188, 236, 245], {total: 3}, {blue: 3}, {red: 2}, {blue: 2}),
        pie([21, 95, 116, 196, 234, 280, 317], [8, 41, 79, 156, 207, 265, 352], {blue: 2}, {total: 4}, {red: 1}, {red: 3}),
        pie([8, 47, 76, 166, 204, 262, 309], [20, 84, 135, 142, 182, 219, 288, 354], {blue: 1, red: 3}, {total: 3}, {blue: 2}, {total: 5}),

        pie([11, 80, 105, 129, 165, 232, 247, 308], [35, 91, 122, 171, 227, 273, 332, 357], {total: 2}, {blue: 2}, {red: 2}, {blue: 2}, {total: 4}),
        pie([14, 52, 98, 158, 193, 224, 252, 319], [6, 42, 113, 141, 181, 237, 276, 302, 345], {red: 1}, {total: 3}, {blue: 3}, {red: 2}, {red: 3}),
        pie([17, 56, 108, 121, 149, 186, 233, 266, 318], [3, 37, 89, 138, 201, 239, 281, 328, 355], {blue: 1}, {blue: 3, red: 1}, {total: 3}, {red: 2}, {total: 5}),
        pie([9, 34, 67, 117, 153, 216, 241, 266, 314], [18, 83, 106, 132, 161, 197, 229, 288, 326, 350], {blue: 3, red: 1}, {red: 3}, {total: 4}, {blue: 2}, {blue: 1, red: 2}),

        pie([6, 47, 93, 109, 141, 172, 202, 260, 302, 333], [10, 25, 65, 104, 151, 213, 230, 268, 315, 352], {red: 2}, {blue: 2}, {blue: 3}, {blue: 0}, {total: 4}, {red: 2}),
        pie([11, 49, 88, 123, 151, 182, 218, 237, 290, 344], [5, 37, 70, 95, 121, 162, 193, 243, 264, 312, 338], {blue: 2, red: 3}, {total: 2}, {red: 2}, {blue: 2}, {total: 2}, {total: 4}),
        pie([4, 31, 56, 107, 136, 154, 199, 236, 251, 288, 340], [10, 47, 82, 113, 141, 184, 207, 228, 271, 319, 353], {total: 4}, {red: 2}, {blue: 1, red: 3}, {red: 1}, {blue: 2}, {total: 4}),
        pie([8, 33, 67, 87, 128, 169, 195, 226, 251, 281, 310, 357], [14, 50, 93, 111, 121, 156, 189, 213, 232, 262, 298, 336], {blue: 3, red: 2}, {blue: 1, red: 2}, {blue: 2, red: 3}, {total: 4}, {blue: 2}, {red: 1})
    ];

    // Two straight cuts make at most four pieces, three can make up to seven.
    const minimumCuts = level => level.orders.length <= 4 ? 2 : 3;
    const cutLimit = level => minimumCuts(level) + Number(level.orders.length > 3);
    const cutBonus = 100;
    const maxScore = 1000 + 300 + cutBonus;
    const scoreBoard = 'fairslice.full-game-v1';
    const maxGameScore = levels.length * maxScore;
    const gameScore = scores => scores.reduce((total, score) => total + (score ?? 0), 0);
    const wrap = angle => (angle % 360 + 360) % 360;

    // Project the whole stroke onto the rim, even when both endpoints
    // are inside the pastry. Coordinates are relative to the centre of the pie.
    function chord(from, to) {
        const dx = to.x - from.x, dy = to.y - from.y;
        const length = Math.hypot(dx, dy);
        if (length < 5) return null;
        const distance = (dy * from.x - dx * from.y) / length;
        if (Math.abs(distance) >= radius) return null;
        const normal = Math.atan2(dy, dx) / rad;
        const spread = Math.acos(distance / radius) / rad;
        return [wrap(Math.round(normal - spread)), wrap(Math.round(normal + spread))];
    }

    // Each line clips every piece it crosses. Keep vertices on the cut in
    // both boundaries, but give a berry centred on it to just one piece.
    function split(piece, [start, end]) {
        const a = rim[start], b = rim[end];
        const side = p => (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x);
        const left = {polygon: [], fruit: []}, right = {polygon: [], fruit: []};
        const epsilon = 1e-8;
        let prev = piece.polygon.at(-1), d = side(prev);
        for (const p of piece.polygon) {
            const next = side(p);
            if ((d > epsilon && next < -epsilon) || (d < -epsilon && next > epsilon)) {
                const t = d / (d - next);
                const crossing = {x: prev.x + t * (p.x - prev.x), y: prev.y + t * (p.y - prev.y)};
                left.polygon.push(crossing);
                right.polygon.push(crossing);
            }
            if (next <= epsilon) left.polygon.push(p);
            if (next >= -epsilon) right.polygon.push(p);
            prev = p;
            d = next;
        }
        if (left.polygon.length < 3 || right.polygon.length < 3) return [piece];
        for (const berry of piece.fruit) (side(berry) < -epsilon ? left : right).fruit.push(berry);
        return [left, right];
    }

    function partition(level, cuts) {
        if (!Array.isArray(cuts) || cuts.length > cutLimit(level)) return null;
        const lines = [];
        for (const cut of cuts) {
            if (!Array.isArray(cut) || cut.length !== 2 ||
                !cut.every(a => Number.isInteger(a) && a >= 0 && a < 360)) return null;
            const [a, b] = cut[0] < cut[1] ? cut : [cut[1], cut[0]];
            if (b - a < 2 || b - a > 358 || lines.some(([x,y]) => a === x && b === y)) return null;
            lines.push([a, b]);
        }
        // Canonical order keeps berry ownership and tied orders independent
        // of the direction and sequence of the strokes.
        lines.sort(([a,b], [c,d]) => a - c || b - d);
        let pieces = [{polygon: rim, fruit: level.berries}];
        for (const line of lines) pieces = pieces.flatMap(piece => split(piece, line));
        return pieces;
    }

    function measure({polygon, fruit}) {
        // Integer endpoints are vertices of the rim. Use the exact sector area
        // on its one-degree arcs and the triangle area along straight edges.
        let twiceArea = 0, x = 0, y = 0;
        let prev = polygon.at(-1);
        for (const p of polygon) {
            const arc = prev.angle !== undefined && p.angle === (prev.angle + 1) % 360;
            const cross = arc ? radius * radius * rad : prev.x * p.y - p.x * prev.y;
            twiceArea += cross;
            x += (prev.x + p.x) * cross;
            y += (prev.y + p.y) * cross;
            prev = p;
        }
        const centre = {x: x / (3 * twiceArea), y: y / (3 * twiceArea)};
        const blue = fruit.filter(b => b.kind === 'blue').length;
        const counts = {blue, red: fruit.length - blue, total: fruit.length};
        return {polygon, fruit, counts, centre, size: twiceArea / (2 * Math.PI * radius * radius)};
    }

    // At most six diners (720 arrangements). A locally best plate can be
    // the only match for somebody else, so compare complete arrangements.
    function seat(orders, pieces) {
        const matches = orders.map(order => pieces.map(({counts}) =>
            Object.entries(order).filter(([kind, target]) => counts[kind] === target).length));
        const wishes = orders.map(order => Object.keys(order).length);
        const plates = [];
        let best;
        function assign(met, complete) {
            const guest = plates.length;
            if (guest === orders.length) {
                if (!best || met > best.met || (met === best.met && complete > best.complete)) {
                    best = {plates: plates.slice(), met, complete};
                }
                return;
            }
            for (let i = 0; i < pieces.length; i++) {
                if (plates.includes(i)) continue;
                const hits = matches[guest][i];
                plates.push(i);
                assign(met + hits, complete + Number(wishes[guest] > 0 && hits === wishes[guest]));
                plates.pop();
            }
        }
        assign(0, 0);
        const slices = best.plates.map((i, guest) => ({...pieces[i], happy: matches[guest][i] === wishes[guest]}));
        const total = wishes.reduce((a,b) => a+b, 0);
        return {slices, bonus: total ? Math.round(300 * best.met / total) : 0, completeOrders: best.complete};
    }

    function divide(level, cuts) {
        const pieces = partition(level, cuts);
        if (pieces?.length !== level.orders.length) return null;
        const ideal = 1 / pieces.length;
        const result = seat(level.orders, pieces.map(measure));
        const deviation = result.slices.reduce((sum, slice) => sum + Math.abs(slice.size - ideal), 0);
        const fair = Math.round(1000 * (1 - deviation / (2 * (1 - ideal))));
        const efficiency = cutBonus * Number(cuts.length === minimumCuts(level));
        return {...result, ideal, fair, efficiency, score: fair + result.bonus + efficiency};
    }

    return {levels, minimumCuts, cutLimit, maxScore, maxGameScore, gameScore, scoreBoard, chord, partition, divide, radius, rim, wrap};
});
