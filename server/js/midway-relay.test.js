global.Types = {};
const {Messages} = require('../../shared/js/gametypes');
const relay = require('./midway-relay');
const {games, validInputs} = require('../../shared/js/midway');

const duckville = require('../maps/world_server_duckville.json');
const {contains} = require('../../shared/js/gameplayzones');

function fixture() {
    const world = {id: 'world_duckville', players: {}, map: {
        triggers: Object.fromEntries(duckville.triggers.map(trigger => [trigger.id, {...trigger}])),
        getSceneAt: (x, y) => duckville.scenes.find(scene => contains(scene, x, y))
    }};
    function add(id, x = 142, y = 137, flags = {}) {
        return world.players[id] = {id, x, y, server: world, hasEnteredGame: true,
            isBot: () => false, send: jest.fn(), ...flags};
    }
    const source = add(10), listener = add(11, 126, 145);
    return {world, add, source, listener};
}

test('simultaneous machines relay only their own inputs to live Loopers in the room', () => {
    const {add, listener, source} = fixture();
    const outside = [add(12, 124), add(13, 144, 137, {isDead: true}), add(14, 144, 137, {disconnected: true}),
        add(15, 144, 137, {hasEnteredGame: false}), add(16, 144, 137, {isBot: () => true})];
    const crossing = add(17, 144), ducks = add(18, 146);
    for (const [actor, id, action] of [[source, 1358, [0]], [crossing, 1359, [3]], [ducks, 1361, [0, 100, 89]]]) {
        relay(actor, id, 0xffffffff, 0, [], 0);
        relay(actor, id, 0xffffffff, 6, [[3, action]], 200);
        const packet = [Messages.MIDWAY, id, actor.id, 0xffffffff, 6, [[3, action]]];
        expect(listener.send).toHaveBeenLastCalledWith(packet);
        expect(actor.send).not.toHaveBeenCalledWith(packet);
    }
    expect(listener.send).toHaveBeenCalledTimes(6);
    for (const player of outside) expect(player.send).not.toHaveBeenCalled();
});

test('the waterside camera carries only to nearby players in Butterfly Grove', () => {
    const {add, listener} = fixture();
    const actor = add(20, 26, 192), near = add(21, 42, 192), far = add(22, 42, 193);
    relay(actor, 910078, 0, 0, [], 0);
    expect(near.send).toHaveBeenCalledWith([Messages.MIDWAY, 910078, 20, 0, 0, []]);
    expect(far.send).not.toHaveBeenCalled();
    expect(listener.send).not.toHaveBeenCalled();
});

test('late spectators receive complete bounded history without splitting a tick, then only deltas', () => {
    const {add, source, listener} = fixture();
    const rules = games['skeeball.nexus'].rules;
    const history = Array.from({length: 72}, (_, i) => [Math.floor(i / 3), [i % 2]]);
    relay(source, 1358, 41, 0, [], 0);
    relay(source, 1358, 41, 12, history.slice(0, 36), 400);
    const late = add(12);
    relay(source, 1358, 41, 24, history.slice(36), 800);
    let cursor = 0;
    const received = late.send.mock.calls.flatMap(([[, , , , tick, inputs]]) => {
        expect(inputs.length).toBeLessThanOrEqual(64);
        expect(validInputs(rules, inputs, cursor, tick)).toBe(true);
        cursor = tick;
        return inputs;
    });
    expect(received).toEqual(history);
    expect(cursor).toBe(24);
    expect(listener.send).toHaveBeenLastCalledWith([Messages.MIDWAY, 1358, 10, 41, 24, history.slice(36)]);
    relay(source, 1358, 41, 30, [], 1000);
    expect(late.send).toHaveBeenLastCalledWith([Messages.MIDWAY, 1358, 10, 41, 30, []]);
    relay(source, 1358, 41, -1, [], 1010);
    relay(source, 1358, 41, 36, [], 1200);
    expect(late.send).toHaveBeenLastCalledWith([Messages.MIDWAY, 1358, 10, 41, -1, []]);
});

test('only a live player on a matching cabinet can start and control its projection', () => {
    const {world, source, listener, add} = fixture();
    const other = add(12);
    relay(source, 1358, 9, 6, [], 0);
    relay(source, 1358, -1, 0, [], 0);
    relay(source, 1358, 0x100000000, 0, [], 0);
    relay(source, 1359, 9, 0, [], 0);
    relay(add(13, 115, 138), 1336, 9, 0, [], 0);
    relay(add(14, 142, 137, {isDead: true}), 1358, 9, 0, [], 0);
    world.id = 'world_main';
    relay(source, 1358, 9, 0, [], 0);
    expect(listener.send).not.toHaveBeenCalled();
    world.id = 'world_duckville';
    relay(source, 1358, 9, 0, [], 0);
    relay(source, 1358, 10, 0, [], 200);
    relay(other, 1358, 10, 0, [], 700);
    relay(other, 1358, 9, -1, [], 710);
    relay(source, 1358, 10, -1, [], 720);
    expect(listener.send).toHaveBeenCalledTimes(1);
    source.disconnected = true;
    relay(other, 1358, 10, 0, [], 800);
    expect(listener.send).toHaveBeenLastCalledWith([Messages.MIDWAY, 1358, 12, 10, 0, []]);
});

test('rejects invalid actions, time jumps and input floods without dropping coalesced legal inputs', () => {
    const {source, listener} = fixture();
    const send = (tick, inputs, now) => relay(source, 1358, 42, tick, inputs, now);
    send(0, [], 0);
    send(1, [[0, [0]]], 10);
    send(2, [[1, [1]]], 20);
    send(6, [[4, [2]]], 120);
    send(6, [[0, [1]]], 120);
    send(6, [[6, [1]]], 120);
    send(6, [[4, [0]], [3, [0]]], 120);
    send(6, Array(5).fill([2, [0]]), 120);
    send(25, [], 120);
    expect(listener.send).toHaveBeenCalledTimes(1);
    send(6, [], 200);
    expect(listener.send).toHaveBeenLastCalledWith([Messages.MIDWAY, 1358, 10, 42, 6, [[0, [0]], [1, [1]]]]);
    send(30, Array.from({length: 65}, (_, i) => [6 + Math.floor(i / 4), [0]]), 1000);
    send(67, [], 3500);
    expect(listener.send).toHaveBeenCalledTimes(2);
});

test('a final frame immediately after a regular packet gets one burst slot, then updates coalesce', () => {
    const {source, listener} = fixture();
    const send = (tick, now) => relay(source, 1358, 24, tick, [], now);
    send(0, 0);
    send(6, 200);
    send(7, 233);
    expect(listener.send).toHaveBeenLastCalledWith([Messages.MIDWAY, 1358, 10, 24, 7, []]);
    send(8, 266);
    send(9, 300);
    expect(listener.send.mock.calls.map(([[, , , , tick]]) => tick)).toEqual([0, 6, 7, 9]);
});
