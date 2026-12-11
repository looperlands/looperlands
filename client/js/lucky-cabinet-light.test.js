const {cue} = require('./outer-arcade-fx');
const {draw} = require('./outer-arcade-fx-worker');

test('the plain light is placed at the cabinet and plays without exposing an outcome', () => {
    const scene = {id:1184}, renderer = {registerExtension:jest.fn(),setExtensionData:jest.fn()};
    const world = {started:true,currentTime:1000,renderer,player:{gridX:121,gridY:140},map:{
        mapId:'duckville',getCurrentScene:()=>scene,
        triggers:{1334:{x:120,y:140,minigame:'luckyfunkz',promptAnchor:{x:121.5,y:139}}}
    }};
    cue(world,1334,'settled-light',1);
    expect(renderer.setExtensionData).not.toHaveBeenCalled();
    cue(world,1334,'settled-light',0);
    const [, cues] = renderer.setExtensionData.mock.lastCall;
    expect(cues[0]).toMatchObject({kind:'luckyfunkz',x:1944,duration:440});
    const ctx = {canvas:{width:500,height:300},fillRect:jest.fn()};
    draw(ctx, cues, {scale:1,cameraX:1900,cameraY:2200,healthTime:1110,sceneId:1184,reducedMotion:true});
    expect(ctx.fillRect).toHaveBeenCalledTimes(4);
});
