const fs = require('fs'), vm = require('vm');
const main = require('../maps/world_client_main.json');
const gate = require('../maps/world_client_relaygate.json');
const door = main.doors.find(door => door.tmap === 'relaygate');
const origin = {map: 'main', x: door.x, y: door.y};
const destination = {map: door.tmap, x: door.tx, y: door.ty};

function load(storage) {
    let arrival;
    vm.runInNewContext(fs.readFileSync(require.resolve('./relayarrival'), 'utf8'), {
        define: build => {arrival = build();}, localStorage: storage
    });
    return arrival;
}
function player(nftId, play = true) {
    return {mapId: 'relaygate', player: {gridX: door.tx, gridY: door.ty}, storage: {walletId: 'local', nftId},
        scriptedSequence: {playReveal: jest.fn().mockReturnValue(play)}};
}

test('only the real Main portal arms the reveal, once per local avatar even after a reload', () => {
    const entries = new Map(), storage = {getItem: key => entries.get(key), setItem: (key, value) => entries.set(key, value)};
    const arrival = load(storage), a = player('a'), b = player('b');
    for (const [from, to] of [[undefined, destination], [{map: 'relayfactory', x: 64, y: 45}, destination],
        [{...origin, x: 59}, destination], [origin, {...destination, y: 24}]]) arrival(a, from, to);
    expect(a.scriptedSequence.playReveal).not.toHaveBeenCalled();
    expect(gate.checkpoints).toEqual(expect.arrayContaining([expect.objectContaining({x: destination.x, y: destination.y})]));
    arrival(a, origin, destination);
    arrival(a, origin, destination);
    load(storage)(a, origin, destination);
    arrival(b, origin, destination);
    expect(entries.size).toBe(2);
    expect(a.scriptedSequence.playReveal).toHaveBeenCalledTimes(1);
    expect(b.scriptedSequence.playReveal).toHaveBeenCalledTimes(1);
    const {frame, focus} = a.scriptedSequence.playReveal.mock.calls[0][0];
    const scene = gate.scenes[0];
    expect(frame.w).toBe(scene.w);
    expect(focus.y - frame.h / 2).toBeGreaterThanOrEqual(0);
    expect(focus.y + frame.h / 2).toBeLessThan(scene.h);
});

test('skip unavailable or reduced-motion playback, recover next time, and retain in-memory once when storage fails', () => {
    const arrival = load(null), a = player('a', false);
    arrival(a, origin, destination);
    a.scriptedSequence.playReveal.mockReturnValue(true);
    arrival(a, origin, destination);
    arrival(a, origin, destination);
    expect(a.scriptedSequence.playReveal).toHaveBeenCalledTimes(2);
});
