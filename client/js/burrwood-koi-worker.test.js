const fs = require('fs'), vm = require('vm');
const WaterSurfaces = require('./watersurfaces');
const map = require('../maps/world_client_burrwood.json');
const {waterSurfaces} = require('../../tools/worlds/burrwood.json');
const {scenes} = require('./burrwood-moments-worker');
const self = {};
vm.runInNewContext(fs.readFileSync(require.resolve('./burrwood-koi-worker'),'utf8'),{self});

let assets;
vm.runInNewContext(fs.readFileSync(require.resolve('./mapassets'),'utf8'),{
    define: (_,factory) => {assets = factory('{}');}
});
const field = new WaterSurfaces.Field(waterSurfaces,map,assets.waterTrim('burrwood',map.high).foreground);
const deep = scenes.find(spot=>spot.id==='deep');
const mere = scenes.find(spot=>spot.id==='koi');
const morning = 8*60+30;

function observe(spot,{time=0,minute=morning,activity=1,player,reducedMotion=false}={}) {
    const view = {parallaxTime:time,reducedMotion,player:player || {x:spot.x*16,y:spot.y*16}};
    const positions = new Float32Array(12);
    const subject = self.BurrwoodKoi.swim(spot.scene,view,minute,activity,positions);
    const fish = [];
    for (let i=0;i<positions.length;i+=4) {
        const [x,y,heading,alpha] = positions.subarray(i,i+4);
        if (alpha>0) fish.push({x,y,heading,alpha});
    }
    return {fish,subject};
}

test.each([deep,mere])('the longfin routes stay in authored water for a full orbit in $photoName', spot => {
    const dry = new Set();
    const count = spot===deep ? 3 : 1;
    let closestHeading = 1;
    // 22 seconds covers the slowest orbit. Keep the observer away to see
    // all swimmers and follow each native heading through both turns.
    const sample = time => observe(spot,{time,player:{x:0,y:0}}).fish;
    let previous = sample(0);
    for (let t=100;t<=22000;t+=100) {
        const fish = sample(t);
        expect(fish).toHaveLength(count);
        fish.forEach(({x,y,heading},i)=>{
            const dx = x-previous[i].x, dy = y-previous[i].y;
            const cos = Math.cos(heading), sin = Math.sin(heading);
            const alignment = (cos*dx+sin*dy)/Math.hypot(dx,dy);
            closestHeading = Math.min(closestHeading,alignment);
            // The pivot alone misses tails crossing the boardwalk at turns.
            // Sweep the body, fins and outer extent of the flicking tail.
            for (const [along,across] of [[0,0],[16,0],[0,12],[0,-12],[-25,12],[-25,-12],[-25,0]]) {
                const px = x+along*cos-across*sin, py = y+along*sin+across*cos;
                if (!field.sample(px,py)) dry.add([Math.floor(px/16),Math.floor(py/16)].join(','));
            }
        });
        previous = fish;
    }
    expect([...dry]).toEqual([]);
    expect(closestHeading).toBeGreaterThan(.98);
});

test('only deep pools have longfins at night or during a storm', () => {
    const clear = observe(deep);
    expect(observe(deep,{minute:0,activity:0})).toEqual(clear);
    expect(clear.fish).toHaveLength(3);
    const absent = {fish:[],subject:undefined};
    expect(observe(mere,{minute:7*60})).toEqual(absent);
    expect(observe(mere,{minute:9*60})).toEqual(absent);
    expect(observe(mere,{activity:0})).toEqual(absent);
    expect(observe({scene:12,x:134,y:390})).toEqual(absent);
    const recovering = observe(mere,{activity:.4});
    expect(recovering.fish[0].alpha).toBeCloseTo(.4);
    expect(recovering.subject).toBeUndefined();
    expect(observe(mere,{activity:.8}).subject.id).toBe('koi');
});

test.each([deep,mere])('$photoName can be photographed from its journal location with reduced motion', spot => {
    const still = observe(spot,{reducedMotion:true});
    expect(observe(spot,{time:30000,reducedMotion:true})).toEqual(still);
    const {id,x,y,width,height} = still.subject;
    expect(id).toBe(spot.id);
    // Fit even a narrow 192 by 128 native crop centred at the watch point.
    expect(Math.abs(x-spot.x*16-8)+width/2).toBeLessThan(96);
    expect(Math.abs(y-spot.y*16-12)+height/2).toBeLessThan(64);
});

test('a koi dives under an approaching visitor and the camera follows the next visible longfin', () => {
    const approach = ({x,y})=>({player:{x:x-8,y:y-12}});
    const near = observe(mere).subject;
    expect(observe(mere,approach(near))).toEqual({fish:[],subject:undefined});
    const first = observe(deep).subject;
    const {subject,fish} = observe(deep,approach(first));
    expect(fish).toHaveLength(2);
    const distance = p=>Math.hypot(p.x-first.x,p.y-first.y);
    const nearest = fish.sort((a,b)=>distance(a)-distance(b))[0];
    // The asymmetric tail places the crop centre behind the fish pivot.
    expect(Math.hypot(subject.x-nearest.x,subject.y-nearest.y)).toBeLessThan(5);
});
