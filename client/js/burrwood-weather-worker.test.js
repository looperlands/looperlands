const vm = require('node:vm');
const fs = require('node:fs');

function setup() {
    const self = {};
    vm.runInNewContext(fs.readFileSync(require.resolve('./burrwood-weather-worker'),'utf8'),{
        self, GPUBufferUsage:{},GPUTextureUsage:{}
    });
    const pass = {setPipeline(){},setBindGroup(){},dispatchWorkgroups:jest.fn(),end(){}};
    const texture = (w,h) => ({width:w,height:h,createView(){return this;},destroy:jest.fn()});
    const gpu = {width:480,height:224,device:{
        createShaderModule(){},createComputePipeline:()=>({getBindGroupLayout(){}}),
        createBuffer:d=>({...d,destroy:jest.fn()}),createBindGroup:d=>d,queue:{writeBuffer(){}},
        createTexture:d=>texture(...d.size)
    },encoder:{beginComputePass:()=>pass}};
    const weather = new self.BurrwoodWeather(gpu);
    const frame = {scene:{id:4,x:56,y:80,width:60,height:80},surfaceGround:texture(),surfaceHigh:texture(),
        view:{cameraX:1120,cameraY:1744,daylight:1}};
    const update = (parallaxTime,rain=0,clearing=false) => {
        Object.assign(frame.view,{parallaxTime,rain});
        return weather.update(frame,{simulation:{clearing}});
    };
    return {gpu,pass,weather,frame,update};
}

test('rain starts after dry play, pools track world coordinates and dry after the storm', () => {
    const {gpu,pass,weather,frame,update} = setup();
    expect(update(0)).toBeUndefined();
    expect(update(30000)).toBeUndefined();
    const first = update(31000,1);
    const soil = weather.history;
    expect(soil.size).toBe(60*80*16*16);
    expect(pass.dispatchWorkgroups).toHaveBeenLastCalledWith(16,8);
    const from = Array.from(weather.cells.slice(2,6));
    const level = weather.levels[0];
    frame.view.cameraX += 16;
    expect(update(33000,1)).toBe(first);
    expect(Array.from(weather.cells.slice(2,6))).toEqual([from[0]+4,...from.slice(1)]);
    expect(weather.levels[0]).toBeCloseTo(level+2);
    expect(weather.levels[1]).toBe(1);
    gpu.width = 960;
    const second = update(34000,0,true);
    expect(weather.history).toBe(soil);
    expect(weather.levels[0]).toBeCloseTo(level+2);
    expect(weather.levels[1]).toBeGreaterThan(1);
    expect(first.destroy).toHaveBeenCalledTimes(1);
    expect(second.width).toBe(241);
    update(94000);
    expect(update(154000)).toBeUndefined();
    expect(soil.destroy).toHaveBeenCalledTimes(1);
    weather.destroy();
    expect(second.destroy).toHaveBeenCalledTimes(1);
});

test('ordinary play restores wet soil even when the clock arrives after the first frame', () => {
    const {weather,frame,update} = setup();
    frame.view.groundWeather = {wet:0};
    expect(update(0)).toBeUndefined();
    frame.view.groundWeather = {wet:.6};
    expect(update(1200)).toBeTruthy();
    expect(weather.levels[1]).toBe(1);
    expect(weather.levels[2]).toBeCloseTo(.6);
    const initial = weather.history;
    frame.view.groundWeather.wet = .4;
    update(2400);
    expect(weather.history).toBe(initial);
    expect(weather.levels[1]).toBeGreaterThan(1);
    expect(weather.levels[2]).toBeCloseTo(.6);
    frame.scene.id = 3;
    expect(update(3000)).toBeTruthy();
    expect(weather.levels[2]).toBeCloseTo(.4);
});

test('direct after-rain visits start wet while snow, a scene transfer and a stopped clock cannot replay a shower', () => {
    const {weather,frame,update} = setup();
    expect(update(0,0,true)).toBeTruthy();
    expect(weather.levels[2]).toBe(1);
    const first = weather.history;
    frame.scene.id = 3;
    expect(update(1000)).toBeUndefined();
    expect(first.destroy).toHaveBeenCalledTimes(1);
    update(2000,1);
    const second = weather.history;
    expect(update(10)).toBeUndefined();
    expect(second.destroy).toHaveBeenCalledTimes(1);
    update(3000,1);
    frame.view.snowDepth = .3;
    expect(update(4000,1)).toBeUndefined();
    expect(weather.history).toBeUndefined();
    frame.view.snowDepth = 0;
    frame.view.ambienceEnabled = false;
    expect(update(5000,1)).toBeUndefined();
});
