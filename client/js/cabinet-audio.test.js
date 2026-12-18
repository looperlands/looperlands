const {cueBuffer,play} = require('./cabinet-audio');
const context={createBuffer(channels,length,rate) {
    const data=new Float32Array(length);
    return {duration:length/rate,getChannelData:()=>data};
}};
test.each([
    ['pocketpool','cue'], ['pocketpool','ball'], ['pocketpool','rail'], ['pocketpool','pocket'],
    ['spaceowls','flyby'], ['spaceowls','pickup'], ['spaceowls','wave'], ['ufochase','capture'], ['penguinglide','solve']
])('%s %s renders a short audible bounded cue', (game,cue)=>{
    const sound=cueBuffer(context,game,cue,3);
    expect(sound.duration).toBeGreaterThanOrEqual(.04);
    expect(sound.duration).toBeLessThan(.5);
    expect(sound.getChannelData(0).some(sample=>Math.abs(sample)>.1)).toBe(true);
    expect(sound.getChannelData(0).every(sample=>Number.isFinite(sample)&&Math.abs(sample)<1)).toBe(true);
});

test('the world effect is positional, audible at the far wall, and respects Sound Effects', ()=>{
    const here={}, other={};
    const audioManager={enabled:true,volumes:{music:0,sound:.8},soundscape:{playCue:jest.fn()}};
    const game={started:true,player:{gridX:110,gridY:142},audioManager,
        map:{mapId:'duckville',triggers:{12345:{id:1,x:111,y:142,minigame:'pocketpool'}},
            getCurrentScene:p=>p.gridX<125?here:other}};
    play(game,1,'pocket',2);
    const near=audioManager.soundscape.playCue.mock.lastCall[1];
    game.player.gridX=91;
    play(game,1,'pocket',2);
    const far=audioManager.soundscape.playCue.mock.lastCall[1];
    expect(far.gain).toBeLessThan(near.gain);
    expect(far.gain).toBeGreaterThan(.24);
    game.player.gridX=126;
    play(game,1,'pocket',2);
    game.player.gridX=110;game.minigameLoaded=true;
    play(game,1,'pocket',2);
    game.minigameLoaded=false;audioManager.volumes.sound=0;
    play(game,1,'pocket',2);
    expect(audioManager.soundscape.playCue).toHaveBeenCalledTimes(2);
});

test('Pocket Pool shot and collision packets survive the real Duckville client trigger index', () => {
    const {width, triggers, scenes} = require('../maps/world_client_duckville.json');
    const pool = triggers.find(trigger => trigger.minigame === 'pocketpool');
    const tile = pool.y * width + pool.x + 1;
    expect(tile).not.toBe(pool.id);
    const getCurrentScene = ({gridX,gridY}) => scenes.find(scene =>
        gridX >= scene.x && gridX < scene.x + scene.w && gridY >= scene.y && gridY < scene.y + scene.h);
    const audioManager = {enabled:true, volumes:{music:0,sound:.8}, soundscape:{playCue:jest.fn()}};
    const game = {started:true, player:{gridX:130,gridY:143}, audioManager,
        map:{mapId:'duckville', getCurrentScene, triggers:{[tile]:pool}}};
    expect(getCurrentScene(game.player).id).toBe(1339);
    for (const type of ['cue','ball','rail','pocket']) play(game,pool.id,type,3);
    expect(audioManager.soundscape.playCue).toHaveBeenCalledTimes(4);
    for (const [synthesize] of audioManager.soundscape.playCue.mock.calls) {
        expect(synthesize(context).getChannelData(0).some(sample => Math.abs(sample) > .1)).toBe(true);
    }
    game.player.gridY = 132;
    play(game, pool.id, 'ball', 3);
    expect(audioManager.soundscape.playCue).toHaveBeenCalledTimes(4);
});

test('mechanical button sounds are dry transients rather than sustained notes', () => {
    const samples = game => cueBuffer(context,game,'button',3).getChannelData(0);
    const pinball = samples('pinball.dragonforge'), shooter = samples('spaceowls');
    expect(pinball).not.toEqual(shooter);
    expect(pinball.length / 22050).toBeLessThan(.06);
    expect(pinball.some(x=>Math.abs(x)>.16)).toBe(true);
    expect(pinball.slice(-100).every(x=>Math.abs(x)<.01)).toBe(true);
    expect(cueBuffer(context,'chess','button',3)).toBeNull();
});

test('High Post pans from the centre of the table and leaves seated audio to the game', () => {
    const table = require('../maps/world_client_burrwood.json').triggers.find(t => t.minigame === 'highpost');
    const room = {}, playCue = jest.fn();
    const game = {started:true, player:{gridX:15,gridY:758},
        audioManager:{enabled:true, volumes:{sound:1}, soundscape:{playCue}},
        map:{mapId:'burrwood', triggers:{tile:{...table,width:table.w}}, getCurrentScene:()=>room}};
    const reveal = () => play(game, table.id, 'reveal', 2);
    reveal();
    expect(playCue.mock.calls[0][1].pan).toBeCloseTo(.39);
    expect(playCue.mock.calls[0][0](context).getChannelData(0).some(sample => Math.abs(sample) > .1)).toBe(true);
    game.player.gridX = 21;
    reveal();
    expect(playCue.mock.calls[1][1].pan).toBeCloseTo(-.39);
    game.player.gridX = 30;
    reveal();
    game.player.gridX = 18;
    game.minigameLoaded = true;
    reveal();
    expect(playCue).toHaveBeenCalledTimes(2);
});
