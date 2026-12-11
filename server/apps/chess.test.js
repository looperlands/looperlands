global.Types = {};
const ChessRoom = require('./chess');
const {Chess} = require('chess.js');
const {Messages} = require('../../shared/js/gametypes');
const serverMap = require('../maps/world_server_duckville.json');

function table() {
    let now = 0;
    const room = ChessRoom.fromMap({map: serverMap});
    room.clock = () => now;
    const player = (id, x, y = 141) => ({id: x, sessionId: id, name: id, x, y, hasEnteredGame: true,
        isBot: () => false, send: jest.fn()});
    const white = player('Alice', 144);
    const black = player('Bob', 147);
    const enter = p => room.command(p, 'open', '');
    const move = (p, value) => room.command(p, 'move', value);
    const state = p => p.send.mock.calls.at(-1)?.[0][1];
    return {room, white, black, player, enter, move, state, advance: ms => { now += ms; room.tick(); }};
}

test('joins by map chair and rejects unrelated outsiders, bots and occupied chairs', () => {
    const {white, black, player, enter, move, state, room} = table();
    const outside = player('Far away', 148);
    enter(outside);
    expect(state(outside).unavailable).toMatch(/chairs/);
    const bot = {...player('Bot', 144), isBot: () => true};
    enter(bot);
    expect(state(bot).unavailable).toBeTruthy();
    enter(white);
    expect(white.send.mock.calls.at(-1)[0][0]).toBe(Messages.CHESS);
    expect(state(white)).toMatchObject({colour: 'w', started: false, legal: []});
    const third = player('Spectator', 144);
    enter(third);
    expect(state(third).unavailable).toMatch(/busy/);
    expect(JSON.stringify(state(white))).not.toContain('sessionId');
    enter(black);
    const seats = {
        w: {name: 'Alice', connected: true, entityId: white.id},
        b: {name: 'Bob', connected: true, entityId: black.id}
    };
    expect(state(black)).toMatchObject({colour: 'b', started: true, legal: []});
    expect(state(black).seats).toEqual(seats);
    expect(state(white).seats).toEqual(seats);
    move(third, 'e2e4');
    expect(room.game.get('e2')).toMatchObject({type: 'p'});
});

test('server rejects illegal or out-of-turn play, then sends one checkmate result to both', () => {
    const {white, black, enter, move, state, room} = table();
    enter(white); enter(black);
    move(white, 'e2e5');
    expect(state(white).error).toMatch(/not legal/);
    move(black, 'e7e5');
    expect(room.game.get('e7')).toMatchObject({type: 'p'});
    move(white, 'f2f3'); move(black, 'e7e5'); move(white, 'g2g4'); move(black, 'd8h4');
    expect(state(white).result).toEqual({winner: 'b', reason: 'checkmate'});
    expect(state(black).result).toEqual(state(white).result);
    const fen = state(white).fen;
    move(white, 'e2e3');
    expect(room.game.fen()).toBe(fen);
});

test.each([
    ['r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1', 'e1g1', 'f1', 'r'],
    ['4k3/8/8/3pP3/8/8/8/R3K3 w - d6 0 1', 'e5d6', 'd6', 'p'],
    ['4k3/P7/8/8/8/8/8/4K3 w - - 0 1', 'a7a8n', 'a8', 'n']
])('accepts standard special moves from %s', (fen, command, destination, piece) => {
    const {white, black, enter, move, state, room} = table();
    room.game = new Chess(fen);
    enter(white); enter(black);
    expect(state(white).legal).toContain(command);
    move(white, command);
    expect(room.game.get(destination)).toMatchObject({type: piece, color: 'w'});
    if (command === 'e5d6') expect(room.game.get('d5')).toBeUndefined();
    if (command === 'a7a8n') expect(state(black).result).toEqual({winner: null, reason: 'insufficient material'});
});

test('accepts a repetition claim after the same position returns three times', () => {
    const {white, black, enter, move, state, room} = table();
    enter(white); enter(black);
    for (let n = 0; n < 2; n++) {
        move(white, 'g1f3'); move(black, 'g8f6'); move(white, 'f3g1'); move(black, 'f6g8');
    }
    expect(state(white).canClaimDraw).toBe(true);
    room.command(black, 'claim', '');
    expect(state(white).result).toBeNull();
    room.command(white, 'claim', '');
    expect(state(black).result).toEqual({winner: null, reason: 'repetition'});
});

