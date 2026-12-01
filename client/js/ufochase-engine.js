// Build the run on Duckville's real tile grid. Coordinates and doors come from the loaded map.
(function (factory) {
    if (typeof module === 'object' && module.exports) module.exports = factory;
    else define([], () => factory);
})(function createArena(map) {
    const bounds = {x:93, y:83, w:76, h:47};
    const width = bounds.w, height = bounds.h;
    const directions = {up:[0,-1], down:[0,1], left:[-1,0], right:[1,0]};
    const reverse = {up:'down', down:'up', left:'right', right:'left'};
    const tickRate = 30, units = 24;
    const powerTicks = 10 * tickRate;
    const inside = (x,y) => x >= bounds.x && y >= bounds.y && x < bounds.x+width && y < bounds.y+height;
    const tileAt = (x,y) => (y-bounds.y)*width + x-bounds.x;
    const worldPoint = tile => ({x: bounds.x+tile%width, y: bounds.y+Math.floor(tile/width)});
    const spawn = tileAt(125,111), hangar = tileAt(131,106);
    const exits = [[131,84],[131,128],[94,106],[167,106]].map(([x,y]) => tileAt(x,y));
    const neighbors = Array.from({length:width*height}, (_,tile) => {
        const {x,y} = worldPoint(tile), links = {};
        if (map.isColliding(x,y)) return links;
        for (const [direction,[dx,dy]] of Object.entries(directions)) {
            const nx = x+dx, ny = y+dy;
            if (!inside(nx,ny) || map.isColliding(nx,ny)) continue;
            const door = map.getDoorDestination(nx,ny);
            if (!door) links[direction] = tileAt(nx,ny);
            else if (!door.map && inside(door.x,door.y)) links[direction] = tileAt(door.x,door.y);
        }
        return links;
    });

    const incoming = neighbors.map(() => []);
    neighbors.forEach((links,from) => Object.values(links).forEach(to => incoming[to].push(from)));
    // Tunnels have destination pads one step in from the entrance. Search backwards for pursuit.
    const recentlyUsed = new Map();
    function distancesTo(target) {
        if (recentlyUsed.has(target)) return recentlyUsed.get(target);
        const distance = new Int16Array(neighbors.length).fill(30000), queue = [target];
        distance[target] = 0;
        for (let i=0; i<queue.length; i++) {
            for (const tile of incoming[queue[i]]) {
                if (distance[tile] !== 30000) continue;
                distance[tile] = distance[queue[i]]+1;
                queue.push(tile);
            }
        }
        if (recentlyUsed.size >= 24) recentlyUsed.delete(recentlyUsed.keys().next().value);
        recentlyUsed.set(target,distance);
        return distance;
    }
    const cornerTiles = [[97,89],[165,89],[97,126],[165,126]].map(([x,y]) => tileAt(x,y));
    const cherryPads = [tileAt(106,106),tileAt(153,106)];
    // String the gold along routes through all four quadrants and the two tunnel axes.
    const trails = [
        [[125,111],[101,111],[97,126],[116,126],[125,111],[131,111],[131,128]],
        [[131,111],[148,111],[165,126],[165,111],[149,111],[131,111]],
        [[131,106],[94,106]], [[131,106],[167,106]], [[131,106],[131,84]],
        [[131,100],[119,96],[97,89],[112,85],[125,92],[131,100]],
        [[131,100],[145,96],[165,89],[151,85],[138,95],[131,100]]
    ];
    const trail = new Set();
    for (const waypoints of trails) {
        let from = tileAt(...waypoints[0]), step = 0;
        for (const pair of waypoints.slice(1)) {
            const goal = tileAt(...pair), distance = distancesTo(goal);
            if (distance[from] === 30000) throw new Error('Unreachable Duckville gold trail at '+pair);
            while (from !== goal) {
                if (step++%3 === 0) trail.add(from);
                from = Object.values(neighbors[from]).find(next => distance[next] < distance[from]);
            }
        }
    }
    for (const tile of [...cornerTiles,hangar,spawn]) trail.delete(tile);
    function actor(tile) {
        return {tile, to: tile, progress: 0, direction: null, facing: 'down'};
    }
    function resetPositions(run) {
        run.player = actor(spawn);
        run.ufos = Array.from({length: 4}, (_, index) => ({
            ...actor(hangar), launch: 45 + index * 36
        }));
        run.power = 0;
        run.chain = 0;
        run.input = null;
        run.phase = 'ready';
        run.lifeTicks = 0;
    }
    function create(seed = 41) {
        const dots = new Set(trail), potions = new Set(cornerTiles);
        const run = {dots, potions, initialDots: dots.size, lives: 3, score: 0,
            captures: 0, recharge: new Map(), ticks: 0, random: seed >>> 0, fruit: null, fruitOffered: false};
        resetPositions(run);
        return run;
    }
    function steer(run, direction) {
        if (!Object.hasOwn(directions, direction) || !['ready','playing'].includes(run.phase)) return;
        if (run.phase === 'ready' && neighbors[spawn][direction] === undefined) return;
        run.phase = 'playing';
        run.input = direction;
        const p = run.player;
        if (p.progress && direction === reverse[p.direction] && neighbors[p.to][direction] === p.tile) {
            [p.tile, p.to] = [p.to, p.tile];
            p.progress = units - p.progress;
            p.direction = p.facing = direction;
        }
    }
    function advance(entity, speed, choose) {
        if (!entity.progress) {
            const direction = choose();
            const next = neighbors[entity.tile][direction];
            if (next === undefined) return;
            entity.direction = entity.facing = direction;
            entity.to = next;
        }
        entity.progress += speed;
        if (entity.progress === units) {
            entity.tile = entity.to;
            entity.progress = 0;
        }
    }
    function point(entity) {
        const [dx, dy] = directions[entity.direction] || [0,0];
        const {x,y} = worldPoint(entity.tile);
        return {x:x+dx*entity.progress/units,y:y+dy*entity.progress/units};
    }
    function touching(a, b) {
        const p = point(a), q = point(b);
        const dx = Math.abs(p.x - q.x), dy = Math.abs(p.y - q.y);
        return Math.hypot(dx, dy) < 0.62;
    }
    function randomChoice(run, choices) {
        run.random = (Math.imul(run.random, 1664525) + 1013904223) >>> 0;
        return choices[Math.floor(run.random / 4294967296 * choices.length)];
    }
    function ufoTurn(run, ufo, index) {
        const links = neighbors[ufo.tile];
        let choices = Object.keys(links);
        if (choices.length > 1) choices = choices.filter(dir => dir !== reverse[ufo.direction]);
        let target = run.player.tile;
        if (!run.power) {
            if (index === 3) return randomChoice(run, choices);
            if (index === 1) {
                for (let i = 0; i < 4; i++) target = neighbors[target][run.player.direction] ?? target;
            }
            if (index === 2) target = exits[Math.floor(run.lifeTicks / 135) % exits.length];
        }
        const distance = distancesTo(target);
        if (!choices.length) return ufo.direction;
        return choices.reduce((best, dir) => {
            const difference = distance[links[dir]] - distance[links[best]];
            return (run.power ? difference > 0 : difference < 0) ? dir : best;
        });
    }
    function collect(run, onEvent) {
        const before = run.dots.size;
        const here = run.player.tile;
        // The wide arena corridors allow collecting gold from the neighbouring tile.
        for (const tile of [here,...Object.values(neighbors[here])]) {
            if (run.dots.has(tile) && Math.abs(tile%width-here%width) + Math.abs(Math.floor(tile/width)-Math.floor(here/width)) <= 1) {
                run.dots.delete(tile);
            }
        }
        if (run.dots.size < before) {
            const points = (before-run.dots.size)*10;
            run.score += points;
            onEvent?.('gold',{...worldPoint(here),points});
        }
        if (run.potions.delete(here)) {
            run.recharge.set(here,run.ticks+30*tickRate);
            run.chain = 0;
            const points = 50;
            run.power = powerTicks;
            run.score += points;
            onEvent?.('potion',{...worldPoint(here),points});
        }
        if (run.fruit?.tile === here) {
            const points = 250;
            run.score += points;
            onEvent?.('cherry',{...worldPoint(here),points});
            run.fruit = null;
        }
        if (!run.dots.size) {
            run.phase = 'won';
            return;
        }
        if (!run.fruitOffered && run.dots.size <= run.initialDots / 2) {
            run.fruitOffered = true;
            const pads = cherryPads.filter(tile => tile !== here);
            run.fruit = {tile: randomChoice(run, pads), until: run.ticks + 15 * tickRate};
        }
    }
    function tick(run, onEvent) {
        if (run.phase !== 'playing') return;
        run.ticks++;
        run.lifeTicks++;
        if (run.power) run.power--;
        for (const [tile,readyAt] of run.recharge) {
            if (run.ticks < readyAt) continue;
            run.potions.add(tile);
            run.recharge.delete(tile);
        }
        if (run.fruit && run.ticks >= run.fruit.until) run.fruit = null;
        const p = run.player;
        advance(p, 4, () => {
            if (neighbors[p.tile][run.input] !== undefined) {
                const direction = run.input;
                run.input = null;
                return direction;
            }
            return p.direction;
        });
        if (!p.progress) collect(run,onEvent);
        if (run.phase === 'won') return;
        for (const [index, ufo] of run.ufos.entries()) {
            if (ufo.launch > run.lifeTicks) continue;
            advance(ufo, 3, () => ufoTurn(run, ufo, index));
            if (!touching(p, ufo)) continue;
            if (run.power) {
                const points = 200 * 2 ** Math.min(run.chain,3);
                run.chain++;
                run.captures++;
                run.score += points;
                onEvent?.('capture',{...point(ufo),points,index});
                Object.assign(ufo, actor(hangar), {launch: run.lifeTicks + 3 * tickRate});
            } else {
                run.lives--;
                onEvent?.('hit',point(p));
                if (run.lives) resetPositions(run);
                else run.phase = 'lost';
                return;
            }
        }
    }
    return {bounds, width, height, neighbors, spawn, hangar, exits, tickRate, worldPoint, tileAt, create, steer, point, tick, powerTicks};
});
