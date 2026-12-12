global.Types = {};
const PianoRoom = require('./pianoroom');
const {songs, scoreBoard} = require('../../shared/js/piano');
const Difficulty = require('../../shared/js/piano-difficulty');
const {randomUUID} = require('crypto');
const {mkdtempSync, rmSync} = require('fs');
const {tmpdir} = require('os');
const {join} = require('path');
const {LocalPlatformClient} = require('./localplatformclient');
const {LooperLandsPlatformClient} = require('./looperlandsplatformclient');
const {installMinigameHighscores} = require('./minigamehighscores');
const Types = require('../../shared/js/gametypes');

function fixture() {
    let time = 100000;
    const bench = {x: 145, y: 147, w: 1, h: 1};
    const scene = {x: 125, y: 133, w: 26, h: 18};
    const world = {players: {}, releasePlayerAggro:jest.fn(), map: {triggers: [{...bench, minigame:'piano'}], getSceneAt: () => scene}};
    const room = new PianoRoom(world, bench, scene, () => time);
    function player(id,x,y) {
        const events = [], recordReceipts = [];
        return world.players[id] = {id,x,y,events,recordReceipts,clearTarget:jest.fn(),isBot:()=>false,send: ([opcode,event]) => {
            if (opcode === Types.Messages.MINIGAME_RECORD) return recordReceipts.push(event);
            expect(opcode).toBe(Types.Messages.PIANO); events.push(event);
        }};
    }
    const a=player(1,bench.x,bench.y), b=player(2,bench.x,bench.y), listener=player(3,128,136), outside=player(4,110,138);
    const command = (p,op,v=0,platform) => room.command(p,op,v,platform);
    function advance(ms) { time += ms; room.tick(); }
    return {room,world,a,b,listener,outside,command,advance};
}
const notes = p => p.events.filter(e => ['on','off'].includes(e.type)).map(e=>[e.type,e.pitch]);

test('players must step onto the stool to take the bench', () => {
    const {a,room,command} = fixture();
    a.y++;
    command(a,'sit');
    expect(room.owner).toBeNull();
    expect(a.events.at(-1)).toMatchObject({type:'released', reason:'distance'});
    a.y--;
    command(a,'sit');
    expect(room.isSeated(a)).toBe(true);
});

test('the authored scene is the acoustic boundary; only the seated player can perform', () => {
    const {room,world,a,b,listener,outside,command} = fixture();
    expect(PianoRoom.fromMap(world).room.x).toBe(125);
    expect(PianoRoom.fromMap({map:{triggers:[]}})).toBeNull();
    command(outside,'sit'); expect(room.owner).toBeNull();
    command(a,'sit'); expect(world.releasePlayerAggro).toHaveBeenCalledWith(a); expect(a.clearTarget).toHaveBeenCalled();
    command(a,'free'); command(b,'down',60); command(listener,'down',60);
    command(a,'down',NaN); command(a,'down',130); command(a,'down',60.1);
    command(a,'down',67); command(a,'up',67);
    expect(notes(listener)).toEqual([['on',67],['off',67]]);
    expect(notes(b)).toEqual(notes(listener)); expect(notes(a)).toEqual([]);
    expect(outside.events.map(e=>e.type)).toEqual(['released']);
});

test('pedal, re-strikes and a late arrival reflect exactly the sounding keys, including releases', () => {
    const {a,listener,outside,command,advance}=fixture();
    command(a,'sit'); command(a,'free');
    command(a,'down',60); command(a,'pedal',1); command(a,'up',60); command(a,'down',64);
    Object.assign(outside,{x:140,y:136}); advance(1500);
    expect(outside.events.at(-1)).toMatchObject({type:'sync', own:false, mode:'free', elapsed:1500, notes:[{pitch:60,at:0},{pitch:64,at:0}]});
    command(a,'down',60); command(a,'up',60); command(a,'pedal',0);
    expect(notes(listener)).toEqual([['on',60],['on',64],['off',60],['on',60],['off',60]]);
    command(a,'up',64); expect(outside.events.at(-1)).toMatchObject({type:'off',pitch:64,at:1500});
    outside.x=111; advance(120); expect(outside.events.at(-1).type).toBe('quiet');
    command(a,'down',65); expect(outside.events.at(-1).type).toBe('quiet');
});

