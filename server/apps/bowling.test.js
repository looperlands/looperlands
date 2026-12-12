global.Types = {};
const Lane = require('./bowling');
const rules = require('../../client/apps/bowling/rules');
const Types = require('../../shared/js/gametypes');

test('a solo gutter ball is audible without an impact and a cancelled roll stops', () => {
    const {lane,a,near,far,wall,advance} = fixture();
    lane.command(a,'solo');
    lane.command(a,'roll',lane.revision,100,100,100);
    const outcome = lane.shot.outcome;
    expect(outcome.remaining).toBe(rules.fullRack);
    expect(near.events.map(event => event.type)).toEqual(['spectator-roll']);
    advance(outcome.duration + 400);
    expect(near.events.map(event => event.type)).toEqual(['spectator-roll']);
    lane.command(a,'roll',lane.revision,0,11,80);
    lane.command(a,'leave');
    expect(near.events.map(event => event.type)).toEqual(['spectator-roll','spectator-roll','spectator-stop']);
    expect(far.events).toEqual(near.events);
    expect(wall.events).toEqual([]);
    expect(a.events.some(event => event.type.startsWith('spectator-'))).toBe(false);
});

test('a scene reload does not strand a lane on its old scene object', () => {
    const {lane,a,near,far,wall,advance} = fixture();
    const previousLookup = lane.world.map.getSceneAt;
    const refreshed = new Map();
    lane.world.map.getSceneAt = (x,y) => {
        const previous = previousLookup(x,y);
        if (!previous) return;
        if (!refreshed.has(previous)) refreshed.set(previous, {...previous});
        return refreshed.get(previous);
    };
    lane.command(a,'solo');
    lane.command(a,'roll',lane.revision,0,11,80);
    advance(lane.shot.outcome.duration + 400);
    expect(near.events.map(event => event.type)).toEqual(['spectator-roll','impact']);
    expect(far.events).toEqual(near.events);
    expect(wall.events).toEqual([]);

    lane.world.map.getSceneAt = () => undefined;
    lane.command(a,'roll',lane.revision,0,11,80);
    expect(near.events).toHaveLength(2);
    expect(wall.events).toEqual([]);
});

