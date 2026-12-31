global.Types = {};
const Types = require('../../shared/js/gametypes');
const fs = require('fs');
const vm = require('vm');
const {stages, progressFor} = require('./burrwoodplaytest');
const {hints} = require('../world-definitions/burrwood-hints');
const BurrwoodHouse = require('../world-definitions/burrwood-house');
const {progress, ready} = require('./quests/objectives');
const fishingAreas = require('./fishingareas');
const {questFor, villagePortraits} = require('./quests/burrwood-bestiary');
const {quest: moments} = require('./quests/a-quiet-second');
const {quest: morning} = require('./quests/burrwood-morning');
const {completed} = require('./quests/queststate');
const sky = require('./quests/sky-in-pieces');
const {quest: couriers, bags, tree, route: courierRoute} = require('./quests/burrwood-couriers');
const {quest: plum, nest, mice} = require('../world-definitions/burrwood-dormice-quest');
const {quests} = require('../../tools/quests/burrwood.json');
const map = require('../maps/world_server_burrwood.json');
const client = require('../../client/maps/world_client_burrwood.json');
const wildlife = quests.find(q => q.id === 'BURR_PHOTOS');
const jobs = [...quests, ...require('../world-definitions/burrwood-mill').quests, ...require('../world-definitions/burrwood-bakery').quests,
    ...require('../world-definitions/burrwood-stitch').quests, ...require('../world-definitions/burrwood-orchard').quests,
    ...require('../world-definitions/burrwood-choir').quests, plum, morning, questFor(map), villagePortraits(map, wildlife), moments, sky.quest, couriers];
const definitions = Object.fromEntries(jobs.map(q => [q.id, q]));
const scenes = Object.fromEntries(client.scenes.map(s => [s.id, {...s, isOutOfBounds(x, y) {
    return x < s.x || y < s.y || x >= s.x + s.w || y >= s.y + s.h;
}}]));
const npcs = Object.entries(map.staticEntities).map(([cell, name]) =>
    ({x: cell % map.width, y: Math.floor(cell / map.width), kind: Types.getKindFromString(name)}));
const world = {npcs, map: {scenes: map.scenes, doors: map.doors, mobAreas: map.roamingAreas,
    getSceneAt: (x, y) => Object.values(scenes).find(scene => !scene.isOutOfBounds(x, y))}};
const clubhouse = new BurrwoodHouse(world);
world.scenes = new Map([['collection-doors', clubhouse]]);
const doors = new Map(client.doors.map(d => [d.y * client.width + d.x,
    {x: d.tx, y: d.ty, quest: d.tquest, collection: d.tcollection, map: d.tmap}]));
const walls = new Set([...client.collisions, ...client.blocking]);
const game = {map: {scenes, width: client.width, height: client.height, triggers: {},
    getDoorDestination: (x, y) => doors.get(y * client.width + x), isColliding: (x, y) => walls.has(y * client.width + x)},
    finalPathingGrid: Array.from({length: client.height}, () => new Uint8Array(client.width))};
const guideRoute = vm.runInNewContext(fs.readFileSync(require.resolve('../../client/js/guide-route'), 'utf8'),
    {define: (_, factory) => factory(require('../../client/js/guide-path'))});
const guide = vm.runInNewContext(fs.readFileSync(require.resolve('../../client/js/burrwood-guide'), 'utf8'),
    {define: (_, factory) => factory(guideRoute)});

function setup(stage) {
    const data = progressFor(stage);
    data.quests = {IN_PROGRESS: data.quests.filter(q => q.status === 'IN_PROGRESS'),
        COMPLETED: data.quests.filter(q => q.status === 'COMPLETED')};
    return data;
}

test('every prepared jump starts on a safe tile and restores the advertised objective and delivery items', () => {
    expect(new Set(stages.map(s => s.id)).size).toBe(stages.length);
    expect(new Set(stages.map(s => s.quest).filter(Boolean))).toEqual(new Set(jobs.map(q => q.id)));
    for (const stage of stages) {
        const {x, y, quest} = stage;
        expect(world.map.getSceneAt(x, y)).toBeDefined();
        expect(walls.has(x + map.width * y) || doors.has(x + map.width * y) || !!map.staticEntities[x + map.width * y]).toBe(false);
        if (!quest) continue;
        const data = setup(stage), job = definitions[quest];
        const steps = progress(data, job);
        const expected = stage.oneLeft ? steps.length - 1 : stage.report ? steps.length : stage.steps || 0;
        expect(steps.filter(s => s.done)).toHaveLength(expected);
        if (stage.report) expect(ready(data, job)).toBe(true);
        if (job.startTool) expect(data.items[job.startTool]).toBe(1);
        const {goals, completed} = hints(data, definitions, world);
        const goal = goals.find(g => g.id === quest && g.active);
        if (quest === couriers.id && goal.x == null) {
            expect(steps.find(s => !s.done)?.id).toMatch(/^letter-/);
            expect(goal.clue).toBeTruthy();
            continue;
        }
        const leg = guide.route({...game, player: {gridX: x, gridY: y}}, goal, completed);
        expect({stage: stage.id, clue: leg?.clue}).toEqual({stage: stage.id, clue: expect.any(String)});
    }
});

