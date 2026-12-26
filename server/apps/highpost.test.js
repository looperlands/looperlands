global.Types = {};
const HighPostTable = require('./highpost');
const { HighPostRules, score } = require('./highpost-rules');
const { createCards, deal, drawChosen, project } = require('./cardpiles');

const trigger = {x: 16, y: 758, w: 5, h: 1, minigame: 'highpost'};
function visitor(name, sessionId = name) {
    return {name, sessionId, x:18, y:758, hasEnteredGame: true, isBot: () => false,
        inbox: [], send(message) { this.inbox.push(message[1]); }};
}
function setup() {
    let time = 0;
    return {table: new HighPostTable(trigger, () => time), advance: ms => { time += ms; }};
}

test('reusable deck keeps identities unique and allows only explicitly approved selections', () => {
    const cards = createCards(2);
    expect(new Set(cards.map(card => card.id)).size).toBe(108);
    expect(deal(cards, 1)[0].draw).toHaveLength(108);
    expect(deal(cards, 4).map(s => s.draw.length)).toEqual([27,27,27,27]);
    expect(drawChosen(cards, 14, () => false)).toBeUndefined();
    expect(cards).toHaveLength(108);
    expect(drawChosen(cards, 14, () => true).id).toBe(14);
    expect(project(cards[0], false)).toEqual({face:null});
    expect(createCards().reduce((sum, card) => sum + score(card), 0)).toBe(446);
});

test('both authenticated players commit before reveal; spectators never get private cards', () => {
    const {table} = setup();
    const [a,b,c] = ['A','B','C'].map(n => visitor(n));
    const remote = {...visitor('Remote'), x:80};
    table.command(remote, 'join');
    expect(remote.inbox.at(-1).unavailable).toMatch(/card table/);
    table.command(a, 'join');
    table.command(b, 'join');
    table.command(c, 'open');
    const card = a.inbox.at(-1).active.seats[0].hand[0];
    const other = b.inbox.at(-1).active.seats[1].hand[0];
    table.command(a, 'ready', other.id);
    expect(table.game.intent[0]).toBeNull();
    table.command(a, 'ready', card.id);
    expect(b.inbox.at(-1).active.seats[0].hand).toEqual([{face:null},{face:null}]);
    expect(c.inbox.at(-1).active.last).toBeNull();
    table.command(c, 'ready', other.id);
    expect(table.game.intent[1]).toBeNull();
    table.command(b, 'ready', other.id);
    expect(c.inbox.at(-1).active.last.shown).toEqual([card,other]);
    expect(c.inbox.at(-1).active.roundCount).toBe(1);
});

test.each(['join', 'join-classic'])('%s enters the final round at five minutes', action => {
    const {table, advance} = setup();
    table.command(visitor('A'), action);
    table.command(visitor('B'), action);
    expect(table.snapshot(0).secondsRemaining).toBe(300);
    advance(299_999);
    table.tick();
    expect(table.game.lastRound).toBe(false);
    expect(table.snapshot(1).secondsRemaining).toBe(1);
    advance(1);
    table.tick();
    expect(table.game.lastRound).toBe(true);
    expect(table.snapshot(0).secondsRemaining).toBe(0);
});

test('Classic flips both top cards on the same tap against the CPU', () => {
    const {table} = setup();
    const a = visitor('A');
    table.command(a, 'join-classic');
    table.command(a, 'cpu');
    table.command(a, 'ready');
    const {active} = a.inbox.at(-1);
    expect(active.roundCount).toBe(1);
    expect(active.last.shown.every(card => Number.isInteger(card.face))).toBe(true);
    expect(active.seats.some(s => s.ready)).toBe(false);
});

test('CPU reveal has pacing and Last Round resolves in bounded time', () => {
    const {table,advance} = setup();
    const a = visitor('A');
    table.command(a, 'join');
    table.command(a, 'cpu');
    table.command(a, 'ready', table.game.players[0].hand[0].id);
    advance(1000);
    table.tick();
    expect(table.game.roundCount).toBe(0);
    advance(100);
    table.tick();
    expect(table.game.roundCount).toBe(1);
    advance(5 * 60_000);
    for(let i=0;!table.game.result && i<54;i++) {
        advance(1100);
        table.tick();
    }
    expect(table.game.result?.reason).toMatch(/time|exhausted/);
});

