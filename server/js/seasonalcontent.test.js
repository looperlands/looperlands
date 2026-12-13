global.Types = {};
const path = require('path');
const Content = require('./seasonalcontent');
const root = path.resolve(__dirname, '../..');
const document = () => structuredClone(require('../../tools/seasons/main.json'));
const tile = () => ({x: 33, y: 202, from: 213, colorShift: {colorDifference: {r: 0, g: 0, b: 0}, progress: 1}});
const sound = () => ({id: 'test', name: 'Test sound', preset: 'water', x: 46, y: 297, radius: 6, volume: .25});

test.each(['m88n', 'm88n2'])('%s seasonal events cannot replace the fair weather with snow', mapId => {
    const doc = Content.readDocument(root, mapId);
    doc.events[0].weather = {type: 'snow', intensity: .6, wind: .2};
    expect(() => Content.validate(root, mapId, doc)).toThrow('seasonal weather');
});

test('the migrated source validates against the map and feeds all existing adapters unchanged', () => {
    const source = Content.validate(root, 'main'), event = source.events[0];
    expect(require('../world-definitions/halloween-actors').placements).toEqual(event.actors);
    expect(require('../world-definitions/halloween-scenery')).toEqual({decorations: event.decorations, tiles: event.tiles, ambientSounds: event.ambientSounds});
    expect(require('../world-definitions/halloween-season').availability).toEqual({...event.availability, enabled: event.enabled});
    const scenes = Content.context(root, 'main').client.scenes;
    const parallax = require('../world-definitions/halloween-parallax').createParallax(scenes);
    expect(parallax.scenes.map(({id, layers}) => ({sceneId: String(id), layers}))).toEqual(event.parallax.map(row => ({...row, sceneId: String(row.sceneId)})));
});

test.each([
    ['2026-12-17T23:59:59Z', undefined, []],
    ['2026-12-18T00:00:00Z', 'idle_down', []],
    ['2026-12-24T23:59:59Z', 'idle_down', []],
    ['2026-12-25T00:00:00Z', 'idle_morning', [0, 0, 16]],
    ['2026-12-28T23:59:59Z', 'idle_morning', [0, 0, 16]],
    ['2026-12-29T00:00:00Z', 'idle_party', []],
    ['2027-01-03T23:59:59Z', 'idle_party', []],
    ['2027-01-04T00:00:00Z', undefined, []]
])('Town shows the matching snowman NPC and carrot evidence at %s', (date, idleAnimation, evidence) => {
    const {SeasonalScene} = require('./seasonalscene');
    const Availability = require('./contentavailability');
    const world = {map: {scenes: []}, entities: {}, npcs: {}, isValidPosition: () => true,
        addEntity(npc) {this.entities[npc.id] = npc;}};
    let id = 0;
    const scene = new SeasonalScene(world, document().events, {
        allocateId: () => ++id,
        createNpc: (id, kind, x, y) => ({id, kind, x, y}),
        isAvailable: schedule => Availability.isAvailable(schedule, Date.parse(date))
    });
    const decorations = scene.packet().rendererExtensions.find(row => row.id === 'seasonal-decorations')?.data.decorations || [];
    const frames = image => decorations.filter(item => item.image === image).map(item => item.frame.x).sort((a, b) => a - b);
    const actors = [...scene.actors.values()].filter(npc => npc.behaviorState.label === 'Flurry McFlake');
    expect(actors.map(npc => npc.behaviorState.idleAnimation)).toEqual(idleAnimation ? [idleAnimation] : []);
    expect(frames('/img/1/winter-evidence.png')).toEqual(evidence);
    const notice = scene.actors.get('new-year:town-fireworks');
    expect(notice?.behaviorState.interactionLabel).toBe(idleAnimation === 'idle_party' ? 'Read' : undefined);
});

test('the Christmas preview brings Flurry to Town outside the live season', () => {
    const {SeasonalScene} = require('./seasonalscene');
    const Availability = require('./contentavailability');
    const world = {map: {scenes: []}, entities: {}, npcs: {}, isValidPosition: () => true};
    const scene = new SeasonalScene(world, document().events, {
        allocateId: () => 1234,
        isAvailable: (schedule, date = Date.UTC(2026, 10, 29)) => Availability.isAvailable(schedule, date)
    });
    expect(scene.packet().holidayPreviewActors).toBeUndefined();
    const holidayPreview = {pack: 'christmas', date: Date.UTC(2026, 11, 24)};
    const [placement] = scene.packet({holidayPreview}).holidayPreviewActors;
    const [id, , x, y, , behaviorState] = placement;
    expect([x, y]).toEqual([47, 216]);
    expect(behaviorState).toMatchObject({label: 'Flurry McFlake', interactionLabel: 'Meet Flurry', idleAnimation: 'idle_down'});
    expect(scene.previewNpc({holidayPreview}, id)?.behaviorState).toBe(behaviorState);
});