test('Petal’s postmarks lead through the blossom trail, around the pond and back to Stump Square', () => {
    const route = (stage, {x: gridX, y: gridY}) => {
        const {goals, completed} = hints(setup(stage), definitions, world);
        const goal = goals.find(g => g.id === plum.id);
        return guide.route({...game, player: {gridX, gridY}}, goal, completed);
    };
    const petal = npcs.find(npc => npc.kind === plum.npc);
    const start = route({}, {x: 86, y: 121});
    expect(start.clue).toContain('Petal');
    expect(route({quest: plum.id}, petal).clue).toContain('bridge south of the striped balloon');
    expect(route({quest: plum.id}, {x: 86, y: 151}).clue).toContain('south between the blossoms');
    const [cobnut, figlet, smudge] = mice;
    let from = {x: 131, y: 915};
    for (const [steps, mouse] of [figlet, smudge, cobnut].entries()) {
        const leg = route({quest: plum.id, steps}, from);
        expect(leg.clue).toContain(mouse.name);
        const [x, y] = leg.path.at(-1);
        expect(Math.abs(mouse.x - x) + Math.abs(mouse.y - y)).toBeLessThanOrEqual(1);
        from = {x, y};
    }
    expect(route({quest: plum.id, steps: mice.length}, from).clue).toContain('nest');
    expect(route({quest: plum.id, report: true}, nest).clue).toContain('back to Stump Square');
    expect(route({quest: plum.id, report: true}, {x: 86, y: 155}).clue).toContain('Petal');
});

test('Bobbin’s previews start after the tutorial, supply rod parts, leave one catch or show the earned float', () => {
    const seed = id => setup(stages.find(stage => stage.id === id));
    const start = seed('morning-start'), parts = seed('morning-upgrade'), last = seed('morning-last'), rewarded = seed('morning-float');
    for (const data of [start, parts, last, rewarded]) {
        expect(data.items[Types.getKindFromString('burrwood_willowrod')]).toBe(1);
        expect(data.quests.COMPLETED).toContainEqual(expect.objectContaining({questKey: 'BURR_FISH'}));
    }
    expect(start.quests.IN_PROGRESS).toHaveLength(0);
    expect(completed(start, morning.id)).toBe(false);
    expect(parts.quests.IN_PROGRESS).toContainEqual(expect.objectContaining({questKey: morning.id}));
    for (const part of ['burrwood_knot', 'burrwood_shell']) {
        expect(parts.items[Types.getKindFromString(part)]).toBe(1);
        expect(start.items[Types.getKindFromString(part)]).toBeUndefined();
    }
    expect(last.quests.IN_PROGRESS).toContainEqual(expect.objectContaining({questKey: morning.id}));
    const pending = progress(last, morning).filter(step => !step.done);
    expect(pending).toHaveLength(1);
    expect(pending[0].count).toBe(pending[0].amount - 1);
    expect(pending[0].target).toBe('alderdace');
    const goal = hints(last, definitions, world).goals.find(g => g.id === morning.id);
    for (const {x, y} of stages.filter(stage => ['morning-last', 'morning-float'].includes(stage.id))) {
        expect(goal).toMatchObject({x, y});
    }
    expect(completed(last, morning.id)).toBe(false);
    expect(completed(rewarded, morning.id)).toBe(true);
});

test('the nighttime Lavaland jump supplies a rod that can fish from both sides of the bridge', () => {
    const stage = stages.find(s => s.id === 'lava-fishing');
    const data = setup(stage);
    const rod = Types.getKindFromString('burrwood_willowrod');
    expect(data.items[rod]).toBe(1);
    const level = require('./quests/burrwood-morning').willowLevel(rod, data);
    for (const dx of [-2, 2]) {
        const lake = map.fishingTiles[stage.y * map.width + stage.x + dx];
        expect(lake).toBe('burrwoodLava');
        expect(level).toBeGreaterThanOrEqual(require('./lakes').getLakeLevel(lake));
    }
});