test('a fresh authenticated session can only reclaim an unexpired seat belonging to the same wallet and Looper', () => {
    const {table,advance} = setup();
    const a = Object.assign(visitor('A'), {walletId:'wallet-a:avatar', nftId:'nft-a'});
    const b = Object.assign(visitor('B'), {walletId:'wallet-b', nftId:'nft-b'});
    const aAgain = Object.assign(visitor('A2','fresh-a'), {walletId:'WALLET-A',nftId:'nft-a'});
    const wrongWallet = Object.assign(visitor('Imposter'), {walletId:'wallet-imposter',nftId:'nft-a'});
    const wrongLooper = Object.assign(visitor('Alternate'), {walletId:'wallet-a',nftId:'nft-alt'});
    table.command(a, 'join');
    table.command(b, 'join');
    const original = table.game;
    table.command(aAgain,'open');
    expect(table.seats[0].player).toBe(a);
    table.forget(a);
    table.command(wrongWallet,'open');
    table.command(wrongLooper,'open');
    expect(table.seats[0].player).toBeNull();
    table.settlement = {manualReveals: 1};
    table.command(aAgain, 'open');
    expect(table.seats[0].player).toBe(aAgain);
    expect(table.game).toBe(original);
    expect(table.settlement).toBeNull();
    table.forget(aAgain);
    advance(60_001);
    table.command(a, 'open'); // Even before the next tick, an expired seat cannot be reclaimed.
    expect(table.seats[0].player).toBeNull();
    table.tick();
    expect(table.game).toBeNull();
});

test.each(['join', 'join-classic'])('%s shows both seats the whole stack only after a player wins it', action => {
    const {table} = setup();
    const a = visitor('A'), b = visitor('B');
    table.command(a, action);
    table.command(b, action);
    const piles = [[5, 6, 12, 0, 3], [18, 19, 24, 15, 16]].map(faces => ({
        draw: faces.map(face => ({face, id: face})), hand: [], won: []
    }));
    table.game = new HighPostRules({piles, strategic: action === 'join'});
    table.command(a, 'ready', 3);
    table.command(b, 'ready', 16);
    expect(table.game.pot).toHaveLength(2);
    table.command(a, 'ready', 0);
    for (const player of [a, b]) {
        expect(player.inbox.at(-1).active.last.stack.map(c => c.face)).toEqual([3, 16]);
    }
    table.command(b, 'ready', 15);
    for (const player of [a, b]) {
        const {active, seat} = player.inbox.at(-1);
        expect(active.last.winner).toBe(0);
        const stack = active.last.stack;
        expect(stack.map(c => c.face)).toEqual(action === 'join' ? [3, 16, 6, 19, 0, 15] : [3, 16, 0, 15, 12, 24]);
        expect(stack.map(c => c.blind)).toEqual([false, false, true, true, false, false]);
        expect(active.seats[1 - seat].hand.every(c => c.face === null)).toBe(true);
    }
});

test('a second tie keeps every blind card private until the entire stack is awarded', () => {
    const piles = [[0, 4, 10, 3, 12], [14, 18, 23, 17, 25]].map(faces => ({
        draw: faces.map(face => ({face, id: face})), hand: [], won: []
    }));
    const game = new HighPostRules({piles});
    const flip = () => { game.ready(0); game.ready(1); };
    flip();
    flip();
    const before = game.snapshot().last;
    for (const seat of [0, 1, -1]) {
        const {last, potSize} = game.snapshot(seat);
        expect(potSize).toBe(6);
        expect(last.winner).toBeNull();
        expect(last.stack.map(c => c.face)).toEqual([12, 25, null, null, 10, 23]);
        expect(last.stack.filter(c => c.blind)).toEqual([
            {seat: 0, face: null, blind: true}, {seat: 1, face: null, blind: true}
        ]);
    }
    flip();
    for (const seat of [0, 1, -1]) {
        const {last, potSize} = game.snapshot(seat);
        expect(last.winner).toBe(0);
        expect(potSize).toBe(0);
        expect(last.stack.map(c => c.face)).toEqual([12, 25, 3, 17, 10, 23, 4, 18, 0, 14]);
    }
    expect(before.stack.map(c => c.face)).toEqual([12, 25, null, null, 10, 23]);
});

