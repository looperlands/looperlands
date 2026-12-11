global.Types = {};

const light = require('./lucky-cabinet-light');
const clientCue = require('./cabinet-sound');
const {Messages} = require('../../shared/js/gametypes');

test('only synthetic successful settlement can show an outcome-free light and only to the same scene', () => {
    const present = (x,y) => ({x,y,hasEnteredGame:true,isBot:()=>false,send:jest.fn()});
    const actor = present(120,140), observer = present(121,140), outsider = present(126,140);
    const here = {}, other = {};
    actor.server = {id:'world_duckville',players:{actor,observer,outsider},map:{
        getSceneAt:x=>x<125?here:other,
        triggers:{1334:{id:1334,x:120,y:140,w:1,h:1,minigame:'luckyfunkz'},
            1335:{id:1335,x:120,y:141,w:1,h:1,minigame:'luckyfunkz'}}
    }};
    clientCue(actor,1334,'settled-light',0,800);
    expect(observer.send).not.toHaveBeenCalled();
    light(actor,1000);
    light(actor,1700);
    expect(observer.send.mock.calls).toEqual([[[Messages.CABINET_CUE,1334,'settled-light',0]]]);
    expect(actor.send).not.toHaveBeenCalled();
    expect(outsider.send).not.toHaveBeenCalled();
    actor.y=141;
    light(actor,1800);
    expect(observer.send).toHaveBeenLastCalledWith([Messages.CABINET_CUE,1335,'settled-light',0]);
    actor.x=116;
    light(actor,4000);
    expect(observer.send).toHaveBeenCalledTimes(2);
});