test('courier jumps restore bag discoveries, deliveries, post office repairs and earned boots', () => {
    const jump = id => stages.find(stage => stage.id === 'couriers-' + id);
    const seed = id => {
        const data = setup(jump(id));
        expect(completed(data, couriers.requiredQuest)).toBe(true);
        return data;
    };
    const route = id => {
        const data = seed(id);
        expect(data.quests.IN_PROGRESS).toContainEqual(expect.objectContaining({questKey: couriers.id}));
        return courierRoute(progress(data, couriers).filter(step => !step.done).map(step => step.id));
    };
    expect(seed('start').quests.IN_PROGRESS).toHaveLength(0);
    for (const {id} of bags) {
        const stage = 'bag-' + id;
        expect(route(stage).lost[0].id).toBe(id);
    }
    for (const id of ['dam', 'kiln']) {
        const stage = 'letter-' + id;
        expect(route(stage).carried.map(bag => bag.id)).toEqual([id]);
        const target = couriers.objectives.find(step => step.id === stage).target;
        const npc = npcs.find(row => row.kind === target);
        expect(Math.abs(jump(stage).x - npc.x) + Math.abs(jump(stage).y - npc.y)).toBeLessThanOrEqual(5);
    }
    expect(route('stamps').steps).toEqual(['part-step']);
    for (const [index, part] of ['step', 'boxes', 'lamps', 'sign'].entries()) {
        expect(route('repair-' + (index + 1))).toMatchObject({stage: index, steps: ['fit-' + part]});
    }
    expect(route('chest')).toMatchObject({stage: 4, steps: ['chest']});
    expect(completed(seed('chest'), couriers.id)).toBe(false);
    expect(completed(seed('boots'), couriers.id)).toBe(true);
});

test('courier action jumps land beside a visible, usable mailbag, repair or chest', () => {
    const {createScene} = require('../world-definitions/burrwood-couriers');
    for (const stage of stages.filter(row => row.quest === couriers.id)) {
        const gameData = setup(stage);
        const step = progress(gameData, couriers).find(row => !row.done);
        if (step.eventType !== 'TILE_ACTION') continue;
        const scene = createScene({...world, server: {cache: {get: () => ({gameData})}}});
        const action = scene.packet(stage).couriers.find(row => row.id === step.id);
        expect(Math.max(Math.abs(stage.x - action.x), Math.abs(stage.y - action.y))).toBe(1);
    }
});

test.each(jobs.map(q => [q.id, q]))('%s has a public target for every step and hand-in', (id, job) => {
    const finished = id === 'BURR_BOOT' ? ['BURR_MAIL'] : job.npc === wildlife.npc || id === morning.id ? ['BURR_STAMP'] : [];
    const total = job.objectives.length + (job.returnToNpc ? 1 : 0);
    for (let steps = 0; steps < total; steps++) {
        const data = setup({quest: id, steps, finished});
        const goal = hints(data, definitions, world).goals.find(g => g.id === id);
        expect(goal.clue).toBeTruthy();
        const step = job.objectives[steps];
        if (id === couriers.id && step.id.startsWith('letter-')) {
            const recipient = npcs.find(npc => npc.kind === step.target);
            expect(world.map.getSceneAt(recipient.x, recipient.y)?.y).toBeLessThan(732);
            expect(goal.x).toBeUndefined();
            expect(goal.y).toBeUndefined();
            expect(goal.kind).toBeUndefined();
        } else if (goal.area) expect(scenes[goal.area]?.name).toBe(step.target);
        else {
            expect(world.map.getSceneAt(goal.x, goal.y)).toBeDefined();
            expect(clubhouse.room(goal.x, goal.y)).toBeUndefined();
        }
        if (id === couriers.id && step.eventType === 'TILE_ACTION') {
            const site = bags.find(bag => step.id === 'bag-' + bag.id) || tree;
            expect(goal).toMatchObject({x: site.x, y: site.y});
        }
        if (step?.eventType === 'RELEASE_FISH') {
            const tile = goal.y * map.width + goal.x;
            expect(walls.has(tile) || doors.has(tile) || !!map.staticEntities[tile]).toBe(false);
            const pier = map.fishingAreas.find(area => fishingAreas.id(area) === map.fishingTiles[tile + map.width]);
            expect(pier).toMatchObject(step.area);
            expect(pier.fish).toContainEqual(expect.objectContaining({item: step.target}));
        }
        if (steps === job.objectives.length) expect(goal.kind).toBe(job.returnToNpc);
    }
});

