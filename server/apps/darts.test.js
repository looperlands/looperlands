global.Types = {};
const {aim} = require('../../client/apps/darts/rules');
const {DartsRoom, installDarts} = require('./darts');
const {Messages} = require('../../shared/js/gametypes');
const {boards, acceptsScore} = require('../js/minigameboards');

const times = Array.from({length: 3000}, (_, i) => i);

function socketFor(ticket) {
    const handlers = {};
    const socket = {
        handshake: {auth: {ticket}},
        chats: [],
        on(type, handler) {handlers[type] = handler;},
        emit(type, data) {
            if (type === 'chat') socket.chats.push(data);
            else {
                expect(type).toBe('table');
                socket.state = structuredClone(data);
            }
        },
        disconnect() {
            socket.closed = true;
            handlers.disconnect?.();
        },
        do(action, values) {
            handlers.action({action, mode: socket.state.mode, revision: socket.state.revision, ...values});
        },
        throwAt(x, y) {
            const {pace} = socket.state.game;
            const horizontalMs = times.find(ms => aim(pace, ms).x === x);
            const verticalMs = times.find(ms => aim(pace, 0, ms).y === y);
            if (horizontalMs == null || verticalMs == null) throw new Error('Target is off the board grid');
            socket.do('throw', {horizontalMs, verticalMs});
        }
    };
    return socket;
}

function fixture() {
    const floor = [];
    const arcade = {}, nextRoom = {};
    const players = {};
    const world = {map: {getGroupIdFromPosition: () => 'arcade', getSceneAt: x => x >= 125 && x < 151 ? arcade : nextRoom}, players,
        pushToAdjacentGroups: (_, message) => floor.push(structuredClone(message.serialize()[1].floor))};
    const room = new DartsRoom(world, {x: 137, y: 136, w: 2, h: 3});
    const platform = {recordMinigameScore: jest.fn().mockResolvedValue({accepted: true})};
    let connect;
    installDarts({
        of: namespace => {
            expect(namespace).toBe('/darts');
            return {on: (type, fn) => {connect = fn;}};
        },
        httpServer: {on: jest.fn()}
    }, () => [{darts: room}]);
    function wander(id, x, {entered = true, dead = false, disconnected = false, bot = false} = {}) {
        const player = {id, x, y: 138, hasEnteredGame: entered, isDead: dead, disconnected, isBot: () => bot, send: jest.fn()};
        players[id] = player;
        return player;
    }
    function visit(id, x = 137) {
        if (!id) {
            const socket = socketFor();
            connect(socket);
            return socket;
        }
        const player = Object.assign(wander(id, x), {walletId: 'wallet' + id, nftId: 'nft' + id, name: 'Looper ' + id});
        room.open(player, platform);
        const [type, data] = player.send.mock.calls.at(-1)[0];
        expect(type).toBe(Messages.DARTS);
        player.invite = data;
        player.send.mockClear();
        const socket = socketFor(player.invite.ticket);
        socket.player = player;
        if (player.invite.ticket) connect(socket);
        return socket;
    }
    const advance = ms => {jest.advanceTimersByTime(ms); room.tick();};
    return {room, visit, wander, advance, floor, platform, connect};
}

function openLeg(visit, advance) {
    const a = visit(1), b = visit(2);
    a.throwAt(0, 0);
    advance(500);
    b.throwAt(0, -78);
    advance(500);
    return {a, b};
}

beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());

test('opening the board twice pairs different clients, Nexus Nine opts out and restores the practice card', () => {
    const {visit, advance, platform} = fixture();
    const a = visit();
    expect(a.state).toMatchObject({mode: 'waiting', size: 2, bestOf: 3});
    a.throwAt(0, -61.5);
    const b = visit();
    expect(a.state).toMatchObject({mode: 'match', seat: 0, game: {phase: 'opening'}});
    expect(b.state).toMatchObject({mode: 'match', seat: 1, names: ['Player 1', 'Player 2']});
    a.do('solo');
    expect(a.state).toMatchObject({mode: 'solo', game: {card: [60]}});
    expect(b.state.mode).toBe('waiting');
    advance(100000);
    expect(a.state.mode).toBe('solo');
    a.do('join');
    expect(b.state).toMatchObject({mode: 'match', seat: 0});
    a.disconnect();
    expect(b.state.mode).toBe('waiting');
    expect(visit().state.seat).toBe(1);
    expect(platform.recordMinigameScore).not.toHaveBeenCalled();
});