test.each(songs.map((song, index) => [song.title, index]))('%s shares its clock and only the performed lead with late listeners', (_, index) => {
    const {a,b,listener,outside,room,command,advance}=fixture();
    const song = songs[index];
    command(a,'sit'); command(a,'song',999); expect(room.mode).toBe('idle');
    command(a,'song',index);
    expect(listener.events.at(-1)).toMatchObject({mode:'song',song:index,elapsed:expect.closeTo(-song.countIn,5),own:false});
    expect(a.events.at(-1).own).toBe(true);
    advance(song.countIn + 160); command(a,'down',69); advance(185); command(a,'up',69);
    outside.x=141; advance(1200);
    expect(outside.events.at(-1)).toMatchObject({elapsed:expect.closeTo(1545,5),notes:[]});
    expect(notes(listener)).toEqual([['on',69],['off',69]]);
    const [on,off] = listener.events.filter(e=>e.pitch===69); expect(off.at-on.at).toBe(185);
    command(b,'sit'); expect(b.events.at(-1).type).toBe('queued'); advance(song.duration);
    expect(a.events.map(e=>e.type)).toContain('finished'); expect(room.owner).toBe(b);
    command(b,'free'); command(b,'down',65); expect(notes(a)).toEqual([['on',65]]);
});

test.each(songs.map((song, index) => [song.title, index]))('%s sends every playable pitch to the room in order', (_, index) => {
    const {a,listener,command,advance} = fixture();
    const song = songs[index];
    command(a,'sit'); command(a,'song',index);
    let elapsed = -song.countIn;
    for (const {at, pitch} of song.notes) {
        advance(at - elapsed);
        command(a,'down',pitch); command(a,'up',pitch);
        elapsed = at;
    }
    expect(notes(listener)).toEqual(song.notes.flatMap(({pitch}) => [['on',pitch],['off',pitch]]));
});

test('a queued player gets the bench after free play, a cancelled wait removes the deadline', () => {
    const {a,b,room,command,advance}=fixture(); command(a,'sit'); command(a,'free'); command(b,'sit');
    expect(a.events.at(-1)).toMatchObject({type:'waiting',remaining:90000}); advance(45000);
    command(b,'sit'); command(b,'leave'); advance(100000); expect(room.owner).toBe(a);
    command(b,'sit'); advance(89900); expect(room.owner).toBe(a); advance(101); expect(room.owner).toBe(b);
});

test.each(['beginner','normal','expert'])('practice at %s difficulty shares tempo and held notes without ranking', async difficulty => {
    const {a,b,listener,outside,room,command,advance} = fixture();
    const platform = {recordMinigameScore: jest.fn()};
    a.nftId = 'pianist';
    const index = 6, song = songs[index], countIn = song.countIn / .75;
    const action = difficulty === 'normal' ? 'practice' : 'practice-' + difficulty;
    command(a, 'sit');
    expect(a.events[0]).toMatchObject({type:'seat', practice:true, canRank:true});
    command(b, action, index, platform);
    expect(room.mode).toBe('idle');
    command(a, action, index, platform);
    const sync = {mode:'song', song:index, practice:true, elapsed:expect.closeTo(-countIn, 5)};
    for (const player of [a,listener]) {
        expect(player.events.at(-1)).toMatchObject(sync);
        expect(player.events.at(-1).difficulty ?? 'normal').toBe(difficulty);
    }
    expect(room.ranked).toBeNull();
    command(b, 'sit');
    advance(countIn);
    command(a, 'down', 60);
    outside.x = 130;
    advance(500);
    expect(outside.events.at(-1)).toMatchObject({practice:true, elapsed:expect.closeTo(500,5),
        notes: [{pitch:60, at:expect.closeTo(0,5)}]});
    command(a, 'up', 60);
    expect(notes(listener)).toEqual([['on',60],['off',60]]);
    advance(song.duration);
    expect(room.owner).toBe(a);
    command(a,'ranked-song',index,platform);
    advance(song.duration / .75 - song.duration);
    expect(room.owner).toBe(b);
    expect(b.events.at(-1)).toMatchObject({mode:'idle', own:true});
    expect(b.events.at(-1)).not.toHaveProperty('practice');
    expect(a.events.find(e => e.type === 'finished')).toEqual({type:'finished'});
    await settleScore();
    expect(platform.recordMinigameScore).not.toHaveBeenCalled();
});

