const {randomUUID} = require('crypto');
const {mkdtempSync, rmSync} = require('fs');
const {tmpdir} = require('os');
const {join} = require('path');
global.Types = {};
const {installMinigameHighscores} = require('./minigamehighscores');
const {LocalPlatformClient} = require('./localplatformclient');
const {LooperLandsPlatformClient} = require('./looperlandsplatformclient');
const {games, version, ticksPerSecond} = require('../../shared/js/midway');
const midwayStations = require('../maps/world_server_duckville.json').triggers.filter(area => Object.hasOwn(games, area.minigame));

function fixture(mapId = 'main') {
    const routes = {};
    const app = Object.fromEntries(['get', 'post', 'put'].map(method => [method, (_, handler) => {routes[method] = handler;}]));
    const session = {entityId: 1, nftId: 'Looper A', walletId: 'wallet', mapId};
    const player = {sessionId: 'one', walletId: 'wallet', x: 10, y: 10, hasEnteredGame: true, isBot: () => false};
    const platform = {recordMinigameScore: jest.fn(), getMinigameScores: jest.fn().mockResolvedValue({entries: [], personalBest: null})};
    const triggers = Object.fromEntries(['dragonforge', 'lunaria-orbit', 'nexus-undertow'].map(name =>
        [name, {minigame: 'pinball.' + name, x: 10, y: 10, w: 1, h: 1}]));
    triggers.ufochase = {minigame:'ufochase', x:20, y:20, w:1, h:1};
    for (const area of midwayStations) triggers[area.id] = area;
    const world = {getPlayerById: () => player, map: {triggers}};
    const sendCard = jest.fn();
    installMinigameHighscores(app, {get: () => session}, () => ({[mapId]:world}), platform, sendCard);
    const call = async (method, boardId, params = {}, body = {}) => {
        const res = {statusCode: 200, status(code) {this.statusCode = code; return this;}, set: jest.fn(), json(data) {this.data = data;}};
        await routes[method]({params: {sessionId: 'one', boardId, ...params}, body}, res);
        return res;
    };
    return {player, platform, call, sendCard};
}

test('the public catalog describes every ranked game without a session', () => {
    const routes = new Map();
    const app = {get: (path, handler) => routes.set(path, handler), post: jest.fn(), put: jest.fn()};
    installMinigameHighscores(app);
    const json = jest.fn();
    routes.get('/minigame-boards')({}, {json});
    const [catalog] = json.mock.calls[0];
    const {boards} = require('./minigameboards');
    expect(catalog.map(board => board.id)).toEqual([...boards.keys()]);
    expect(catalog).toEqual(expect.arrayContaining([
        expect.objectContaining({id: 'skeeball.nexus', name: 'Skee-Ball', source: 'replay'}),
        expect.objectContaining({id: 'crossing.nexus', name: 'Rush Crossing', source: 'replay'}),
        expect.objectContaining({id: 'duckshot.nexus', name: 'Duck Snap', source: 'replay'}),
        expect.objectContaining({id: 'pinball.dragonforge', name: 'Dragonforge', direction: 'desc', unit: 'points'}),
        expect.objectContaining({id: 'pinball.lunaria-orbit', name: 'Lunaria Orbit', direction: 'desc', unit: 'points'}),
        expect.objectContaining({id: 'pinball.nexus-undertow', name: 'Nexus Undertow', direction: 'desc', unit: 'points'}),
        expect.objectContaining({id: 'penguinglide.fewest-moves', direction: 'asc', source: 'client'}),
        expect.objectContaining({id: 'luckyfunkz.best-multiplier', scale: 1000, unit: '×', source: 'server'})
    ]));
});

