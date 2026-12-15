const {WorldDefinitions} = require('../js/worlddefinitions');
const sluice = require('./burrwood-sluice');

function setup() {
    const cache = new Map(), world = {
        id: 'world_burrwood', server: {cache},
        map: {getSceneAt: (x, y) => ({id: y === 282 ? 9 : 4})}
    };
    const registry = new WorldDefinitions();
    registry.register('burrwood', sluice);
    return {scene: registry.create(world), cache};
}
const repair = {quest: {id: 'BURR_LOCKS'}};
const loam = sessionId => ({sessionId, x: 25, y: 282});
const saved = {gameData: {quests: {COMPLETED: [{questKey: 'BURR_LOCKS'}]}}};

afterEach(() => jest.useRealTimers());

test('only the player who turns in both washers sees the live pressure pulse and hears the water', () => {
    jest.useFakeTimers().setSystemTime(1000);
    const {scene, cache} = setup(), a = loam('a'), b = loam('b');
    const data = player => scene.packet(player).rendererExtensions[0].data;
    scene.event(a, 'NPC_TALKED', repair);
    scene.event(a, 'QUEST_COMPLETED', {quest: {id: 'BURR_SHIFT'}});
    expect(data(a)).toEqual({sceneId: 9, x: 23, y: 280, steady: false});
    cache.set('a', saved);
    scene.event(a, 'QUEST_COMPLETED', repair);
    expect(data(a)).toMatchObject({start: 1000, steady: true});
    expect(scene.packet(a).ambientSounds).toEqual([]);
    jest.advanceTimersByTime(1100);
    scene.event(a, 'QUEST_COMPLETED', repair);
    expect(data(a).start).toBe(1000);
    expect(scene.packet(a).ambientSounds).toEqual([
        {id: 'scene:burrwood-sluice:washers', preset: 'water', x: 24, y: 280, radius: 8, volume: .23}
    ]);
    expect(data(b)).toEqual({sceneId: 9, x: 23, y: 280, steady: false});
    expect(scene.packet(b).ambientSounds).toEqual([]);
    jest.advanceTimersByTime(1800);
    expect(scene.packet(a).ambientSounds).toEqual([]);
    expect(data(a)).toEqual(data(loam('a')));
    expect(data(a)).toEqual({sceneId: 9, x: 23, y: 280, steady: true});
});

test('exiting Moleworks, disconnecting, or loading old progress never replays the repair', () => {
    const {scene, cache} = setup(), a = loam('a');
    cache.set('a', {gameData: {quests: {FINISHED: [{id: 'BURR_LOCKS'}]}}});
    const steady = scene.packet(a);
    expect(steady.rendererExtensions[0].data.steady).toBe(true);
    scene.event(a, 'QUEST_COMPLETED', repair);
    a.y = 116;
    expect(scene.packet(a).rendererExtensions).toEqual([]);
    a.y = 282;
    expect(scene.packet(a)).toEqual(steady);
    scene.event(a, 'QUEST_COMPLETED', repair);
    scene.forget(a);
    expect(scene.packet(a)).toEqual(steady);
});
