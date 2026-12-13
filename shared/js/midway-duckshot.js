(function (factory) {
    if (typeof module === 'object' && module.exports) module.exports = factory();
    else define([], factory);
})(function () {
    const width = 320, height = 200, radius = 16;
    const flightTicks = 15 * 30;
    const intervals = [45, 31, 23];
    const maxTicks = flightTicks * intervals.length;
    const maxInputs = 900;
    // 39 ducks, every fourth worth double. A centered snap is worth up to 125 × 5.
    const maxScore = (39 + 9) * 125 * 5;

    function random(state, range) {
        state.seed = (Math.imul(state.seed, 1664525) + 1013904223) >>> 0;
        return Math.floor(state.seed / 0x100000000 * range);
    }

    function create(seed) {
        const state = {
            seed, tick: 0, over: false, score: 0, combo: 0, flight: 0,
            ducks: [], launched: 0, photo: null, photos: 0, nextSnap: 0,
            aim: {x: 160, y: 80}, held: [0, 0, 0, 0], looper: 160, walking: false
        };
        launch(state);
        return state;
    }

    // [0,x,y] tap, [1,direction,pressed] focus movement, [2] keyboard shutter.
    function validInput(action) {
        if (!Array.isArray(action)) return false;
        if (action.length === 1) return action[0] === 2;
        if (action.length !== 3 || !Number.isInteger(action[1]) || !Number.isInteger(action[2])) return false;
        const [type, x, y] = action;
        if (type === 1) return x >= 0 && x < 4 && (y === 0 || y === 1);
        return type === 0 && x >= 0 && x < width && y >= 0 && y < height;
    }

    function launch(state) {
        const dir = random(state, 2) === 0 ? 1 : -1;
        const gold = ++state.launched % 4 === 0;
        const edge = state.tick === 0 ? 36 : -12;
        const y = 44 + random(state, 70);
        state.ducks.push({
            dir, gold, y, x: dir === 1 ? edge : width - edge, start: state.tick,
            speed: 16 + state.flight * 5 + random(state, 6) + (gold ? 3 : 0),
            dy: random(state, 2) === 0 ? 1 : -1, low: y - 10 - random(state, 11),
            high: y + 10 + random(state, 11), flutter: random(state, 12)
        });
    }

    function fly(state, cues) {
        for (const duck of state.ducks) {
            // Fixed-point horizontal motion keeps the server and browser on the same pixel.
            const age = state.tick - duck.start;
            const distance = Math.floor(age * duck.speed / 8) - Math.floor((age - 1) * duck.speed / 8);
            duck.x += duck.dir * distance;
            duck.y += duck.dy;
            if (duck.y === duck.low || duck.y === duck.high) duck.dy *= -1;
        }
        const active = state.ducks.filter(duck => duck.x >= -16 && duck.x < width + 16);
        if (active.length < state.ducks.length) {
            state.combo = 0;
            cues.push('flap');
        }
        state.ducks = active;
        const age = state.tick % flightTicks;
        if (age === 0) {
            state.flight++;
            cues.push('clear');
        }
        // Leave the last flock time to cross before the clock runs out.
        if (age < 375 && age % intervals[state.flight] === 0) {
            launch(state);
            cues.push(state.launched % 4 === 0 ? 'quack' : 'flap');
        }
    }

    function snap(state, cues) {
        if (state.tick < state.nextSnap) return;
        const {x, y} = state.aim;
        let nearest, distance = Infinity;
        for (const duck of state.ducks) {
            const squared = (duck.x - x) ** 2 + (duck.y - y) ** 2;
            if (squared <= radius ** 2 && squared < distance) {
                nearest = duck;
                distance = squared;
            }
        }
        cues.push('click');
        const delay = nearest ? 8 : 14;
        state.nextSnap = state.tick + delay;
        const photo = {x, y, delay, tick: state.tick, award: 0};
        state.photo = photo;
        if (!nearest) {
            state.combo = 0;
            cues.push('miss');
            return;
        }
        state.ducks.splice(state.ducks.indexOf(nearest), 1);
        state.combo = Math.min(5, state.combo + 1);
        state.photos++;
        photo.duck = nearest;
        photo.centered = distance <= 7 ** 2;
        photo.award = (photo.centered ? 125 : 100) * (nearest.gold ? 2 : 1) * state.combo;
        state.score += photo.award;
        cues.push(nearest.gold || state.combo === 5 ? 'bonus' : 'hit');
    }

    function step(state, inputs) {
        if (state.over) return [];
        const cues = [];
        for (const [type, x, y] of inputs) {
            if (type === 1) state.held[x] = y;
            else {
                if (type === 0) state.aim = {x, y};
                snap(state, cues);
            }
        }
        const [left, right, up, down] = state.held;
        const aim = state.aim;
        aim.x = Math.min(width - 1, Math.max(0, aim.x + (right - left) * 5));
        aim.y = Math.min(height - 1, Math.max(0, aim.y + (down - up) * 5));
        const target = 160 + Math.round((aim.x - 160) / 5);
        state.walking = target !== state.looper;
        state.looper += Math.sign(target - state.looper);
        state.tick++;
        if (state.photo && state.tick - state.photo.tick > 22) state.photo = null;
        if (state.tick === maxTicks) {
            state.over = true;
            cues.push('end');
        } else {
            fly(state, cues);
        }
        return cues;
    }

    return {width, height, radius, create, validInput, step, flightTicks, maxTicks, maxInputs, maxScore};
});
