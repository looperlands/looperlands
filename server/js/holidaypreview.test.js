const {installHolidayPreview, npcForPreview} = require('./holidaypreview');
const origin = 'https://game.example';

function setup() {
    const app = {post: jest.fn()};
    const players = {one: {hasEnteredGame: true}, two: {hasEnteredGame: true}, stale: {hasEnteredGame: true, disconnected: true}};
    installHolidayPreview(app, {appUrl: origin, activePlayer: id => players[id]});
    return {route: app.post.mock.calls[0][1], players};
}

function call(handler, {sessionId = 'one', pack = 'christmas', issuer = origin} = {}) {
    const req = {params: {sessionId}, headers: {origin: issuer}, body: {pack}};
    const res = {set: jest.fn(), sendStatus: jest.fn(), json: jest.fn()};
    handler(req, res);
    return res;
}

test('every signed-in session can privately set and clear its own date with no preview server', () => {
    const {route, players} = setup();
    const liveTime = Date.now();
    const result = call(route);
    expect(result.set).toHaveBeenCalledWith('Cache-Control', 'no-store');
    expect(result.json).toHaveBeenCalledWith({label: 'Christmas preview active for this session.'});
    expect(new Date(players.one.holidayPreview.date).toISOString().slice(5, 10)).toBe('12-24');
    expect(players.two.holidayPreview).toBeUndefined();
    expect(Date.now()).toBeGreaterThanOrEqual(liveTime);

    const state = players.one.holidayPreview.session;
    state.gameData.choices.push('some-choice');
    const previousStart = players.one.holidayPreview.startedAt;
    jest.spyOn(Date, 'now').mockReturnValue(previousStart + 1000);
    try {
        call(route);
        expect(players.one.holidayPreview.session).toBe(state);
        expect(players.one.holidayPreview.startedAt).toBe(previousStart + 1000);
    } finally { Date.now.mockRestore(); }

    call(route, {sessionId: 'two', pack: 'new-year'});
    expect(new Date(players.two.holidayPreview.date).toISOString().slice(5, 10)).toBe('12-31');
    call(route, {pack: 'off'});
    expect(players.one.holidayPreview).toBeNull();
    expect(players.two.holidayPreview.pack).toBe('new-year');
});

test.each([
    ['christmas', 'WINTER_SILENT_LANDING', 'new-year', 'NEW_YEAR_PIPS_TOAST'],
    ['new-year', 'NEW_YEAR_PIPS_TOAST', 'christmas', 'WINTER_SILENT_LANDING']
])('switching from %s keeps both quests and equipment until preview ends', (first, firstQuest, second, secondQuest) => {
    const {route, players} = setup();
    call(route, {pack: first});
    const original = players.one.holidayPreview.session;
    original.currentNode = 'previous-dialogue';
    original.gameData.quests.COMPLETED = [{questKey: firstQuest, status: 'COMPLETED'}];
    original.gameData.choices.push('first-choice');
    original.selectedHit = null;
    call(route, {pack: second});
    const switched = players.one.holidayPreview.session;
    expect(switched.currentNode).toBeUndefined();
    expect(switched.gameData.choices).toEqual(['first-choice']);
    expect(switched.selectedHit).toBeNull();
    switched.gameData.quests.COMPLETED.push({questKey: secondQuest, status: 'COMPLETED'});
    switched.selectedHit = 'hit:first-snow';
    call(route, {pack: first});
    expect(players.one.holidayPreview.session.selectedHit).toBe('hit:first-snow');
    expect(players.one.holidayPreview.session.gameData.quests.COMPLETED.map(quest => quest.questKey))
        .toEqual([firstQuest, secondQuest]);

    call(route, {pack: 'off'});
    call(route, {pack: first});
    expect(players.one.holidayPreview.session.selectedHit).toBeUndefined();
    expect(players.one.holidayPreview.session.gameData.quests).toEqual({});
});

test('invalid commands and expired or foreign sessions leave all clocks alone', () => {
    const {route, players} = setup();
    for (const params of [{sessionId: 'expired'}, {sessionId: 'stale'}, {issuer: 'https://other.example'}]) {
        const res = call(route, params);
        expect(res.sendStatus).toHaveBeenCalledWith(403);
        expect(res.json).not.toHaveBeenCalled();
    }
    expect(call(route, {pack: 'halloween'}).sendStatus).toHaveBeenCalledWith(400);
    expect(players.one.holidayPreview).toBeUndefined();
});

test('preview interactions require the selected actor ID, nearby player and preview', () => {
    const npc = {id: 1001, kind: 9, x: 5, y: 6};
    const world = {scenes: {get: () => ({previewNpc: (_, id) => id === '1001' ? npc : null})}};
    const player = {hasEnteredGame: true, x: 5, y: 5, holidayPreview: {pack: 'christmas'}};
    expect(npcForPreview(world, player, '9', '1001')).toBe(npc);
    expect(npcForPreview(world, player, '8', '1001')).toBeNull();
    expect(npcForPreview(world, player, '9', '42')).toBeNull();
    expect(npcForPreview(world, {...player, x: 20}, '9', '1001')).toBeNull();
    expect(npcForPreview(world, {...player, holidayPreview: undefined}, '9', '1001')).toBeNull();
});