test('browser tickets are bound to player, session and board, with score authority on the game server', async () => {
    const {call, player, platform} = fixture();
    const board = 'spaceowls.classic';
    expect((await call('post', 'jackace.win-streak')).statusCode).toBe(403);
    expect((await call('post', 'luckyfunkz.best-multiplier')).statusCode).toBe(403);
    expect((await call('get', 'unknown')).statusCode).toBe(404);
    const {data: {runId}} = await call('post', board);
    expect((await call('put', 'penguinglide.fewest-moves', {runId}, {value: 149})).statusCode).toBe(404);
    expect((await call('put', board, {runId}, {value: -1})).statusCode).toBe(400);
    player.sessionId = 'two';
    expect((await call('put', board, {runId}, {value: 10})).statusCode).toBe(401);
    expect((await call('put', board, {sessionId: 'two', runId}, {value: 10})).statusCode).toBe(404);
    expect(platform.recordMinigameScore).not.toHaveBeenCalled();
    player.sessionId = 'one';
    platform.recordMinigameScore.mockRejectedValueOnce(new Error('offline'));
    expect((await call('put', board, {runId}, {value: 10, nftId: 'spoofed', difficulty: 'expert'})).statusCode).toBe(503);
    expect((await call('put', board, {runId}, {value: 20})).statusCode).toBe(409);
    expect((await call('put', board, {runId}, {value: 10})).statusCode).toBe(200);
    expect(platform.recordMinigameScore).toHaveBeenLastCalledWith(board, runId, 'Looper A', 10);
    expect((await call('get', board)).data).toMatchObject({board: {source: 'client'}, entries: [], personalBest: null});
});

test('raw browser scores receive only persisted PB classification and never forward a reward wallet', async () => {
    const {call, platform} = fixture();
    const board = 'spaceowls.classic';
    const {data: {runId}} = await call('post', board);
    platform.recordMinigameScore.mockResolvedValue({accepted: true, personalBest: true, worldRecord: true, pointsAwarded: 5});
    const result = await call('put', board, {runId}, {value: 100, pointsAwarded: 5, playerWallet: 'arbitrary'});
    expect(platform.recordMinigameScore).toHaveBeenCalledWith(board, runId, 'Looper A', 100);
    expect(result.data).toEqual({recorded: true, boardId: board, runId, value: 100, personalBest: true});
});

test('record event never grants Darts points or infers acceptance from a number', () => {
    const {sendRecordReceipt} = require('./minigamerecordreceipt');
    const Types = require('../../shared/js/gametypes');
    const player = {send: jest.fn()};
    const runId = randomUUID();
    sendRecordReceipt(player, 'bowling.tenpin-solo-v1', runId, 120, {pointsAwarded: 5});
    expect(player.send).not.toHaveBeenCalled();
    sendRecordReceipt(player, 'darts.nexus-nine', runId, 501, {accepted: true, personalBest: true, worldRecord: true, pointsAwarded: 5});
    expect(player.send).toHaveBeenCalledWith([Types.Messages.MINIGAME_RECORD, {boardId: 'darts.nexus-nine', runId, value: 501,
        personalBest: true, worldRecord: null, firstRecord: null, pointsAwarded: null}]);
});

test('local playtest saves the best per Looper across restarts, including tied and off-page personal ranks', async () => {
    const dataDir = mkdtempSync(join(tmpdir(), 'll-scores-'));
    try {
        const local = new LocalPlatformClient({dataDir});
        const board = 'penguinglide.fewest-moves';
        const firstRun = randomUUID();
        await local.recordMinigameScore(board, firstRun, 'me', 200);
        await local.recordMinigameScore(board, firstRun, 'me', 200);
        await expect(local.recordMinigameScore(board, firstRun, 'me', 150)).rejects.toThrow();
        await local.recordMinigameScore(board, randomUUID(), 'me', 201);
        for (let i = 0; i < 10; i++) await local.recordMinigameScore(board, randomUUID(), 'other-' + i, 149);
        const {entries, personalBest} = await new LocalPlatformClient({dataDir}).getMinigameScores(board, 'me');
        expect(entries).toHaveLength(10);
        expect(entries.every(row => row.rank === 1 && row.value === 149)).toBe(true);
        expect(personalBest).toMatchObject({rank: 11, value: 200, isMe: true});
    } finally { rmSync(dataDir, {recursive: true, force: true}); }
});

test('platform client retries the identical result after ambiguous delivery and stops on a conflict', async () => {
    const platform = Object.create(LooperLandsPlatformClient.prototype);
    const put = jest.fn().mockRejectedValueOnce(new Error('timeout')).mockResolvedValueOnce({data: {accepted: true}});
    platform.client = {put};
    const run = randomUUID();
    await expect(platform.recordMinigameScore('pinball.dragonforge', run, 'abc', 3, 'signed-in-wallet')).resolves.toEqual({accepted: true});
    expect(put.mock.calls[0]).toEqual(put.mock.calls[1]);
    expect(put.mock.calls[0][1]).toEqual({nftId: 'abc', direction: 'desc', value: 3, playerWallet: 'signed-in-wallet'});
    put.mockRejectedValueOnce({response: {status: 409}});
    await expect(platform.recordMinigameScore('pinball.dragonforge', run, 'abc', 4)).rejects.toMatchObject({response: {status: 409}});
    expect(put).toHaveBeenCalledTimes(3);
});

