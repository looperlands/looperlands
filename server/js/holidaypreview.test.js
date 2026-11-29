const {installHolidayPreview, createTicketAdmission} = require('./holidaypreview');
const origin = 'https://game.example';
const christmas = 'https://christmas.example';
const newYear = 'https://new-year.example';
const password = 'preview-fixture-key-for-test-only';

function setup(env = {}) {
    const app = {post: jest.fn()};
    installHolidayPreview(app, {
        appUrl: origin, hasActiveSession: id => ['tester', 'another-wallet'].includes(id),
        env: {HOLIDAY_PREVIEW_PASSWORD: password, HOLIDAY_PREVIEW_CHRISTMAS_URL: christmas,
            HOLIDAY_PREVIEW_NEW_YEAR_URL: newYear, ...env}
    });
    return app.post.mock.calls[0]?.[1];
}

function call(handler, {sessionId = 'tester', pack = 'christmas', issuer = origin} = {}) {
    const req = {params: {sessionId}, headers: {origin: issuer}, body: {pack}};
    const res = {set: jest.fn(), sendStatus: jest.fn(), json: jest.fn()};
    handler(req, res);
    return res;
}

test('every active game session can request a preview ticket from its game origin', () => {
    expect(setup({HOLIDAY_PREVIEW_PASSWORD: ''})).toBeUndefined();
    const route = setup();
    for (const params of [{sessionId: 'expired'}, {issuer: 'https://other.example'}]) {
        const res = call(route, params);
        expect(res.sendStatus).toHaveBeenCalledWith(403);
        expect(res.json).not.toHaveBeenCalled();
    }
    expect(call(route, {sessionId: 'another-wallet'}).json).toHaveBeenCalledWith(expect.objectContaining({url: christmas + '/holiday/join'}));
    expect(call(route, {pack: 'halloween'}).sendStatus).toHaveBeenCalledWith(404);
});

test('tickets can be redeemed once, from their issuing host and by the requested pack', () => {
    const result = call(setup(), {pack: 'new-year'});
    expect(result.set).toHaveBeenCalledWith('Cache-Control', 'no-store');
    const [{url, ticket}] = result.json.mock.calls[0];
    expect(url).toBe(newYear + '/holiday/join');
    const redeem = createTicketAdmission(password, newYear);
    expect(createTicketAdmission(password, christmas)(ticket, origin)).toBe(false);
    expect(redeem(ticket, christmas)).toBe(false);
    expect(redeem('x' + ticket, origin)).toBe(false);
    expect(redeem(ticket, origin)).toBe(true);
    expect(redeem(ticket, origin)).toBe(false);
});

test('expired tickets can no longer sign in', () => {
    const [{ticket}] = call(setup()).json.mock.calls[0];
    const afterExpiry = Date.now() + 61_000;
    const clock = jest.spyOn(Date, 'now').mockReturnValue(afterExpiry);
    try { expect(createTicketAdmission(password, christmas)(ticket, origin)).toBe(false); }
    finally { clock.mockRestore(); }
});
