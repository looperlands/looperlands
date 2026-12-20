global.Types = {};
const Types = require('../../shared/js/gametypes');
const NodeCache = require('node-cache');
const {FieldGuide} = require('../js/fieldguide');
const {WorldDefinitions} = require('../js/worlddefinitions');
const {placements} = require('../../tools/tiles/burrwood.json');
const {dialogues} = require('../../tools/worlds/burrwood.json');
const map = require('../maps/world_server_burrwood.json');
const {stories, residentStories} = require('./burrwood-mysteries');
const {passages} = require('./burrwood-passages');
const secrets = require('./burrwood-secrets');
const House = require('./burrwood-house');
const tile = action => placements.find(p => p.action === action);

test.each([['swim', []], ['sail', ['burr:boat']]])('the %s drawing and repairs follow the visiting player without recording facts', async (drawing, choices) => {
    const {cache, move, inspect, store} = fixture({choices});
    move(tile('lookRiverBottle'));
    expect(await inspect('lookRiverBottle')).toEqual({});
    const session = cache.get('one');
    session.gameData.quests = {FINISHED: [{questKey: 'BURR_RUN'}], COMPLETED: [{questKey: 'BURR_LOCKS'}]};
    cache.set('one', session);
    expect(await inspect('lookRiverBottle')).toMatchObject({drawing});
    expect(await inspect('lookRescueKit')).toBeUndefined();
    move(tile('lookRescueKit'));
    expect((await inspect('lookRescueKit')).text).toContain('Rudder');
    move(tile('knockPipe'));
    expect((await inspect('knockPipe')).text).toContain('rattle is gone');
    expect(store.add).not.toHaveBeenCalled();
    expect(cache.get('one')).toEqual(session);
});

function fixture({f2p = false, saved = [], choices} = {}) {
    const cache = new NodeCache({checkperiod: 0});
    const player = {id: 1, nftId: 'oak', walletId: 'wallet', sessionId: 'one', mapId: 'burrwood', hasEnteredGame: true,
        isBot: () => false, setPosition(x, y) {Object.assign(this, {x, y});}};
    cache.set('one', {...player, entityId: player.id, gameData: {fieldGuide: [...saved], choices}, fieldGuideLoaded: true, f2p});
    const world = player.server = {
        id: 'world_burrwood', npcs: {}, server: {cache}, getPlayerById: id => id === 1 ? player : null,
        map: {...map, getSceneAt: (x, y) => map.scenes.find(s => x >= s.x && y >= s.y && x < s.x + s.w && y < s.y + s.h),
            getCheckpoint: id => map.checkpoints.find(cp => cp.id === id)}
    };
    const store = {facts: () => [], add: jest.fn(async (_, facts) => saved.push(...facts))};
    const guide = world.server.fieldGuide = new FieldGuide(cache, () => ({burrwood: world}), {}, {
        store, catalog: {maps: {burrwood: {edition: '1', entries: []}}}
    });
    const definitions = new WorldDefinitions();
    definitions.register('burrwood', secrets);
    definitions.register('burrwood', {id: 'collection-doors', createScene: w => new House(w)});
    world.scenes = definitions.create(world);
    const scene = world.scenes.get('mysteries'), house = world.scenes.get('collection-doors');
    const move = ({x, y}) => player.setPosition(x, y);
    const inspect = (action, choice) => scene.inspect(player, {...tile(action), choice});
    const read = async () => {
        let response;
        await guide.list({params: {sessionId: 'one'}}, {json: body => {response = body;}});
        return response;
    };
    function meet(name, group) {
        const kind = Types.getKindFromString(name);
        const npc = world.npcs[kind] ||= {id: kind, kind, x: 87, y: 120};
        move(npc);
        const node = dialogues.find(d => d.npc === kind)?.nodes[group];
        const talk = () => scene.dialogue(player, npc, node ? {...node, replyGroup: group} : {text: 'Quest in progress'});
        return {npc, talk};
    }
    return {scene, player, cache, guide, store, house, move, inspect, read, meet};
}

test('all 23 unsolved mysteries expose only a title and a starting hint', async () => {
    const {read} = fixture();
    const response = await read();
    expect(new Set(stories.map(s => s.id)).size).toBe(16);
    const all = [...stories, ...residentStories];
    expect(new Set(all.map(s => s.title)).size).toBe(23);
    expect(response.mysteries).toStrictEqual(all.map(({title, hint}) => ({title, hint})));
    for (const {hint, answer, steps = []} of all) {
        expect(hint).toMatch(/\S/);
        expect(hint).not.toContain(answer);
        for (const step of steps) expect(hint).not.toContain(step.text);
    }
    expect(response.totals).toEqual({total: 0, discovered: 0, completed: 0});
});

