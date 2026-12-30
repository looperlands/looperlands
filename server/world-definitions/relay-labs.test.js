const {createScene} = require('./relay-labs');

function lab(count = 1) {
    let now = 0;
    const players = Array.from({length: count}, () => ({
        x: 42, y: 49, hasEnteredGame: true, isBot: () => false
    }));
    const notify = jest.fn();
    const scene = createScene({players, sendNotifications: notify}, () => now);
    const state = () => scene.packet().rendererExtensions.find(ext => ext.id === 'relay-labs').data;
    function step(...tiles) {
        tiles.forEach((tile, i) => {
            if (tile) [players[i].x, players[i].y] = tile;
        });
        scene.tick();
    }
    function wait(ms) {
        now += ms;
        scene.tick();
    }
    step();
    const [coolant, clamp, optics] = state().rooms.map(room => room.pads);
    return {state, step, wait, notify, coolant, clamp: clamp[0], optics, consoleTile: state().consoleTile};
}

test('one player can isolate all three units and must use the separate reset to replay', () => {
    const {state, step, wait, coolant, clamp, optics, consoleTile} = lab();
    const first = state().order;
    step(consoleTile);
    expect(state().secure).toBe(false);
    step(coolant[0]);
    wait(1500);
    step(coolant[1]);
    wait(300);
    step(clamp);
    for (const key of first) step(optics[key]);
    expect(state().units.map(unit => unit.stopped)).toEqual([true, true, true]);
    expect(state().secure).toBe(false);
    step(consoleTile);
    wait(12000);
    expect(state()).toMatchObject({secure: true, round: 1});
    step([42, 49]);
    step(consoleTile);
    expect(state().secure).toBe(true);
    step(state().restartTile);
    expect(state()).toMatchObject({secure: false, round: 2, pressure: 0, expires: 0, pulse: 0, code: 0});
    expect(state().units.every(unit => !unit.stopped)).toBe(true);
    expect(state().order).not.toEqual(first);
});

test('coolant pressure expires after ten seconds even while standing on a pad', () => {
    const {state, step, wait, coolant} = lab();
    step(coolant[0]);
    wait(9999);
    expect(state().pressure).toBe(1);
    wait(1);
    expect(state()).toMatchObject({pressure: 0, expires: 0});
    step(coolant[1]);
    expect(state().units[0].stopped).toBe(false);
    step(coolant[0]);
    expect(state().units[0].stopped).toBe(true);
});

test('missing the clamp requires another step even if the drum passes through the center', () => {
    const {state, step, wait, clamp, notify} = lab();
    wait(100);
    step(clamp);
    expect(notify).toHaveBeenCalledWith(expect.anything(), expect.stringMatching(/missed/i));
    wait(1700);
    expect(state().units[1].stopped).toBe(false);
    step([42, 18]);
    step(clamp);
    expect(state().units[1]).toMatchObject({stopped: true, from: [42, 15], to: [42, 15]});
});

test('contact resets only the affected room once per collision and teammates can retry together', () => {
    const {state, step, coolant, optics, notify} = lab(2);
    const [a, b, c] = state().order.map(key => optics[key]);
    step(coolant[0], a);
    expect(state()).toMatchObject({pressure: 1, code: 1});
    notify.mockClear();
    step([13, 26]);
    step();
    expect(notify).toHaveBeenCalledTimes(1);
    expect(state()).toMatchObject({pressure: 0, expires: 0, code: 1});
    step(coolant[0], [60, 28]);
    expect(state()).toMatchObject({pressure: 1, code: 0});
    step(null, coolant[1]);
    expect(state().units[0].stopped).toBe(true);
    step(a);
    step(null, c);
    expect(state().code).toBe(0);
    step([66, 29], a);
    step(b);
    step(null, c);
    expect(state().units[2].stopped).toBe(true);
});

test('a sleeping world resumes the correct patrol leg and can still clamp the return pass', () => {
    const {state, wait, step, clamp} = lab();
    const halfDay = 12 * 60 * 60 * 1000;
    wait(halfDay + 3600);
    expect(state().units[1]).toMatchObject({since: halfDay + 3600, from: [48, 15], to: [36, 15]});
    wait(1800);
    step(clamp);
    expect(state().units[1]).toMatchObject({stopped: true, from: [42, 15]});
});

test('simultaneous console arrivals finish only one cycle, independently of the lock rooms', () => {
    const {state,step,wait,coolant,clamp,optics,consoleTile,notify} = lab(2);
    step(...coolant);
    wait(1800);
    step(clamp);
    for (const key of state().order) step(optics[key]);
    notify.mockClear();
    step(consoleTile,consoleTile);
    expect(notify).toHaveBeenCalledTimes(1);
    expect(state()).toMatchObject({secure:true,round:1});
    step([19,60]);
    step([19,59]);
    const shifted = state().locks[0].crates;
    expect(shifted).toEqual([[19,58],[20,59],[18,60]]);
    step(null,state().restartTile);
    expect(state().round).toBe(2);
    expect(state().locks[0].crates).toEqual(shifted);
});

