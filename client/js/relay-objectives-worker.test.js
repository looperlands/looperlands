const {factory, labs} = require('./relay-objectives-worker');
const {createShift} = require('../../server/world-definitions/relay-shift');
const {dispatchPacket} = require('../../server/world-definitions/relay-dispatch');
const {railPacket,railStep} = require('../../server/world-definitions/relay-rail');
const {createScene} = require('../../server/world-definitions/relay-labs');

function check(task) {
    expect(task.step).toMatch(/^\d\d \/ \d\d$/);
    expect(task.title.length).toBeGreaterThanOrEqual(10);
    for (const [field,width] of Object.entries({title:16,goal:37,why:58,how:60})) {
        expect(task[field]).toBeTruthy();
        expect(task[field].length).toBeLessThanOrEqual(width);
    }
    expect(task.target).toHaveLength(2);
    expect(task.target.every(Number.isInteger)).toBe(true);
    return task.target;
}

test('guide changes push sides around stops and corrects an extra relay without resetting', () => {
    const s = createShift().state;
    expect(check(factory(s,56,42))).toEqual([52,83]);
    expect(check(factory(s,52,83))).toEqual([53,83]);
    s.box = [56,86];
    expect(check(factory(s,52,83))).toEqual([55,86]);
    s.bridge = true;
    expect(check(factory(s,71,83))).toEqual([72,84]);
    s.cell = [72,82];
    expect(check(factory(s,72,83))).toEqual([71,82]);
    s.cell = [78,82];
    expect(check(factory(s,77,82))).toEqual([78,81]);
    s.cell = [78,83];
    s.volts = 3;
    expect(check(factory(s,86,83))).toEqual([86,82]);
    expect(factory(s,86,82).how).toContain('2 V to switch it off');
    s.volts = 1;
    expect(check(factory(s,82,83))).toEqual([90,83]);
});

test('the sorter follows the actual load, including an out-of-order part and a rejected lane', () => {
    const s = {...createShift().state,bridge:true,power:true,order:[2,0]};
    expect(check(factory(s,72,107))).toEqual([92,108]);
    for (const phase of ['hoist','belt','sort','return','wait','arm']) {
        s.cargo = {item:0,lane:phase==='arm' ? 1 : 0,phase};
        const target = check(factory(s,86,108));
        if (phase==='wait') expect(target).toEqual([62,115]);
        if (phase==='return' || phase==='sort') expect(target).toEqual([62,114]);
    }
    s.installed = [0];
    s.cargo = null;
    expect(check(factory(s,62,115))).toEqual([92,108]);
    s.cargo = {item:2,phase:'wait'};
    expect(check(factory(s,62,115))).toEqual([54,115]);
    expect(check(factory(s,54,115))).toEqual([54,114]);
});

test('the lever guide follows the catch, releasing the pad before recommending a reversal', () => {
    const s = {...createShift().state,bridge:true,power:true,installed:[0,1]};
    s.belts = {crate:54,park:58,lift:50};
    expect(check(factory(s,54,115))).toEqual([56,115]);
    s.belts.crate = 58;
    expect(check(factory(s,56,115))).toEqual([56,116]);
    expect(check(factory(s,56,116))).toEqual([52,115]);
});

test('Night Dispatch only takes over in its own wing and H can correct an unhelpful selection', () => {
    const s = {...createShift().state,dispatch:dispatchPacket()};
    expect(factory(s,103,43).title).toBe('TRANSFER SPAN');
    expect(factory(s,104,43).title).toBe('COOLANT BAY');
    expect(factory(s,104,61).title).toBe('SIGNAL GRID');
    const [a,b,c] = s.dispatch.coolant.pads;
    expect(check(factory(s,104,43))).toEqual(b); // The bearing points at the station until H is on.
    s.guide = true;
    // One pour from C to A would finish the job, but the player selected A.
    s.dispatch.coolant = {...s.dispatch.coolant,levels:[1,4,3],selected:0};
    expect(check(factory(s,...a))).toEqual([128,20]);
    const cancel = factory(s,128,20);
    expect(cancel.how).toContain('cancel');
    expect(check(cancel)).toEqual(a);
    s.dispatch.coolant.selected = null;
    expect(check(factory(s,...a))).toEqual(c);
    s.dispatch.coolant.selected = 2;
    expect(check(factory(s,...c))).toEqual(a);
});