test('a world invite can only be redeemed once at the board, with no session or private aim in the broadcast', () => {
    const {visit, advance, floor, connect} = fixture();
    expect(visit(8, 140).player.invite.unavailable).toBe(true);
    const a = visit(1);
    const reused = socketFor(a.player.invite.ticket);
    connect(reused);
    expect(reused.closed).toBe(true);
    const b = visit(2), spectator = visit(3);
    const initial = a.state.revision;
    b.throwAt(0, 0);
    spectator.throwAt(0, 0);
    for (const horizontalMs of [NaN, -1, 1.5]) a.do('throw', {horizontalMs, verticalMs: 0});
    expect(a.state.game.serial).toBe(0);
    a.throwAt(0, 0);
    advance(500);
    b.do('throw', {horizontalMs: 0, verticalMs: 123, revision: initial});
    expect(a.state.game.lastThrow).toMatchObject({seat: 0, name: 'Bull'});
    b.throwAt(39, 0);
    advance(500);
    a.throwAt(0, -61.5);
    expect(spectator.state.game).toEqual(a.state.game);
    expect(b.state.game.marks).toEqual([{x: 0, y: -61.5, seat: 0, name: 'T20', points: 60}]);
    expect(floor.at(-1).marks).toEqual(a.state.game.marks);
    expect(JSON.stringify(spectator.state)).not.toMatch(/wallet|nft|ticket|horizontalMs|verticalMs|aim/);
    advance(29500);
    expect(spectator.state.game).toMatchObject({event: 'timeout', pending: [1], marks: []});
    expect(floor.at(-1).marks).toEqual([]);
});

test('public accepted throws sound across their scene, never in the iframe or another scene', () => {
    const {visit, wander, advance, floor} = fixture();
    const a = visit(1);
    const near = wander(10, 139), far = wander(11, 150), outside = wander(12, 151),
        dead = wander(13, 135, {dead: true}), bot = wander(14, 135, {bot: true}),
        joining = wander(15, 135, {entered: false}), disconnected = wander(16, 135, {disconnected: true});

    a.throwAt(0, 0); // While waiting, Nexus Nine practice is private.
    expect(near.send).not.toHaveBeenCalled();
    const b = visit(2), watching = visit(3);
    b.throwAt(0, 0); // Not the active thrower.
    expect(near.send).not.toHaveBeenCalled();
    a.throwAt(0, 0);
    advance(500);
    b.throwAt(-108, 108);
    const packets = [false, true].map(miss => [[Messages.DARTS, {roomSound: {source: {x: 138, y: 135.5}, miss}}]]);
    expect(near.send.mock.calls).toEqual(packets);
    expect(far.send.mock.calls).toEqual(packets);
    for (const listener of [a.player, b.player, watching.player, dead, bot, joining, disconnected, outside]) {
        expect(listener.send).not.toHaveBeenCalled();
    }
    expect(floor.at(-1).impact.lastThrow.name).toBe('Miss');
    expect(watching.state.game.lastThrow.name).toBe('Miss');
});

test('the board clears between visits, announces busts and rotates seats after a leg break', () => {
    const {room, visit, advance, floor} = fixture();
    const {a, b} = openLeg(visit, advance);
    const watcher = visit(3);
    for (let i = 0; i < 3; i++) {
        advance(500);
        a.throwAt(0, -61.5);
    }
    expect(watcher.state.game).toMatchObject({marks: [], pending: [1], scores: [121, 301]});
    expect(floor.at(-1)).toMatchObject({marks: [], impact: {lastThrow: {seat: 0, visitTotal: 180}}});
    advance(30000);
    a.throwAt(0, -61.5);
    advance(500);
    a.throwAt(0, -61.5);
    expect(b.state.game).toMatchObject({event: 'bust', scores: [121, 301], marks: [], lastThrow: {bust: 'left one'}});
    room.game.start = room.game.scores[1] = 40;
    advance(500);
    b.throwAt(0, -96);
    expect(a.state.game).toMatchObject({phase: 'break', wins: [0, 1], legWinner: 1, result: ''});
    advance(3999);
    b.do('rematch');
    b.throwAt(0, 0);
    expect(b.state.game.phase).toBe('break');
    advance(1);
    expect(watcher.state.game).toMatchObject({
        phase: 'leg', leg: 2, opener: 1, wins: [0, 1], scores: [301, 301], marks: [], lastThrow: null
    });
    expect(watcher.state.remaining).toBe(30000);
    expect(floor.at(-1).marks).toEqual([]);
});

