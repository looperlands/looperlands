const Weather = require('./weather-worker');
const E = require('./sceneenvironment');
const config = {...E.defaults.weather, mode: 'cycle', transition: 5,
    sequence: [{type: 'rain', intensity: 1, duration: 20}, {type: 'sunrays', intensity: .8, duration: 20}]};
test('weather fades continuously through phases and cycle wrap on a shared clock', () => {
    expect(Weather.sample(config, 0).sunrays).toBe(.8);
    expect(Weather.sample(config, 2500).rain).toBeCloseTo(.5);
    expect(Weather.sample(config, 5000).rain).toBe(1);
    expect(Weather.sample(config, 20000).rain).toBe(1);
    expect(Weather.sample(config, 22500).sunrays).toBeCloseTo(.4);
    for (const boundary of [0, 20000, 40000]) {
        const before = Weather.sample(config, boundary - .01), after = Weather.sample(config, boundary + .01);
        expect(before.rain).toBeCloseTo(after.rain, 5); expect(before.sunrays).toBeCloseTo(after.sunrays, 5);
    }
    expect(Weather.sample(config, 45000)).toEqual(Weather.sample(config, 5000));
    expect(Weather.sample(config, -15000)).toEqual(Weather.sample(config, 25000));
});
test('clear-sky scenery fades as the next weather takes over, regardless of clear phase intensity', () => {
    const cycle = {...config, sequence: [{type: 'clear', intensity: 0, duration: 20}, ...config.sequence]};
    const sample = ms => Weather.sample(cycle, ms);
    expect(sample(0)).toMatchObject({sunrays: .8, clearSky: 0});
    expect(sample(2500)).toMatchObject({sunrays: .4, clearSky: .5});
    expect(sample(5000)).toMatchObject({sunrays: 0, clearSky: 1});
    expect(sample(22500)).toMatchObject({rain: .5, clearSky: .5});
    expect(sample(25000)).toMatchObject({rain: 1, clearSky: 0});
});
test('sunrays fade at night and rain supplies bounded cloud cover', () => {
    expect(Weather.sample(config, 25000, 0).sunrays).toBe(0);
    expect(Weather.sample(config, 25000, .5).sunrays).toBe(.4);
    expect(Weather.sample(config, 5000).darkness).toBe(.13);
    expect(Weather.sample(null, 0).rain).toBe(0);
});
function context() {
    const ctx = {canvas: {width: 1280, height: 720}, globalAlpha: 1};
    for (const key of ['save', 'restore', 'beginPath', 'rect', 'clip', 'moveTo', 'lineTo', 'stroke', 'closePath', 'fill', 'fillRect']) ctx[key] = jest.fn();
    ctx.createLinearGradient = jest.fn(() => ({addColorStop: jest.fn()}));return ctx;
}
test('rain moves smoothly at fractional coordinates, stays bounded, and respects motion/ambience preferences', () => {
    const ctx = context(), state = Weather.sample(config, 5000), view = {cameraX: 12.25, cameraY: 109.5, scale: 3, bounds: {x: 0, y: 0, w: 1024, h: 1024}};
    Weather.draw(ctx, state, view, 5000);
    const first = ctx.moveTo.mock.calls[0];expect(first.some(value => !Number.isInteger(value))).toBe(true);
    expect(ctx.moveTo.mock.calls.length).toBeLessThanOrEqual(600);expect(ctx.clip).toHaveBeenCalled();
    ctx.moveTo.mockClear(); Weather.draw(ctx, state, view, 5000 + 1000 / 60);
    expect(ctx.moveTo.mock.calls[0]).not.toEqual(first);
    ctx.moveTo.mockClear();Weather.draw(ctx, state, {...view, reducedMotion: true}, 5000);expect(ctx.moveTo).not.toHaveBeenCalled();
    Weather.draw(ctx, state, {...view, enabled: false}, 5000);expect(ctx.moveTo).not.toHaveBeenCalled();
});
test('rain batches near and distant streaks and still covers a large viewport at a server epoch', () => {
    const ctx = context(), layers = [];
    ctx.canvas = {width: 2560, height: 1440};
    ctx.stroke.mockImplementation(() => layers.push(ctx.lineWidth));
    Weather.draw(ctx, {rain: 1, wind: -.8}, {cameraX: 1200, cameraY: 3550, scale: 2}, 1794960000000);
    expect(layers).toHaveLength(2);
    expect(layers[1]).toBeGreaterThan(layers[0]);
    expect(ctx.moveTo.mock.calls.length).toBeLessThanOrEqual(600);
    expect(ctx.moveTo.mock.calls.some(([x, y]) => x > 2200 && y > 1140 && x < 2560 && y < 1440)).toBe(true);
    expect(ctx.lineTo.mock.calls.every(([x, y], i) => x < ctx.moveTo.mock.calls[i][0] && y > ctx.moveTo.mock.calls[i][1])).toBe(true);
});

