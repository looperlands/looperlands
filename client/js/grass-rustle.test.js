const {GrassRustle, grassAt, grassEdge} = require('./grass-rustle');
const painter = require('./grass-rustle-renderer-worker');

function setup(tilesetId = 'main') {
    const map = {tilesetId, tilesize: 16, isLoaded: true, width: 3, height: 3, data: [1, 1, 1, 1, 1, 156, 1, 1, 1]};
    const player = {x: 16, y: 16, isAttacking: () => false, isMoving: () => false, hasTarget: () => false};
    const game = {map, player, sessionId: 'session', app: {settings: {getReducedMotion: () => false}},
        worldFx: {enabled: () => true}};
    return {map, player, game, rustle: new GrassRustle(game)};
}

test('recognizes grass by atlas and top tile, stripping the Tiled flip flags', () => {
    const {map} = setup();
    expect(grassEdge(map, 24, 31)).toEqual({x: 32, y: 24, dx: 1, dy: 0});
    map.data[5] = [1, 0x8000009c];
    expect(grassAt(map, 2, 1)).toBe(true);
    map.data[5] = [156, 1076];
    expect(grassEdge(map, 24, 31)).toBeNull();
    map.data[5] = 156;
    expect(grassEdge({...map, tilesetId: 'm88n'}, 24, 31)).toBeNull();
    expect(grassEdge({...map, tilesetId: 'oa'}, 24, 31)).toBeNull();
    map.data[5] = 178;
    expect(grassEdge({...map, tilesetId: 'm88n'}, 24, 31)).toMatchObject({dx: 1, dy: 0});
});

test('one beetle appears after idling, darts back on the first step, then cools down', () => {
    const {player, rustle} = setup();
    expect(rustle.update(0, 624)).toBeNull();
    expect(rustle.update(4499, 624)).toBeNull();
    expect(rustle.update(4500, 624)).toMatchObject({emerged: 0, fled: null});
    expect(rustle.update(4900, 624)).toMatchObject({emerged: 1, fled: null});
    player.x--;
    expect(rustle.update(4901, 624)).toMatchObject({emerged: 1, fled: 0});
    expect(rustle.update(5031, 624)).toMatchObject({fled: .5});
    expect(rustle.update(5161, 624)).toBeNull();
    expect(rustle.update(27499, 624)).toBeNull();
    expect(rustle.update(27500, 624)).toMatchObject({fled: null});
});

test('scene and reduced-motion changes clear the current beetle', () => {
    const {rustle, game} = setup();
    rustle.update(0, 624);
    expect(rustle.update(4500, 624)).not.toBeNull();
    expect(rustle.update(4501, 625)).toBeNull();
    expect(rustle.update(9001, 625)).not.toBeNull();
    game.app.settings.getReducedMotion = () => true;
    expect(rustle.update(9002, 625)).toBeNull();
});

test('an undisturbed beetle heads back by itself', () => {
    const {rustle} = setup();
    rustle.update(0, 624);
    rustle.update(4500, 624);
    expect(rustle.update(7100, 624)).toMatchObject({emerged: 1, fled: 0});
    expect(rustle.update(7360, 624)).toBeNull();
});

test('the ground renderer draws a moving pixel beetle and respects reduced motion', () => {
    const ctx = {save: jest.fn(), restore: jest.fn(), fillRect: jest.fn(), globalAlpha: 1};
    const view = {scale: 2, cameraX: 16, cameraY: 16};
    const beetle = {x: 32, y: 24, dx: 1, dy: 0, emerged: 1, age: 400, fled: null};
    painter.draw(ctx, beetle, {...view, reducedMotion: true});
    expect(ctx.fillRect).not.toHaveBeenCalled();
    painter.draw(ctx, beetle, view);
    expect(ctx.fillRect.mock.calls[0]).toEqual([20, 16, 10, 2]);
    ctx.fillRect.mockClear();
    painter.draw(ctx, {...beetle, fled: .5}, view);
    expect(ctx.fillRect.mock.calls[0]).toEqual([28, 16, 10, 2]);
    expect(ctx.fillRect.mock.calls).toHaveLength(5);
});