test('a tied last round waits for another reveal before awarding the pot and counting points', () => {
    const card = face => ({id: face, face});
    const piles = [
        {draw:[card(3),card(1)], won:[],hand:[]},
        {draw:[card(4),card(14)], won:[],hand:[]}
    ];
    const game = new HighPostRules({piles});
    game.lastRound = true;
    game.ready(0);
    game.ready(1);
    expect(game.result).toBeNull();
    expect(game.pot).toHaveLength(2);
    game.ready(0);
    game.ready(1);
    expect(game.result).toEqual({winner:1,reason:'exhausted',points:[0,13],roundCount:2});
});

test('a full-deck standoff restores the tie pile to its original owners', () => {
    const byRank = new Map();
    for (const card of createCards()) {
        const rank = score(card);
        if (!byRank.has(rank)) byRank.set(rank, []);
        byRank.get(rank).push(card);
    }
    const piles = [0, 1].map(seat => ({
        draw: [...byRank.values()].flatMap(cards => cards.slice(seat * cards.length / 2, (seat + 1) * cards.length / 2)),
        won: [], hand: []
    }));
    const game = new HighPostRules({piles});
    game.lastRound = true;
    for (let flip = 0; flip < 28 && !game.result; flip++) {
        game.ready(0);
        game.ready(1);
    }
    expect(game.result).toMatchObject({winner:null, reason:'standoff', points:[223,223]});
    expect(game.snapshot().potSize).toBe(0);
    expect(new Set(piles.flatMap(pile => pile.won.map(card => card.id))).size).toBe(54);
});

test('actual table settlement publishes both completed human scores only when the board is enabled', () => {
    const {boards,highPostBoard} = require('../js/minigameboards');
    const before = boards.get(highPostBoard);
    boards.set(highPostBoard, {min:0,max:446});
    try {
        const {table,advance} = setup();
        const a = Object.assign(visitor('A'), {nftId:'nft-a',walletId:'wallet-a'});
        const b = Object.assign(visitor('B'), {nftId:'nft-b',walletId:'wallet-b'});
        const platform = {recordMinigameScore:jest.fn().mockResolvedValue({accepted:true})};
        table.command(a,'join',-1,platform);
        table.command(b,'join',-1,platform);
        table.command(a,'ready',table.game.players[0].hand[0].id);
        table.command(b,'ready',table.game.players[1].hand[0].id);
        expect(platform.recordMinigameScore).not.toHaveBeenCalled();
        advance(5 * 60_000);
        for(let i=0;!table.game.result && i<54;i++) {
            advance(1100);
            table.tick();
        }
        expect(platform.recordMinigameScore).toHaveBeenCalledTimes(2);
        expect(platform.recordMinigameScore.mock.calls.map(call => call[2])).toEqual(['nft-a','nft-b']);
        advance(10_000);
        table.tick();
        expect(platform.recordMinigameScore).toHaveBeenCalledTimes(2);
    } finally {
        if (before) boards.set(highPostBoard, before);
        else boards.delete(highPostBoard);
    }
});

test('only a public reveal makes a sound near the Burrwood table', () => {
    const {triggers} = require('../maps/world_server_burrwood.json');
    const room = {};
    const near = visitor('near'), far = {...visitor('far'), x: 30}, outside = {...visitor('outside'), y: 757};
    near.send = jest.fn();
    const table = HighPostTable.fromMap({players: {near, far, outside},
        map: {triggers, getSceneAt: (x, y) => y === 758 ? room : null}});
    const a = visitor('a'), b = visitor('b');
    table.command(a, 'join');
    table.command(b, 'join');
    table.command(a, 'ready', a.inbox.at(-1).active.seats[0].hand[0].id);
    expect(near.send).not.toHaveBeenCalled();
    table.command(b, 'ready', b.inbox.at(-1).active.seats[1].hand[0].id);
    expect(near.send.mock.calls).toEqual([[[require('../../shared/js/gametypes').Messages.CABINET_CUE, 92007, 'reveal', 2]]]);
    expect(far.inbox).toEqual([]);
    expect(outside.inbox).toEqual([]);
});
