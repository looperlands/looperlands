const fs = require('node:fs'), vm = require('node:vm');
const map = require('../maps/world_client_burrwood.json');
const self = {WorldTime:require('./worldtime-worker')};
vm.runInNewContext(fs.readFileSync(require.resolve('./burrwood-flight-worker'),'utf8'),{self});

function fixture(id=7,hour=11) {
    const gpu = {width:320,height:224,draw:jest.fn(),rect:jest.fn()};
    const flight = new self.BurrwoodFlight(gpu,{});
    const dayNight = {dawn:5,dawnDuration:2,dusk:17,duskDuration:2};
    const scene = {id,authoringAtmosphere:{dayNight}};
    const view = {cameraX:75*16,cameraY:177*16,daylight:1,photoSubjects:[]};
    function draw(ms) {
        const frame = {scene,view:{...view,parallaxTime:ms},clock:hour*150000,wildlifeActivity:1};
        const landscape = {};
        flight.update(frame,landscape);
        flight.draw(frame);
        return {...frame,landscape};
    }
    draw(0);
    return {draw,view,gpu};
}

test('migrations change direction at dusk and keep their course as the player pans', () => {
    const dawn = fixture(7,6), dusk = fixture(7,17.5);
    const start = dawn.draw(4000).flyover;
    expect(start.count).toBe(5);
    expect(dusk.draw(4000).flyover.count).toBe(5);
    dawn.view.cameraX += 80;
    expect(dawn.draw(4000).flyover).toEqual(start);
    expect(dawn.draw(4500).flyover.y).toBeGreaterThan(start.y);
    expect(dusk.draw(4500).flyover.y).toBeLessThan(start.y);
});

test('only a whole passing flock is photographed, including when motion is reduced', () => {
    const {view,draw,gpu} = fixture();
    view.player = {x:85*16,y:184*16};
    expect(draw(4000).view.momentSubject?.id).toBe('swift');
    expect(gpu.draw.mock.calls.filter(([layer])=>layer==='above')).toHaveLength(4);
    view.cameraX = 82*16;
    expect(draw(4000).view.momentSubject).toBeUndefined();
    view.cameraX = 75*16;
    view.reducedMotion = true;
    expect(draw(4000).flyover).toBeUndefined();
    view.momentsActive = true;
    const pose = draw(8000);
    expect(pose.view.momentSubject.id).toBe('swift');
    expect(draw(19000).view.momentSubject).toEqual(pose.view.momentSubject);
    view.daylight = .05;
    expect(draw(20000).flyover).toBeUndefined();
});

test.each([2,5,12,206])('kingfisher strikes real water once per pass in scene %i', id => {
    const {view,draw} = fixture(id);
    const {x,y} = draw(6700).dive;
    const tiles = [map.data[Math.floor(y/16)*map.width+Math.floor(x/16)]].flat();
    expect(tiles.some(gid=>gid>=36 && gid<=42 || gid>=106 && gid<=112)).toBe(true);
    Object.assign(view,{cameraX:x-160,cameraY:y-112});
    for (const at of [8000,39000]) {
        expect(draw(at-80).view.momentSubject).toBeUndefined();
        const contact = draw(at+10);
        expect(contact.landscape.dive).toBe(contact.dive);
        expect(contact.faunaSplashes).toEqual([[x,y,1.35,3.8]]);
        expect(draw(at+60).faunaSplashes).toBeUndefined();
        expect(draw(at+800).view.momentSubject?.id).toBe(id===5 ? 'dive' : undefined);
    }
});