test('the canopy opens and closes in daylight, freezes for reduced motion and is absent after dusk', () => {
    function canopy(time, reducedMotion, daylight = 1) {
        const ctx = context();
        const state = Weather.sample(config, 25000, daylight);
        Weather.draw(ctx, state, {cameraX: 19, cameraY: 35, scale: 2, reducedMotion}, time);
        return ctx.fillRect.mock.calls.map(([, , width]) => width);
    }
    expect(canopy(4200, false)).not.toEqual(canopy(1700, false));
    expect(canopy(4200, true)).toEqual(canopy(1700, true));
    expect(canopy(4200, false, 0)).toHaveLength(0);
});
test('distant sunrays keep parallel pixel edges and fade to transparent', () => {
    const ctx = context(), rows = [];
    ctx.fillRect.mockImplementation((x, y, width, height) => {
        rows.push({x, y, width, height, alpha: ctx.globalAlpha});
    });
    Weather.draw(ctx, {sunrays: .8, rain: 0, wind: .2}, {cameraX: 7000, cameraY: 9000, scale: 2}, 0);
    const first = rows.find(row => row.y === 0 && row.x >= 0 && row.x < 1280 && row.width >= 24);
    expect(first).toBeDefined();
    const shaft = rows.filter(row => row.x + row.y / 2 === first.x);
    expect(shaft.length).toBeGreaterThan(100);
    expect(shaft.every((row, i) => row.y === i * 4 && row.height === 4 && row.width === first.width)).toBe(true);
    expect(shaft.every((row, i) => !i || row.alpha < shaft[i - 1].alpha)).toBe(true);
    expect(shaft.at(-1).alpha).toBeLessThan(.005);
    expect(rows.every(row => row.x % 2 === 0 && row.width % 2 === 0 && row.height === 4)).toBe(true);
    expect(ctx.createLinearGradient).not.toHaveBeenCalled();
});

test('night opacity changes weather appearance without changing the shared phase, density or cloud cover', () => {
    const day=Weather.sample(config,5000,1),night=Weather.sample(config,5000,0);
    expect(night.rain).toBe(day.rain);expect(night.darkness).toBe(day.darkness);
    expect(day.opacity).toBe(1);expect(night.opacity).toBe(.45);
    expect(Weather.sample({...config,nightOpacity:.2},5000,0).opacity).toBe(.2);
});

test('storm, fog and blizzard can be authored and blend with ordinary rain and snow', () => {
    const sequence = ['rain', 'storm', 'fog', 'snow', 'blizzard'].map(type => ({type, duration: 20, intensity: .8}));
    const cycle = E.weather({...config, sequence});
    for (const phase of sequence) {
        const fixed = E.weather({...E.defaults.weather, type: phase.type, intensity: phase.intensity});
        expect(Weather.sample(fixed, 1000)[phase.type]).toBe(.8);
    }
    expect(Weather.sample(cycle, 22500)).toMatchObject({rain: .8, storm: .4, fog: 0});
    expect(Weather.sample(cycle, 42500)).toMatchObject({rain: .4, storm: .4, fog: .4});
    expect(Weather.sample(cycle, 45000)).toMatchObject({rain: 0, storm: 0, snow: 0, fog: .8});
    expect(Weather.sample(cycle, 82500)).toMatchObject({snow: .8, blizzard: .4});
    expect(Weather.sample(cycle, 2500)).toMatchObject({snow: .4, blizzard: .4, rain: .4});
});