test.each(moments.objectives)('the $id watch point opens in the right window and the journal leads to it', step => {
    const stage = stages.find(row => row.id === 'moment-' + step.id);
    const data = setup(stage);
    expect(progress(data, moments).find(row => !row.done).id).toBe(step.id);
    const time = require('./worldclock').parseTimeOfDay(stage.time);
    expect(require('../../client/js/burrwood-moments-worker').ready(step.id, time)).toBe(true);
    const goal = hints(data, definitions, world, stage).goals.find(g => g.id === moments.id);
    expect(goal).toMatchObject({active: true, x: stage.x, y: stage.y, clue: expect.stringContaining(step.label)});
});

test.each(require('../../client/js/burrwoodsky-worker').scenes)('the $id photo jump opens in the right light and follows remaining preparations', scene => {
    const stage = stages.find(row => row.id === 'sky-' + scene.id);
    const data = setup(stage);
    const step = progress(data, sky.quest).find(entry => !entry.done);
    expect(step.id).toBe(scene.id);
    const time = require('./worldclock').parseTimeOfDay(stage.time);
    if (scene.condition) expect(sky.conditionsAt(time)[scene.condition]).toBe(true);
    const goal = () => hints(data, definitions, world, stage).goals.find(g => g.id === sky.id);
    for (const [index, prep] of scene.preps.entries()) {
        expect(goal()).toMatchObject({x: prep.x, y: prep.y, clue: expect.stringContaining(prep.label)});
        data.choices.push(step.requiredChoices[index]);
    }
    expect(goal()).toMatchObject({x: stage.x, y: stage.y, clue: expect.stringContaining('[P]')});
});

test.each(require('../world-definitions/burrwood-passages').passages)('quest directions lead out of $id without revealing it outside', route => {
    const data = setup({}), exit = require('../../tools/tiles/burrwood.json').placements.find(p => p.action === route.exit);
    const {goals} = hints(data, definitions, world, route.arrival);
    expect(goals.length).toBeGreaterThan(0);
    for (const goal of goals) expect(goal).toMatchObject({x: exit.x, y: exit.y, clue: expect.stringMatching(/south doorway/)});
    expect(hints(data, definitions, world, {x: 86, y: 121}).goals.some(g => g.x === exit.x && g.y === exit.y)).toBe(false);
});

test.each(['sky-jay', 'glow-snail'])('the %s trail stays in the local habitat and falls back to the printed clue elsewhere', id => {
    const stage = stages.find(s => s.id === 'photo-' + id);
    const data = setup(stage);
    const goalAt = player => hints(data, definitions, world, player).goals.find(g => g.id === wildlife.id);
    const local = goalAt(stage);
    expect(local.clue).toContain(world.map.getSceneAt(stage.x, stage.y).name);
    expect(local.clue).toContain(wildlife.objectives[stage.steps].photoName);
    expect(Math.abs(local.x - stage.x) + Math.abs(local.y - stage.y)).toBeLessThanOrEqual(local.radius);
    expect(goalAt({x: 86, y: 121}).clue).toBe(wildlife.objectives[stage.steps].label);
});

test('the shawl guide uses the private knitting basket only for someone already inside', () => {
    const data = setup({quest: 'BURR_STITCH'});
    const goalAt = player => hints(data, definitions, world, player).goals.find(g => g.id === 'BURR_STITCH');
    expect(goalAt({x: 86, y: 121})).toMatchObject({x: 49, y: 546, clue: expect.stringContaining('Flying Yard')});
    expect(goalAt({x: 33, y: 768})).toMatchObject({x: 32, y: 768, clue: expect.stringContaining('sofa')});
});

test('Rye’s guide uses the nearest table edge inside and keeps the public route outside', () => {
    const data = setup({quest: 'BURR_SLICES'});
    const goalAt = player => hints(data, definitions, world, player).goals.find(g => g.id === 'BURR_SLICES');
    expect(goalAt({x: 86, y: 121})).toMatchObject({x: 147, y: 439, clue: expect.stringContaining('Rye Bakery')});
    for (const y of [757, 761]) {
        expect(goalAt({x: 36, y})).toMatchObject({x: 35, y, clue: expect.stringContaining('long table')});
    }
    for (const y of [753, 755]) {
        expect(goalAt({x: 64, y})).toMatchObject({x: 62, y, clue: expect.stringContaining('east kitchen')});
    }
});