test.each([['solo', 15], ['cpu', 8], ['duel', 8]])('pool %s records a positive streak within its rack limit', async (mode, max) => {
    const {call, platform} = fixture();
    const board = 'pocketpool.' + mode;
    const {data: {runId}} = await call('post', board);
    for (const value of [0, max + 1]) {
        expect((await call('put', board, {runId}, {value})).statusCode).toBe(400);
    }
    const other = mode === 'solo' ? 'pocketpool.cpu' : 'pocketpool.solo';
    expect((await call('put', other, {runId}, {value: 1})).statusCode).toBe(404);
    expect((await call('put', board, {runId}, {value: max})).statusCode).toBe(200);
    expect(platform.recordMinigameScore).toHaveBeenCalledWith(board, runId, 'Looper A', max);
});

const {PinballEngine, applyInput, REPLAY_VERSION} = require('../../client/js/pinball-engine');
const {PINBALL_TABLES} = require('../../client/js/pinball-tables');
const {validProof, replayScore} = require('./pinballreplay');

function playedRun(boardId) {
    const engine = new PinballEngine(PINBALL_TABLES[boardId]);
    const inputs = [];
    function send(action) {
        inputs.push([engine.simulationTicks, action]);
        applyInput(engine, action);
    }
    for (let ball = 0; ball < 3; ball++) {
        send('P+');
        for (let tick = 0; tick < 72; tick++) engine.tick();
        send('P-');
        while (engine.phase === 'playing' && engine.simulationTicks < 30000) engine.tick();
        if (engine.simulationTicks >= 30000) throw new Error('Test ball never drained.');
    }
    return {value: engine.score, replay: {version: REPLAY_VERSION, ticks: engine.simulationTicks, inputs}};
}

test.each(Object.keys(PINBALL_TABLES))('%s ranks only server-computed completed scores', async boardId => {
    const {call, player, platform, sendCard} = fixture();
    const clock = jest.spyOn(Date, 'now').mockReturnValue(100000);
    try {
        player.x = 50;
        expect((await call('post', boardId)).statusCode).toBe(403);
        player.x = 10;
        const {statusCode, data: {runId}} = await call('post', boardId);
        expect(statusCode).toBe(201);
        const {value, replay} = playedRun(boardId);
        expect(value).toBeGreaterThan(0);
        expect(await replayScore(boardId, replay)).toBe(value);
        expect((await call('put', boardId, {runId}, {replay})).statusCode).toBe(400);
        clock.mockReturnValue(300000);
        expect((await call('put', boardId, {runId}, {value})).statusCode).toBe(400);
        expect((await call('put', boardId, {runId}, {value, replay})).statusCode).toBe(400);
        const other = Object.keys(PINBALL_TABLES).find(id => id !== boardId);
        expect((await call('put', other, {runId}, {replay})).statusCode).toBe(404);
        expect(platform.recordMinigameScore).not.toHaveBeenCalled();
        for (const invalidReceipt of [undefined, {accepted: true}, {pointsAwarded: '5'}]) {
            platform.recordMinigameScore.mockResolvedValueOnce(invalidReceipt);
            expect((await call('put', boardId, {runId}, {replay})).data).toMatchObject({recorded: true, pointsAwarded: null});
        }
        platform.recordMinigameScore.mockResolvedValueOnce({accepted: true, pointsAwarded: 0});
        expect((await call('put', boardId, {runId}, {replay})).data).toMatchObject({recorded: true, pointsAwarded: 0});
        expect(sendCard).not.toHaveBeenCalled();
        platform.recordMinigameScore.mockResolvedValue({accepted: true, pointsAwarded: 5});
        const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
        sendCard.mockRejectedValueOnce(Object.assign(new Error('Discord unavailable'), {code: 'ECONNRESET'}));
        const repeated = await Promise.all([
            call('put', boardId, {runId}, {replay}), call('put', boardId, {runId}, {replay}),
        ]);
        expect(repeated.map(res => res.data)).toMatchObject(Array(2).fill({recorded: true, boardId, runId, value, pointsAwarded: 5}));
        expect(sendCard).toHaveBeenCalledTimes(1);
        expect(warn).toHaveBeenCalledWith('Pinball Discord card delivery failed', {boardId, runId, error: 'ECONNRESET'});
        expect(sendCard).toHaveBeenCalledWith({
            type: 'record', key: `pinball-record:${boardId}:${runId}`, player,
            boardName: PINBALL_TABLES[boardId].name, score: value, pointsAwarded: 5
        });
        expect(platform.recordMinigameScore).toHaveBeenNthCalledWith(1, boardId, runId, 'Looper A', value, 'wallet');
        expect(platform.recordMinigameScore).toHaveBeenNthCalledWith(2, boardId, runId, 'Looper A', value, 'wallet');
        expect((await call('put', boardId, {runId}, {replay: {...replay, ticks: replay.ticks + 1}})).statusCode).toBe(409);
        expect((await call('get', boardId)).data.board).toMatchObject({source: 'replay', direction: 'desc'});
    } finally { jest.restoreAllMocks(); }
});

