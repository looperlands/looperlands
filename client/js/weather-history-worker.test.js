const createHistory = require('./weather-history-worker');
const {sample} = require('./weather-worker');
const {defaults} = require('./sceneenvironment');

const fixed = type => ({...defaults.weather, type, intensity: 1});
const cycle = {
    ...defaults.weather, mode: 'cycle', transition: 5,
    sequence: [
        {type: 'storm', intensity: 1, duration: 30},
        {type: 'clear', intensity: 0, duration: 90},
        {type: 'blizzard', intensity: 1, duration: 40},
        {type: 'clear', intensity: 0, duration: 180}
    ]
};

function conditions() {
    const history = createHistory(sample);
    return (time, config = cycle, map = 'main', clock = time, scene = 1) =>
        history(map, config, sample(config, clock), clock, time, scene);
}

test('storm pools grow, recede after rain, and agree for players arriving at different times', () => {
    const ground = conditions();
    expect(ground(0).wet).toBe(0);
    const small = ground(6000).wet;
    expect(small).toBeGreaterThan(0);
    expect(ground(15000).wet).toBeGreaterThan(small);
    expect(ground(25000).wet).toBe(1);
    expect(sample(cycle, 45000).rain).toBe(0);
    expect(ground(45000).wet).toBeGreaterThan(.7);
    expect(ground(45000)).toEqual(conditions()(45000));
    expect(ground(110000).wet).toBe(0);
    expect(ground(6000).wet).toBe(small);
});

test('blizzard snow remains after the sky clears, melts and survives cycle wrap when appropriate', () => {
    const ground = conditions();
    expect(ground(156000).snow).toBe(1);
    expect(sample(cycle, 200000).snow).toBe(0);
    expect(ground(200000).snow).toBeGreaterThan(.7);
    expect(ground(340000).snow).toBe(0);
    const short = {...cycle, sequence: cycle.sequence.slice(2, 3).concat({type: 'clear', intensity: 0, duration: 35})};
    expect(conditions()(0, short).snow).toBeGreaterThan(.7);
});

test.each([['rain', 'wet'], ['snow', 'snow']])('%s builds on a paused preview clock and persists under clear skies and the default cycle', (type, key) => {
    const ground = conditions();
    ground(0, fixed('clear'));
    const start = ground(0, fixed(type), 'main', 0)[key];
    expect(start).toBeGreaterThan(0);
    expect(ground(25000, fixed(type), 'main', 0)[key]).toBe(1);
    const residual = ground(35000, fixed('clear'), 'main', 0)[key];
    expect(residual).toBeGreaterThan(start);
    expect(residual).toBeLessThan(1);
    expect(ground(35000, cycle, 'main', 0)[key]).toBe(residual);
    expect(ground(35000, fixed('clear'), 'another')).toEqual({wet: 0, snow: 0});
});

test.each(['snow', 'blizzard'])('%s covers a snowy destination on its first frame, even on a new map', type => {
    const ground = conditions();
    const weather = {...fixed(type), intensity: .4};
    expect(ground(0, weather).snow).toBe(1);
    expect(ground(100, weather, 'other').snow).toBe(1);
    expect(ground(1000, fixed('clear'), 'other', 0, 2).snow).toBeLessThan(1);
    expect(ground(2000, weather, 'other', 0, 3).snow).toBe(1);
    expect(ground(3000, fixed('clear'), 'other', 0, 3).snow).toBeLessThan(1);
    expect(ground(4000, {...weather, intensity: 0}, 'new').snow).toBe(0);
});

test('a late winter forecast replaces the provisional cycle before the first snowy frame', () => {
    const ground = conditions();
    expect(ground(25000).wet).toBe(1);
    expect(ground(25100, fixed('snow'))).toEqual({wet: 0, snow: 1});
});

test('outdoor scenes follow the same accumulation and melt during a shared cycle', () => {
    const ground = conditions();
    const partial = ground(128000).snow;
    expect(partial).toBeGreaterThan(0);
    expect(partial).toBeLessThan(1);
    expect(ground(128000, cycle, 'main', 128000, 2).snow).toBe(partial);
    expect(ground(200000, cycle, 'main', 200000, 3)).toEqual(conditions()(200000));
});

test('rain washes away snow faster, and freezing conditions cover pools', () => {
    const ground = conditions();
    ground(0, fixed('snow'));
    expect(ground(25000, fixed('snow')).snow).toBe(1);
    expect(ground(45000, fixed('rain'))).toEqual({snow: 0, wet: 1});
    expect(ground(55000, fixed('snow')).wet).toBe(0);
});

test('weighted rain restores wet ground on arrival and respects the shared clock', () => {
    const forecast = {...cycle, mode: 'weighted', sequence: [cycle.sequence[0]]};
    const ground = conditions();
    ground(0, forecast);
    expect(ground(60000, forecast).wet).toBe(1);
    expect(conditions()(60000, forecast)).toEqual(ground(60000, forecast));
});