test('an existing save reveals only answered stories without writing new completion flags', async () => {
    const choices = ['burr:tale:purl', 'burr:tale:vellum', 'burr:tale:ink', 'burr:tale:ink', 'burr:boat'];
    const {read, cache, store} = fixture({choices, saved: ['field-guide:map:burrwood']});
    const {mysteries} = await read();
    const {title, hint} = residentStories.find(story => story.choice === 'burr:tale:minute');
    expect(mysteries).toContainEqual({title, hint});
    expect(mysteries.filter(row => row.answer)).toEqual([{title: 'In Bloom', answer: expect.stringContaining('blackberry ink')}]);

    // The conversation records the resolution in the current session.
    const session = cache.get('one');
    session.gameData.choices.push('burr:tale:minute');
    cache.set('one', session);
    expect((await read()).mysteries.filter(row => row.answer)).toEqual([
        {title: 'Just in Time', answer: expect.stringContaining('Fenn')},
        {title: 'In Bloom', answer: expect.stringContaining('blackberry ink')}
    ]);
    expect(store.add).not.toHaveBeenCalled();
    expect((await fixture().read()).mysteries.some(row => row.answer)).toBe(false);
});

test('Sloe’s seven marks each reveal their own answer alongside saved room discoveries', async () => {
    const marks = dialogues.find(d => d.id === 'burrwood_sloe').nodes.marks;
    const choices = marks.options.find(o => o.goto === 'chair').conditions.map(c => c.choice);
    expect(choices).toHaveLength(7);
    for (const choice of choices) {
        const {read} = fixture({choices: [choice]});
        const answered = (await read()).mysteries.filter(row => row.answer);
        expect(answered).toHaveLength(1);
        const {title, answer} = residentStories.find(story => story.choice === choice);
        expect(answered[0]).toEqual({title, answer});
    }
    const {read} = fixture({choices, saved: ['field-guide:entry:burrwood-mystery-after-lights-out:completed']});
    const response = await read();
    expect(response.mysteries.filter(row => row.answer)).toHaveLength(8);
    expect(response.totals).toEqual({total: 0, discovered: 0, completed: 0});
});

test.each(stories)('$title progresses in order and survives changing sessions between clues', async story => {
    const saved = [];
    for (const [index, step] of story.steps.entries()) {
        const {player, scene, inspect, meet, move, read} = fixture({saved});
        const entry = async () => (await read()).mysteries.find(m => m.title === story.title);
        expect(await entry()).toEqual({title: story.title, hint: story.hint});
        let reply;
        if (step.npc) {
            const {npc, talk} = meet(step.npc, index === 0 ? 'story' : 'hello');
            const option = talk().options.find(o => o.text === step.option);
            reply = await scene.reply(player, npc, option.goto);
        } else {
            const action = step.room ? passages.find(p => p.id === step.room).entrance : step.action;
            move(tile(action));
            reply = await inspect(action);
            if (step.choice) {
                expect(reply).toEqual({choice: step.choice, token: expect.any(String)});
                expect(await entry()).toEqual({title: story.title, hint: story.hint});
                reply = await inspect(action, reply.token);
            }
        }
        expect(reply.text).toBe(step.text);
        if (index < story.steps.length - 1) expect(reply.solved).toBeUndefined();
        else expect(reply.solved).toBe(story.title);
    }
    const result = await fixture({saved}).read();
    expect(result.mysteries.filter(m => m.answer)).toEqual([{title: story.title, answer: story.answer}]);
    expect(saved.every(fact => /^field-guide:(?:map:burrwood|entry:[a-zA-Z0-9_-]{1,80}:(?:discovered|completed))$/.test(fact))).toBe(true);
});

test('a follow-up needs a clue, the actual nearby speaker and a fresh offer', async () => {
    const {move, meet, inspect, scene, player, read} = fixture();
    const {npc, talk} = meet('burrwood_mallow', 'hello');
    expect(talk().options).toBeUndefined();
    move(tile('lookPostCart'));
    await inspect('lookPostCart');
    move(npc);
    const handout = {text: 'Start', quest: {name: 'Return to Sender'}};
    expect(scene.dialogue(player, npc, handout)).toBe(handout);
    const {goto} = talk().options[0];
    expect(await scene.reply(player, {...npc}, goto)).toBeUndefined();
    talk();
    move(tile('lookFerryLog'));
    expect(await scene.reply(player, npc, goto)).toBeUndefined();
    move(npc);
    expect(await scene.reply(player, npc, goto)).toBeUndefined();
    expect((await read()).mysteries.some(m => m.answer)).toBe(false);
    talk();
    expect((await scene.reply(player, npc, goto)).solved).toBe('An Unusual Address');
});