test('rejects invalid input streams, unfinished games, and ticks after game over', async () => {
    const board = 'pinball.dragonforge';
    const {replay} = playedRun(board);
    expect(validProof(replay, 600000)).toBe(true);
    for (const invalid of [
        {...replay, version: 2},
        {...replay, ticks: 432001},
        {...replay, inputs: [[-1, 'P+']]},
        {...replay, inputs: [[0, 'score']]},
        {...replay, inputs: [[0, 'P+', 5000]]},
        {...replay, inputs: [[replay.ticks, 'P-']]},
        {...replay, inputs: [[1, 'P+'], [0, 'P-']]},
        {...replay, inputs: Array.from({length: 6001}, () => [0, 'P+'])}
    ]) expect(validProof(invalid, 600000)).toBe(false);
    expect(await replayScore(board, {...replay, ticks: replay.ticks - 1})).toBeNull();
    expect(await replayScore(board, {...replay, ticks: replay.ticks + 1})).toBeNull();
});

test('a browser-scored board is never sent with a wallet eligible for record rewards', async () => {
    const platform = Object.create(LooperLandsPlatformClient.prototype);
    const put = jest.fn().mockResolvedValue({data: {accepted: true}});
    platform.client = {put};
    await platform.recordMinigameScore('spaceowls.classic', randomUUID(), 'abc', 250, 'signed-in-wallet');
    expect(put.mock.calls[0][1]).toEqual({nftId: 'abc', direction: 'desc', value: 250});
});

test('optional piano difficulty is copied exactly once into the signed score payload and survives transport retries', async () => {
    const platform = Object.create(LooperLandsPlatformClient.prototype);
    const put = jest.fn().mockRejectedValueOnce(new Error('timeout')).mockResolvedValue({data: {accepted:true}});
    platform.client = {put};
    const run = randomUUID(), id = 'piano.song-22-v1';
    await expect(platform.recordMinigameScore(id, run, 'abc', 100, 'authenticated-wallet', {difficulty:'expert'})).resolves.toEqual({accepted:true});
    expect(put.mock.calls[0]).toEqual(put.mock.calls[1]);
    expect(put.mock.calls[0][1]).toEqual({nftId:'abc', value:100, direction:'desc', difficulty:'expert', playerWallet:'authenticated-wallet'});
    await platform.recordMinigameScore(id, randomUUID(), 'abc', 100);
    expect(put.mock.calls[2][1]).toEqual({nftId:'abc', value:100, direction:'desc'});
    for (const [board, difficulty] of [[id,'Expert'],[id,null],['piano.song-022-v1','expert'],['pinball.dragonforge','expert'],['turtlesurfer.precision','beginner']]) {
        await expect(platform.recordMinigameScore(board, randomUUID(), 'abc', 100, undefined, {difficulty})).rejects.toThrow('Invalid minigame score');
    }
    expect(put).toHaveBeenCalledTimes(3);
});

