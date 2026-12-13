const {avatarContext, chessPortrait, isGuestMessage, scoreSession} = require('./arcade');
const base = 'http://127.0.0.1:8026/';
const animations = {idle_up: {length: 2, row: 5}, walk_right: {length: 4, row: 1}};
function game(sprite = {}) {
    return {sessionId: 'secret-session', walletId: 'private-wallet', inventory: [1], player: {
        name: 'My Looper', nftId: 'avatar-id', sprite: {filepath: 'img/1/clotharmor.png', width: 32, height: 32, scale: 1, animationData: animations, ...sprite}
    }};
}
test('hands off appearance without credentials or inventory', () => {
    const context = avatarContext(game(), base);
    expect(context.name).toBe('My Looper');
    expect(context.avatar.src).toBe(base + 'img/1/clotharmor.png');
    expect(context.avatar.config.animations).toEqual(animations);
    expect(JSON.stringify(context)).not.toMatch(/secret-session|private-wallet|inventory|nftId/);
    context.avatar.config.animations.idle_up.row = 99;
    expect(animations.idle_up.row).toBe(5);
});
test('scaled world sheets preserve their source frames and normalize display size', () => {
    const result = avatarContext(game({scale: 3, filepath: 'img/3/clotharmor.png'}), base);
    expect(result.avatar.config.width).toBe(96);
    expect(result.avatar.config.width * result.avatar.config.scale).toBe(56);
});
test('NFTs use their 1x source even when the world renderer is scaled', () => {
    const result = avatarContext(game({dynamicNFT: true, scale: 3, filepath: 'https://assets.example/avatar.png'}), base);
    expect(result.avatar.config.width).toBe(32);
    expect(result.avatar.src).toBe('https://assets.example/avatar.png');
});
test('uses the normal armor sprite when the player exposes its renderer accessor', () => {
    const fixture = game();
    fixture.player.getArmorSprite = () => ({...fixture.player.sprite, filepath: 'img/1/goldenarmor.png'});
    expect(avatarContext(fixture, base).avatar.src).toContain('goldenarmor');
});
test('inherits disabled sound', () => {
    expect(avatarContext({...game(), audioManager: {enabled: false}}, base).muted).toBe(true);
});
test.each([{filepath: ''}, {width: 0}, {height: Infinity}, {filepath: 'javascript:alert(1)'}])('rejects unusable avatar before opening (%j)', sprite => {
    expect(() => avatarContext(game(sprite), base)).toThrow();
});
test('accepts messages only from this frame and this origin', () => {
    const frame = {contentWindow: {}};
    const event = {source: frame.contentWindow, origin: 'http://localhost', data: {channel: 'looper-arcade-v1', type: 'result'}};
    expect(isGuestMessage(event, frame, event.origin)).toBe(true);
    expect(isGuestMessage({...event, source: {}}, frame, event.origin)).toBe(false);
    expect(isGuestMessage({...event, origin: 'https://other.example'}, frame, event.origin)).toBe(false);
    expect(isGuestMessage({...event, data: null}, frame, event.origin)).toBeFalsy();
    expect(isGuestMessage({...event, data: {channel: 'other'}}, frame, event.origin)).toBe(false);
});

test('dissolves out using world time and materializes the same avatar on return', () => {
    const {dissolveAvatar} = require('./arcade');
    const fixture = {...game(), currentTime: 100};
    const transition = dissolveAvatar(fixture);
    expect(fixture.player.pixelDissolve).toEqual({startedAt: 100, duration: 600, incoming: false});
    fixture.currentTime = 5000;
    transition.finish();
    expect(fixture.player.pixelDissolve).toEqual({startedAt: 5000, duration: 600, incoming: true});
});
test('respects reduced motion and does not overwrite death effects', () => {
    const {dissolveAvatar} = require('./arcade');
    const fixture = {...game(), currentTime: 100, app: {settings: {getReducedMotion: () => true}}};
    const transition = dissolveAvatar(fixture);
    expect(transition.duration).toBe(120);
    const death = {startedAt: 150, duration: 420, incoming: false};
    fixture.player.pixelDissolve = death;
    transition.finish();
    expect(fixture.player.pixelDissolve).toBe(death);
});
test('lifecycle cancellation clears the arcade dissolve instead of resurrecting the avatar', () => {
    const {dissolveAvatar} = require('./arcade');
    const fixture = {...game(), currentTime: 100};
    const transition = dissolveAvatar(fixture);
    transition.finish(false);
    expect(fixture.player.pixelDissolve).toBeNull();
});