function play(rolls) {
    const game = rules.create(1);
    for (const n of rolls) {
        let mask = game.mask;
        for (let i = 0; i < n; i++) {
            expect(mask).not.toBe(0);
            mask &= mask - 1;
        }
        rules.record(game,mask);
    }
    return game;
}
test.each([
    [Array(12).fill(10), 300], [Array(21).fill(5), 150], [Array(20).fill(0),0],
    [[...Array(18).fill(0),10,7,3],20], [[...Array(18).fill(0),8,2,10],20],
    [[...Array(18).fill(0),10,0,7],17]
])('ten frames and tenth-frame bonus racks', (rolls, total) => {
    const game = play(rolls);
    expect(game.done).toBe(true);
    expect(game.cards[0]).toHaveLength(10);
    expect(rules.scores(game.cards[0]).at(-1)).toBe(total);
});
test('pending bonuses and a partially standing rack survive the first ball', () => {
    expect(rules.scores([[10],[4]])).toEqual([]);
    expect(rules.scores([[10],[4,3]])).toEqual([17,24]);
    expect(rules.scores([[3,7],[]])).toEqual([]);
    const game = play([4]);
    expect(rules.count(game.mask)).toBe(6);
    const strikeOnFullRack = {position:-40,angle:20,power:80};
    const next = rules.simulate(game.mask,strikeOnFullRack,true);
    expect(next.frames[0].pins.filter(Boolean)).toHaveLength(6);
    expect(next.remaining & ~game.mask).toBe(0);
});
function fixture() {
    let now = 1000;
    const scene = {id:1339,x:125,y:133,w:26,h:18, name:'Nexus Arcade'};
    const other = {id:1184,x:90,y:133,w:35,h:15, name:'Nexus Arcade'};
    const world = {players:{}, map:{getSceneAt:(x,y) => [scene, other].find(r =>
        x >= r.x && x < r.x+r.w && y >= r.y && y < r.y+r.h)}};
    const lane = new Lane(world,{x:128,y:143,w:2,h:1},() => now);
    function visitor(id,x,y) {
        const events = [], recordReceipts = [];
        return world.players[id] = {id, name:id, x,y,events,recordReceipts,isBot:() => false,send:([opcode,event]) => {
            if (opcode === Types.Messages.MINIGAME_RECORD) return recordReceipts.push(event);
            expect(opcode).toBe(Types.Messages.BOWLING);
            events.push(JSON.parse(JSON.stringify(event)));
        }};
    }
    const a=visitor('Ada',128,143), b=visitor('Bo',129,143), near=visitor('Spectator',132,144);
    const far=visitor('Far',149,146), west=visitor('West arcade',123,138), wall=visitor('Outside arcade',123,132);
    return {lane,a,b,near,far,west,wall, advance(ms) {now+=ms;lane.tick();}};
}
test('both seats replay a release; both arcade halves get one roll and one impact', () => {
    const {lane,a,b,near,far,west,wall,advance}=fixture();
    lane.command(a,'versus');expect(a.events.at(-1).game).toBeNull();
    lane.command(b,'versus');const revision=lane.revision;
    lane.command(b,'roll',revision,0,0,100);
    lane.command(a,'roll',revision,0,0,999);
    expect(lane.shot).toBeFalsy();
    lane.command(a,'roll',revision,0,11,80);
    const release = a.events.at(-1);
    expect(b.events.at(-1)).toEqual(release);
    const first = rules.simulate(release.mask, release.release, true);
    lane.command(a,'roll',lane.revision,100,100,100);
    lane.command(a,'steer',lane.revision,100,100,100);
    lane.command(b,'roll',revision,100,-100,10);
    const second = rules.simulate(release.mask,b.events.at(-1).release,true);
    expect(first.frames).toEqual(second.frames);
    expect(lane.shot.outcome.remaining).toBe(first.remaining);
    expect(first.remaining).toBe(0);
    advance(first.impactMs-1);
    const spectatorRoll = {...release,type:'spectator-roll',source:lane.source};
    expect(near.events).toEqual([spectatorRoll]);
    expect(far.events).toEqual([spectatorRoll]);
    expect(wall.events).toEqual([]);
    advance(1);advance(20);advance(first.duration);
    const impact = p => p.events.filter(e => e.type === 'impact');
    for (const p of [a,b]) expect(impact(p)).toEqual([]);
    expect(impact(near)).toEqual([{type:'impact',source:lane.source,count:10}]);
    expect(impact(far)).toEqual(impact(near));
    expect(west.events).toEqual(near.events);
    expect(wall.events).toEqual([]);
    expect(near.events).toHaveLength(2);
    expect(a.events.at(-1).game).toEqual(b.events.at(-1).game);
    expect(a.events.at(-1).game).toMatchObject({turn:1,mask:1023,frame:1,cards:[[[10]],[[]]]});
    lane.command(b,'roll',revision,0,0,100);expect(lane.shot).toBeNull();
    lane.command(b,'leave');expect(a.events.at(-1).reason).toBe('opponent-left');
    lane.command(a,'solo');expect(lane.game.cards).toEqual([[[]]]);
});
test('a gutter leaves the entire rack, solo occupies one lane and walking away releases it', () => {
    const {lane,a,b,near,advance}=fixture();
    lane.command(near,'solo');expect(lane.seats).toHaveLength(0);
    lane.command(a,'solo');lane.command(b,'versus');
    expect(b.events.at(-1).type).toBe('busy');
    lane.command(a,'roll',lane.revision,100,100,100);
    advance(5000);
    expect(lane.game).toMatchObject({mask:1023,cards:[[[0]]]});
    expect(near.events.map(event => event.type)).toEqual(['spectator-roll']);
    a.y++;advance(100);expect(lane.seats).toHaveLength(0);
});

test('only two seated bowlers can chat, without advancing the lane', () => {
    const {lane,a,b,near}=fixture();
    lane.command(a,'solo');
    lane.talk(a,'No opponent',a.events.at(-1).chatScope);
    expect(a.events.at(-1).type).toBe('table');
    lane.command(a,'leave');
    lane.command(a,'versus');
    lane.command(b,'versus');
    const {chatScope}=a.events.at(-1), revision=lane.revision;
    lane.talk(near,'Not seated',chatScope);
    expect(a.events.at(-1).type).toBe('table');
    lane.talk(b,'Good roll',chatScope);
    expect(a.events.at(-1)).toEqual({type:'chat',chat:{author:'Bo',text:'Good roll',mine:false}});
    expect(b.events.at(-1).chat.mine).toBe(true);
    expect(near.events).toEqual([]);
    expect(lane.revision).toBe(revision);
    b.x--;
    b.disconnected=true;
    lane.talk(a,'Not delivered',chatScope);
    expect(b.events.at(-1).chat.text).toBe('Good roll');
});