test('local standings preserve the metadata of the strictly winning piano run only, even after restart', async () => {
    const dataDir = mkdtempSync(join(tmpdir(), 'll-piano-difficulty-'));
    const id = 'piano.song-22-v1';
    try {
        const platform = new LocalPlatformClient({dataDir});
        const record = (nft, value, difficulty, run = randomUUID()) =>
            platform.recordMinigameScore(id, run, nft, value, undefined, {difficulty});
        await record('legacy', 200);
        await record('legacy', 200, 'expert');
        expect((await platform.getMinigameScores(id, 'legacy')).personalBest).not.toHaveProperty('difficulty');
        const winningRun = randomUUID();
        await record('ranked', 400, 'beginner', winningRun);
        await record('ranked', 400, 'beginner', winningRun);
        await expect(record('ranked', 400, 'expert', winningRun)).rejects.toMatchObject({response:{status:409}});
        await record('ranked', 400, 'expert');
        await record('ranked', 390, 'normal');
        await record('other', 400, 'expert');
        const reloaded = new LocalPlatformClient({dataDir});
        const result = await reloaded.getMinigameScores(id, 'ranked');
        expect(result.personalBest).toMatchObject({rank:1, value:400, difficulty:'beginner'});
        expect(result.entries.find(entry => entry.name === 'other')).toMatchObject({rank:1, value:400, difficulty:'expert'});
        expect(result.entries.find(entry => entry.name === 'legacy')).not.toHaveProperty('difficulty');
        await expect(platform.recordMinigameScore('turtlesurfer.precision', randomUUID(), 'abc', 100, undefined, {difficulty:'normal'}))
            .rejects.toThrow('Invalid minigame result');
        await record('ranked', 401, 'normal');
        expect((await platform.getMinigameScores(id, 'ranked')).personalBest).toMatchObject({value:401, difficulty:'normal'});
    } finally { rmSync(dataDir, {recursive:true, force:true}); }
});

function playUfoFixture(seed) {
    const {arena,REPLAY_VERSION:version} = require('./uforeplay');
    const run = arena.create(seed), inputs = [];
    while (run.ticks < 3000 && !['lost','won'].includes(run.phase)) {
        if (run.phase === 'ready') {
            inputs.push([run.ticks,'right']);
            arena.steer(run,'right');
        }
        arena.tick(run);
    }
    expect(run.phase).toBe('lost');
    const replay = {version, ticks:run.ticks, inputs};
    return {replay, run};
}

test('seeded UFO run saves one server-derived score, while old raw UFO submits remain unattributed', async () => {
    const {REPLAY_VERSION:version} = require('./uforeplay');
    const {call,player,platform} = fixture('duckville');
    const board = 'ufochase.classic';
    expect((await call('post', board, {}, {ufoReplay:version})).statusCode).toBe(403);
    player.x = player.y = 20;
    const {data:{runId,seed,ufoReplay}} = await call('post', board, {}, {ufoReplay:version});
    expect(ufoReplay).toBe(version);
    expect(Number.isInteger(seed)).toBe(true);
    expect((await call('put', board, {runId}, {value:140})).statusCode).toBe(400);

    const {replay, run} = playUfoFixture(seed);
    const clock = jest.spyOn(Date,'now').mockReturnValue(Date.now() + 60000);
    try {
        platform.recordMinigameScore.mockResolvedValue({accepted:true, pointsAwarded:5});
        expect((await call('put',board,{runId},{replay})).data).toMatchObject({recorded:true,pointsAwarded:5});
        expect(platform.recordMinigameScore).toHaveBeenCalledWith(board,runId,'Looper A',run.score,'wallet');
        expect((await call('put',board,{runId},{replay:{...replay,ticks:replay.ticks + 1}})).statusCode).toBe(409);
    } finally {
        clock.mockRestore();
    }
    const {data:legacy} = await call('post',board);
    expect(legacy).not.toHaveProperty('seed');
    const oldReceipt = (await call('put',board,{runId:legacy.runId},{value:run.score})).data;
    expect(oldReceipt).toMatchObject({recorded:true});
    expect(oldReceipt).not.toHaveProperty('pointsAwarded');
    expect(oldReceipt).not.toHaveProperty('worldRecord');
    expect(platform.recordMinigameScore).toHaveBeenLastCalledWith(board,legacy.runId,'Looper A',run.score);
});

