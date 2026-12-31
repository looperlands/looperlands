// Plan a complete set of terrain substitutions once per loaded Burrwood map.
(() => {
    // Foraging tile, escape vector in art pixels, plumage. The last three
    // floats are flight progress, destination and rest time, owned by the GPU.
    function songbirds() {
        const robin = 0, sparrow = 1, blueTit = 2;
        const sites = [
            [128.35, 32.86, -17, -8, robin],  // The Heron Steps
            [88.25, 100.48, 18, 13, blueTit], // Stump Woods
            [84.25, 103.75, -19, 4, sparrow],
            [83.45, 118.6, -25, -6, robin],   // Stump Square
            [95.6, 119.45, 19, -9, blueTit],  // Oak Lanterns
            [94.4, 118.8, -19, -7, sparrow],
            [75.3, 520.55, -19, 6, robin],     // Lily Pond
            [131.35, 391.6, -24, 0, sparrow],  // Trout Run
            [46.4, 115.7, 23, -6, robin],      // Toothmark Dam
            [137.4, 544.75, 22, -4, sparrow],  // Seven Falls
            [79.5, 530.7, -18, -18, blueTit],  // Sundew Mere
            [108.4, 118.6, 22, -1, robin]      // East road
        ];
        return new Float32Array(sites.flatMap(site => [...site, 0, 0, 0]));
    }

    // Pairs of open water boxes [left, top, right, bottom] in map tiles.
    // The narrow channels need clearance for both splashes, including the spray.
    // Order matches troutSite in burrwood-jump.wgsl.
    function troutRuns() {
        return [
            // Stump Square, either side of the bridge
            {a:[76.5,123.8,78.8,124.15], b:[80.4,123.6,81.85,124.15], height:21, period:4.2, next:.35},
            {a:[94.4,126.85,97.5,128.05], b:[91,126.85,92.4,128.05], height:25, period:4.2, next:2.4},
            // Kingfisher Reach and Toothmark Dam
            {a:[132,84.6,136,86.5], b:[138,84.6,141,86.5], height:30, period:3.8, next:.4},
            {a:[17.8,122.4,20.8,124.5], b:[12.8,121.8,14.8,124.5], height:27, period:4, next:.7},
            // Trout Run west, The Siphon, Trout Run east
            {a:[131.6,395.5,132.05,397.2], b:[133.25,393.6,133.8,394.65], height:29, period:3.9, next:.26},
            {a:[47.1,389.7,48.65,390.6], b:[41,389.8,42.8,390.65], height:22, period:4.1, next:.38},
            {a:[139.85,393.1,140.9,393.95], b:[143.15,390.45,144.7,391.2], height:26, period:3.9, next:2.15},
            // Seven Falls, above and below the boardwalk
            {a:[125,539.6,130.3,540.8], b:[131.4,539.6,137.8,540.8], height:38, period:3.8, next:.29},
            {a:[130.8,548.35,131.65,550.4], b:[126.5,548.35,128.15,550.4], height:29, period:3.8, next:2.22}
        ];
    }

    function planLeap(run, random) {
        // Shift the whole jump along the pool. Stay at least a quarter of
        // the range away from the previous spot, even on a repeated roll.
        run.position = run.position == null ? random() : (run.position + .25 + .5 * random()) % 1;
        const point = ([left, top, right, bottom]) => [
            Math.round(16 * (left + (right - left) * run.position)),
            Math.round(16 * (top + (bottom - top) * random()))
        ];
        const [from, to] = random() < .5 ? [run.a, run.b] : [run.b, run.a];
        const height = run.height * (.8 + .35 * random());
        // Fixed gravity gives taller leaps a little more time in the air.
        const duration = Math.sqrt(height / 34);
        const launch = run.next + 1.2 * random();
        run.next += run.period;
        return {start: point(from), end: point(to), height, duration, launch};
    }

    // Choose once per leap, retaining the same pixel coordinates for the
    // fish, its two wakes and the wave simulation between physics updates.
    function packTrout(runs, previous, time, records, hits, random = Math.random) {
        hits.length = 0;
        for (let i = 0; i < runs.length; i++) {
            const run = runs[i];
            // The nose breaks the water just before launch. The previous
            // wake has faded by the time we need to prepare the next leap.
            if (!run.flight || time >= run.next - .25) {
                run.flight = planLeap(run, random);
                const {start, end, height, duration, launch} = run.flight;
                records.set([...start, ...end, height, duration, launch, 0], i * 8);
            }
            const {start, end, launch, duration} = run.flight;
            if (previous < launch && time >= launch) hits.push([...start, .84, 2.5]);
            if (previous < launch + duration && time >= launch + duration) hits.push([...end, 1.12, 3.1]);
        }
    }

    // Match WaterSurfaces.Field precedence. Only a later wet span can
    // replace a current. Dry gaps retain the enclosing flow for pixels
    // exposed by diagonal deck cutouts and the painted waterfall pool.
    function waterMap({width, height, channels}) {
        const {currents, currentSpeed} = self.WaterSurfaces;
        const surface = new Int8Array(width * height * 4);
        for (const area of channels) {
            const [dx, dy] = currents[area.flow] || [0, 0];
            const vx = dx * currentSpeed, vy = dy * currentSpeed;
            area.rows.forEach((row, y) => {
                const start = (area.y + y) * width + area.x;
                let edge = 0;
                for (let x = 0; x < area.width; x++) {
                    while (edge < row.length && x >= row[edge]) edge++;
                    const wet = edge % 2, i = (start + x) * 4;
                    if (!wet && surface[i]) continue;
                    surface[i] = wet;
                    surface[i + 1] = vx;
                    surface[i + 2] = vy;
                    // Remember gaps inside a channel separately from tiles outside it.
                    surface[i + 3] = 1 - wet;
                }
            });
        }
        return surface;
    }

    function landscapeMap(map) {
        const {width, height, basin, village} = map;
        const surface = waterMap(map);
        const wet = cell => surface[cell * 4] === 1;
        const channelGap = cell => surface[cell * 4 + 3] === 1;
        const {trees, remove} = self.BurrwoodTrees.find(map);
        const plants = [], posts = [], movingTiles = new Map(), casterOffsets = new Map();
        const ferns = {first: 1903, columns: 12, rows: 2};
        const quarters = [[0, 0], [1, 1], [width, 64], [width + 1, 65]];
        // A fern can bend only if the entire painted stamp is exposed.
        // Keep partially covered plants in their original layer order.
        function fern(id, cell, x, y) {
            for (const [offset, part] of quarters) {
                const stack = map.data[cell + offset];
                if ((Array.isArray(stack) ? stack.at(-1) : stack) !== id + part) return;
            }
            for (const [offset, part] of quarters) movingTiles.set(cell + offset, id + part);
            plants.push((x + 1) * 16, (y + 2) * 16, 32, (id - ferns.first) * 16);
        }
        const terrain = new Uint16Array(width * height * 2);
        const meadow = id => (id >= 1 && id <= 35) || (id >= 113 && id <= 119);
        // The Siphon and Trout Run also use the second, darker water ramp.
        // Only replace opaque bases. The other wet IDs include transparent bank trim.
        const waterBase = id => (id >= 36 && id <= 42) || (id >= 106 && id <= 112);
        const timber = id => (id >= 92 && id <= 98) || (id >= 13045 && id <= 13048);
        // The large, connected boardwalk stamps span atlas rows 174..201.
        const crossing = id => id >= 11137 && id <= 12912;
        // The narrow boardwalk at Sundew has a separate shadow tile running
        // down its southwest side, one cell outside the walkable strip.
        const sundewLip = (id, x, y) => id === 12946 && x === y - 453 && y >= 528 && y <= 534;
        const caveFloor = id => (id >= 50 && id <= 56) || (id >= 64 && id <= 70);
        // The last three rows of Seven Falls have an opaque, painted pool.
        // Open these cells only in this renderer's copy of the water mask.
        const fallsPool = id => id >= 4929 && id <= 5075 && (id - 4929) % 64 < 19;
        function visit(id, cell) {
            // A tree, bank or reed can hide a water base from the channel mask.
            // Run the river underneath it so its transparent pixels never form a square shore.
            const water = waterBase(id);
            if (fallsPool(id) || (water && channelGap(cell))) surface[cell * 4] = 1;
            if (meadow(id) || timber(id) || water) terrain[cell * 2] = id;
            if (crossing(id)) terrain[cell * 2 + 1] = id;
            const x = cell % width, y = Math.floor(cell / width);
            if (sundewLip(id, x, y)) {
                terrain[cell * 2 + 1] = id;
                surface[cell * 4] = 1;
            }
            if (caveFloor(id) && x >= basin.x && x < basin.x + basin.width && y >= basin.y && y < basin.y + basin.height) {
                terrain[cell * 2] = id;
            }
            // The ring is on the lower edge of the fixed wooden arm.
            if (id === 9344) {
                const post = {x: x * 16 + 7, y: y * 16 - 1, angle: 0, speed: 0, offset:0};
                posts.push(post);
                casterOffsets.set(cell, {gid:id, motion:post});
                casterOffsets.set(cell+width, {gid:id+64, motion:post});
            }
            if (id >= ferns.first && id < ferns.first + ferns.columns && (id - ferns.first) % 2 === 0) fern(id, cell, x, y);
        }
        map.data.forEach((value, cell) => {
            if (Array.isArray(value)) {
                for (const id of value) visit(id, cell);
            } else visit(value, cell);
        });
        function replaces(tile) {
            const id = tile.tileid + 1, ground = terrain[tile.cellid * 2];
            if (id === 9344 || id === 9408 || fallsPool(id) || (id === 12946 && terrain[tile.cellid * 2 + 1] === id)) return true;
            if (remove.has(id) || movingTiles.get(tile.cellid) === id || crossing(id) || meadow(id) || timber(id)) return true;
            if (caveFloor(id) && ground === id) return true;
            // Replace synchronised painted ripples only on the exposed channel.
            if (id === 1679) return wet(tile.cellid) && !channelGap(tile.cellid);
            return waterBase(id) && wet(tile.cellid);
        }
        // Tall objects share a pass above the player. Reserve the gap
        // between the trees and the low plants for the moving pendulums.
        const models = new Float32Array(trees.length + posts.length * 4 + plants.length);
        const pendulums = models.subarray(trees.length, trees.length + posts.length * 4);
        models.set(trees);
        models.set(plants, trees.length + pendulums.length);
        return {width, height, surface, wet, terrain, models, posts, pendulums, treeCount: trees.length / 4, village,
            birds: songbirds(), trout: troutRuns(), ferns, replaces, casterOffsets};
    }

    // Integrate an underdamped pendulum at each hinge. The light and the
    // lantern glass share the exact same transform, even between tile redraws.
    function swingLamps(mask, scene, light, lights, suspended = false, breeze) {
        const [width, height, left, top, px, py, vx, vy, time, dt, , storm] = scene;
        lights.length = 0;
        for (let i = 0; i < mask.posts.length; i++) {
            const post = mask.posts[i], {x, y} = post;
            const phase = x * .027 + y * .003;
            const gust = .5 + .5*Math.sin(time*.49 + phase*1.73);
            // The shared wind mostly pushes downwind. Centre the swing near
            // its steady pressure so the return stroke clears a whole pixel.
            const wind = breeze ? .13 * breeze.x * (breeze.sample(x, y) - .33 * breeze.strength) : suspended ?
                (.018 + .032*gust + .024*storm)*Math.sin(time*1.32 + phase) + .008*Math.sin(time*2.15-phase) :
                (.038 + storm * .022) * Math.sin(time * 1.17 + phase) + .005 * Math.sin(time * 1.92 - phase);
            const arm = suspended ? 15 : 14;
            // Player coordinates are near the feet. Aim the brush one tile
            // above them, at the shoulder, and fade across the next lane.
            const distance = Math.hypot(x - px, y + (suspended ? arm + 16 : 38) - py);
            const brush = Math.max(0, 1 - (suspended ? (distance / 44) ** 2 : distance / 47));
            const side = px > x ? -1 : 1;
            const push = suspended ? vx + Math.abs(vy) * side * .85 : vx + vy * .4;
            const nudge = Math.max(-1, Math.min(1, push / 88)) * brush;
            if (scene[25]) {
                post.angle = post.speed = 0;
            } else if (scene[22] || post.suspended !== suspended) {
                post.angle = wind;
                post.speed = 0;
            } else if (suspended) {
                // Substeps keep the same return swing at lower frame rates.
                const steps = Math.ceil(dt*120);
                for (let j=0; j<steps; j++) {
                    post.speed += ((wind + nudge * .4 - post.angle) * 30 - post.speed * 4.4) * dt / steps;
                    post.angle += post.speed*dt/steps;
                }
            } else {
                post.speed += ((wind + nudge * .045 - post.angle) * 18 - post.speed * 5.2) * dt;
                post.angle += post.speed * dt;
            }
            // Five art pixels at the glass keep the five chain links connected.
            const limit = suspended ? .35 : .08;
            const angle = Math.max(-limit, Math.min(limit, post.angle));
            const shift = arm*Math.sin(angle);
            // Hysteresis stops a bright pane rapidly alternating between two
            // adjacent pixels when the wind is just at the rounding threshold.
            if (!suspended || scene[25]) post.offset = 0;
            else if (scene[22] || post.suspended !== suspended || Math.abs(shift-post.offset)>.58) {
                post.offset = Math.round(shift);
            }
            post.suspended = suspended;
            const j = i * 4;
            mask.pendulums[j] = x;
            mask.pendulums[j + 1] = y;
            mask.pendulums[j + 2] = suspended ? -1 : 0;
            mask.pendulums[j + 3] = suspended ? post.offset : angle;
            if (!light || x < left - 100 || x > left + width + 100 || y < top - 120 || y > top + height + 100) continue;
            const power = scene[25] ? 1 : 1 + .015 * Math.sin(3 * time + phase) + .006 * Math.sin(7 * time);
            lights.push({...light, overhead: true, x: x + (suspended ? post.offset : shift), y: y + (suspended ? arm : arm * Math.cos(angle)),
                intensity: light.intensity * power, glow: {...light.glow, offsetY: 0}});
        }
    }

    // FootstepFeedback owns stride timing, visibility and reduced motion.
    // Leave snow prints and overflow on the standard ground painter.
    function packSteps(mask, steps, records, handled) {
        records.fill(0);
        handled.clear();
        if (!steps) return;
        let next = 0;
        for (let i = steps.length - 1; i >= 0 && next < records.length; i--) {
            const step = steps[i];
            if (step.surface === 'snow') continue;
            const cell = Math.floor(step.y / 16) * mask.width + Math.floor(step.x / 16);
            const gid = mask.terrain[cell * 2 + 1] ? 92 : mask.terrain[cell * 2];
            if (!gid || mask.wet(cell)) continue;
            records[next++] = step.x;
            records[next++] = step.y;
            records[next++] = step.progress;
            records[next++] = gid;
            handled.add(step);
        }
    }

    self.BurrwoodLandscape = {plan: landscapeMap, swingLamps, packSteps, packTrout};
})();