test('holds the original rematch seat for its reconnecting session; expiry awards opponent', () => {
    const {white, black, player, enter, move, state, room, advance} = table();
    enter(white); enter(black); move(white, 'e2e4');
    white.disconnected = true;
    room.forget(white);
    expect(state(black).seats.w).toEqual({name: 'Alice', connected: false, entityId: white.id});
    enter(player('Stranger', 144));
    const resumed = {...player('Alice', 144), id: 203};
    advance(30000); enter(resumed);
    expect(room.game.get('e4')).toMatchObject({type: 'p'});
    expect(state(black).seats.w).toEqual({name: 'Alice', connected: true, entityId: 203});
    resumed.disconnected = true;
    room.forget(resumed);
    advance(60001);
    expect(state(black).result).toEqual({winner: 'b', reason: 'disconnect'});
    expect(state(black).seats.w).toBeNull();
});

test('leaving a chair ends the game and clears once both leave', () => {
    const {white, black, enter, state, room} = table();
    enter(white); enter(black); room.command(white, 'leave', '');
    expect(state(black).result).toEqual({winner: 'b', reason: 'resignation'});
    room.command(black, 'leave', '');
    enter(white);
    expect(state(white)).toMatchObject({started: false, result: null});
});

test('chess chat ignores the turn, rejects outsiders and stops when a chair is vacated', () => {
    const {room, white, black, player, enter, state} = table();
    enter(white);
    room.talk(white, 'Waiting', state(white).chatScope);
    expect(state(white).chat).toBeUndefined();
    enter(black);
    const scope = state(black).chatScope;
    room.talk(player('Visitor', 145), 'Outside', scope);
    expect(state(white).chat).toBeUndefined();
    room.talk(black, 'Good luck', scope);
    expect(state(white).chat).toEqual({author: 'Bob', text: 'Good luck', mine: false});
    expect(state(black).chat.mine).toBe(true);
    room.command(black, 'leave', '');
    room.talk(white, 'Not delivered', scope);
    expect(state(white).chat).toBeUndefined();
});

test('only accepted human moves make distinct cues for present bystanders in the exact arcade scene', () => {
    const {white, black, player, enter, move, room, advance} = table();
    const nearby = player('Nearby', 145, 138);
    const farSameScene = player('Far', 126, 149);
    const otherArcadeFloor = player('Other floor', 124, 141);
    const nextScene = player('Next scene', 151, 141);
    const dead = {...player('Dead', 145, 138), isDead: true};
    const disconnected = {...player('Disconnected', 145, 138), disconnected: true};
    const bot = {...player('Bot', 145, 138), isBot: () => true};
    const notEntered = {...player('Still loading', 145, 138), hasEnteredGame: false};
    const list = [white, black, nearby, farSameScene, otherArcadeFloor, nextScene, dead, disconnected, bot, notEntered];
    const getSceneAt = require('../js/map').prototype.getSceneAt.bind(serverMap);
    room.world = {id: 'world_duckville', map: {getSceneAt}, players: Object.fromEntries(list.map(listener => [listener.name, listener]))};
    const cues = listener => listener.send.mock.calls.flatMap(([packet]) =>
        packet[0] === Messages.CHESS && packet[1].type === 'spectator-cue' ? [packet[1].captured] : []);

    enter(white);
    move(white, 'e2e4');
    expect(cues(nearby)).toEqual([]);
    enter(black);
    move(nearby, 'e2e4');
    move(black, 'd7d5'); // out of turn
    move(white, 'e2e5'); // illegal
    expect(cues(nearby)).toEqual([]);

    move(white, 'e2e4'); // ordinary tap
    move(black, 'd7d5'); // within the sound rate limit
    advance(200);
    move(white, 'e4d5'); // harder double knock
    for (const listener of [nearby, farSameScene]) expect(cues(listener)).toEqual([false, true]);
    const floor = nearby.send.mock.calls.at(-1)[0][1];
    expect(floor).toEqual({type: 'spectator-cue', captured: true,
        position: 'rnbqkbnr/ppp1pppp/8/3P4/8/8/PPPP1PPP/RNBQKBNR', from: 'e4', to: 'd5'});
    for (const listener of list.filter(p => p !== nearby && p !== farSameScene)) expect(cues(listener)).toEqual([]);
});