test('storm rain adds bounded, wind-driven streaks and spans large views', () => {
    const view = {cameraX: 7000, cameraY: 9000, scale: 1};
    const storm = Weather.sample({...E.defaults.weather, type: 'storm', intensity: 1, wind: -.5}, 0);
    const ctx = context();
    Weather.draw(ctx, storm, view, 1794960000000);
    const drops = ctx.moveTo.mock.calls;
    expect(drops.length).toBeLessThanOrEqual(1200);
    expect(drops.some(([x, y]) => y > 640 && y < 720 && x >= 0 && x < 1280)).toBe(true);
    expect(drops.some(([x], i) => ctx.lineTo.mock.calls[i][0] < x - 5)).toBe(true);
    ctx.moveTo.mockClear();
    Weather.draw(ctx, storm, {...view, reducedMotion: true}, 5000);
    expect(ctx.moveTo).not.toHaveBeenCalled();
});

test('fog and blizzards share clipped mist banks, with windblown flakes only in moving blizzards', () => {
    const foreground = jest.fn();
    jest.isolateModules(() => {
        jest.doMock('./parallax-renderer-worker', () => () => ({foreground}));
        const weather = require('./weather-worker'), ctx = context();
        const view = {cameraX: 100, cameraY: 200, scale: 2, bounds: {x: 0, y: 0, w: 1000, h: 1000}};
        const draw = (type, options) => weather.draw(ctx, weather.sample({...E.defaults.weather, wind: -.6, type}, 0),
            {...view, ...options}, 1000);
        draw('fog');
        expect(ctx.clip).toHaveBeenCalled();
        const layers = foreground.mock.calls[0][1].scenes[0].layers;
        expect(layers.every(layer => layer.image === '/img/parallax/mist.png' && layer.driftX < 0)).toBe(true);
        const isStreak = ([, , width]) => width > 4 && width < 32;
        expect(ctx.fillRect.mock.calls.some(isStreak)).toBe(false);
        draw('blizzard', {reducedMotion: true});
        expect(foreground.mock.calls[1][2].reducedMotion).toBe(true);
        expect(ctx.fillRect.mock.calls.some(isStreak)).toBe(false);
        draw('blizzard');
        expect(ctx.fillRect.mock.calls.some(isStreak)).toBe(true);
        foreground.mockClear();
        draw('fog', {enabled: false});
        expect(foreground).not.toHaveBeenCalled();
    });
    jest.dontMock('./parallax-renderer-worker');
});

test('cloudy is an authorable fixed effect and blends through shared weather phases', () => {
    const cloudy={...E.defaults.weather,type:'cloudy',intensity:.8};
    expect(E.weather(cloudy)).toBe(cloudy);
    expect(Weather.sample(cloudy,1000)).toMatchObject({cloudy:.8,rain:0,sunrays:0,darkness:.064});
    const cycle={...cloudy,mode:'cycle',transition:5,sequence:[{type:'clear',intensity:0,duration:20},{type:'cloudy',intensity:.8,duration:20}]};
    expect(E.weather(cycle)).toBe(cycle);
    expect(Weather.sample(cycle,22500).cloudy).toBeCloseTo(.4);
    expect(Weather.sample(cycle,25000).cloudy).toBe(.8);
    expect(Weather.sample(cloudy,1000,0).opacity).toBe(.45);
});

