const fs = require('node:fs');
const vm = require('node:vm');
const rules = require('../../shared/js/midway-crossing');

function load(id, ...deps) {
    let result;
    vm.runInNewContext(fs.readFileSync(require.resolve(id), 'utf8'), {
        define: (_, factory) => { result = factory(...deps); }
    });
    return result;
}

const view = load('./midway-crossing-view', rules, load('./midway-pixels'));

test('keyboard, relative taps and swipes resolve to the same hop actions', () => {
    const state = rules.create(12);
    const send = (type, x, y) => view.input(state, {type, x, y});
    expect(view.input(state, {type: 'keydown', code: 'KeyW'})).toEqual([0]);
    expect(view.input(state, {type: 'keydown', code: 'ArrowLeft'})).toEqual([3]);
    expect(view.input(state, {type: 'keyup', code: 'ArrowLeft'})).toBeNull();
    expect(send('pointerdown', 108, 110)).toBeNull();
    expect(send('pointerup', 107, 111)).toEqual([0]);
    send('pointerdown', 10, 14);
    expect(send('pointerup', 35, 18)).toEqual([1]);
    send('pointerdown', 190, 90);
    expect(send('pointerup', 189, 120)).toEqual([2]);
    expect(send('pointerup', 0, 0)).toBeNull();
    state.pause = 1;
    expect(view.input(state, {type: 'keydown', code: 'ArrowUp'})).toBeNull();
});

test('world projection draws the same Looper, traffic and outcome without mutating replay state', () => {
    const ctx = {drawImage: jest.fn(), fillRect: jest.fn(), beginPath() {}, rect() {}, clip() {}, save() {}, restore() {}, scale() {}};
    const avatar = jest.fn();
    const helpers = {image: name => name, avatar, spectator: true};
    const state = rules.create(3);
    expect(view.status(state)).toBe('1/3 · 30s');
    view.draw(ctx, state, helpers);
    expect(avatar).toHaveBeenCalledWith(104, 159, 22, 'up', false);
    expect(ctx.drawImage).toHaveBeenCalledWith('crossing-ground.png', 0, 0);
    for (let i = 0; i < 45; i++) {
        rules.step(state, i % 5 === 0 ? [[0]] : []);
        const previous = JSON.stringify(state);
        view.draw(ctx, state, helpers);
        expect(JSON.stringify(state)).toBe(previous);
    }
    expect(view.status(state)).toBe('CLEAR!');
    expect(avatar).toHaveBeenLastCalledWith(104, 19, 22, 'down', false);
    expect(() => view.draw(ctx, state, {...helpers, image: () => null})).not.toThrow();
});