test('practice rejects invalid charts and restores normal tempo on stop', () => {
    const {a,room,command} = fixture();
    const index = songs.findIndex(song => !Difficulty.allowsVariants(song));
    command(a,'sit');
    command(a,'practice',songs.length);
    command(a,'practice',.4);
    command(a,'practice-expert',index);
    command(a,'practice-beginner',index);
    expect(room.mode).toBe('idle');
    command(a,'practice',index);
    expect(a.events.at(-1)).toMatchObject({practice:true, song:index});
    command(a,'stop');
    command(a,'song',index);
    expect(a.events.at(-1)).toMatchObject({song:index, elapsed:expect.closeTo(-songs[index].countIn,5)});
    expect(a.events.at(-1)).not.toHaveProperty('practice');
});

test.each(['disconnect','death','walk','leave'])('%s silences held notes and allows a different player to play', reason => {
    const {a,b,room,listener,command,advance}=fixture();
    command(a,'sit'); command(a,'free'); command(a,'down',62); command(a,'pedal',1); command(a,'up',62);
    if(reason==='disconnect') { a.disconnected=true; room.forget(a); }
    if(reason==='death') { a.isDead=true; advance(30); }
    if(reason==='walk') { a.x--; a.y--; advance(30); }
    if(reason==='leave') command(a,'leave');
    expect(room.owner).toBeNull(); expect(listener.events.at(-1).type).toBe('quiet');
    command(b,'sit'); command(b,'free'); command(b,'down',63); expect(notes(listener).at(-1)).toEqual(['on',63]);
});

test('polyphony is bounded and damping still works after a burst of notes', () => {
    const {a,room,listener,command}=fixture(); command(a,'sit'); command(a,'free');
    for(let i=0;i<42;i++) command(a,'down',48+i%12);
    expect(room.keys.notes.size).toBe(8); expect(notes(listener).filter(([type])=>type==='on')).toHaveLength(40);
    for(let i=48;i<60;i++) command(a,'up',i);
    expect(room.keys.notes.size).toBe(0);
});

function playRankedSong({command, advance}, player, platform, delay, syncDelay = 0) {
    const song = songs[0];
    command(player, 'sit');
    command(player, 'ranked-song', 0, platform);
    advance(syncDelay);
    command(player, 'score-ready');
    let elapsed = -song.countIn + syncDelay;
    for (const note of song.notes) {
        const at = note.at + delay + syncDelay;
        advance(at - elapsed);
        command(player, 'lane-down', note.lane);
        command(player, 'lane-down', note.lane); // repeated key-down cannot strike another note
        command(player, 'lane-up', note.lane);
        elapsed = at;
    }
    advance(song.duration + 351 + syncDelay - elapsed);
    return player.events.findLast(event => event.type === 'finished');
}
const settleScore = () => new Promise(resolve => setImmediate(resolve));