function rollNext(lane, player, advance, [position, angle, power]) {
    lane.command(player, 'roll', lane.revision, position, angle, power);
    expect(lane.shot).toBeTruthy();
    advance(lane.shot.outcome.duration + 400);
}

const strike = [0, 11, 80];
const gutter = [100, 100, 100];
const flush = () => new Promise(resolve => setImmediate(resolve));

test('a completed ten-frame solo game records the authoritative result exactly once', async () => {
    const {lane, a, advance} = fixture();
    a.nftId = 'starting-looper';
    const platform = {recordMinigameScore: jest.fn().mockResolvedValue({})};
    lane.command(a, 'solo', 0, 0, 0, 0, platform);
    a.nftId = 'different-looper';
    for (let i = 0; i < 11; i++) rollNext(lane, a, advance, strike);
    expect(lane.game.done).toBe(false);
    expect(platform.recordMinigameScore).not.toHaveBeenCalled();
    rollNext(lane, a, advance, strike);
    expect(lane.game.done).toBe(true);
    expect(a.events.at(-1)).toMatchObject({type:'table', scoreStatus:'saving'});
    const revision = lane.revision;
    lane.command(a, 'roll', revision, ...strike);
    lane.command(a, 'roll', revision, ...gutter);
    advance(1000);
    await flush();
    expect(platform.recordMinigameScore).toHaveBeenCalledTimes(1);
    expect(platform.recordMinigameScore).toHaveBeenCalledWith(
        'bowling.tenpin-solo-v1', expect.stringMatching(/^[0-9a-f-]{36}$/), 'starting-looper', 300, undefined);
    expect(a.events.at(-1)).toMatchObject({type:'score-status', revision, status:'saved'});
});

test('head-to-head, incomplete solo and a solo without an authenticated Looper do not rank', async () => {
    const {lane, a, b, advance} = fixture();
    a.nftId = 'looper';
    b.nftId = 'opponent';
    const rank = {recordMinigameScore: jest.fn().mockResolvedValue({})};
    lane.command(a, 'versus', 0, 0, 0, 0, rank);
    lane.command(b, 'versus', 0, 0, 0, 0, rank);
    for (let i = 0; i < 24; i++) rollNext(lane, lane.seats[lane.game.turn], advance, strike);
    expect(lane.game.done).toBe(true);
    lane.command(a, 'leave');
    lane.command(a, 'solo', 0, 0, 0, 0, rank);
    rollNext(lane, a, advance, strike);
    a.x--;
    advance(10);
    a.x++;
    expect(lane.game).toBeNull();
    delete a.nftId;
    lane.command(a, 'solo', 0, 0, 0, 0, rank);
    for (let i = 0; i < 20; i++) rollNext(lane, a, advance, gutter);
    expect(lane.game.done).toBe(true);
    await flush();
    expect(rank.recordMinigameScore).not.toHaveBeenCalled();
});

test('a late score failure after leaving cannot overwrite the next game', async () => {
    const {lane, a, advance} = fixture();
    a.nftId = 'looper';
    let reject;
    const platform = {recordMinigameScore: jest.fn(() => new Promise((resolve, fail) => { reject = fail; }))};
    const log = jest.spyOn(console, 'warn').mockImplementation(() => {});
    try {
        lane.command(a, 'solo', 0, 0, 0, 0, platform);
        for (let i = 0; i < 20; i++) rollNext(lane, a, advance, gutter);
        await flush();
        expect(platform.recordMinigameScore).toHaveBeenCalledWith('bowling.tenpin-solo-v1', expect.any(String), 'looper', 0, undefined);
        lane.command(a, 'leave');
        lane.command(a, 'solo', 0, 0, 0, 0, platform);
        reject(new Error('offline'));
        await flush();
        expect(a.events.at(-1)).toMatchObject({type:'table', game:{done:false}});
        expect(a.events.some(event => event.type === 'score-status')).toBe(false);
    } finally { log.mockRestore(); }
});

