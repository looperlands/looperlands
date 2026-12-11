const {cue} = require('./outer-arcade-fx');
const {draw} = require('./outer-arcade-fx-worker');

function game() {
    const map = {mapId:'duckville', triggers:{1190:{x:99,y:138,minigame:'spaceowls',promptAnchor:{x:99.5,y:137}}}};
    const same = {id:1184}, other = {id:1339};
    map.getCurrentScene = player => player.gridX < 125 ? same : other;
    return {started:true, currentTime:1000, map, player:{gridX:100,gridY:138},
        renderer:{registerExtension:jest.fn(),setExtensionData:jest.fn()}};
}

test('plays only validated visual cues for this real cabinet in the same scene, independently of audio', () => {
    const world = game();
    cue(world, 1190, 'unrecognized', 2);
    cue(world, 1190, 'flyby', 5);
    world.player.gridX = 129;
    cue(world, 1190, 'flyby', 2);
    world.player.gridX = 100;
    world.minigameLoaded = true;
    cue(world, 1190, 'flyby', 2);
    expect(world.renderer.setExtensionData).not.toHaveBeenCalled();

    world.minigameLoaded = false;
    cue(world, 1190, 'flyby', 2);
    world.currentTime += 300;
    cue(world, 1190, 'pickup', 2);
    expect(world.renderer.registerExtension).toHaveBeenCalledTimes(1);
    expect(world.renderer.setExtensionData.mock.lastCall).toEqual(['outer-arcade-fx', [
        {kind:'spaceowls',type:'pickup',cabinet:1190,at:1300,duration:470,scene:1184,x:1592,y:2188,level:2}
    ]]);
});

test('draws crisp grounded pixels only in scene and unexpired; reduced motion uses one still', () => {
    const world = game();
    cue(world, 1190, 'flyby', 2);
    const [, cues] = world.renderer.setExtensionData.mock.lastCall;
    const ctx = {canvas:{width:500,height:300},fillRect:jest.fn()};
    const view = {scale:2, cameraX:1450, cameraY:2110, healthTime:1000, sceneId:1339};
    draw(ctx, cues, view);
    draw(ctx, cues, {...view, sceneId:1184, healthTime:1640});
    expect(ctx.fillRect).not.toHaveBeenCalled();
    const frame = patch => {
        ctx.fillRect.mockClear();
        draw(ctx, cues, {...view,sceneId:1184,...patch});
        return ctx.fillRect.mock.calls;
    };
    expect(frame({healthTime:1110}).length).toBeGreaterThan(10);
    expect(frame({healthTime:1110})).not.toEqual(frame({healthTime:1500}));
    expect(frame({healthTime:1110,reducedMotion:true})).toEqual(frame({healthTime:1500,reducedMotion:true}));
});

test('UFO capture draws a tractor beam at the UFO cabinet, not at Space Owls', () => {
    const world = game();
    world.map.triggers[1331] = {x:97,y:138,minigame:'ufochase',promptAnchor:{x:97.5,y:137}};
    cue(world, 1190, 'capture', 2);
    expect(world.renderer.setExtensionData).not.toHaveBeenCalled();
    cue(world, 1331, 'capture', 2);
    const [, cues] = world.renderer.setExtensionData.mock.lastCall;
    expect(cues[0]).toMatchObject({kind:'ufochase',x:1560,duration:580});
    const ctx = {canvas:{width:500,height:300},fillRect:jest.fn()};
    draw(ctx, cues, {scale:1, cameraX:1500,cameraY:2100,healthTime:1150,sceneId:1184,reducedMotion:true});
    expect(ctx.fillRect).toHaveBeenCalledWith(60,88,1,1);
});