test('binds delayed tickets to their original playthrough and ignores duplicate or stale results', async () => {
    let firstTicket;
    const client = {
        startRun: jest.fn().mockReturnValueOnce(new Promise(resolve => { firstTicket = resolve; })).mockResolvedValue('second'),
        finishRun: jest.fn().mockResolvedValue(undefined)
    };
    const session = scoreSession(client, 'spaceowls.classic');
    session.start(1);
    const first = session.finish(1, 200);
    expect(session.finish(1, 201)).toBeUndefined();
    session.start(2);
    expect(session.finish(1, 202)).toBeUndefined();
    await session.finish(2, 20);
    firstTicket('first');
    await first;
    expect(client.finishRun.mock.calls).toEqual([
        ['spaceowls.classic', 'second', 20], ['spaceowls.classic', 'first', 200]
    ]);
});

test('opening the board waits for a finished run and respects cabinet closure', async () => {
    let resolveScore;
    const client = {
        startRun: jest.fn().mockResolvedValue('ticket'),
        finishRun: jest.fn(() => new Promise(resolve => { resolveScore = resolve; })),
        open: jest.fn()
    };
    const session = scoreSession(client, 'spaceowls.classic');
    session.start(1);
    session.finish(1, 30);
    let active = true;
    const opening = session.open(() => active);
    await Promise.resolve();
    await Promise.resolve();
    expect(client.open).not.toHaveBeenCalled();
    active = false;
    resolveScore();
    await opening;
    expect(client.open).not.toHaveBeenCalled();
    await session.open(() => true);
    expect(client.open).toHaveBeenCalledWith('spaceowls.classic');
});

test('a failed start or abandoned run never publishes a score', async () => {
    const client = {startRun: jest.fn().mockResolvedValueOnce('abandoned').mockRejectedValue(new Error('offline')), finishRun: jest.fn()};
    const session = scoreSession(client, 'spaceowls.classic');
    session.start(1);
    session.start(2);
    await expect(session.finish(2, 50)).resolves.toBeFalsy();
    expect(client.finishRun).not.toHaveBeenCalled();
});

test('chess resolves the actual local and nearby world sprites without fallback or account data', () => {
    const local = game({scale: 2, filepath: 'img/2/clotharmor.png', animationData: {idle_down: {row: 8}}});
    local.player.id = 1;
    const remote = {id: 2, getArmorSprite: () => ({width: 48, height: 32, dynamicNFT: true, scale: 3,
        filepath: 'https://assets.example/custom.png', animationData: {idle_down: {row: 5}}})};
    local.getEntityById = id => id === 2 ? remote : undefined;
    expect(chessPortrait(local, 1, base)).toEqual({src: base + 'img/2/clotharmor.png', width: 64, height: 64, row: 8});
    expect(chessPortrait(local, 2, base)).toEqual({src: 'https://assets.example/custom.png', width: 48, height: 32, row: 5});
    expect(chessPortrait(local, 3, base)).toBeNull();
});

test('only the current run can present its result; replay still preserves older score delivery', async () => {
    let finishFirst;
    const receipt = {recorded:true, personalBest:true};
    const client = {startRun:jest.fn().mockResolvedValueOnce('older').mockResolvedValueOnce('newer'),
        finishRun:jest.fn(runBoard => runBoard === 'spaceowls.classic' ?
            new Promise(resolve => {finishFirst ??= resolve;}) : Promise.resolve(receipt))};
    const present = jest.fn();
    const session = scoreSession(client,'spaceowls.classic',present);
    session.start(1);
    const first = session.finish(1,20);
    await Promise.resolve();
    await Promise.resolve();
    client.finishRun.mockResolvedValue(receipt);
    session.start(2);
    expect(await session.finish(2,40)).toBe(true);
    finishFirst(receipt);
    expect(await first).toBe(true);
    expect(present).toHaveBeenCalledTimes(1);
    expect(present).toHaveBeenCalledWith(receipt,{boardId:'spaceowls.classic',runId:'newer',value:40});
});
