global.Types = {};
global.quests = [];
jest.mock('../js/dao', () => ({registerChoice: jest.fn(async () => ({success: true}))}));
jest.mock('../js/formulas', () => ({level: () => 1}));
jest.mock('../js/looperlandsplatformclient', () => ({LooperLandsPlatformClient: class {}}));
jest.mock('../js/message', () => ({}));

const map = require('../maps/world_server_burrwood.json');
const {quest, nest, mice} = require('./burrwood-dormice-quest');
const scene = require('./burrwood-dormice');
const {definitions} = require('../js/worlddefinitions');
require('../js/quests/quests');
const {PlayerEventBroker} = require('../js/quests/playereventbroker');
const dao = require('../js/dao');
definitions.register('burrwood', scene);

const getSceneAt = (x, y) => map.scenes.find(s => x >= s.x && y >= s.y && x < s.x + s.w && y < s.y + s.h);
const [cobnut, figlet, smudge] = mice;
function visit(gameData = {quests: {IN_PROGRESS: [{questKey: quest.id}]}, choices: []}) {
    const session = {entityId: 7, walletId: 'owner', nftId: 'scout', mapId: 'burrwood', gameData};
    const cache = new Map([['S', session]]);
    const world = {id: 'world_burrwood', server: {cache}, map: {getSceneAt}, getPlayerById: () => player};
    world.scenes = definitions.create(world);
    const player = {id: 7, walletId: 'owner', nftId: 'scout', mapId: 'burrwood', sessionId: 'S',
        server: world, hasEnteredGame: true, x: nest.x, y: nest.y + 1};
    player.playerEventBroker = new PlayerEventBroker(player);
    player.playerEventBroker.setPlayer(player);
    let post;
    scene.installHttp({post: (path, handler) => {
        expect(path).toBe('/session/:sessionId/burrwood-dormice');
        post = handler;
    }}, {cache, worlds: () => ({burrwood: world})});
    async function request(id) {
        const res = {
            code: 200, status(code) {this.code = code; return this;},
            sendStatus(code) {this.code = code;}, json(body) {this.body = body;}
        };
        await post({params: {sessionId: 'S'}, body: {id}}, res);
        return res;
    }
    const packet = () => world.scenes.packet(player);
    return {player, request, packet, data: () => cache.get('S').gameData,
        move: ({x, y}) => Object.assign(player, {x, y: y + 1}),
        states: () => packet().rendererExtensions[0].data.mice.map(mouse => mouse.state)};
}

beforeEach(() => jest.clearAllMocks());

test('a curious visitor gets directions to Petal and cannot pick up a dormouse', async () => {
    const run = visit({quests: {}});
    expect((await run.request('inspect')).body.message).toContain('Petal');
    run.move(cobnut);
    expect((await run.request('watch-cobnut')).body.message).toContain('Stump Square');
    expect((await run.request('cobnut')).code).toBe(409);
    expect(run.states()).toEqual(['lost', 'lost', 'lost']);
    expect(dao.registerChoice).not.toHaveBeenCalled();
});

test('rejects a stale session, distant calls and premature nest credit, including queued tile events', async () => {
    const run = visit();
    run.player.walletId = 'stranger';
    expect((await run.request('look')).code).toBe(403);
    run.player.walletId = 'owner';
    for (const id of ['walk', 'nest', 'smudge', undefined]) expect((await run.request(id)).code).toBe(409);
    for (const stage of ['nest', 'cobnut']) await run.player.playerEventBroker.tileAction({action: 'plumDormice', stage});
    expect(dao.registerChoice).not.toHaveBeenCalled();
});

test('failed saves can retry and each mouse follows just once, including after a reconnect', async () => {
    const run = visit();
    run.move(smudge);
    dao.registerChoice.mockResolvedValueOnce({status: false});
    expect((await run.request('smudge')).code).toBe(503);
    expect(run.states()).toEqual(['lost', 'lost', 'lost']);
    const first = run.request('smudge');
    expect((await run.request('smudge')).code).toBe(409);
    expect((await first).body.message).toContain('1 of 3');
    expect((await run.request('smudge')).code).toBe(409);
    const resumed = visit(structuredClone(run.data()));
    expect(resumed.states()).toEqual(['lost', 'lost', 'following']);
    for (const mouse of [cobnut, figlet]) {
        resumed.move(mouse);
        expect((await resumed.request(mouse.id)).code).toBe(200);
    }
    expect(resumed.states()).toEqual(['following', 'following', 'following']);
    expect((await resumed.request('nest')).code).toBe(409);
    resumed.move(nest);
    expect((await resumed.request('nest')).body.message).toContain('Petal');
    expect(resumed.states()).toEqual(['home', 'home', 'home']);
    expect((await resumed.request('walk')).code).toBe(409);
    expect((await resumed.request('home')).body.message).toContain('Petal');
    expect(dao.registerChoice).toHaveBeenCalledTimes(5);
});

test.each(['COMPLETED', 'FINISHED'])('a %s quest unlocks private forest walks without rewriting progress', async status => {
    const run = visit({quests: {[status]: [{id: quest.id}]}});
    const home = ['home', 'home', 'home'];
    expect(run.states()).toEqual(home);
    expect((await run.request('walk')).code).toBe(200);
    expect((await run.request('walk')).code).toBe(409);
    expect(run.states()).toEqual(['following', 'following', 'following']);
    expect((await run.request('rest')).code).toBe(200);
    expect(run.states()).toEqual(home);
    await run.request('walk');
    run.move({x: 72, y: 141});
    expect(run.packet().dormice).toBeUndefined();
    expect(run.packet().rendererExtensions).toEqual([]);
    run.move(nest);
    expect(run.states()).toEqual(home);
    expect(dao.registerChoice).not.toHaveBeenCalled();
});