test('Last Stop leaves the mailroom and original factory objectives intact and follows the printed ticket', () => {
    const s = {...createShift().state,dispatch:dispatchPacket(),rail:railPacket()};
    expect(factory(s,19,121).title).toBe('TRANSFER SPAN');
    expect(factory(s,134,119).title).toBe('SIGNAL GRID');
    expect(check(factory(s,119,120))).toEqual(s.rail.ticket);
    const ticket = railStep(undefined,[132,142],s.rail.ticket,0).state;
    s.rail = railPacket(ticket);
    expect(check(factory(s,36,150))).toEqual(s.rail.switches[1]);
    expect(check(factory(s,88,169))).toEqual(s.rail.valves[1]);
    s.guide = true;
    // Correct an extra switch, even when the ticket changes between players.
    for (const player of [1,2,3]) {
        const stub = railStep(undefined,[132,142],s.rail.ticket,player).state;
        s.rail = railPacket({...stub,points:[true,true,true]});
        expect(check(factory(s,36,150))).toEqual(s.rail.switches[stub.pattern.indexOf(false)]);
    }
});

test('the boiler guide can recover from any pressure without exceeding capacity', () => {
    const {ticket,capacity,target,whistle} = railPacket();
    const stub = railStep(undefined,[132,142],ticket,1).state;
    for (let pressure=0;pressure<=capacity;pressure++) {
        let progress = {...stub,pressure,points:stub.pattern};
        const seen = new Set();
        while (progress.pressure !== target) {
            expect(seen.has(progress.pressure)).toBe(false);
            seen.add(progress.pressure);
            const s = {rail:railPacket(progress),guide:true};
            const [x,y] = check(factory(s,88,169));
            progress = railStep(progress,[x,y+1],[x,y]).state;
        }
        expect(check(factory({rail:railPacket(progress)},88,169))).toEqual(whistle);
    }
});

test('suggested mirrors link TX to RX, then the live player covers the opposite plate', () => {
    const shift = createShift(), s = shift.state;
    Object.assign(s,{bridge:true,power:true,installed:[0,1],belts:{delivered:true}});
    for (let i=0;i<4;i++) {
        const [x,y] = check(factory(s,33,110));
        shift.step(1,[x+1,y],[x,y],0,new Map());
    }
    expect(s.light).toBe(true);
    expect(check(factory(s,32,110))).toEqual([32,85]);
    s.echo = {track:[[32,85]],since:null};
    expect(check(factory(s,32,85))).toEqual([20,82]);
    s.echo = {track:[[32,85],[20,88]],since:0};
    expect(check(factory(s,20,88))).toEqual([20,82]);
    s.echo = null;
    s.contacts = [[20,82]];
    expect(check(factory(s,32,85))).toEqual([20,88]);
    s.awake = true;
    expect(check(factory(s,20,88))).toEqual([43,95]);
});

test('the lab guide tracks shared Warden controls, isolation, each released bay and the archive', () => {
    const s = createScene({players:{}}).packet().rendererExtensions.find(ext => ext.id === 'relay-labs').data;
    s.pressure = 1;
    expect(check(labs(s,11,29))).toEqual([25,29]);
    s.units[0].stopped = true;
    expect(check(labs(s,42,19))).toEqual([42,19]);
    s.units[1].stopped = true;
    s.code = 1;
    expect(check(labs(s,66,29))).toEqual(s.rooms[2].pads[s.order[1]]);
    s.units[2].stopped = true;
    expect(check(labs(s,42,47))).toEqual(s.consoleTile);
    s.secure = true;
    for (const [i,b] of s.locks.entries()) {
        s.unlocked = i+1;
        expect(check(labs(s,42,50))).toEqual(b.entry);
        expect(check(labs(s,...b.entry))).toEqual(b.goals[0]);
        b.solved = true;
    }
    expect(check(labs(s,42,120))).toEqual(s.archive);
    s.archiveRead = true;
    expect(check(labs({...s, archivePending:true},42,47))).toEqual(s.archive);
    expect(check(labs(s,...s.archive))).toEqual([42,45]);
});

test('the return lift ends the tour and leaves replay optional', () => {
    const s = {...createShift().state,awake:true,archiveRead:true};
    const done=factory(s,43,97);
    expect(done.title).toBe('SHIFT COMPLETE');
    expect(check(done)).toEqual([20,85]);
    expect(check(factory({...s, archivePending:true},43,97))).toEqual([43,95]);
    s.archiveRead=false;
    expect(check(factory(s,43,97))).toEqual([43,95]);
    s.awake=false;
    s.archiveRead=true;
    expect(check(factory(s,19,85))).toEqual([52,83]);
});

test('the optional sweep targets a nearby unswept patrol and returns to the labs after the last hall', () => {
    const room={name:'Crown Forge',number:6,total:17,targets:[[146,104],[151,115]]};
    const dungeon={room,next:[116,23],cleared:Array(6).fill(false)};
    expect(check(labs({dungeon},151,112))).toEqual([151,115]);
    dungeon.room.targets=[];
    expect(labs({dungeon},151,112).target).toEqual([116,23]);
    dungeon.next=undefined;
    dungeon.cleared.fill(true);
    expect(check(labs({dungeon},151,112))).toEqual([76,48]);
});