test('cloudy renders both Beach layers with wind, clipping and reduced-motion preferences', () => {
    const foreground=jest.fn();
    jest.isolateModules(()=>{
        jest.doMock('./parallax-renderer-worker',()=>()=>({foreground}));
        const weather=require('./weather-worker'),ctx=context();ctx.globalAlpha=1;
        const view={cameraX:100,cameraY:200,scale:2,reducedMotion:true,bounds:{x:0,y:0,w:1000,h:1000}};
        weather.draw(ctx,weather.sample({...E.defaults.weather,type:'cloudy',intensity:.5,wind:.4},1000),view,1000);
        expect(ctx.clip).toHaveBeenCalled();
        const [,state,renderView]=foreground.mock.calls[0];
        expect(renderView.reducedMotion).toBe(true);
        expect(state.scenes[0].layers).toEqual([
            expect.objectContaining({image:'/img/parallax/clouds.png',opacity:.06,factorX:.82,nightOpacity:1}),
            expect.objectContaining({image:'/img/parallax/clouds.png',opacity:.19,factorX:1.28,nightOpacity:1})
        ]);
        expect(state.scenes[0].layers[0].driftX).toBeCloseTo(1.35);
        expect(state.scenes[0].layers[1].driftX).toBeCloseTo(1.9);
        foreground.mockClear();weather.draw(ctx,weather.sample(E.defaults.weather,1000),view,1000);
        const passing = {...weather.sample({...E.defaults.weather,type:'cloudy',intensity:.5},1000),
            cloudLight:{daylight:1}};
        weather.draw(ctx,passing,view,1000);
        weather.draw(ctx,{cloudy:1},{...view,enabled:false},1000);
        expect(foreground).not.toHaveBeenCalled();
        weather.draw(ctx,{...passing,cloudLight:{daylight:.2}},view,1000);
        expect(foreground.mock.calls[0][1].scenes[0].layers[1].opacity).toBeCloseTo(.095);
    });
    jest.dontMock('./parallax-renderer-worker');
});

const forest = {x:432, y:2544, width:480, height:224};
const brokenClouds = {cloudy:.85, rain:0, wind:.4};

test('a daytime viewport contains broad sunlit gaps, shaded regions and gradated cloud edges', () => {
    const f = Weather.prepareCloudLight(forest, brokenClouds, 1, 10000, false);
    expect(f.x).toBeLessThanOrEqual(forest.x - 12);
    expect(f.y).toBeLessThanOrEqual(forest.y - 12);
    expect(f.x + (f.width - 1) * f.step).toBeGreaterThanOrEqual(forest.x + forest.width + 12);
    expect(f.y + (f.height - 1) * f.step).toBeGreaterThanOrEqual(forest.y + forest.height + 12);
    const samples = [];
    for (let y = 0; y < forest.height; y += 8) for (let x = 0; x < forest.width; x += 8) {
        samples.push(Weather.cloudCoverAt(f, forest.x + x, forest.y + y));
    }
    for (const region of [v => v < .12, v => v > .6, v => v >= .12 && v <= .6]) {
        expect(samples.filter(region).length).toBeGreaterThan(samples.length * .08);
    }
    const row = 8, col = 16, i = row * f.width + col;
    const expected = (f.values[i] + f.values[i + 1] + f.values[i + f.width] + f.values[i + f.width + 1]) / (4 * 255);
    expect(Weather.cloudCoverAt(f, f.x + (col + .5) * f.step, f.y + (row + .5) * f.step)).toBeCloseTo(expected, 6);
});

