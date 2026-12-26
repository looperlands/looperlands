const express = require('express');
const {once} = require('node:events');
const {mkdtempSync, rmSync} = require('node:fs');
const {tmpdir} = require('node:os');
const {join} = require('node:path');
global.Types = {};
const {installHttp} = require('../world-definitions/burrwood-bakery');
const {installMinigameHighscores} = require('./minigamehighscores');
const {LocalPlatformClient} = require('./localplatformclient');
const {levels, scoreBoard: board} = require('../../shared/js/rye-pie');

const square = [[0,180],[90,270]];
const spare = [[59,301],[108,252],[274,86]];

async function fixture(test) {
    const dataDir = mkdtempSync(join(tmpdir(), 'll-fair-slice-'));
    const app = express();
    app.use(express.json());
    const cache = new Map(), players = new Map();
    const worlds = () => ({burrwood: {getPlayerById: id => players.get(id)}});
    const platformClient = new LocalPlatformClient({dataDir});
    function player(sessionId, nftId) {
        const session = {entityId: sessionId, nftId, walletId: 'wallet-' + nftId, mapId: 'burrwood', gameData: {}};
        const looper = {...session, sessionId, hasEnteredGame: true, x: 147, y: 439};
        cache.set(sessionId, session);
        players.set(sessionId, looper);
        return looper;
    }
    installHttp(app, {cache, worlds, platformClient});
    installMinigameHighscores(app, cache, worlds, platformClient);
    const server = app.listen(0, '127.0.0.1');
    await once(server, 'listening');
    function request(path, body) {
        return fetch('http://127.0.0.1:' + server.address().port + path,
            body === undefined ? {} : {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(body)});
    }
    const serve = (who, level, cuts, details) => request('/session/' + who + '/rye-pie', {level, cuts, ...details});
    const standings = (who, id = board) => request('/session/' + who + '/highscores/' + id).then(response => response.json());
    try {
        await test({player, serve, standings, request, platformClient, dataDir});
    } finally {
        await new Promise(resolve => server.close(resolve));
        rmSync(dataDir, {recursive: true, force: true});
    }
}

const cutsByGuests = {
    3: [[0,90],[180,270]],
    4: square,
    5: [...square, [285,342]],
    6: [[0,180],[60,240],[120,300]]
};
const cutsFor = level => cutsByGuests[levels[level - 1].orders.length];
// These cuts yield 20,081 points, including 1,400 on pie 8 (1,200 with the spare cut).
async function play(serve, who, through, eighth = square) {
    let result;
    for (let level = 1; level <= through; level++) {
        const response = await serve(who, level, level === 8 ? eighth : cutsFor(level), {runId: result?.runId});
        expect(response.status).toBe(200);
        result = await response.json();
        if (level < 20) expect(result.scoreStatus).toBeUndefined();
    }
    return result;
}

test('the website and bakery expose one server-scored board for the whole game', async () => {
    await fixture(async ({player, request}) => {
        player('one', 'A');
        const catalog = await request('/minigame-boards').then(response => response.json());
        expect(catalog.filter(x => x.id.startsWith('fairslice.'))).toEqual([
            expect.objectContaining({id: board, name: 'A Fair Slice', direction: 'desc', source: 'server'})
        ]);
        expect((await request('/session/one/highscores/fairslice.pie-8-v1')).status).toBe(404);
        expect((await request('/session/one/highscores/' + board + '/runs', {})).status).toBe(403);
    });
});

test('one serving per distinct pie counts, replacing retries and ranking only the completed sum', async () => {
    await fixture(async ({player, serve, standings, platformClient, dataDir}) => {
        player('one', 'A');
        player('two', 'B');
        const {runId} = await play(serve, 'one', 19);
        const retry = await serve('one', 8, spare, {runId, score: 9999, scores: Array(20).fill(1400), nftId: 'B'});
        expect((await retry.json()).scores[7]).toBe(1200);
        expect(await standings('one')).toMatchObject({entries: [], personalBest: null});
        const finish = () => serve('one', 20, cutsFor(20), {runId, score: 28000, boardId: 'fairslice.pie-9-v1'});
        expect(await (await finish()).json()).toMatchObject({runId, scoreStatus: 'saved'});
        expect(await (await finish()).json()).toMatchObject({runId, scoreStatus: 'saved'});
        expect((await serve('one', 8, square, {runId})).status).toBe(409);
        const runs = Object.values(platformClient.state.minigameScores[board]);
        expect(runs).toHaveLength(1);
        expect(runs[0]).not.toHaveProperty('playerWallet');
        expect(runs[0].receipt).not.toHaveProperty('pointsAwarded');
        expect(await play(serve, 'two', 20)).toMatchObject({scoreStatus: 'saved'});
        expect(await standings('one')).toMatchObject({entries: [
            {name: 'B', value: 20081, rank: 1, isMe: false},
            {name: 'A', value: 19881, rank: 2, isMe: true}
        ], personalBest: {value: 19881, rank: 2}});
        expect(await play(serve, 'two', 20, spare)).toMatchObject({scoreStatus: 'saved'});
        expect(await new LocalPlatformClient({dataDir}).getMinigameScores(board, 'B'))
            .toMatchObject({personalBest: {rank: 1, value: 20081}});
    });
});

test('a new game, another Looper or a new session cannot inherit an unfinished total', async () => {
    await fixture(async ({player, serve, standings}) => {
        const looper = player('one', 'A');
        player('two', 'B');
        const {runId} = await play(serve, 'one', 19);
        expect((await serve('two', 20, cutsFor(20), {runId})).status).toBe(409);
        looper.nftId = 'wrong';
        expect((await serve('one', 20, cutsFor(20), {runId})).status).toBe(409);
        looper.nftId = 'A';
        const fresh = await (await serve('one', 20, cutsFor(20))).json();
        expect(fresh.runId).not.toEqual(runId);
        expect(fresh.scores.filter(score => score !== null)).toEqual([1333]);
        expect((await serve('one', 20, cutsFor(20), {runId})).status).toBe(409);
        player('rejoined', 'A');
        expect((await serve('rejoined', 1, cutsFor(1), {runId: fresh.runId})).status).toBe(409);
        expect(await standings('one')).toMatchObject({entries: []});
    });
});

test('an unconfirmed score can be delivered again with the same game ID', async () => {
    await fixture(async ({player, serve, platformClient}) => {
        player('one', 'A');
        const {runId} = await play(serve, 'one', 19);
        const save = jest.spyOn(platformClient, 'recordMinigameScore').mockResolvedValueOnce({accepted: false});
        const finish = async () => (await serve('one', 20, cutsFor(20), {runId})).json();
        expect(await finish()).toMatchObject({scoreStatus: 'unavailable'});
        expect(await finish()).toMatchObject({scoreStatus: 'saved'});
        expect(save.mock.calls).toEqual([[board, runId, 'A', 20081], [board, runId, 'A', 20081]]);
    });
});

test('rejects invalid servings and off-table players', async () => {
    await fixture(async ({player, serve, standings}) => {
        const looper = player('one', 'A');
        expect((await serve('unknown', 8, square)).status).toBe(404);
        expect((await serve('one', 8, [[0,180]])).status).toBe(400);
        expect((await serve('one', 21, square)).status).toBe(400);
        expect((await serve('one', '8', square)).status).toBe(400);
        looper.x = 2;
        expect((await serve('one', 8, square)).status).toBe(409);
        looper.x = 147;
        looper.nftId = 'wrong';
        expect((await serve('one', 8, square)).status).toBe(204);
        expect(await standings('one')).toMatchObject({entries: []});
    });
});
