const vm = require('vm');
const fs = require('fs');
const path = require('path');
const config = JSON.parse(fs.readFileSync(path.join(__dirname, '../../sprites/clotharmor.json'), 'utf8'));

async function boot(globalScores = false) {
    let now = 0, sequence = 0;
    const frames = new Map(), timers = new Map(), nodes = new Map(), events = new Map();
    let lastSprite;
    const context2d = new Proxy({drawImage(...args) {lastSprite = args;}}, {get: (target, key) => target[key] || (() => {}), set: (target, key, value) => (target[key] = value, true)});
    const node = id => {
        if (nodes.has(id)) return nodes.get(id);
        const listeners = new Map(), classes = new Set(id === 'preRunPanel' || id === 'leaderboardPanel' ? ['hidden'] : []);
        const el = {id, textContent: '', value: '', width: id === 'game' ? 960 : 160, height: id === 'game' ? 600 : 160,
            style: {}, dataset: {}, disabled: false,
            classList: {add: c => classes.add(c), remove: c => classes.delete(c), contains: c => classes.has(c), toggle(c, on) { on ? classes.add(c) : classes.delete(c); }},
            getContext: () => context2d, getBoundingClientRect: () => ({width:960, height:600}),
            addEventListener(type, cb) { const list = listeners.get(type) || []; list.push(cb); listeners.set(type, list); },
            click() { (listeners.get('click') || []).forEach(cb => cb({preventDefault(){}})); },
            querySelectorAll: () => [], select() {}, parentElement: {getBoundingClientRect: () => ({width:960, height:600})}
        };
        nodes.set(id, el); return el;
    };
    const send = jest.fn();
    const storage = new Map();
    const window = {
        LooperArcadeGuest: {onGamepad: jest.fn(), onScoreStatus: jest.fn(), connect: async () => ({globalScores, name: 'Test Knight', avatar: {src: '/img/1/goldenarmor.png', config: {...config, scale:1.75}}}), send},
        addEventListener(type, cb) { if (!events.has(type)) events.set(type, new Set()); events.get(type).add(cb); },
        removeEventListener(type, cb) { events.get(type)?.delete(cb); },
        setTimeout: (cb, delay) => { const id = ++sequence; timers.set(id,{cb,at:now + delay}); return id; },
        location: {reload: jest.fn()}
    };
    const sandbox = {window, console, document: {getElementById: node, getElementsByTagName: () => [], querySelectorAll: () => [], addEventListener(){}},
        performance: {now: () => now},
        Audio: class { play() {return Promise.resolve();} pause() {} load() {} },
        Image: class {set src(value) {this._src = value; queueMicrotask(() => this.onload());}},
        ResizeObserver: class {observe() {}},
        requestAnimationFrame: cb => { const id = ++sequence; frames.set(id, cb); return id; },
        cancelAnimationFrame: id => frames.delete(id), setTimeout: window.setTimeout, clearTimeout: id => timers.delete(id),
        localStorage: {getItem: key => storage.get(key), setItem: (key, val) => storage.set(key, val)},
        Math: Object.assign(Object.create(Math), {random: () => .5})
    };
    vm.runInNewContext(fs.readFileSync(path.join(__dirname, 'script.js'), 'utf8'), sandbox);
    for (let i=0; i<8; i++) await Promise.resolve();
    function key(code, type = 'keydown') { [...events.get(type) || []].forEach(cb => cb({code, preventDefault(){}})); }
    function tick(count) {
        for (let i=0; i<count; i++) {
            now += 1000/60;
            for (const [id,timer] of [...timers]) if(timer.at <= now) {timers.delete(id); timer.cb();}
            const callbacks = [...frames.values()]; frames.clear(); callbacks.forEach(cb => cb(now));
        }
    }
    return {node, send, tick, key, storage, window, position: () => lastSprite.slice(5, 7)};
}

test('avatar handoff loads and starting then firing updates the visible score', async () => {
    const f = await boot();
    expect(f.send).toHaveBeenCalledWith('loaded');
    expect(f.node('owlName').textContent).toBe('TEST KNIGHT');
    f.node('startBtn').click();
    expect(f.node('lives').textContent).toBe('LIVES: ❤️❤️❤️');
    f.key('Space'); f.tick(600); f.key('Space','keyup');
    expect(Number(f.node('score').textContent.replace('SCORE: ', ''))).toBeGreaterThan(0);
    expect(f.send.mock.calls.some(([type]) => type === 'result')).toBe(false);
});

test('a finished run emits one result for its playthrough and Enter starts a new one', async () => {
    const f = await boot();
    f.node('startBtn').click();
    f.tick(18000); // Let the formation reach the player without firing.
    const results = f.send.mock.calls.filter(([type]) => type === 'result');
    expect(results).toHaveLength(1);
    expect(results[0][1]).toEqual({play:1, score:0, level:1});
    expect(f.storage.size).toBe(1);
    f.key('Enter'); f.tick(1);
    expect(f.node('lives').textContent).toBe('LIVES: ❤️❤️❤️');
    expect(f.node('score').textContent).toBe('SCORE: 0');
    expect(f.send.mock.calls.filter(([type]) => type === 'start-run')).toEqual([
        ['start-run', {play: 1}], ['start-run', {play: 2}]
    ]);
});

