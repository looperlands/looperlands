/* Roll the existing pixel-art colors and numbers over a sphere; light stays fixed. */
(function (root) {
    'use strict';
    const size = 24, center = (size - 1) / 2;

    function roll(orientation, dx, dy, radius) {
        const distance = Math.hypot(dx, dy);
        if (!distance) return orientation;
        const sine = Math.sin(distance / radius / 2) / distance;
        const ax = -dy * sine, ay = dx * sine, aw = Math.cos(distance / radius / 2);
        const [x, y, z, w] = orientation;
        // Pre-multiply: the rolling axis is in table coordinates, even after a rebound.
        const next = [aw*x + ax*w + ay*z, aw*y + ay*w - ax*z,
            aw*z + ax*y - ay*x, aw*w - ax*x - ay*y];
        const length = Math.hypot(...next);
        return next.map(component => component / length);
    }

    function inverseRotation([x, y, z, w]) {
        return [1-2*(y*y+z*z), 2*(x*y+z*w), 2*(x*z-y*w),
            2*(x*y-z*w), 1-2*(x*x+z*z), 2*(y*z+x*w),
            2*(x*z+y*w), 2*(y*z-x*w), 1-2*(x*x+y*y)];
    }

    function create(art, radius) {
        const states = new WeakMap();
        let surface, palettes, numbers;
        const ink = [23, 33, 43, 255], shine = [255, 247, 219, 255];
        const medallion = [[242, 232, 201, 255], [204, 209, 184, 255]];
        const cueSpots = [[214, 194, 163, 255], [191, 169, 139, 255],
            [161, 143, 120, 255], [136, 124, 111, 255]];

        function state(ball) {
            if (!states.has(ball)) states.set(ball, {x: ball.x, y: ball.y, sunk: ball.sunk,
                orientation: [0, 0, 0, 1], dirty: true});
            return states.get(ball);
        }

        function track(game, onDrop) {
            for (const ball of game.balls) {
                const current = state(ball);
                // Keep the last painted face for the drop. Never duplicate a respotted cue.
                if (ball.id && ball.sunk && !current.sunk && current.canvas) onDrop?.(ball, current.canvas);
                const dx = ball.x - current.x, dy = ball.y - current.y;
                // Called each physics tick: a larger jump is a respot, never travel.
                if (ball.sunk || current.sunk || Math.hypot(dx, dy) > radius * 2) {
                    current.orientation = [0, 0, 0, 1];
                    current.dirty = true;
                } else if (dx || dy) {
                    current.orientation = roll(current.orientation, dx, dy, radius);
                    current.dirty = true;
                }
                Object.assign(current, {x: ball.x, y: ball.y, sunk: ball.sunk});
            }
        }

        function replace(previous, next) {
            for (const ball of next.balls) {
                const before = previous.balls.find(candidate => candidate.id === ball.id);
                if (!before) continue;
                const current = state(before);
                // A server snapshot corrects positions without spinning the surface.
                states.set(ball, {...current, x: ball.x, y: ball.y, sunk: ball.sunk});
            }
        }

        function loadArtwork() {
            if (surface) return true;
            if (!art.naturalWidth) return false;
            const source = document.createElement('canvas');
            source.width = art.naturalWidth;
            source.height = size;
            const ctx = source.getContext('2d');
            ctx.drawImage(art, 0, 0);
            const pixels = ctx.getImageData(0, 0, source.width, size).data;
            const color = (id, x, y) => Array.from(pixels.slice((y*source.width + id*size + x)*4,
                (y*source.width + id*size + x)*4 + 4));
            palettes = Array.from({length: 9}, (_, id) =>
                [[12, 2], [2, 12], [20, 9], [12, 20]].map(([x, y]) => color(id, x, y)));
            // The cue sprite supplies the original silhouette and four fixed light bands.
            surface = [];
            for (let y = 0; y < size; y++) {
                for (let x = 0; x < size; x++) {
                    const rgba = color(0, x, y);
                    if (!rgba[3]) continue;
                    const shade = palettes[0].findIndex(candidate => candidate.every((value, i) => value === rgba[i]));
                    const nx = (x-center)/radius, ny = (y-center)/radius;
                    surface.push({offset: (y*size+x)*4, x: nx, y: ny,
                        z: Math.sqrt(Math.max(0, 1-nx*nx-ny*ny)), shade,
                        fixed: rgba[0] === ink[0] ? ink : shine});
                }
            }
            numbers = Array.from({length: 16}, (_, id) => {
                const mask = new Uint8Array(size*size);
                for (let y = 9; y <= 15; y++) {
                    for (let x = 8; x <= 16; x++) {
                        mask[y*size+x] = Number(color(id, x, y).every((value, i) => value === ink[i]));
                    }
                }
                return mask;
            });
            return true;
        }

        function render(ball, current) {
            if (!current.canvas) {
                current.canvas = document.createElement('canvas');
                current.canvas.width = current.canvas.height = size;
                current.ctx = current.canvas.getContext('2d');
                current.pixels = current.ctx.createImageData(size, size);
            }
            const matrix = inverseRotation(current.orientation);
            const palette = palettes[ball.id > 8 ? ball.id-8 : ball.id];
            for (const pixel of surface) {
                let rgba = pixel.fixed;
                if (pixel.shade !== -1) {
                    const x = matrix[0]*pixel.x + matrix[1]*pixel.y + matrix[2]*pixel.z;
                    const y = matrix[3]*pixel.x + matrix[4]*pixel.y + matrix[5]*pixel.z;
                    const z = matrix[6]*pixel.x + matrix[7]*pixel.y + matrix[8]*pixel.z;
                    const stripe = ball.id > 8 && Math.abs(y) > 0.42;
                    rgba = (stripe ? palettes[0] : palette)[pixel.shade];
                    if (!ball.id) {
                        // Small warm practice-ball spots make a white ball's roll visible too.
                        if (Math.max(Math.abs(x), Math.abs(y), Math.abs(z)) > 0.988) rgba = cueSpots[pixel.shade];
                    } else if (Math.abs(z) > 0.77) {
                        const u = Math.round(center + (z < 0 ? -x : x)*radius);
                        const v = Math.round(center + y*radius);
                        rgba = numbers[ball.id][v*size+u] ? ink : medallion[Number(pixel.shade > 1)];
                    }
                }
                current.pixels.data.set(rgba, pixel.offset);
            }
            current.ctx.putImageData(current.pixels, 0, 0);
            current.dirty = false;
        }

        function paint(ctx, ball) {
            if (ball.sunk || !loadArtwork()) return;
            const current = state(ball);
            if (current.dirty) render(ball, current);
            ctx.drawImage(current.canvas, Math.round(ball.x)-size/2, Math.round(ball.y)-size/2);
        }

        return {track, replace, paint};
    }

    const api = {create, roll};
    if (typeof module !== 'undefined' && module.exports) module.exports = api;
    else root.PoolBallRenderer = api;
})(typeof window !== 'undefined' ? window : globalThis);
