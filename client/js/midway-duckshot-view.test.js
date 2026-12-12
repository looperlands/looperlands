const fs = require('node:fs');
const vm = require('node:vm');
const rules = require('../../shared/js/midway-duckshot');

function load(name, ...deps) {
    let result;
    vm.runInNewContext(fs.readFileSync(require.resolve('./' + name), 'utf8'), {
        define: (_, build) => { result = build(...deps); }
    });
    return result;
}

const view = load('midway-duckshot-view', rules, load('midway-pixels'));

test('hover stays local to the player, with keyboard, click and touch shutters sharing the same rules', () => {
    const state = rules.create(12);
    const spectator = rules.create(12);
    expect(view.input(state, {type: 'pointermove', x: 25, y: 62})).toBeNull();
    expect(state).toEqual(spectator);
    const space = {type: 'keydown', code: 'Space'};
    expect(view.input(state, space)).toEqual([0, 25, 62]);
    expect(view.input(spectator, space)).toEqual([2]);
    expect(view.input(state, {type: 'pointerdown', x: 27, y: 84})).toEqual([0, 27, 84]);
    expect(view.input(state, {type: 'pointerup'})).toBeNull();
    expect(view.input(state, {type: 'keydown', code: 'ArrowRight'})).toEqual([1, 1, 1]);
    expect(view.input(state, {type: 'keyup', code: 'KeyD'})).toEqual([1, 1, 0]);
    expect(view.input(state, space)).toEqual([2]);
    expect(view.input(state, {type: 'keyup', code: 'Space'})).toBeNull();
    state.over = true;
    expect(view.input(state, space)).toBeNull();
});

test('local and spectator views draw the Looper, ducks and captures without changing the replay', () => {
    const ctx = {drawImage: jest.fn(), fillRect: jest.fn(), save: jest.fn(), restore: jest.fn(),
        translate: jest.fn(), scale: jest.fn()};
    const helpers = {image: file => file, avatar: jest.fn(), spectator: false};
    const state = rules.create(62);
    expect(view.status(state)).toBe('FLIGHT 1/3 · 15s');
    view.draw(ctx, state, helpers);
    expect(helpers.avatar).toHaveBeenCalledWith(160, 186, 43, 'up', false);
    expect(ctx.drawImage.mock.calls.map(args => args[0])).toEqual(expect.arrayContaining([
        'duckshot-camera.png', 'duckshot-marsh.png', 'duckshot-mallardFly.png'
    ]));
    const {x, y} = state.ducks[0];
    rules.step(state, [[0, x, y]]);
    const replay = JSON.stringify(state);
    view.draw(ctx, state, helpers);
    view.draw(ctx, state, {...helpers, spectator: true, reduced: true});
    expect(JSON.stringify(state)).toBe(replay);
    for (let i = 0; i < 145; i++) rules.step(state, []);
    rules.step(state, [[0, 0, 0]]);
    view.draw(ctx, state, helpers);
    expect(ctx.drawImage.mock.calls.some(args => args[0] === 'duckshot-goldFly.png')).toBe(true);
    view.draw(ctx, state, {...helpers, image: () => null});
    while (!state.over) rules.step(state, []);
    expect(view.status(state)).toBe('FLIGHT 3/3 · 0s');
});
