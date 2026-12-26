const fs = require('fs');
const vm = require('vm');
const updateRelayAudio = require('./relay-audio');
const {createShift} = require('../../server/world-definitions/relay-shift');

function listener(x, y) {
    const playCue = jest.fn();
    const game = {
        map: {mapId: 'relayfactory'}, worldMusicSnapshot: '[]',
        audioManager: {
            soundscape: {playCue}, ambienceActive: () => true, volumes: {sound: 1},
            listenerPosition: () => ({x, y})
        }
    };
    return {game, playCue, receive: state => updateRelayAudio(game, [{id: 'relay-factory', data: structuredClone(state)}])};
}

test('multiple listeners hear confirmed pushes and the final span once, with opposite panning', () => {
    const shift = createShift(), left = listener(52, 83), right = listener(62, 83), far = listener(86, 108);
    const broadcast = () => [left, right, far].forEach(player => player.receive(shift.state));
    broadcast();
    for (let x = 53; x <= 59; x++) {
        shift.step('operator', [x - 1, 83], [x, 83], 0);
        broadcast();
        broadcast();
    }
    expect(far.playCue).not.toHaveBeenCalled();
    for (const player of [left, right]) {
        expect(player.playCue).toHaveBeenCalledTimes(7);
        const [[push, position], , , , , , [span]] = player.playCue.mock.calls;
        expect(Math.sign(position.pan)).toBe(player === left ? 1 : -1);
        expect(push).not.toBe(span);
    }
});

test('world changes, disabled effects and a shift reset never replay past actions', () => {
    let scenery;
    vm.runInNewContext(fs.readFileSync(require.resolve('./worldscenery'), 'utf8'), {
        define: (_, factory) => {scenery = factory(null, updateRelayAudio);}
    });
    const renderer = {registerExtension() {}, setExtensionData() {}};
    const {game, playCue} = listener(32, 110);
    const shift = createShift();
    shift.state.installed = [0,1];
    shift.state.belts = {delivered:true};
    const send = () => scenery.update(renderer, {rendererExtensions: [
        {id: 'relay-factory', script: 'relay-factory-worker.js', data: structuredClone(shift.state)}
    ]}, game);
    const toggle = () => shift.step('operator', [32, 109], [32, 110], 0);
    send();
    game.audioManager.volumes.sound = 0;
    toggle(); send();
    game.audioManager.volumes.sound = 1;
    send();
    scenery.update(renderer, null, game);
    toggle(); send();
    shift.state.round++;
    toggle(); send();
    expect(playCue).not.toHaveBeenCalled();
    toggle(); send();
    expect(playCue).toHaveBeenCalledTimes(1);
});

test('a changing echo track stays quiet between record, playback and activation', () => {
    const {receive, playCue} = listener(24, 85);
    const {state} = createShift();
    receive(state);
    state.echo = {track: [[32, 85]], since: null};
    receive(state);
    state.echo.track.push([31, 85]);
    receive(state);
    expect(playCue).toHaveBeenCalledTimes(1);
    state.echo.since = 100;
    receive(state);
    state.awake = true;
    receive(state);
    expect(new Set(playCue.mock.calls.map(([make]) => make)).size).toBe(3);
});

test('one sound per belt movement distinguishes the catch and delivery even with repeat packets', () => {
    const {receive,playCue} = listener(54,111);
    const {state} = createShift();
    for (const cell of [54,52,50,52,54,56,58]) {
        const crate = state.belts?.crate === 50 ? 50 : cell;
        state.belts = {crate,cell,park:50,lift:58,delivered:cell===58};
        receive(state);
        receive(state);
    }
    expect(playCue).toHaveBeenCalledTimes(6);
    expect(new Set(playCue.mock.calls.map(([make]) => make)).size).toBe(3);
});

test('the sorter signals cargo arrival, routing, rejection, return and installation', () => {
    const {receive, playCue} = listener(55, 111);
    const {state} = createShift();
    receive(state);
    for (const phase of ['belt', 'wait', 'sort', 'return', 'wait', 'sort', 'arm']) {
        state.cargo = {phase, item: 0, lane: 0};
        receive(state);
    }
    state.cargo = null;
    state.installed.push(0);
    receive(state);
    expect(playCue).toHaveBeenCalledTimes(6);
    const buffers = playCue.mock.calls.map(([make]) => make);
    expect(buffers[1]).toBe(buffers[4]);
    expect(buffers[2]).not.toBe(buffers[5]);
    const context = {createBuffer(channels, n) {
        const samples = new Float32Array(n);
        return {getChannelData: () => samples};
    }};
    for (const make of new Set(buffers)) {
        const buffer = make(context);
        const samples = buffer.getChannelData(0);
        expect(buffer).toBe(make(context));
        expect(samples.every(value => Number.isFinite(value) && Math.abs(value) <= 1)).toBe(true);
        expect(samples.some(value => Math.abs(value) > .2)).toBe(true);
        expect(Math.abs(samples[0]) + Math.abs(samples.at(-1))).toBeLessThan(.001);
    }
});

test('lab patrols stay quiet while a local push and lock completion have distinct cues', () => {
    const {createScene} = require('../../server/world-definitions/relay-labs');
    const scene = createScene({players: {}});
    const {game, playCue} = listener(19, 59);
    game.map.mapId = 'relaylabs';
    const packet = scene.packet().rendererExtensions;
    const lab = packet[0].data;
    const receive = () => updateRelayAudio(game, structuredClone(packet));
    receive();
    lab.units[0].since++;
    receive();
    expect(playCue).not.toHaveBeenCalled();
    lab.locks[0].crates[0] = [19, 58];
    receive();
    lab.locks[0].solved = true;
    receive();
    receive();
    expect(playCue).toHaveBeenCalledTimes(2);
    expect(playCue.mock.calls[0][0]).not.toBe(playCue.mock.calls[1][0]);
});

test('a shared plate clicks once on first contact and once on final release, consuming muted changes', () => {
    const {game, receive, playCue} = listener(20, 82);
    const {state} = createShift(), tile = [20, 82];
    const step = contacts => receive({...state, contacts});
    receive(state);
    step([tile, tile]);
    step([tile]);
    step([]);
    step([]);
    expect(playCue).toHaveBeenCalledTimes(2);
    expect(playCue.mock.calls[0][0]).not.toBe(playCue.mock.calls[1][0]);
    game.audioManager.volumes.sound = 0;
    step([tile]);
    game.audioManager.volumes.sound = 1;
    step([tile]);
    expect(playCue).toHaveBeenCalledTimes(2);
});

test('a player depresses a lab plate, but only a crate toggles its relay alongside the slide', () => {
    const {game, playCue} = listener(15, 77);
    game.map.mapId = 'relaylabs';
    const packet = require('../../server/world-definitions/relay-labs').createScene({players: {}}).packet().rendererExtensions;
    const lab = packet[0].data, room = lab.locks.find(lock => lock.id === '04');
    const send = () => updateRelayAudio(game, structuredClone(packet));
    send();
    lab.contacts = [[15, 77]];
    send();
    lab.contacts = [];
    send();
    expect(playCue).toHaveBeenCalledTimes(2);
    room.crates[1] = [15, 77];
    send();
    send();
    room.crates[1] = [15, 76];
    send();
    const cues = playCue.mock.calls.map(([make]) => make);
    expect(cues).toHaveLength(6);
    expect(new Set(cues).size).toBe(5);
});
