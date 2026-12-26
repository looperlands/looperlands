const fs = require('fs');
const vm = require('vm');
const _ = require('underscore');
jest.mock('./dao', () => ({}));
const source = fs.readFileSync(require.resolve('./ws'), 'utf8');
const start = source.indexOf('        app.get("/session/:sessionId/quests"');
const end = source.indexOf('        app.get("/session/:sessionId/owns/', start);

function request(session = true, unavailable = false, objectiveQuest = false, preview) {
    let handler;
    const definitions = [
        {id: 'finished', npc: 1},
        {id: 'active', npc: 1, eventType: 'KILL_MOB', target: 'rat', amount: 3},
        {id: 'foreign', npc: 2},
        {id: 'locked', npc: 1}
    ];
    if (unavailable) for (const quest of definitions) quest.availability = {startsAt: '2000-10-15T00:00:00Z', endsAt: '2000-11-09T00:00:00Z'};
    const data = {gameData: {quests: {
        COMPLETED: [{questKey: 'finished'}],
        IN_PROGRESS: [{questKey: 'active'}, {questKey: 'foreign'}]
    }, items: {}, mobKills: {rat: 2}}};
    if (objectiveQuest) {
        Object.assign(definitions[1], {inProgressText: 'Tell the witch which suspect is the ghost.', endText: 'The ghost is at rest.',
            objectives: [{id: 'evidence', eventType: 'NPC_TALKED', target: 1}], requiredChoices: ['identified'],
            returnToNpc: 1, returnHint: 'Report to the witch at the mill.'});
        data.gameData.choices = ['quest-progress:active:evidence:1'];
        if (objectiveQuest === 'ready') data.gameData.choices.push('identified');
    }
    if (preview) Object.assign(definitions[1], {name: 'Holiday quest', availabilityEvent: 'christmas',
        availability: {annual: {start: '12-18', end: '12-29'}}});
    vm.runInNewContext(source.slice(start, end), {
        app: {get: (url, callback) => {handler = callback;}}, _,
        cache: {get: () => session ? data : undefined},
        activePlayer: () => preview && {holidayPreview: preview},
        quests: {questsByID: Object.fromEntries(definitions.map(quest => [quest.id, quest]))},
        self: {worldsMap: {main: {npcs: {giver: {kind: 1}}}, farm: {npcs: {giver: {kind: 2}}}}},
        require: path => path === './worlddefinitions' ? {definitions: {maps: new Map()}} : require(path)
    });
    const res = {status: jest.fn().mockReturnThis(), json: jest.fn()};
    return {res, data: data.gameData, run: query => handler({params: {sessionId: 'test'}, query}, res)};
}

test('only the private album request includes a paused Iris book, preserving progress without a hand-in prompt', async () => {
    const route = request(true, false, 'ready');
    route.data.quests.IRIS_PAUSED = [route.data.quests.IN_PROGRESS.shift()];
    await route.run();
    expect(route.res.json.mock.calls[0][0].some(q => q.id === 'active')).toBe(false);
    await route.run({includePaused: '1'});
    const entry = route.res.json.mock.calls[1][0].find(q => q.id === 'active');
    expect(entry).toMatchObject({status: 'IRIS_PAUSED', progressCount: 1});
    expect(entry.readyToReport).toBeUndefined();
});

test('quest response identifies maps for completed and active quests without exposing locked quests', async () => {
    const route = request();
    await route.run();
    expect(route.res.status).toHaveBeenCalledWith(200);
    const entries = route.res.json.mock.calls[0][0];
    expect(entries.map(entry => entry.id)).toEqual(['finished', 'active', 'foreign']);
    expect(entries[0]).toMatchObject({status: 'COMPLETED', mapIds: ['main']});
    expect(entries[1]).toMatchObject({status: 'IN_PROGRESS', progressCount: 2, amount: 3, mapIds: ['main']});
    expect(entries[2].mapIds).toEqual(['farm']);
});

test('legacy completion records restore earned effects without duplicating an active quest', async () => {
    const route = request();
    route.data.quests.FINISHED = [{id: 'active'}];
    route.data.quests.COMPLETED.push({id: 'foreign'});
    await route.run();
    expect(route.res.json.mock.calls[0][0].map(entry => [entry.id, entry.status])).toEqual([
        ['finished', 'COMPLETED'], ['active', 'COMPLETED'], ['foreign', 'COMPLETED']
    ]);
});

test('quest response still rejects missing sessions', async () => {
    const route = request(false);
    await route.run();
    expect(route.res.status).toHaveBeenCalledWith(404);
});

test('expired quests stay in completed history but do not remain active Journal objectives', async () => {
    const route = request(true, true);
    await route.run();
    expect(route.res.json.mock.calls[0][0].map(entry => [entry.id, entry.status])).toEqual([['finished', 'COMPLETED']]);
});

test('finished objectives keep the reporting instruction until the quest itself completes', async () => {
    const route = request(true, false, true);
    await route.run();
    const quest = route.res.json.mock.calls[0][0].find(entry => entry.id === 'active');
    expect(quest).toMatchObject({status: 'IN_PROGRESS', progressCount: 1, amount: 1, desc: 'Tell the witch which suspect is the ghost.'});
});


test('only show return directions after all objectives and the final choice are satisfied', async () => {
    const route = request(true, false, 'ready');
    await route.run();
    const quest = route.res.json.mock.calls[0][0].find(entry => entry.id === 'active');
    expect(quest).toMatchObject({status: 'IN_PROGRESS', readyToReport: true, desc: 'Report to the witch at the mill.'});
});

test('the preview journal uses its own date and temporary quest counts', async () => {
    const route = request(true, false, false, {pack: 'christmas', date: Date.UTC(2026, 11, 24),
        session: {gameData: {quests: {IN_PROGRESS: [{questKey: 'active'}]}, mobKills: {rat: 1}}}});
    await route.run();
    const entry = route.res.json.mock.calls[0][0].find(quest => quest.id === 'active');
    expect(entry).toMatchObject({name: 'Holiday quest (Preview)', status: 'IN_PROGRESS', progressCount: 1, amount: 3});
});