test('the world records one completed card even with duplicates and a late response after replay', async () => {
    const {visit, advance, platform} = fixture();
    const a = visit(1);
    a.do('solo');
    const b = visit(2);
    let done;
    platform.recordMinigameScore.mockReturnValueOnce(new Promise(resolve => {done = resolve;}));
    for (let i = 0; i < 9; i++) {
        a.throwAt(i >= 3 && i < 6 ? -19.5 : 0, i < 3 ? -61.5 : i < 6 ? 58.5 : 0);
        advance(1000);
    }
    a.throwAt(0, 0);
    expect(platform.recordMinigameScore).toHaveBeenCalledTimes(1);
    expect(platform.recordMinigameScore).toHaveBeenCalledWith('darts.nexus-nine', expect.stringMatching(/^[0-9a-f-]{36}$/), 'nft1', 501);
    const board = boards.get('darts.nexus-nine');
    expect(board.source).toBe('server');
    expect(acceptsScore(board, 501)).toBe(true);
    expect(acceptsScore(board, 502)).toBe(false);
    a.do('rematch');
    a.do('throw', {revision: 0, horizontalMs: 0, verticalMs: 0});
    done();
    await Promise.resolve();
    expect(a.state.saved).toBeUndefined();
    expect(a.state.game.card).toEqual([]);
    expect(b.state.game.card).toEqual([]);
});

test('the same Looper can return, after 30 seconds a disconnected seat forfeits', () => {
    const {visit, room, advance} = fixture();
    const {a, b} = openLeg(visit, advance);
    a.throwAt(0, -61.5);
    room.leave(a.player, true);
    advance(29000);
    expect(visit(3).state.seat).toBe(-1);
    const returned = visit(1);
    expect(returned.state).toMatchObject({seat: 0, game: {scores: [241, 301], darts: 1}});
    b.disconnect();
    advance(30000);
    expect(returned.state.game).toMatchObject({winner: 0, result: 'forfeit'});
});

test('a spectator with priority takes the open seat when a player switches to solo', () => {
    const {visit} = fixture();
    const a = visit(1), b = visit(2), watcher = visit(3);
    watcher.do('next');
    b.do('solo');
    expect(watcher.state).toMatchObject({mode: 'match', seat: 0, names: ['Looper 3', 'Looper 1']});
    expect(a.state.seat).toBe(1);
    expect(b.state.mode).toBe('solo');
});

test('unattended opening contestants free the board for queued arrivals', () => {
    const {visit, advance} = fixture();
    const a = visit(1), b = visit(2), watcher = visit(3);
    watcher.do('next');
    advance(30000);
    expect(b.state.game.pending).toEqual([1]);
    advance(30000);
    expect(a.state.mode).toBe('solo');
    expect(watcher.state.mode).toBe('waiting');
    expect(visit(4).state.seat).toBe(1);
});

test('the host can choose a larger match and a single leg, rematch requires all remaining players', () => {
    const {visit, advance, room} = fixture();
    const a = visit(1);
    a.do('count');
    const b = visit(2);
    b.do('format');
    expect(a.state.bestOf).toBe(3);
    a.do('format');
    expect(b.state.bestOf).toBe(1);
    const c = visit(3);
    a.throwAt(39, 0);
    advance(500);
    b.throwAt(0, 0);
    advance(500);
    c.throwAt(0, -78);
    expect(a.state.game.opener).toBe(1);
    room.game.start = room.game.scores[1] = 40;
    advance(1000);
    b.throwAt(0, -96);
    a.do('rematch');
    b.do('rematch');
    expect(c.state.game.result).toBe('checkout');
    c.do('rematch');
    expect(a.state.game).toMatchObject({phase: 'leg', opener: 2, scores: [301, 301, 301], marks: []});
});