test('equal hits produce different scores on the real per-song standings route', async () => {
    const f = fixture();
    const {a, b, command, listener, outside, world} = f;
    Object.assign(a, {nftId: 'precise', walletId: 'a', sessionId: 'session-a'});
    Object.assign(b, {nftId: 'imprecise', walletId: 'b', sessionId: 'session-b'});
    const dataDir = mkdtempSync(join(tmpdir(), 'll-piano-scores-'));
    const platform = new LocalPlatformClient({dataDir});
    try {
        const loose = playRankedSong(f, b, platform, 80);
        await settleScore();
        command(b, 'leave');
        const tight = playRankedSong(f, a, platform, 0, 100);
        await settleScore();
        expect(tight).toMatchObject({board: scoreBoard(0), accuracy: 100, best: songs[0].notes.length});
        expect(tight.grades).toEqual({perfect:songs[0].notes.length, good:0, missed:0});
        expect(loose.best).toBe(tight.best);
        expect(loose.accuracy).toBeLessThan(tight.accuracy);
        expect(loose.score).toBeLessThan(tight.score);
        expect(a.events).toContainEqual({type: 'score-result', id: tight.id, status: 'saved'});
        expect(b.events).toContainEqual({type: 'score-result', id: loose.id, status: 'saved'});
        expect(notes(listener).filter(([type]) => type === 'on')).toHaveLength(2 * songs[0].notes.length);
        expect(notes(outside)).toEqual([]);
        expect(listener.events.some(event => 'board' in event || 'ranked' in event)).toBe(false);
        expect(b.recordReceipts).toEqual([{boardId:loose.board, runId:loose.id, value:loose.score, personalBest:true,
            worldRecord:false, firstRecord:true, pointsAwarded:0}]);
        expect(a.recordReceipts).toEqual([{boardId:tight.board, runId:tight.id, value:tight.score, personalBest:true,
            worldRecord:true, firstRecord:false, pointsAwarded:5}]);
        expect(listener.recordReceipts).toEqual([]);
        expect(await platform.getPointsProgress(a.walletId)).toMatchObject({balance:{available:5}});


        const routes = new Map();
        const app = Object.fromEntries(['get', 'post', 'put'].map(method =>
            [method, (url, handler) => routes.set(method + ' ' + url, handler)]));
        world.getPlayerById = id => world.players[id];
        const sessions = new Map([['session-a', {...a, entityId: a.id, mapId: 'duckville'}]]);
        installMinigameHighscores(app, sessions, () => ({duckville: world}), new LocalPlatformClient({dataDir}));
        const query = async (method, boardId, more = {}) => {
            const path = '/session/:sessionId/highscores/:boardId' + ({get:'', post:'/runs', put:'/runs/:runId'})[method];
            const res = {code: 200, status(n) { this.code = n; return this; }, set: jest.fn(), json(json) { this.data = json; }};
            await routes.get(method + ' ' + path)({params: {sessionId: 'session-a', boardId, ...more}, body: {value: 9999}}, res);
            return res;
        };
        const {data} = await query('get', scoreBoard(0));
        expect(data.board).toMatchObject({source: 'server', direction: 'desc'});
        expect(data.entries.map(row => [row.name, row.rank, row.value])).toEqual([
            ['precise', 1, tight.score], ['imprecise', 2, loose.score]
        ]);
        expect(data.personalBest).toMatchObject({value: tight.score, difficulty: 'normal'});
        expect(data.entries.map(row => row.difficulty)).toEqual(['normal', 'normal']);
        expect((await query('get', scoreBoard(1))).data.entries).toEqual([]);
        expect((await query('post', scoreBoard(0))).code).toBe(403);
        expect((await query('put', scoreBoard(0), {runId: randomUUID()})).code).toBe(403);
    } finally { rmSync(dataDir, {recursive: true, force: true}); }
});

test('practice, Free play, aborts, forged pitch input and other players do not create ranked results', async () => {
    const {room, a, b, command, advance} = fixture();
    a.nftId = 'pianist';
    const platform = {recordMinigameScore: jest.fn()};
    const song = songs[0];
    command(a, 'sit');
    command(a, 'free');
    advance(1000);
    command(a, 'stop');
    command(a, 'song', 0, platform);
    advance(song.countIn + song.duration + 351);
    command(a, 'ranked-song', 0, platform);
    advance(song.countIn);
    command(a, 'down', song.notes[0].pitch);
    command(a, 'lane-down', 100);
    command(b, 'lane-down', song.notes[0].lane);
    expect(room.ranked.judge.score).toBe(0);
    advance(song.duration + 351);
    expect(a.events.at(-2)).toMatchObject({type:'score-result', status:'empty'});
    command(a, 'ranked-song', 0, platform);
    advance(song.countIn);
    command(a, 'lane-down', song.notes[0].lane);
    expect(room.ranked.judge.score).toBeGreaterThan(0);
    command(a, 'stop');
    advance(song.duration + 351);
    await settleScore();
    expect(platform.recordMinigameScore).not.toHaveBeenCalled();
});

