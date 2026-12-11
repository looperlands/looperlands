global.Types = {};
const PianoRoom = require('./pianoroom');
const {songs} = require('../../shared/js/piano');
const Types = require('../../shared/js/gametypes');

function fixture() {
    let time = 100000;
    const bench = {x: 145, y: 147, w: 1, h: 1};
    const scene = {x: 125, y: 133, w: 26, h: 18};
    const world = {players: {}, releasePlayerAggro:jest.fn(), map: {triggers: [{...bench, minigame:'piano'}], getSceneAt: () => scene}};
    const room = new PianoRoom(world, bench, scene, () => time);
    function player(id,x,y) {
        const events = [];
        return world.players[id] = {id,x,y,events,clearTarget:jest.fn(),isBot:()=>false,send: ([opcode,event]) => {
            expect(opcode).toBe(Types.Messages.PIANO); events.push(event);
        }};
    }
    const a=player(1,bench.x,bench.y), b=player(2,bench.x,bench.y), listener=player(3,128,136), outside=player(4,110,138);
    const command = (p,op,v=0) => room.command(p,op,v);
    function advance(ms) { time += ms; room.tick(); }
    return {room,world,a,b,listener,outside,command,advance};
}
const notes = p => p.events.filter(e => ['on','off'].includes(e.type)).map(e=>[e.type,e.pitch]);

test('players must step onto the stool to take the bench', () => {
    const {a,room,command} = fixture();
    a.y++;
    command(a,'sit');
    expect(room.owner).toBeNull();
    expect(a.events.at(-1)).toMatchObject({type:'released', reason:'distance'});
    a.y--;
    command(a,'sit');
    expect(room.isSeated(a)).toBe(true);
});

test('the authored scene is the acoustic boundary; only the seated player can perform', () => {
    const {room,world,a,b,listener,outside,command} = fixture();
    expect(PianoRoom.fromMap(world).room.x).toBe(125);
    expect(PianoRoom.fromMap({map:{triggers:[]}})).toBeNull();
    command(outside,'sit'); expect(room.owner).toBeNull();
    command(a,'sit'); expect(world.releasePlayerAggro).toHaveBeenCalledWith(a); expect(a.clearTarget).toHaveBeenCalled();
    command(a,'free'); command(b,'down',60); command(listener,'down',60);
    command(a,'down',NaN); command(a,'down',130); command(a,'down',60.1);
    command(a,'down',67); command(a,'up',67);
    expect(notes(listener)).toEqual([['on',67],['off',67]]);
    expect(notes(b)).toEqual(notes(listener)); expect(notes(a)).toEqual([]);
    expect(outside.events.map(e=>e.type)).toEqual(['released']);
});

test('pedal, re-strikes and a late arrival reflect exactly the sounding keys, including releases', () => {
    const {a,listener,outside,command,advance}=fixture();
    command(a,'sit'); command(a,'free');
    command(a,'down',60); command(a,'pedal',1); command(a,'up',60); command(a,'down',64);
    Object.assign(outside,{x:140,y:136}); advance(1500);
    expect(outside.events.at(-1)).toMatchObject({type:'sync', own:false, mode:'free', elapsed:1500, notes:[{pitch:60,at:0},{pitch:64,at:0}]});
    command(a,'down',60); command(a,'up',60); command(a,'pedal',0);
    expect(notes(listener)).toEqual([['on',60],['on',64],['off',60],['on',60],['off',60]]);
    command(a,'up',64); expect(outside.events.at(-1)).toMatchObject({type:'off',pitch:64,at:1500});
    outside.x=111; advance(120); expect(outside.events.at(-1).type).toBe('quiet');
    command(a,'down',65); expect(outside.events.at(-1).type).toBe('quiet');
});

test.each(songs.map((song, index) => [song.title, index]))('%s shares its clock and only the performed lead with late listeners', (_, index) => {
    const {a,b,listener,outside,room,command,advance}=fixture();
    const song = songs[index];
    command(a,'sit'); command(a,'song',999); expect(room.mode).toBe('idle');
    command(a,'song',index);
    expect(listener.events.at(-1)).toMatchObject({mode:'song',song:index,elapsed:expect.closeTo(-song.countIn,5),own:false});
    expect(a.events.at(-1).own).toBe(true);
    advance(song.countIn + 160); command(a,'down',69); advance(185); command(a,'up',69);
    outside.x=141; advance(1200);
    expect(outside.events.at(-1)).toMatchObject({elapsed:expect.closeTo(1545,5),notes:[]});
    expect(notes(listener)).toEqual([['on',69],['off',69]]);
    const [on,off] = listener.events.filter(e=>e.pitch===69); expect(off.at-on.at).toBe(185);
    command(b,'sit'); expect(b.events.at(-1).type).toBe('queued'); advance(song.duration);
    expect(a.events.map(e=>e.type)).toContain('finished'); expect(room.owner).toBe(b);
    command(b,'free'); command(b,'down',65); expect(notes(a)).toEqual([['on',65]]);
});

test.each(songs.map((song, index) => [song.title, index]))('%s sends every playable pitch to the room in order', (_, index) => {
    const {a,listener,command,advance} = fixture();
    const song = songs[index];
    command(a,'sit'); command(a,'song',index);
    let elapsed = -song.countIn;
    for (const {at, pitch} of song.notes) {
        advance(at - elapsed);
        command(a,'down',pitch); command(a,'up',pitch);
        elapsed = at;
    }
    expect(notes(listener)).toEqual(song.notes.flatMap(({pitch}) => [['on',pitch],['off',pitch]]));
});

test('a queued player gets the bench after free play, a cancelled wait removes the deadline', () => {
    const {a,b,room,command,advance}=fixture(); command(a,'sit'); command(a,'free'); command(b,'sit');
    expect(a.events.at(-1)).toMatchObject({type:'waiting',remaining:90000}); advance(45000);
    command(b,'sit'); command(b,'leave'); advance(100000); expect(room.owner).toBe(a);
    command(b,'sit'); advance(89900); expect(room.owner).toBe(a); advance(101); expect(room.owner).toBe(b);
});

test.each(['disconnect','death','walk','leave'])('%s silences held notes and allows a different player to play', reason => {
    const {a,b,room,listener,command,advance}=fixture();
    command(a,'sit'); command(a,'free'); command(a,'down',62); command(a,'pedal',1); command(a,'up',62);
    if(reason==='disconnect') { a.disconnected=true; room.forget(a); }
    if(reason==='death') { a.isDead=true; advance(30); }
    if(reason==='walk') { a.x--; a.y--; advance(30); }
    if(reason==='leave') command(a,'leave');
    expect(room.owner).toBeNull(); expect(listener.events.at(-1).type).toBe('quiet');
    command(b,'sit'); command(b,'free'); command(b,'down',63); expect(notes(listener).at(-1)).toEqual(['on',63]);
});

test('polyphony is bounded and damping still works after a burst of notes', () => {
    const {a,room,listener,command}=fixture(); command(a,'sit'); command(a,'free');
    for(let i=0;i<42;i++) command(a,'down',48+i%12);
    expect(room.keys.notes.size).toBe(8); expect(notes(listener).filter(([type])=>type==='on')).toHaveLength(40);
    for(let i=48;i<60;i++) command(a,'up',i);
    expect(room.keys.notes.size).toBe(0);
});