test('clouds follow world coordinates and wind while the camera moves, including at a server epoch', () => {
    const time = 1794960000000, stepTime = 1600;
    const sampleAt = (view, t, footX, footY) => Weather.cloudCoverAt(
        Weather.prepareCloudLight(view, brokenClouds, 1, t, false), footX, footY);
    const x = forest.x + 132, y = forest.y + 94;
    const a = sampleAt(forest, time, x, y);
    const panned = {...forest, x:forest.x + 47.25, y:forest.y - 19.75};
    expect(sampleAt(panned, time, x, y)).toBeCloseTo(a, 6);
    const dx = stepTime / 1000 * (6 + 9 * brokenClouds.wind), dy = stepTime / 1000 * 1.8;
    expect(sampleAt(panned, time + stepTime, x + dx, y + dy)).toBeCloseTo(a, 5);
    const frozen = Weather.prepareCloudLight(forest, brokenClouds, 1, time, true);
    const still = Array.from(frozen.values);
    const later = Weather.prepareCloudLight(forest, brokenClouds, 1, time + 90000, true);
    expect(Array.from(later.values)).toEqual(still);
    expect(Weather.prepareCloudLight(forest, brokenClouds, 0, time, false)).toBeNull();
    expect(Weather.prepareCloudLight(forest, {cloudy:0}, 1, time, false)).toBeNull();
    const rain = Weather.prepareCloudLight(forest, {rain:.6}, .5, time, true);
    expect(Math.max(...rain.values)).toBeGreaterThan(55);
    expect(Math.max(...rain.values)).toBeLessThan(67);
});

test('cloud motion reuses a small color raster with cool shade and sunlit gaps', () => {
    const put = jest.fn(), mockCanvas = jest.fn((w,h) => ({width:w, height:h, getContext:()=>({
        createImageData:()=>({data:new Uint8ClampedArray(w*h*4)}), putImageData:put
    })}));
    const oldCanvas = global.OffscreenCanvas;global.OffscreenCanvas = mockCanvas;
    try {
        const viewport = {x:430,y:2500,width:456,height:216};
        const f = Weather.prepareCloudLight(viewport, brokenClouds, 1, 25, false);
        const destination = {...context(), drawImage:jest.fn()};
        Weather.drawCloudLight(destination, f, viewport.x, viewport.y);
        expect(destination.globalCompositeOperation).toBe('source-over');
        expect(mockCanvas).toHaveBeenCalledTimes(1);
        expect(f.width*f.height).toBeLessThan(viewport.width*viewport.height/75);
        const pixels = put.mock.calls[0][0].data;
        let sun = 0, shade = 0;
        for (let i = 0; i < pixels.length; i += 4) {
            if (f.values[i / 4] < 12 && pixels[i] > 225 && pixels[i+2] < 155 && pixels[i+3] > 15) sun++;
            if (f.values[i / 4] > 190 && pixels[i] < 25 && pixels[i+2] > 45 && pixels[i+3] > 70) shade++;
        }
        expect(Math.min(sun, shade)).toBeGreaterThan(10);
        const firstX = destination.drawImage.mock.calls[0][1];
        const later = Weather.prepareCloudLight(viewport, brokenClouds, 1, 40, false);
        Weather.drawCloudLight(destination, later, viewport.x, viewport.y, 'source-atop');
        expect(destination.globalCompositeOperation).toBe('source-atop');
        expect(later.values).toBe(f.values);
        expect(put).toHaveBeenCalledTimes(1);
        expect(destination.drawImage.mock.calls[1][1]).toBeGreaterThan(firstX);
        expect(destination.imageSmoothingEnabled).toBe(true);
        // Same density and position. Only the weather type changes.
        const rainy = Weather.prepareCloudLight(viewport, {rain: 1, wind: brokenClouds.wind}, 1, 40, false);
        Weather.drawCloudLight(destination, rainy, viewport.x, viewport.y);
        expect(mockCanvas).toHaveBeenCalledTimes(1);
        expect(put).toHaveBeenCalledTimes(2);
        for (let i = 0; i < pixels.length; i += 4) {
            if (pixels[i] >= pixels[i + 2]) throw new Error('warm sunlight leaked through the rain');
        }
    } finally {
        if (oldCanvas) global.OffscreenCanvas = oldCanvas; else delete global.OffscreenCanvas;
    }
});