test.each(['clock', 'cricket', 'order'])('two devices join %s, share three darts and see a clean next turn', variant => {
    const {visit, advance} = fixture();
    const first = visit();
    first.do('board', {variant});
    const second = visit();
    expect(second.state.game).toMatchObject({variant, phase: 'race', pending: [0, 1]});
    first.throwAt(19.5, -58.5);
    expect(second.state.game).toEqual(first.state.game);
    advance(500);
    first.throwAt(0, -61.5);
    advance(500);
    first.throwAt(0, 0);
    expect(second.state.game).toMatchObject({marks: [], pending: [1], serial: 3});
    second.do('board', {variant: '301'});
    expect(first.state.offer).toBe('301');
    expect(first.state.game.variant).toBe(variant);
    first.do('board', {variant: '301'});
    expect(second.state.game).toMatchObject({variant: '301', phase: 'opening', serial: 0});
});

test('CPU only throws for its own seat and stops immediately on switching to a solo round', () => {
    const {visit, advance} = fixture();
    const a = visit();
    a.do('cpu', {variant: '301'});
    a.throwAt(0, -78);
    expect(a.state).toMatchObject({mode: 'cpu', game: {serial: 1, pending: [1]}});
    advance(500);
    a.throwAt(0, 0);
    expect(a.state.game.serial).toBe(1);
    advance(1100);
    expect(a.state.game.lastThrow.seat).toBe(1);
    expect(a.state.game.phase).toBe('leg');
    a.do('solo', {variant: '301'});
    advance(35000);
    expect(a.state.game).toMatchObject({phase: 'leg', serial: 0, scores: [301]});
    expect(visit().state.mode).toBe('waiting');
});

test('when the rematch window closes, only consenting players remain on the board', () => {
    const {visit, room, advance} = fixture();
    const {a, b} = openLeg(visit, advance);
    room.game.bestOf = 1;
    room.game.start = room.game.scores[0] = 40;
    a.throwAt(0, -96);
    a.do('rematch');
    advance(30000);
    expect(a.state.mode).toBe('waiting');
    expect(b.state.mode).toBe('solo');
    expect(visit(3).state.names).toEqual(['Looper 1', 'Looper 3']);
});

test('invalid game selections are ignored and a guest cannot shrink a larger waiting board', () => {
    const {visit} = fixture();
    const host = visit(1);
    host.do('board', {variant: {toString: null}});
    host.do('solo', {variant: ['cricket']});
    expect(host.state).toMatchObject({mode: 'waiting', variant: '301'});
    host.do('count');
    const second = visit(2);
    second.do('board', {variant: 'order'});
    expect(host.state).toMatchObject({mode: 'waiting', size: 3, variant: '301'});
    expect(visit(3).state.mode).toBe('match');
});

test('darts chat only reaches occupied human seats, not visitors or practice', () => {
    const {visit} = fixture();
    const a = visit(1);
    a.do('chat', {text: 'No opponent', scope: a.state.chatScope});
    expect(a.chats).toEqual([]);
    const b = visit(2), visitor = visit(3);
    const scope = a.state.chatScope;
    expect(b.state.chatScope).toBe(scope);
    expect(visitor.state.chatScope).toBeNull();
    visitor.do('chat', {text: 'Not seated', scope});
    expect(a.chats).toEqual([]);
    a.do('chat', {text: 'Good game', scope});
    expect(a.chats).toEqual([{author: 'Looper 1', text: 'Good game', mine: true}]);
    expect(b.chats).toEqual([{author: 'Looper 1', text: 'Good game', mine: false}]);
    expect(visitor.chats).toEqual([]);
    a.do('solo');
    a.do('chat', {text: 'From practice', scope});
    expect(b.chats).toHaveLength(1);
});
