const {cue} = require('./outer-arcade-fx');
const {draw} = require('./outer-arcade-fx-worker');

test('only a solve at the Penguin Glide cabinet draws its ice slide', () => {
    const scene = {id:1184}, renderer = {registerExtension:jest.fn(),setExtensionData:jest.fn()};
    const world = {started:true,currentTime:1000,renderer,player:{gridX:100,gridY:138},map:{
        mapId:'duckville',getCurrentScene:()=>scene,
        triggers:{1332:{x:95,y:138,minigame:'penguinglide',promptAnchor:{x:95.5,y:137}}}
    }};
    cue(world,1332,'capture',2);
    expect(renderer.setExtensionData).not.toHaveBeenCalled();
    cue(world,1332,'solve',2);
    const [, cues] = renderer.setExtensionData.mock.lastCall;
    expect(cues[0]).toMatchObject({kind:'penguinglide',x:1528,duration:670});
    const ctx = {canvas:{width:500,height:300},fillRect:jest.fn()};
    draw(ctx, cues, {scale:1,cameraX:1500,cameraY:2100,healthTime:1350,sceneId:1184,reducedMotion:true});
    expect(ctx.fillRect).toHaveBeenCalledWith(20,91,6,1);
});
