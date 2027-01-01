const fs = require('node:fs');
const vm = require('node:vm');

test('only the embedding arcade can relay gamepad edges and cancel held controls', () => {
    const events = {}, parent = {}, origin = 'https://example.test';
    const window = {parent, location: {origin}, addEventListener(type, cb) {events[type] = cb;}};
    const document = {body: {classList: {toggle() {}}}, querySelector: () => null};
    vm.runInNewContext(fs.readFileSync(require.resolve('./arcade-bridge'), 'utf8'), {window, document});
    const action = jest.fn(), reset = jest.fn();
    window.LooperArcadeGuest.onGamepad(action, reset);
    const send = (payload, override) => events.message({source: parent, origin,
        data: {channel: 'looper-arcade-v1', type: 'gamepad', button: 'a', down: true, ...payload}, ...override});
    send({}, {source: {}});
    send({}, {origin: 'https://other.test'});
    send({channel: 'other'});
    send({down: 'false'});
    send({type: 'gamepad-reset'}, {source: {}});
    expect(action).not.toHaveBeenCalled();
    expect(reset).not.toHaveBeenCalled();
    send({});
    send({down: false});
    send({type: 'gamepad-reset'});
    expect(action.mock.calls).toEqual([['a', true], ['a', false]]);
    expect(reset).toHaveBeenCalledTimes(1);
    document.activeElement = {closest: () => ({})};
    send({});
    expect(action).toHaveBeenCalledTimes(2);
    expect(reset).toHaveBeenCalledTimes(2);
    events.focusin({target: document.activeElement});
    expect(reset).toHaveBeenCalledTimes(3);
});