test('the shawl guide recognises Mothkin at the Long Table without sending visitors into a private room', () => {
    const quest = definitions.BURR_STITCH;
    const tailor = {kind: quest.npc, x: 43, y: 762};
    const dinner = {...world, npcs: [...npcs, tailor]};
    const goalAt = (stage, player) => hints(setup(stage), definitions, dinner, player).goals.find(g => g.id === quest.id);
    const inside = {x: 33, y: 768};
    const finished = {quest: quest.id, steps: quest.objectives.length};
    expect(goalAt({}, inside)).toMatchObject({...tailor, clue: expect.stringMatching(/Ask Mothkin.*Long Table/)});
    expect(goalAt(finished, inside)).toMatchObject({...tailor, clue: expect.stringMatching(/Bring the shawl.*Long Table/)});
    const outside = goalAt(finished, {x: 86, y: 121});
    expect(outside.kind).toBeUndefined();
    expect(outside.clue).toContain('after supper');
});

test.each(['amberburrow', 'flarecoat', 'rifthorn'])('the guide sends visitors to a public %s patrol via the Last Kiln lift', species => {
    const type = 'burrwood_' + species;
    const book = definitions.BURR_FIELD_GUIDE;
    const data = setup({quest: book.id, steps: book.objectives.length});
    data.choices = data.choices.filter(key => !key.startsWith('quest-progress:' + book.id + ':' + type + ':'));
    const privatePatrol = {...map.roamingAreas.find(a => clubhouse.room(a.x, a.y)), type};
    expect(privatePatrol.nb).toBeGreaterThan(0);
    const testWorld = {...world, map: {...world.map, mobAreas: [privatePatrol, ...map.roamingAreas]}};
    const {goals, completed} = hints(data, definitions, testWorld);
    const subject = goals.find(goal => goal.id === book.id);
    expect(world.map.getSceneAt(subject.x, subject.y)?.name).toContain('Lavaland');
    const fromKiln = guide.route({...game, player: {gridX: 70, gridY: 704}}, subject, completed);
    expect(fromKiln.clue).toContain('lift');
    expect(fromKiln.clue).toContain('Lavaland');
});

test('the guide sends visitors back to Iris via the western lift when they finish in Lavaland', () => {
    const book = definitions.BURR_FIELD_GUIDE;
    const data = setup({quest: book.id, steps: book.objectives.length});
    const {goals, completed} = hints(data, definitions, world);
    const iris = goals.find(goal => goal.id === book.id);
    const route = guide.route({...game, player: {gridX: 31, gridY: 938}}, iris, completed);
    expect(route.clue).toContain('lift');
    expect(route.clue).toContain('Last Kiln');
});

test('the first field guide stays on open routes and both endings lead back outdoors', () => {
    const data = setup({quest: 'BURR_FIELD_GUIDE', steps: 1});
    const subject = hints(data, definitions, world).goals.find(goal => goal.active);
    expect(subject.x).toBeDefined();
    expect(subject.clue).not.toContain('Bogbloom');
    for (const boat of [false, true]) {
        const finished = setup({finished: ['BURR_STAMP'], boat});
        const house = {...world, server: {npcMemory: {has: () => false}}};
        const [ending] = hints(finished, definitions, house, {x: 28, y: 444}).goals;
        expect(ending.id).toBe(boat ? 'homecoming_sail' : 'homecoming_swim');
        expect(ending.clue).toContain('Stump Square');
    }
});

test('missing washers point back to the mites, and paused books never take over another quest', () => {
    const data = setup({quest: 'BURR_LOCKS', steps: 2});
    const locks = () => hints(data, definitions, world).goals.find(g => g.id === 'BURR_LOCKS');
    expect(locks().clue).toContain('Reed');
    data.items = {};
    expect(locks().clue).toContain('Rust Mites');
    data.quests.IRIS_PAUSED = [{questKey: wildlife.id}];
    const book = hints(data, definitions, world).goals.find(g => g.id === wildlife.id);
    expect(book.active).toBe(false);
    expect(book.clue).toContain('resume');
});

test('a locked archive sends the player to the first prerequisite, never a private door', () => {
    const data = setup({quest: 'BURR_BOOT', steps: 1});
    const goal = hints(data, definitions, world).goals.find(row => row.id === 'BURR_BOOT');
    expect(goal.clue).toContain('Return to Sender');
    expect(goal.x).toBeUndefined();
});

test('different endings and last-witness objectives come from actual saved choices', () => {
    const stage = id => setup(stages.find(row => row.id === id));
    expect(stage('boat').choices).toContain('burr:boat');
    expect(stage('swim').choices).not.toContain('burr:boat');
    const data = stage('east');
    expect(hints(data, definitions, world).goals[0].clue).toContain('Zip');
    data.choices = data.choices.filter(key => key !== 'burr:wheel');
    expect(hints(data, definitions, world).goals[0].clue).toContain('Pike');
});