test('snow falls as flakes, follows scene clipping and respects reduced motion', () => {
    const ctx = context();
    const state = Weather.sample(E.weather({...E.defaults.weather, type: 'snow', intensity: .7}), 1000);
    const view = {cameraX: 50, cameraY: 80, scale: 2, bounds: {x: 0, y: 0, w: 1024, h: 1024}};
    expect(state).toMatchObject({snow: .7, rain: 0});
    Weather.draw(ctx, state, view, 1000);
    const first = ctx.fillRect.mock.calls[0];
    expect(first).toBeDefined();
    expect(ctx.clip).toHaveBeenCalled();
    ctx.fillRect.mockClear();
    Weather.draw(ctx, state, view, 1200);
    expect(ctx.fillRect.mock.calls[0]).not.toEqual(first);
    ctx.fillRect.mockClear();
    Weather.draw(ctx, state, {...view, reducedMotion: true}, 1200);
    expect(ctx.fillRect).not.toHaveBeenCalled();
});

test('weighted forecasts use relative durations, independent of sample order and map restrictions', () => {
    const forecast = E.weather({...config, mode: 'weighted', sequence: [
        {type: 'rain', intensity: 1, duration: 30}, {type: 'clear', intensity: 0, duration: 90}
    ]});
    const epoch = 1794960000000;
    const period = 5 * 60 * 1000;
    const at = i => Weather.sample(forecast, epoch + period * i + 10000);
    const first = at(0);
    let rain = 0;
    for (let i = 0; i < 5000; i++) if (at(i).rain) rain++;
    expect(rain / 5000).toBeGreaterThan(.23);
    expect(rain / 5000).toBeLessThan(.27);
    expect(at(0)).toEqual(first);
    expect(E.forecastForMap(forecast, 'oa').sequence.every(p => p.type === 'clear')).toBe(true);
    for (let i = 0; i < 30; i++) {
        const boundary = epoch + i * period;
        for (let minute = 1; minute < 5; minute++) {
            expect(Weather.sample(forecast, boundary + minute * 60000 + 10000).clearSky).toBe(at(i).clearSky);
        }
        expect(Weather.sample(forecast, boundary - 1).rain).toBeCloseTo(Weather.sample(forecast, boundary).rain, 3);
    }
});

test('gusts reverse smoothly and integrated drift follows wind at server timestamps', () => {
    const forecast = {...config, mode: 'weighted', sequence: [config.sequence[0]]};
    const states = Array.from({length: 150}, (_, i) => Weather.sample(forecast, 1794960000000 + i * 1000));
    expect(states.some(s => s.wind < 0)).toBe(true);
    expect(states.some(s => s.wind > 0)).toBe(true);
    expect(states.every(s => Math.abs(s.wind) <= 1 && s.rain >= .45 && s.rain <= 1)).toBe(true);
    expect(new Set(states.map(s => s.rain)).size).toBeGreaterThan(100);
    const next = Weather.sample(forecast, 1794960000010);
    expect((next.windTravel - states[0].windTravel) * 100).toBeCloseTo(states[0].wind, 2);
});

test.each(E.types)('weighted %s follows shared gusts and its authored intensity ceiling', type => {
    const forecast = E.weather({...config, mode: 'weighted', wind: 0,
        sequence: [{type, intensity: .8, duration: 60}]});
    const right = Weather.sample(forecast, 0), left = Weather.sample(forecast, 60000);
    expect(right.wind).toBeGreaterThan(0);
    expect(left.wind).toBeLessThan(0);
    if (type === 'clear') {
        expect(right.clearSky).toBe(1);
        expect(left.clearSky).toBe(1);
    } else {
        expect(right[type]).not.toBe(left[type]);
        for (const state of [right, left]) {
            expect(state[type]).toBeGreaterThanOrEqual(.36);
            expect(state[type]).toBeLessThanOrEqual(.8);
        }
    }
});

