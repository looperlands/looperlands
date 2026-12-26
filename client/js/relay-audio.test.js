const fs = require('fs');
const vm = require('vm');
const updateRelayAudio = require('./relay-audio');
const {createShift} = require('../../server/world-definitions/relay-shift');
const {dispatchPacket, dispatchStep} = require('../../server/world-definitions/relay-dispatch');
const {railPacket, railStep} = require('../../server/world-definitions/relay-rail');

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
    const dispose = jest.fn();
    const ShiftLog = jest.fn(() => ({update: jest.fn(), dispose}));
    const modules = {'relay-audio': updateRelayAudio, 'relay-shift-log': ShiftLog};
    vm.runInNewContext(fs.readFileSync(require.resolve('./worldscenery'), 'utf8'), {
        define: (deps, factory) => {scenery = factory(...deps.map(name => modules[name]));}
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
    expect(ShiftLog).toHaveBeenCalledTimes(1);
    scenery.update(renderer, null, game);
    expect(dispose).toHaveBeenCalledTimes(1);
    toggle(); send();
    shift.state.round++;
    toggle(); send();
    expect(playCue).not.toHaveBeenCalled();
    toggle(); send();
    expect(playCue).toHaveBeenCalledTimes(1);
});

test('only a newly discovered personal tape spins up, even after re-entry and muted finds', () => {
    const {game, playCue} = listener(36, 29);
    const player = {id: 1, x: 37, y: 29, isBot: () => false, hasEnteredGame: true};
    const scene = require('../../server/world-definitions/relay-factory').createScene({players: [player]});
    const send = () => {
        scene.tick();
        updateRelayAudio(game, structuredClone(scene.packet(player).rendererExtensions));
    };
    send();
    player.x = 36;
    send();
    send();
    updateRelayAudio(game, []);
    send();
    expect(playCue).toHaveBeenCalledTimes(1);
    expect(playCue.mock.calls[0][1].pan).toBeLessThan(0);
    checkClips([playCue.mock.calls[0][0]]);
    game.audioManager.volumes.sound = 0;
    player.x = 96;
    player.y = 22;
    game.audioManager.listenerPosition = () => player;
    send();
    game.audioManager.volumes.sound = 1;
    send();
    expect(playCue).toHaveBeenCalledTimes(1);
});

test('the last transmission is audible once near the archive and stays out of the combat halls', () => {
    const packet = require('../../server/world-definitions/relay-labs').createScene({players: {}}).packet().rendererExtensions;
    const lab = packet[0].data;
    const local = listener(...lab.archive), far = listener(104, 112);
    function send() {
        for (const {game} of [local, far]) {
            game.map.mapId = 'relaylabs';
            updateRelayAudio(game, structuredClone(packet));
        }
    }
    send();
    lab.archiveRead = true;
    send();
    send();
    expect(far.playCue).not.toHaveBeenCalled();
    expect(local.playCue).toHaveBeenCalledTimes(1);
    checkClips([local.playCue.mock.calls[0][0]]);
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

test('a personal coolant transfer and a five-light signal press each sound once at the action pad', () => {
    const {game, receive, playCue} = listener(128,19);
    const {state} = createShift();
    let progress;
    const send = () => receive({...state, dispatch: dispatchPacket(progress)});
    function press([x,y]) {
        game.audioManager.listenerPosition = () => ({x: x-1, y});
        progress = dispatchStep(progress, [x-1,y], [x,y], 100).state;
        send();
        send();
    }
    const {coolant,signal} = dispatchPacket();
    send();
    press(coolant.pads[0]);
    press(coolant.pads[1]);
    press(coolant.reset);
    press(signal.pads[4]);
    press(signal.reset);
    expect(playCue).toHaveBeenCalledTimes(3);
    expect(new Set(playCue.mock.calls.map(([clip]) => clip)).size).toBe(3);
    for (const [,position] of playCue.mock.calls) expect(position.pan).toBeGreaterThan(0);
});

test('a launch sounds once across delayed packets, wing re-entry and a new flight', () => {
    const {game, receive, playCue} = listener(134,46);
    const {state} = createShift();
    const ready = dispatchPacket({round: 1, levels: [4,4,0], selected: null, lights: Array(9).fill(true), launchedAt: null});
    const sent = {...ready, launchedAt: 200};
    function send(serverTime, dispatch) {
        game.worldAmbience = {config: {serverTime}};
        receive({...state, dispatch});
    }
    send(100, ready);
    send(200, sent);
    send(150, ready);
    send(210, sent);
    send(220);
    send(230, sent);
    send(240, {...dispatchPacket(), round: 2});
    expect(playCue).toHaveBeenCalledTimes(1);
});

test('the ticket, points, boiler fill, vent and whistle sound once at their own controls', () => {
    const {game, receive, playCue} = listener(132,141);
    const far = listener(56,42);
    const {state} = createShift();
    const {ticket, switches, valves, whistle} = railPacket();
    const [small,large,vent] = valves;
    let progress;
    function send() {
        const packet = {...state, rail: railPacket(progress)};
        receive(packet);
        far.receive(packet);
    }
    send();
    const route = [ticket, switches[0], switches[2], small, large, vent, small, whistle];
    for (const [x,y] of route) {
        game.audioManager.listenerPosition = () => ({x: x-1, y});
        progress = railStep(progress, [x-1,y], [x,y]).state;
        send();
        send();
    }
    receive(state); // Leave the station and return while the train is running.
    send();
    expect(far.playCue).not.toHaveBeenCalled();
    expect(playCue).toHaveBeenCalledTimes(route.length);
    for (const [,position] of playCue.mock.calls) expect(position.pan).toBeGreaterThan(0);
    const clips = playCue.mock.calls.map(([make]) => make);
    expect(clips[1]).toBe(clips[2]);
    expect(clips[3]).toBe(clips[4]);
    expect(clips[4]).toBe(clips[6]);
    expect(new Set(clips).size).toBe(5);
    checkClips(clips);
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
    checkClips(buffers);
});

function checkClips(buffers) {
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
}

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