test('verified UFO replay traverses the real local ledger and credits rival takeover exactly once', async () => {
    const body = {ufoReplay:require('./uforeplay').REPLAY_VERSION};
    const {player, call, platform} = fixture('duckville');
    const board = 'ufochase.classic';
    const dataDir = mkdtempSync(join(tmpdir(),'ll-ufo-ledger-'));
    const clock = jest.spyOn(Date,'now');
    try {
        const local = new LocalPlatformClient({dataDir});
        platform.recordMinigameScore.mockImplementation(local.recordMinigameScore.bind(local));
        player.x = player.y = 20;
        const {data:{seed,runId}} = await call('post',board,{},body);
        const {replay,run} = playUfoFixture(seed);
        expect(run.score).toBeGreaterThan(10);
        clock.mockReturnValue(Date.now() + 60000);
        await local.recordMinigameScore(board,randomUUID(),'Verified rival',run.score - 10,'rival');
        const submit = () => call('put',board,{runId},{replay});
        for (const result of [await submit(), await submit()]) {
            expect(result.data).toEqual({recorded:true,boardId:board,runId,value:run.score,personalBest:true,
                firstRecord:false,worldRecord:true,pointsAwarded:5});
        }
        await expect(local.getPointsProgress(player.walletId)).resolves.toMatchObject({balance:{available:5}});
        await expect(local.getMinigameScores(board,'Looper A')).resolves.toMatchObject({personalBest:{rank:1,value:run.score}});
    } finally {
        clock.mockRestore();
        rmSync(dataDir,{recursive:true,force:true});
    }
});

const openingMoves = {
    'skeeball.nexus': () => [[26, [1]], [58, [0]]],
    'crossing.nexus': () => [[0, [0]], [70, [0]]],
    'duckshot.nexus': ({ducks}) => [[0, [0, ducks[0].x, ducks[0].y]]]
};

function playMidway(boardId, seed) {
    const {rules} = games[boardId];
    const state = rules.create(seed);
    const inputs = openingMoves[boardId](state);
    while (!state.over && state.tick < rules.maxTicks) {
        const actions = inputs.filter(([tick]) => tick === state.tick).map(([, action]) => action);
        rules.step(state, actions);
    }
    expect(state.over).toBe(true);
    expect(state.score).toBeGreaterThan(0);
    return {score: state.score, replay: {version, ticks: state.tick, inputs}};
}

test.each(midwayStations)('$minigame at $id ranks completed seeded play only, with no reward wallet', async station => {
    const {call, player, platform, sendCard} = fixture('duckville');
    const {minigame: boardId, x, y} = station;
    player.x = x - 1;
    player.y = y;
    expect((await call('post', boardId)).statusCode).toBe(403);
    player.x = x;
    const {statusCode, data: {runId, seed}} = await call('post', boardId);
    expect(statusCode).toBe(201);
    expect(seed >>> 0).toBe(seed);
    const {score, replay} = playMidway(boardId, seed);
    const submit = body => call('put', boardId, {runId}, body);
    expect((await submit({replay})).statusCode).toBe(400);
    const clock = jest.spyOn(Date, 'now').mockReturnValue(Date.now() + Math.ceil(replay.ticks * 1000 / ticksPerSecond));
    try {
        expect((await submit({value: score})).statusCode).toBe(400);
        expect((await submit({value: score, replay})).statusCode).toBe(400);
        expect((await submit({replay: {...replay, inputs: [[0, [999]]]}})).statusCode).toBe(400);
        const other = Object.keys(games).find(id => id !== boardId);
        expect((await call('put', other, {runId}, {replay})).statusCode).toBe(404);
        expect(platform.recordMinigameScore).not.toHaveBeenCalled();
        platform.recordMinigameScore.mockRejectedValueOnce(new Error('offline'))
            .mockResolvedValue({accepted: true, personalBest: true, pointsAwarded: 5});
        expect((await submit({replay})).statusCode).toBe(503);
        expect((await submit({replay: {...replay, ticks: replay.ticks - 1}})).statusCode).toBe(409);
        const result = await submit({replay, nftId: 'other', playerWallet: 'other'});
        expect(result.data).toEqual({recorded: true, boardId, runId, value: score, personalBest: true});
        expect(platform.recordMinigameScore.mock.calls).toEqual(Array(2).fill([boardId, runId, 'Looper A', score]));
        expect(sendCard).not.toHaveBeenCalled();
    } finally {
        clock.mockRestore();
    }
});

test('Midway tickets require a living, connected player in Duckville', async () => {
    const {minigame: board, x, y} = midwayStations[0];
    for (const [map, overrides] of [
        ['main', {}], ['duckville', {isDead: true}], ['duckville', {isBot: () => true}],
        ['duckville', {hasEnteredGame: false}], ['duckville', {disconnected: true}]
    ]) {
        const {player, call} = fixture(map);
        Object.assign(player, {x, y}, overrides);
        expect((await call('post', board)).statusCode).toBe(403);
    }
});
