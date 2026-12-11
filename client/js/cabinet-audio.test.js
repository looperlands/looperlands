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
        map:{mapId:'duckville',triggers:{1:{x:111,y:142,minigame:'pocketpool'}},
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
