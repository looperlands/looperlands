global.Types = {};
const DartsRoom = require('./darts');
const {Messages} = require('../../shared/js/gametypes');
const {boards, acceptsScore} = require('../js/minigameboards');

function fixture() {
    const floor = [];
    const world = {map: {getGroupIdFromPosition: () => 'arcade'},
        pushToAdjacentGroups: (_, message) => floor.push(structuredClone(message.serialize()[1].floor))};
    const room = new DartsRoom(world, {x: 137, y: 136, w: 2, h: 3});
    const platform = {recordMinigameScore: jest.fn().mockResolvedValue({accepted: true})};
    function visit(id, x = 137) {
        const player = {id, walletId: 'wallet' + id, nftId: 'nft' + id, name: 'Looper ' + id, x, y: 138, isBot: () => false,
            send: ([type, data]) => {
                expect(type).toBe(Messages.DARTS);
                player.state = structuredClone(data);
            }};
        player.do = (action, x = 0, y = 0, held = 960, revision = player.state?.revision ?? 0) =>
            room.command(player, [Messages.DARTS, action, revision, x, y, held], platform);
        player.do('open');
        return player;
    }
    const advance = ms => {jest.advanceTimersByTime(ms); room.tick();};
    return {room, visit, advance, floor, platform};
}

beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());

test('a player at the board owns each committed dart, stale inputs and spectators cannot score', () => {
    const {visit, advance, floor, platform} = fixture();
    const a = visit(1), b = visit(2), spectator = visit(3), outside = visit(4, 140);
    expect(outside.state.unavailable).toBe(true);
    a.do('throw', NaN);
    a.do('throw', 111);
    expect(a.state.game).toBeNull();
    a.do('join');
    b.do('join');
    b.do('start');
    expect(a.state.game).toBeNull();
    a.do('start');
    const initial = a.state.revision;
    b.do('throw');
    spectator.do('throw');
    expect(a.state.game.marks).toHaveLength(0);
    a.do('throw');
    advance(500);
    b.do('throw', 40, 0, 960, initial);
    expect(a.state.game.marks).toHaveLength(1);
    b.do('throw', 40);
    expect(b.state.game.phase).toBe('leg');
    advance(500);
    a.do('throw', 0, -61, 815);
    expect(spectator.state.game).toEqual(a.state.game);
    expect(a.state.game.scores).toEqual([241, 301]);
    expect(floor.at(-1).marks).toEqual(a.state.game.marks);
    expect(JSON.stringify(spectator.state)).not.toMatch(/wallet|nft|held|timing|aim/);
    expect(platform.recordMinigameScore).not.toHaveBeenCalled();
    advance(29500);
    expect(spectator.state.game).toMatchObject({event: 'timeout', pending: [1]});
});

test('one server result per completed card, even with duplicate delivery or a quick restart', async () => {
    const {visit, advance, platform} = fixture();
    const a = visit(1);
    let done;
    platform.recordMinigameScore.mockReturnValueOnce(new Promise(resolve => {done = resolve;}));
    for (let i = 0; i < 9; i++) {
        a.do('throw', i < 3 ? 0 : i < 6 ? -19 : 0, i < 3 ? -61 : i < 6 ? 58 : 0, 960 + 145 * Math.sin(i * 2.4));
        advance(1000);
    }
    a.do('throw');
    expect(platform.recordMinigameScore).toHaveBeenCalledTimes(1);
    expect(platform.recordMinigameScore).toHaveBeenCalledWith('darts.nexus-nine', expect.stringMatching(/^[0-9a-f-]{36}$/), 'nft1', 501);
    const board = boards.get('darts.nexus-nine');
    expect(board.source).toBe('server');
    expect(acceptsScore(board, 501)).toBe(true);
    expect(acceptsScore(board, 502)).toBe(false);
    a.do('rematch');
    done();
    await Promise.resolve();
    expect(a.state.saved).toBeUndefined();
    expect(a.state.game.card).toEqual([]);
    a.do('back');
    expect(a.state.game).toBeNull();
});

test('rejoin needs the same Looper and wallet, then a timed-out seat forfeits while the others continue', () => {
    const {visit, room, advance} = fixture();
    const a = visit(1), b = visit(2), c = visit(3);
    for (const player of [a, b, c]) player.do('join');
    a.do('start');
    room.disconnect(a);
    advance(29000);
    const other = visit(4);
    other.walletId = a.walletId;
    other.do('open');
    expect(other.state.seat).toBe(-1);
    const returned = visit(1);
    expect(returned.state.seat).toBe(0);
    returned.do('throw');
    room.disconnect(b);
    advance(30000);
    expect(c.state.game).toMatchObject({out: [1], pending: [2], winner: null});
    expect(visit(2).state.seat).toBe(-1);
    c.do('leave');
    expect(returned.state.game).toMatchObject({winner: 0, result: 'forfeit'});
});

test('a queued guest gets first refusal when the player leaves, and walking away frees the fixture', () => {
    const {visit, room, advance, platform} = fixture();
    const a = visit(1), b = visit(2), c = visit(3);
    a.do('throw');
    b.do('next');
    a.do('leave');
    c.do('join');
    expect(c.state.names).toEqual([]);
    b.do('join');
    expect(c.state.names).toEqual([b.name]);
    b.x = 145;
    room.tick();
    c.do('throw');
    expect(c.state.seat).toBe(0);
    advance(90000);
    expect(c.state.game).toBeNull();
    expect(platform.recordMinigameScore).not.toHaveBeenCalled();
});

test('an unattended opening frees the board after everyone times out', () => {
    const {visit, advance} = fixture();
    const a = visit(1), b = visit(2), spectator = visit(3);
    a.do('join');
    b.do('join');
    a.do('start');
    spectator.do('next');
    advance(30000);
    expect(b.state.game.pending).toEqual([1]);
    advance(30000);
    expect(spectator.state.game).toBeNull();
    spectator.do('throw');
    expect(spectator.state.game.phase).toBe('solo');
});

test('a rematch needs all players and rotates from the actual winning opening bull', () => {
    const {visit, advance, room} = fixture();
    const a = visit(1), b = visit(2);
    a.do('join');
    b.do('join');
    a.do('start');
    a.do('throw', 40);
    advance(1000);
    b.do('throw');
    expect(a.state.game.opener).toBe(1);
    room.game.start = room.game.scores[1] = 40;
    advance(1000);
    b.do('throw', 0, -96, 815);
    a.do('rematch');
    expect(b.state.game.result).toBe('checkout');
    b.do('rematch');
    expect(a.state.game).toMatchObject({phase: 'leg', opener: 0, scores: [301, 301], marks: []});
});