test('hosted play opens the shared board and ignores a score receipt from the previous run', async () => {
    const f = await boot(true);
    f.node('leaderboardBtn').click();
    expect(f.send).toHaveBeenCalledWith('open-highscores');
    f.node('startBtn').click();
    f.tick(18000);
    const notify = f.window.LooperArcadeGuest.onScoreStatus.mock.calls[0][0];
    expect(f.node('globalScoresBtn').hidden).toBe(false);
    notify({play: 1, saved: false});
    expect(f.node('globalScoreStatus').textContent).toContain('unavailable');
    f.key('Enter');
    notify({play: 1, saved: true});
    expect(f.node('globalScoreStatus').textContent).toBe('');
    expect(f.node('globalScoresBtn').hidden).toBe(true);
});

test('WASD moves on both axes with consistent diagonal speed and independent arrow-key aliases', async () => {
    const f = await boot();
    f.node('startBtn').click();
    f.tick(1);
    const [x, y] = f.position();
    f.key('KeyD'); f.tick(1);
    const step = f.position()[0] - x;
    expect(step).toBeGreaterThan(0);
    f.key('KeyD', 'keyup');
    f.key('KeyA'); f.tick(1); f.key('KeyA', 'keyup');
    expect(f.position()[0]).toBeCloseTo(x);
    f.key('KeyW'); f.tick(1);
    expect(f.position()[1]).toBeCloseTo(y - step);
    f.key('ArrowUp'); f.key('KeyW', 'keyup'); f.tick(1);
    expect(f.position()[1]).toBeCloseTo(y - 2 * step);
    f.key('ArrowUp', 'keyup'); f.key('KeyS'); f.key('KeyD');
    const before = f.position();
    f.tick(1);
    const [afterX, afterY] = f.position();
    expect(afterX).toBeGreaterThan(before[0]);
    expect(afterY).toBeGreaterThan(before[1]);
    expect(Math.hypot(afterX - before[0], afterY - before[1])).toBeCloseTo(step);
    f.key('KeyD', 'keyup');
    f.tick(60);
    const bottom = f.position()[1];
    f.tick(3);
    expect(f.position()[1]).toBe(bottom);
    f.key('KeyS', 'keyup'); f.key('KeyW'); f.tick(60);
    const top = f.position()[1];
    expect(top).toBeLessThan(bottom);
    f.tick(3);
    expect(f.position()[1]).toBe(top);
});

test('only fresh gameplay presses emit spectator clacks, not menu keys or holds', async () => {
    const f = await boot();
    const cues = () => f.send.mock.calls.filter(([type])=>type==='cabinet-cue');
    f.key('Space'); f.key('Space','keyup');
    expect(cues()).toEqual([]);
    f.node('startBtn').click();
    f.key('Space'); f.key('Space'); f.tick(15);
    f.key('Space','keyup'); f.key('KeyD');
    expect(cues()).toEqual([
        ['cabinet-cue',{cue:'button',level:3}],
        ['cabinet-cue',{cue:'button',level:1}]
    ]);
});

test('controller starts, flies and fires, and release or disconnect leaves keyboard movement intact', async () => {
    const f = await boot(true);
    const [pad, reset] = f.window.LooperArcadeGuest.onGamepad.mock.calls[0];
    pad('x', true);
    expect(f.send).toHaveBeenCalledWith('open-highscores');
    pad('a', true); pad('a', false); f.tick(1);
    const [x, y] = f.position();
    pad('left', true); pad('up', true); f.tick(2);
    expect(f.position()[0]).toBeLessThan(x);
    expect(f.position()[1]).toBeLessThan(y);
    pad('left', false);
    const [stopped] = f.position();
    f.tick(1);
    expect(f.position()[0]).toBe(stopped);
    f.key('KeyD');
    reset();
    const [, height] = f.position();
    f.tick(1);
    expect(f.position()[0]).toBeGreaterThan(stopped);
    expect(f.position()[1]).toBe(height);
    f.key('KeyD', 'keyup');
    pad('a', true); f.tick(600);
    expect(Number(f.node('score').textContent.replace('SCORE: ', ''))).toBeGreaterThan(0);
});

test('A starts a fresh Space Owls run after game over', async () => {
    const f = await boot();
    const [pad] = f.window.LooperArcadeGuest.onGamepad.mock.calls[0];
    pad('a', true); pad('a', false); f.tick(18000);
    pad('a', true);
    expect(f.send).toHaveBeenCalledWith('start-run', {play: 2});
});