test('local stories keep the original options and expose an unread branch without spoiling the next question', async () => {
    const {meet, player, scene, move, inspect} = fixture();
    move(tile('lookSoup'));
    expect(await inspect('lookSoup')).toEqual({});
    const hello = meet('burrwood_clove', 'hello').talk();
    const story = hello.options.find(o => o.goto === 'story');
    expect(story.requiredReplies).toEqual([expect.any(Number)]);
    expect(JSON.stringify(hello)).not.toContain('Ever tried three sneezes?');
    const {npc, talk} = meet('burrwood_clove', 'story');
    const original = dialogues.find(d => d.npc === npc.kind).nodes.story.options;
    const options = talk().options;
    expect(options.slice(0, -1)).toEqual(original);
    const question = options.at(-1);
    const clue = await scene.reply(player, npc, question.goto);
    expect(clue.text).toContain('Dry Sock Inn');
    expect(talk().options).toContainEqual(question);
    expect((await scene.reply(player, npc, question.goto))).toEqual(clue);
    move(tile('lookSoup'));
    expect((await inspect('lookSoup')).solved).toBe('On the Count of Three');
    expect((await inspect('lookSoup')).solved).toBeUndefined();
    expect(meet('burrwood_clove', 'story').talk().options).toEqual(original);
});

test.each(passages)('$id only admits the inspecting actor once and has a free, exact return', async route => {
    const {player, move, house, inspect, store} = fixture();
    const {x, y} = route.arrival;
    const start = tile(route.entrance);
    move(start);
    expect(house.canWalk(player, x, y)).toBe(false);
    expect(house.canTeleport(player, x, y)).toBe(false);
    expect(await inspect(route.entrance, 'enter')).toBeUndefined();
    const {token} = await inspect(route.entrance);
    const opened = await inspect(route.entrance, token);
    expect(opened.passageDiscovered).toBe(true);
    expect(opened.solved).toBeUndefined();
    expect((await inspect(route.entrance)).passageDiscovered).toBeUndefined();
    expect(await inspect(route.entrance, 'enter')).toEqual({destination: {x, y}});
    expect(house.canTeleport({...player}, x, y)).toBe(false);
    expect(house.canTeleport(player, x, y)).toBe(true);
    expect(house.canTeleport(player, x, y)).toBe(false);
    move(route.arrival);
    expect(house.canWalk(player, start.x, start.y)).toBe(false);
    expect(house.canTeleport(player, start.x + 1, start.y)).toBe(false);
    move(tile(route.exit));
    store.add.mockRejectedValue(new Error('offline'));
    expect(await inspect(route.exit)).toEqual({leaving: true, destination: {x: start.x, y: start.y}});
    expect(house.canTeleport(player, start.x, start.y)).toBe(true);
});

test('the shelf opens per player and a returning non-member cannot spawn behind it', async () => {
    const {player, cache, move, scene, inspect, house} = fixture();
    move(tile('lookBookcase'));
    const open = () => scene.packet(player).rendererExtensions[0].data.open;
    expect(open()).toBe(false);
    const {token} = await inspect('lookBookcase');
    expect(open()).toBe(false);
    await inspect('lookBookcase', token);
    expect(open()).toBe(true);
    expect(scene.packet({...player, sessionId: 'other'}).rendererExtensions[0].data.open).toBe(false);
    move(passages.find(p => p.private).arrival);
    await house.checkSpawn(player, cache.get('one'), {holdsLooper: async () => false});
    expect(player).toMatchObject({x: 74, y: 116});
});

test('no remote solves, false success on write failure or duplicate notices on retry', async () => {
    const {move, inspect, read, player, store, scene} = fixture();
    move(tile('lookSignpost'));
    expect(await inspect('lookBerryBarrel')).toBeUndefined();
    expect(await scene.inspect(player, {x: '88', y: 121})).toBeUndefined();
    move(tile('lookBerryBarrel'));
    const {token} = await inspect('lookBerryBarrel');
    expect(await inspect('lookBerryBarrel', 'bogus')).toBeUndefined();
    store.add.mockRejectedValueOnce(new Error('offline'));
    await expect(inspect('lookBerryBarrel', token)).rejects.toThrow('offline');
    expect((await read()).mysteries.some(m => m.answer)).toBe(false);
    const replies = await Promise.all([inspect('lookBerryBarrel', token), inspect('lookBerryBarrel', token)]);
    expect(replies.filter(r => r.solved)).toHaveLength(1);
});

test('walking away during a successful write still returns the one-time solve to that player', async () => {
    const {move, inspect, store} = fixture();
    move(tile('lookBerryBarrel'));
    const {token} = await inspect('lookBerryBarrel');
    store.add.mockImplementationOnce(async () => move(tile('lookSignpost')));
    expect((await inspect('lookBerryBarrel', token)).solved).toBe('An Hour of Peace');
    expect(await inspect('lookBerryBarrel')).toBeUndefined();
    move(tile('lookBerryBarrel'));
    expect((await inspect('lookBerryBarrel')).solved).toBeUndefined();
});

test('temporary discoveries never enter the persistent outbox', async () => {
    const {move, inspect, read, store} = fixture({f2p: true});
    move(tile('lookBerryBarrel'));
    await inspect('lookBerryBarrel', (await inspect('lookBerryBarrel')).token);
    expect((await read()).mysteries.filter(m => m.answer)).toHaveLength(1);
    expect(store.add).not.toHaveBeenCalled();
});