test('weighted wind carries cloud and mist banks and shifts snow without resetting it', () => {
    const foreground = jest.fn();
    jest.isolateModules(() => {
        jest.doMock('./parallax-renderer-worker', () => () => ({foreground}));
        const weather = require('./weather-worker');
        const view = {cameraX: 0, cameraY: 0, scale: 1};
        for (const type of ['cloudy', 'fog', 'snow', 'blizzard']) {
            const forecast = {...config, mode: 'weighted', sequence: [{type, intensity: 1, duration: 60}]};
            const state = weather.sample(forecast, 1794960000000);
            const draw = windTravel => {
                foreground.mockClear();
                const ctx = context();
                weather.draw(ctx, {...state, windTravel}, view, 1794960000000);
                return {layers: foreground.mock.calls[0]?.[1].scenes[0].layers,
                    flakes: ctx.fillRect.mock.calls.filter(call => call[2] === 1)};
            };
            const start = draw(.1), shifted = draw(.2);
            if (type !== 'snow') expect(shifted.layers[0].offsetX).toBeGreaterThan(start.layers[0].offsetX);
            if (type === 'snow' || type === 'blizzard') {
                expect(shifted.flakes[0][0]).toBe(start.flakes[0][0] + 1);
                expect(shifted.flakes[0][1]).toBe(start.flakes[0][1]);
            }
        }
    });
    jest.dontMock('./parallax-renderer-worker');
});

test('a narrow plank catches rain above a cloud without filling the sky next to it', () => {
    const empty = new Uint16Array(16), cloud = new Uint16Array(16).fill(0xffff);
    const bridge = new Uint16Array(16).fill(3);
    const field = Weather.rainContacts('burrwood', 20);
    field.add(21, 43, empty);
    field.add(22, 43, empty);
    field.add(21, 1699, cloud);
    field.add(21, 3046, bridge);
    field.add(22, 3012, cloud);
    expect(field.has(17, 18)).toBe(true);
    expect(field.has(18, 18)).toBe(false);
    expect(field.has(33, 18)).toBe(false);
    expect(field.has(49, 18)).toBe(true);
    const other = Weather.rainContacts('other', 20);
    other.add(21, 43, empty);
    other.add(21, 1699, cloud);
    expect(other.has(18, 18)).toBe(true);
});

test('rain falls through sky cutouts but still splashes on the ground and elevated surfaces', () => {
    const field = {x: 0, y: 0, width: 720, face: new Uint8Array(720 * 500)};
    function rain(rainGroundAt) {
        const ctx = context();
        ctx.canvas = {width: 320, height: 180};
        const view = {scale: 1, cameraX: 120, cameraY: 100, rainSurface: field, rainGroundAt};
        Weather.draw(ctx, {rain: 1, wind: 0}, view, 1794960000000);
        return ctx;
    }
    const ground = rain(), sky = rain(() => false);
    expect(ground.fillRect).toHaveBeenCalled();
    expect(sky.fillRect).not.toHaveBeenCalled();
    expect(sky.lineTo).toHaveBeenCalled();
    expect(sky.lineTo.mock.calls).toEqual(ground.lineTo.mock.calls);
    field.face.fill(60);
    expect(rain(() => false).fillRect).toHaveBeenCalled();
});

test('rain lands on exposed tops, skips vertical faces and respects reduced motion', () => {
    const field = {x: 0, y: 0, width: 720, face: new Uint8Array(720 * 500)};
    const view = {scale: 1, cameraX: 120, cameraY: 100, rainSurface: field};
    const draw = (options = {}) => {
        const ctx = context();
        ctx.canvas = {width: 320, height: 180};
        Weather.draw(ctx, {rain: 1, wind: 0}, {...view, ...options}, 1794960000000);
        return ctx;
    };
    field.face.fill(60);
    const roof = draw();
    expect(roof.fillRect).toHaveBeenCalled();
    expect(roof.lineTo).toHaveBeenCalled();
    expect(draw({reducedMotion: true}).fillRect).not.toHaveBeenCalled();
    for (let y = 0; y < 500; y++) field.face.fill(160 - (y % 150), y * 720, (y + 1) * 720);
    const wall = draw();
    for (const [, y, width] of wall.fillRect.mock.calls) {
        if (width === 3) expect((y + view.cameraY) % 150).toBeLessThan(3);
    }
    expect(wall.fillRect.mock.calls.length).toBeLessThan(roof.fillRect.mock.calls.length);
});
