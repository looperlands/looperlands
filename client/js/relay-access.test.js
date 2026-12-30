const vm=require('vm'), fs=require('fs');
let isEntrance, check, kioskAt;
vm.runInNewContext(fs.readFileSync(require.resolve('./relay-access'),'utf8'),{
    define:factory=>{({isEntrance, check, kioskAt} = factory());}
});

test('the station only offers the collection at Gate A', () => {
    const station = require('../maps/world_client_relaygate.json');
    const entrances = station.doors.filter(door => isEntrance({mapId: 'relaygate'},
        {map: door.tmap, collection: door.tcollection}));
    expect(entrances.map(door => [door.x, door.y])).toEqual([[27, 21], [28, 21], [29, 21]]);
    expect(isEntrance({mapId: 'main'}, {map: 'relayfactory', collection: 'Relay-07'})).toBe(false);
});

test('a holder proceeds without opening a popup',async()=>{
    const prompt=jest.fn();
    await expect(check(async()=>true,()=>true,prompt)).resolves.toBe(true);
    expect(prompt).not.toHaveBeenCalled();
});

test('a denied player may dismiss the invitation and stay in town',async()=>{
    const prompt=jest.fn().mockResolvedValue(false);
    await expect(check(async()=>false,()=>true,prompt)).resolves.toBe(false);
    expect(prompt).toHaveBeenCalledWith(false);
});

test('retries distinguish outages from denials and check for the new ownership result',async()=>{
    const lookup=jest.fn().mockRejectedValueOnce(new Error()).mockResolvedValueOnce(null)
        .mockResolvedValueOnce(false).mockResolvedValueOnce(true);
    const prompt=jest.fn().mockResolvedValue(true);
    await expect(check(lookup,()=>true,prompt)).resolves.toBe(true);
    expect(prompt.mock.calls).toEqual([[true],[true],[false]]);
});

test.each([true,false])('a late response cannot move or interrupt a player who left the door',async decision=>{
    const stillHere=jest.fn().mockReturnValueOnce(true).mockReturnValue(false);
    const prompt=jest.fn();
    await expect(check(async()=>decision,stillHere,prompt)).resolves.toBe(false);
    expect(prompt).not.toHaveBeenCalled();
});

test('the whole left machine targets the correct action, without activating the right machine or the floor', () => {
    let methods;
    vm.runInNewContext(fs.readFileSync(require.resolve('./map'), 'utf8'), {
        Class: {extend: definition => definition}, define: (_, factory) => {methods = factory();},
        _: require('underscore'), isInt: Number.isInteger
    });
    const map = Object.assign(Object.create(methods), require('../maps/world_client_relaygate.json'));
    for (const x of [13, 14]) {
        for (const y of [28, 29, 30]) {
            expect(kioskAt(map, x, y)).toMatchObject({action: 'relay_kiosk', gridX: x, gridY: 30});
        }
        expect(kioskAt(map, x, 31)).toBeUndefined();
        expect(map.findNearestActionTileAround(x, 31, 1)?.action).toBe('relay_kiosk');
    }
    expect(kioskAt(map, 43, 29)).toBeUndefined();
    expect(kioskAt(map, 28, 21)).toBeUndefined();
});
