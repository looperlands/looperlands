const fs = require('fs');
const vm = require('vm');
const burrwood = require('../maps/world_client_burrwood.json');
let access;
vm.runInNewContext(fs.readFileSync(require.resolve('./woodland-access'), 'utf8'), {
    define: factory => {access = factory();}
});

test('only the Woodland Folk door into The Long Table offers the collection', () => {
    const room = burrwood.scenes.find(scene => scene.name === 'The Long Table');
    const map = {mapId: 'burrwood', scenes: {[room.id]: {contains: ({gridX, gridY}) =>
        gridX >= room.x && gridX < room.x + room.w && gridY >= room.y && gridY < room.y + room.h}}};
    const entrances = burrwood.doors.filter(door => access.isEntrance(map,
        {collection: door.tcollection, x: door.tx, y: door.ty}));
    expect(entrances).toHaveLength(1);
    expect(entrances[0]).toMatchObject({x: 74, y: 115});
    expect(access.isEntrance({...map, mapId: 'main'}, {collection: 'Woodland Folk', x: room.x, y: room.y})).toBe(false);
});

test('the current wallet may enter with any equipped avatar without a prompt', async () => {
    const prompt = jest.fn();
    await expect(access.check(async () => true, () => true, prompt)).resolves.toBe(true);
    expect(prompt).not.toHaveBeenCalled();
});

test('dismissing the collection leaves the player outside', async () => {
    const prompt = jest.fn().mockResolvedValue(false);
    await expect(access.check(async () => false, () => true, prompt)).resolves.toBe(false);
    expect(prompt).toHaveBeenCalledWith(false);
});

test('only definitive denials offer the collection and retry requires a fresh positive result', async () => {
    const lookup = jest.fn().mockRejectedValueOnce(Error('offline')).mockResolvedValueOnce('true')
        .mockResolvedValueOnce(false).mockResolvedValueOnce(true);
    const prompt = jest.fn().mockResolvedValue(true);
    await expect(access.check(lookup, () => true, prompt)).resolves.toBe(true);
    expect(prompt.mock.calls).toEqual([[true], [true], [false]]);
});

test.each([true, false])('discard late ownership decisions after leaving the entrance (%s)', async owns => {
    const prompt = jest.fn();
    const stillHere = jest.fn().mockReturnValueOnce(true).mockReturnValue(false);
    await expect(access.check(async () => owns, stillHere, prompt)).resolves.toBe(false);
    expect(prompt).not.toHaveBeenCalled();
});
