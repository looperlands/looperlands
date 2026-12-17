const express = require('express');
const {once} = require('node:events');
const {mkdtempSync, rmSync} = require('node:fs');
const {tmpdir} = require('node:os');
const {join} = require('node:path');
global.Types = {};
const {installHttp} = require('../world-definitions/burrwood-bakery');
const {installMinigameHighscores} = require('./minigamehighscores');
const {LocalPlatformClient} = require('./localplatformclient');
const {levels, scoreBoard} = require('../../shared/js/rye-pie');

const level = 8;
const board = scoreBoard(level);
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
    const serve = (who, cuts, details) => request('/session/' + who + '/rye-pie', {level, cuts, ...details});
    const standings = (who, id = board) => request('/session/' + who + '/highscores/' + id).then(response => response.json());
    try {
        await test({player, serve, standings, request, platformClient, dataDir});
    } finally {
        await new Promise(resolve => server.close(resolve));
        rmSync(dataDir, {recursive: true, force: true});
    }
}

test('the real bakery HTTP flow ranks authenticated Loopers on the same pie using computed scores only', async () => {
    await fixture(async ({player, serve, standings, request, platformClient, dataDir}) => {
        player('one', 'A');
        player('two', 'B');
        expect(await (await serve('one', spare, {score: 9999, nftId: 'B', boardId: 'fairslice.pie-9-v1'})).json())
            .toEqual({scoreStatus: 'saved'});
        expect(await (await serve('two', square)).json()).toEqual({scoreStatus: 'saved'});
        expect(await standings('one')).toMatchObject({board: {source: 'server'}, entries: [
            {name: 'B', value: 1400, rank: 1, isMe: false},
            {name: 'A', value: 1200, rank: 2, isMe: true}
        ], personalBest: {value: 1200, rank: 2}});
        expect(await standings('one', scoreBoard(9))).toMatchObject({entries: [], personalBest: null});
        const catalog = await request('/minigame-boards').then(response => response.json());
        expect(catalog.filter(x => x.id.startsWith('fairslice.')).map(x => x.id))
            .toEqual(levels.map((_, i) => scoreBoard(i + 1)));
        expect((await request('/session/one/highscores/' + board + '/runs', {})).status).toBe(403);
        player('rejoined', 'B');
        expect(await (await serve('rejoined', square.slice().reverse())).json()).toEqual({scoreStatus: 'saved'});
        expect(Object.values(platformClient.state.minigameScores[board])).toHaveLength(2);
        expect(await new LocalPlatformClient({dataDir}).getMinigameScores(board, 'B'))
            .toMatchObject({personalBest: {rank: 1, value: 1400}});
    });
});

test('rejects invalid servings and off-table players and never rewards daily points', async () => {
    await fixture(async ({player, serve, standings, platformClient}) => {
        const looper = player('one', 'A');
        expect((await serve('unknown', square)).status).toBe(404);
        expect((await serve('one', [[0,180]])).status).toBe(400);
        expect((await serve('one', square, {level: 21})).status).toBe(400);
        expect((await serve('one', square, {level: '8'})).status).toBe(400);
        looper.x = 2;
        expect((await serve('one', square)).status).toBe(409);
        looper.x = 147;
        looper.nftId = 'wrong';
        expect((await serve('one', square)).status).toBe(204);
        looper.nftId = 'A';
        expect(await standings('one')).toMatchObject({entries: []});
        expect(await (await serve('one', square)).json()).toEqual({scoreStatus: 'saved'});
        expect(await (await serve('one', spare)).json()).toEqual({scoreStatus: 'busy'});
        const [run] = Object.values(platformClient.state.minigameScores[board]);
        expect(run).not.toHaveProperty('playerWallet');
        expect(run.receipt).not.toHaveProperty('pointsAwarded');
    });
});