test.each([
    ['unknown fields', event => {event.runCode = 'no';}],
    ['enabled type', event => {event.enabled = 'false';}],
    ['two enabled owners', event => {event.availability.enabled = false;}],
    ['invalid annual date', event => {event.availability.annual.start = '02-30';}],
    ['missing preview pack', event => {event.previewPack = 'not-a-pack';}],
    ['invalid idle animation', event => {event.actors[0].idleAnimation = 'walk_down';}],
    ['unknown NPC', event => {event.actors[0].kind = 'not-an-npc';}],
    ['duplicate actor identity', event => {event.actors[1].key = event.actors[0].key;}],
    ['foreign actor identity', event => {event.actors[0].key = 'other:witch';}],
    ['image traversal', event => {event.decorations[0].image = '/img/1/../../config.png';}],
    ['scripted label', event => {event.actors[0].label = '<script>bad</script>';}],
    ['invalid color', event => {event.tiles = [tile()]; event.tiles[0].colorShift.colorDifference.r = 256;}],
    ['unsupported parallax plane', event => {event.parallax[0].layers[0].plane = 'background';}],
    ['unsupported placed layer', event => {event.parallax[0].layers[0].placed = true;}],
    ['duplicate scene layers', event => {event.parallax.push(event.parallax[0]);}],
    ['invalid audio', event => {event.ambientSounds = [{...sound(), preset: 'unknown'}];}],
    ['oversized text values', event => {event.textOverrides = {test: 'x'.repeat(6001)};}]
])('strict source schema rejects %s', (label, change) => {
    const source = document(); change(source.events[0]);
    expect(() => Content.validateDocument(source)).toThrow();
});

test.each([
    ['blocked actor', event => {event.actors[0].x = 0;}, /walkable/],
    ['overlapping actors', event => {Object.assign(event.actors[1], {x: event.actors[0].x, y: event.actors[0].y});}, /share arrival/],
    ['occupied procession destination', event => {const ghosts = event.actors.filter(actor => actor.route); Object.assign(ghosts[0].route[0], {x: ghosts[1].x, y: ghosts[1].y});}, /separate arrival/],
    ['routine outside map', event => {const ghost = event.actors.find(actor => actor.route); ghost.area.x = 999;}, /routine/i],
    ['missing image', event => {event.decorations[0].image = '/img/1/not-a-seasonal-image.png';}, /Missing seasonal image/],
    ['oversized image crop', event => {event.decorations[0].frame = {x: 0, y: 0, width: 256, height: 256};}, /frame must fit/],
    ['outdated tile guard', event => {event.tiles = [{...tile(), from: 999999}];}, /no longer matches/],
    ['missing scene', event => {event.parallax[0].sceneId = 'removed-scene';}, /missing scene/],
    ['missing custom sound', event => {event.ambientSounds = [{...sound(), preset: 'upload:gone--' + 'a'.repeat(64) + '.wav'}];}, /missing/i]
])('map and asset validation rejects %s', (label, change, error) => {
    const source = document(); change(source.events[0]);
    expect(() => Content.validate(root, 'main', source)).toThrow(error);
});

test('parallax follows edited scene bounds without storing a second copy of geometry', () => {
    const create = require('../world-definitions/halloween-parallax').createParallax;
    const scene = {id: '624', x: 3, y: 4, w: 5, h: 6};
    expect(create([scene]).scenes[0]).toMatchObject(scene);
    const first = create([scene]); first.scenes[0].layers[0].opacity = 0;
    expect(create([scene]).scenes[0].layers[0].opacity).not.toBe(0);
});

test('combined event budgets cannot silently overflow shared renderer limits', () => {
    const source = document(), first = source.events[0];
    const extra = {id: 'extra', name: 'Extra', enabled: false, availability: {annual: {start: '01-01', end: '02-01'}},
        actors: [], decorations: [], tiles: [], ambientSounds: [], parallax: []};
    source.events.push(extra);
    extra.decorations = Array.from({length: 512}, () => first.decorations[0]);
    expect(() => Content.validateDocument(source)).toThrow(/512 decorations across/);
    extra.decorations = [];
    first.tiles = [tile()]; extra.tiles = Array.from({length: 512}, (_, x) => ({...tile(), x}));
    expect(() => Content.validateDocument(source)).toThrow(/512 tile appearances across/);
    extra.tiles = [];
    extra.parallax = [{sceneId: first.parallax[0].sceneId, layers: Array(8).fill(first.parallax[0].layers[0])}];
    expect(() => Content.validateDocument(source)).toThrow(/eight seasonal layers per scene/);
});