test('a human foot on a load switch is visible to the team without supplying crate weight', () => {
    const {state,step} = lab(2);
    const room = state().locks[3];
    const [x,y] = room.specials.find(tile=>tile[2]==='=');
    const initial = room.crates;
    step([x,y],[x,y]);
    expect(state().contacts).toEqual([[x,y]]);
    step([x+1,y],null);
    expect(state().contacts).toEqual([[x,y]]);
    step(null,[x+1,y]);
    expect(state().contacts).toEqual([]);
    expect(room.crates).toBe(initial);
    expect(room.solved).toBe(false);
});

test('native kills and a lab shutdown both count, and a replay spawns just one new set', () => {
    const player = {x:42,y:47,hasEnteredGame:true,isBot:()=>false};
    const dead = new Set([0,2]);
    const wardens = {
        spawn:jest.fn(), patrol:(i,point)=>dead.has(i) ? null : point,
        disable:jest.fn(i => dead.add(i))
    };
    let t=0;
    const scene=createScene({players:[player],sendNotifications:jest.fn()},()=>t,wardens);
    const data=()=>scene.packet().rendererExtensions[0].data;
    const step=([x,y])=>{Object.assign(player,{x,y});scene.tick();};
    scene.tick();
    expect(data().units.map(u=>u.stopped)).toEqual([true,false,true]);
    expect(data().unlocked).toBe(0);
    t=1800;
    step([42,19]);
    expect([...dead].sort()).toEqual([0,1,2]);
    step(data().consoleTile);
    expect(data().unlocked).toBe(1);
    expect(wardens.spawn).toHaveBeenCalledTimes(1);
    step(data().restartTile);
    expect(wardens.spawn).toHaveBeenCalledTimes(2);
    expect(data().units.every(u=>!u.stopped)).toBe(true);
    expect(data().unlocked).toBe(0);
});

test('the clamp light and shutdown follow a pursuing Warden instead of its empty rail', () => {
    const player = {x:42,y:20,hasEnteredGame:true,isBot:()=>false};
    let position=[47,15], now=0;
    const wardens = {spawn:jest.fn(), patrol:(i,point)=>i===1 ? position : point, disable:jest.fn()};
    const scene=createScene({players:[player],sendNotifications:jest.fn()},()=>now,wardens);
    const data=()=>scene.packet().rendererExtensions[0].data;
    scene.tick();
    now=1800;
    player.y=19;
    scene.tick();
    expect(data().clampReady).toBe(false);
    expect(wardens.disable).not.toHaveBeenCalled();
    player.y=20;
    position=[42,16];
    scene.tick();
    expect(data().clampReady).toBe(true);
    player.y=19;
    scene.tick();
    expect(wardens.disable).toHaveBeenCalledWith(1);
});

test('leaving a lab releases pursuit for the departing player only, even when crossing into another room', () => {
    const player = {x:26,y:30,hasEnteredGame:true,isBot:()=>false,haters:{}};
    const teammate = {...player,haters:{}};
    const cryo={spawningX:11,spawningY:25}, optics={spawningX:59,spawningY:24};
    const releasePlayerAggro=jest.fn((p,match)=>{
        for(const [id,mob] of Object.entries(p.haters)) if(match(mob)) delete p.haters[id];
    });
    const scene=createScene({players:[player,teammate],releasePlayerAggro,sendNotifications:jest.fn()},()=>0);
    scene.tick();
    player.haters={cryo};
    teammate.haters={cryo};
    player.x=28;
    scene.tick();
    expect(player.haters).toEqual({cryo});
    player.x=29;
    scene.tick();
    expect(player.haters).toEqual({});
    expect(teammate.haters).toEqual({cryo});
    player.haters={cryo,optics};
    player.x=61;
    scene.tick();
    expect(player.haters).toEqual({optics});
});

test('the east gallery releases attackers at the threshold without affecting the team or lab locks', () => {
    const grinder = {spawningX:113,spawningY:20};
    const runner = {x:117,y:23,haters:{grinder},hasEnteredGame:true,isBot:()=>false};
    const teammate = {...runner,x:114,haters:{grinder}};
    const releasePlayerAggro = (p,match) => {
        for(const [id,mob] of Object.entries(p.haters)) if(match(mob)) delete p.haters[id];
    };
    const scene = createScene({players:[runner,teammate],releasePlayerAggro,
        mobAreas:[{x:113,y:20,entities:[grinder]}]},()=>0);
    scene.tick();
    expect(runner.haters).toEqual({grinder});
    runner.x++;
    scene.tick();
    expect(runner.haters).toEqual({});
    expect(teammate.haters).toEqual({grinder});
    const data = p=>scene.packet(p).rendererExtensions[0].data;
    expect(data(runner).dungeon.room).toBeUndefined();
    expect(data(teammate).dungeon.room.name).toBe('Scrap Mill');
    expect(data(teammate).unlocked).toBe(0);
    expect(data({x:42,y:47}).dungeon).toBeUndefined();
});
