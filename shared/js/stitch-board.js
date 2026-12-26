(function (factory) {
    if (typeof module === 'object' && module.exports) module.exports = factory();
    else define([], factory);
})(function () {
    // Each route supplies two matching spools and one possible hint. Only the
    // endpoints are fixed. Any non-crossing solution using every peg counts.
    const patterns = [
        {name: 'First stitch', width: 5, height: 4, routes: [
            [2, 1, 0, 5, 10, 15, 16, 17, 12],
            [3, 4, 9, 14, 19, 18],
            [11, 6, 7, 8, 13]
        ]},
        {name: 'Bramble', width: 6, height: 5, routes: [
            [0, 1, 7, 8, 14, 20, 21, 22, 16, 10, 4, 5],
            [2, 3, 9, 15],
            [6, 12, 18, 24],
            [11, 17, 23, 29, 28, 27, 26, 25, 19, 13]
        ]},
        {name: 'River bend', width: 7, height: 5, routes: [
            [1, 0, 7, 14, 15, 16, 17, 10, 11, 12, 19],
            [8, 9, 2, 3, 4, 5, 6, 13, 20, 27, 26, 25, 18],
            [21, 28, 29, 30],
            [22, 23, 24, 31, 32, 33, 34]
        ]},
        {name: 'Burr’s apron', width: 7, height: 5, routes: [
            [0, 7, 14, 21, 28],
            [1, 8, 9, 10, 11, 18, 19],
            [2, 3, 4, 5, 12],
            [6, 13, 20, 27, 26, 25, 24, 23],
            [17, 16, 15, 22, 29, 30, 31, 32, 33, 34]
        ]},
        {name: 'Candlewick', width: 8, height: 6, routes: [
            [8, 0, 1, 2, 3, 4, 12, 20, 21],
            [5, 6, 7, 15, 23, 31, 39, 38],
            [28, 27, 19, 11, 10, 9, 17, 16, 24, 32, 40],
            [13, 14, 22, 30, 29, 37, 36, 35, 34],
            [18, 26, 25, 33, 41, 42, 43, 44, 45, 46, 47]
        ]},
        {name: 'Mothkin’s shawl', width: 8, height: 6, routes: [
            [0, 1, 9, 17, 25, 33, 34, 35, 43],
            [2, 10, 18, 26, 27, 28, 36, 44, 45, 46, 47, 39, 31],
            [3, 11, 12, 13, 14],
            [4, 5, 6, 7, 15, 23, 22, 30, 38],
            [8, 16, 24, 32, 40, 41, 42],
            [19, 20, 21, 29, 37]
        ]},
        {name: 'Loose ends', width: 9, height: 6, routes: [
            [10, 19, 20, 29, 38, 39, 40],
            [3, 2, 1, 0, 9, 18, 27, 28, 37],
            [22, 23, 24, 33, 42, 51, 52, 53],
            [34, 25, 16, 15, 14],
            [11, 12, 21, 30, 31, 32, 41, 50, 49, 48, 47, 46, 45, 36],
            [13, 4, 5, 6, 7, 8, 17, 26, 35, 44, 43]
        ]},
        {name: 'Cloud pocket', width: 9, height: 7, routes: [
            [27, 18, 9, 0, 1, 2],
            [30, 31, 32, 23, 24, 25, 16],
            [14, 13, 22, 21, 20, 29, 38, 39, 40, 49, 58, 57, 56, 55, 54, 45, 36],
            [48, 47, 46, 37, 28],
            [19, 10, 11, 12, 3, 4, 5, 6, 15],
            [51, 52, 43, 34, 33],
            [7, 8, 17, 26, 35, 44, 53, 62, 61, 60, 59, 50, 41, 42]
        ]},
        {name: 'Signal flags', width: 10, height: 7, routes: [
            [45, 35, 36, 37, 27],
            [26, 25, 24, 14, 13, 3, 2, 1, 0, 10, 20, 21, 31, 41, 51],
            [58, 57, 67, 66, 65],
            [64, 63, 53, 43, 42, 32, 22, 12, 11],
            [30, 40, 50, 60, 61, 62, 52],
            [4, 5, 6, 7, 8, 9, 19, 29, 39, 49, 59, 69, 68],
            [15, 16, 17, 18, 28, 38, 48, 47, 46, 56, 55, 54, 44, 34, 33, 23]
        ]},
        {name: 'Homeward flight', width: 10, height: 8, routes: [
            [55, 65, 75, 76, 77, 78, 79, 69, 59, 49, 48],
            [52, 53, 43, 33, 34, 24, 25, 15, 5, 6, 7, 8, 9, 19, 29, 39, 38],
            [46, 56, 66, 67, 68],
            [58, 57, 47, 37, 27, 28],
            [74, 73, 72, 71, 70, 60],
            [1, 0, 10, 20, 30, 40, 50, 51, 61, 62, 63, 64, 54, 44, 45, 35, 36, 26, 16, 17, 18],
            [41, 31, 21, 11, 12, 2, 3],
            [42, 32, 22, 23, 13, 14, 4]
        ]}
    ];

    function solved(pattern, lines) {
        if (!pattern || !Array.isArray(lines) || lines.length !== pattern.routes.length) return false;
        const {width, height, routes} = pattern;
        const size = width * height, seen = new Set();
        for (const [color, route] of routes.entries()) {
            const line = lines[color];
            if (!Array.isArray(line) || line.length < 2 || line.length > size) return false;
            const start = line[0], end = line.at(-1);
            if (!(start === route[0] && end === route.at(-1)) && !(end === route[0] && start === route.at(-1))) return false;
            for (const [j, peg] of line.entries()) {
                if (!Number.isInteger(peg) || peg < 0 || peg >= size || seen.has(peg)) return false;
                if (j) {
                    const previous = line[j - 1];
                    const dx = Math.abs(peg % width - previous % width);
                    const dy = Math.abs(Math.floor(peg / width) - Math.floor(previous / width));
                    if (dx + dy !== 1) return false;
                }
                seen.add(peg);
            }
        }
        return seen.size === size;
    }

    class StitchBoard {
        constructor(pattern) {
            this.pattern = pattern;
            this.spools = new Map();
            pattern.routes.forEach((route, color) => {
                this.spools.set(route[0], color);
                this.spools.set(route.at(-1), color);
            });
            this.lines = pattern.routes.map(() => []);
            this.active = -1;
            this.history = [];
        }

        get size() {
            return this.pattern.width * this.pattern.height;
        }

        linked(color) {
            const line = this.lines[color];
            return line.length > 1 && this.spools.get(line.at(-1)) === color;
        }

        get joined() {
            return this.lines.filter((_, color) => this.linked(color)).length;
        }

        get covered() {
            return new Set([...this.spools.keys(), ...this.lines.flat()]).size;
        }

        get solved() {
            return solved(this.pattern, this.lines);
        }

        hint() {
            if (this.active >= 0) return this.active;
            const unfinished = this.lines.findIndex((_, color) => !this.linked(color));
            if (unfinished >= 0) return unfinished;
            return this.lines.findIndex((line, color) => line.length < this.pattern.routes[color].length);
        }

        undo() {
            const previous = this.history.pop();
            if (previous) Object.assign(this, previous);
        }

        change(color, line) {
            this.history.push({lines: this.lines, active: this.active});
            if (this.history.length > 100) this.history.shift();
            this.lines = this.lines.slice();
            this.lines[color] = line;
            this.active = this.linked(color) ? -1 : color;
            return true;
        }

        // A press on an existing thread picks it up at that peg. Dragging
        // across a different thread must never pick it up or unpick it.
        press(peg) {
            const color = this.spools.get(peg) ?? this.lines.findIndex(line => line.includes(peg));
            if (color < 0 || color === this.active && !this.lines[color].includes(peg)) return this.trace(peg);
            const line = this.lines[color];
            return this.change(color, this.spools.has(peg) ? [peg] : line.slice(0, line.indexOf(peg) + 1));
        }

        trace(peg) {
            const {active, lines, spools} = this;
            if (active < 0 || !Number.isInteger(peg) || peg < 0 || peg >= this.size) return false;
            const line = lines[active], tip = line.at(-1);
            if (tip === peg) return false;
            const {width} = this.pattern;
            const vertical = tip % width === peg % width;
            if (!vertical && Math.floor(tip / width) !== Math.floor(peg / width)) return false;
            const step = Math.sign(peg - tip) * (vertical ? width : 1);
            const next = line.slice();
            // Fill straight gaps between pointer samples. Reject the entire
            // segment if it would pass a spool, cross a line or turn back on itself.
            for (let i = tip + step; ; i += step) {
                if (i === next.at(-2)) next.pop();
                else {
                    if (spools.has(i) && (spools.get(i) !== active || i !== peg)) return false;
                    if (lines.some(path => path.includes(i))) return false;
                    next.push(i);
                }
                if (i === peg) break;
            }
            return this.change(active, next);
        }
    }

    return {patterns, solved, StitchBoard};
});