test('solo results appear in real standings, while browser submissions are rejected', async () => {
    const {mkdtempSync, rmSync} = require('node:fs');
    const {tmpdir} = require('node:os');
    const {join} = require('node:path');
    const {randomUUID} = require('node:crypto');
    const {LocalPlatformClient} = require('../js/localplatformclient');
    const {installMinigameHighscores} = require('../js/minigamehighscores');
    const dataDir = mkdtempSync(join(tmpdir(), 'll-bowling-scores-'));
    const {lane, a, b, advance} = fixture();
    const boardId = 'bowling.tenpin-solo-v1', base = '/session/:sessionId/highscores/:boardId';
    Object.assign(a, {nftId:'looper-a', walletId:'wallet-a', sessionId:'session-a'});
    Object.assign(b, {nftId:'looper-b', walletId:'wallet-b'});
    try {
        const writer = new LocalPlatformClient({dataDir});
        async function complete(player, release, rolls) {
            lane.command(player, 'solo', 0, 0, 0, 0, writer);
            for (let i = 0; i < rolls; i++) rollNext(lane, player, advance, release);
            await flush();
            expect(player.events.at(-1)).toMatchObject({status:'saved'});
            lane.command(player, 'leave');
        }
        await complete(b, gutter, 20);
        expect(b.recordReceipts).toHaveLength(1);
        expect(b.recordReceipts[0]).toMatchObject({boardId, firstRecord: true, pointsAwarded: 0});
        await complete(a, strike, 12);
        await complete(a, gutter, 20);
        expect(a.recordReceipts).toHaveLength(1);
        expect(a.recordReceipts[0]).toMatchObject({boardId, value:300, worldRecord: true, pointsAwarded: 5});
        expect(await writer.getPointsProgress(a.walletId)).toMatchObject({balance:{available:5}});
        const routes = new Map();
        const app = Object.fromEntries(['get', 'post', 'put'].map(method =>
            [method, (url, handler) => routes.set(method + ' ' + url, handler)]));
        const mapId = 'duckville', session = {...a, entityId:a.id, mapId};
        const world = {getPlayerById: id => lane.world.players[id]};
        installMinigameHighscores(app, new Map([[a.sessionId, session]]), () => ({[mapId]:world}),
            new LocalPlatformClient({dataDir}));
        async function request(route) {
            const res = {code:200, status(n) {this.code = n; return this;}, set:jest.fn(), json(data) {this.data = data;}};
            await routes.get(route)({params:{sessionId:a.sessionId, boardId, runId:randomUUID()}, body:{value:300}}, res);
            return res;
        }
        const {data:catalog} = await request('get /minigame-boards');
        expect(catalog).toContainEqual(expect.objectContaining({id:boardId, source:'server', direction:'desc'}));
        const {data:standings} = await request('get ' + base);
        expect(standings.entries.map(({rank, value, isMe}) => [rank, value, isMe])).toEqual([[1, 300, true], [2, 0, false]]);
        expect(standings.personalBest).toMatchObject({rank:1, value:300});
        expect((await request('post ' + base + '/runs')).code).toBe(403);
        expect((await request('put ' + base + '/runs/:runId')).code).toBe(403);
    } finally { rmSync(dataDir, {recursive:true, force:true}); }
});

test('stance is authoritative across two seats without sharing account data or accepting steering', () => {
    const {lane,a,b,advance} = fixture();
    a.nftId = b.nftId = 'not-for-cabinet';
    a.walletId = b.walletId = 'private-wallet';
    lane.command(a,'versus');
    lane.command(b,'versus');
    expect(a.events.at(-1).actors).toEqual([a.id,b.id]);
    expect(b.events.at(-1).actors).toEqual([a.id,b.id]);
    expect(JSON.stringify(a.events)).not.toMatch(/not-for-cabinet|private-wallet/);
    let revision = lane.revision;
    lane.command(b,'roll',revision,100,0,80); // Waiting player cannot start another shot.
    lane.command(a,'roll',revision,101,0,80);
    expect(lane.shot).toBeFalsy();
    lane.command(a,'roll',revision,-100,0,80);
    const left = a.events.at(-1);
    expect(b.events.at(-1)).toEqual(left);
    expect(rules.simulate(left.mask,left.release,true).frames[0].ball.x).toBe(-25);
    lane.command(a,'steer',lane.revision,100,0,80);
    expect(a.events.at(-1)).toEqual(left);
    advance(10000);
    if (lane.game.turn === 0) {
        lane.command(a,'roll',lane.revision,0,90,75);
        advance(10000);
    }
    expect(lane.game.turn).toBe(1);
    revision = lane.revision;
    lane.command(b,'roll',revision,100,0,80);
    const right = a.events.at(-1);
    expect(right).toEqual(b.events.at(-1));
    expect(rules.simulate(right.mask,right.release,true).frames[0].ball.x).toBe(25);
});