test('a failed global save leaves the server result intact without claiming that it ranked', async () => {
    const f = fixture();
    f.a.nftId = 'pianist';
    const platform = {recordMinigameScore: jest.fn().mockRejectedValue(new Error('offline'))};
    const result = playRankedSong(f, f.a, platform, 0);
    await settleScore();
    expect(result.score).toBeGreaterThan(0);
    expect(f.a.events.at(-1)).toEqual({type: 'score-result', id: result.id, status: 'unavailable'});
    expect(platform.recordMinigameScore).toHaveBeenCalledTimes(1);
});

test('the first score clock calibration is bounded and does not change on later replies', () => {
    const {a, room, command, advance} = fixture();
    a.nftId = 'pianist';
    command(a, 'sit');
    command(a, 'ranked-song', 0, {recordMinigameScore: jest.fn()});
    advance(750); command(a, 'score-ready');
    expect(room.ranked.delay).toBe(175);
    advance(600); command(a, 'score-ready');
    expect(room.ranked.delay).toBe(175);
});

test.each([6,22,25,26,27])('the three validated difficulties for track %i write to one board', async track => {
    const {a, b, room, command, advance} = fixture();
    a.nftId = 'pianist';
    const platform = Object.create(LooperLandsPlatformClient.prototype);
    const put = jest.fn().mockResolvedValue({data: {accepted: true}});
    platform.client = {put};
    const song = songs[track];
    command(a, 'sit');
    expect(a.events.find(event => event.type === 'seat').chartVariants).toBe(true);
    for (const [action, mode] of [['ranked-beginner','beginner'], ['ranked-song','normal'], ['ranked-expert','expert']]) {
        command(a, action, track, platform);
        expect(room.ranked.difficulty).toBe(mode);
        command(a, action === 'ranked-expert' ? 'ranked-beginner' : 'ranked-expert', track, platform);
        expect(room.ranked.difficulty).toBe(mode);
        expect(b.events.at(-1)).toMatchObject(mode === 'normal' ? {song: track} : {song: track, difficulty: mode});
        const chart = Difficulty.chartFor(song, mode);
        const count = Difficulty.modes[mode].lanes;
        const inputs = chart.notes.flatMap(note => [{at:note.at, lane:note.lane, action:'lane-down'},
            {at:note.at + (note.hold || .001), lane:note.lane, action:'lane-up'}]);
        inputs.sort((x,y) => x.at-y.at || Number(x.action === 'lane-down')-Number(y.action === 'lane-down'));
        let elapsed = -song.countIn;
        for (const event of inputs) {
            advance(event.at - elapsed);
            command(a, event.action, count); // out-of-range keys never score
            command(a, event.action, event.lane);
            elapsed = event.at;
        }
        advance(song.duration + 351 - elapsed);
        await settleScore();
        const expected = Math.round(Difficulty.perfectScore(song) * Difficulty.modes[mode].weight);
        const run = a.events.findLast(e => e.type === 'finished');
        expect(put).toHaveBeenLastCalledWith('/api/game/minigame-highscores/' + scoreBoard(track) + '/runs/' + run.id,
            {nftId: 'pianist', value: expected, direction: 'desc', difficulty: mode}, {timeout: 3000});
        expect(a.events.findLast(e => e.type === 'finished')).toMatchObject({board: scoreBoard(track), difficulty: mode, score: expected});
    }
    expect(put).toHaveBeenCalledTimes(3);
});

test('ranked variants cannot be selected for a legacy arrangement without opt-in', () => {
    const {room, a, command} = fixture();
    a.nftId = 'pianist';
    const platform = {recordMinigameScore: jest.fn()};
    const nonOriginal = songs.findIndex(song => !Difficulty.allowsVariants(song));
    command(a, 'sit');
    command(a, 'ranked-beginner', nonOriginal, platform);
    command(a, 'ranked-expert', nonOriginal, platform);
    expect(room.mode).toBe('idle');
    command(a, 'ranked-song', nonOriginal, platform);
    expect(room.ranked.difficulty).toBe('normal');
    expect(room.ranked.judge.song).toBe(songs[nonOriginal]);
});
