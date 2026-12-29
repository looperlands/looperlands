const preview = require('./local-world-preview');
const map = require('../server/maps/world_server_burrwood.json');
const blocked = new Set(map.collisions);
const base = 'http://127.0.0.1:18993';
const catalog = {
    defaults: {mapId: 'main', nftId: 'default'},
    avatars: [{name: 'Woodland Folk · Nell Quill', nftId: 'nell'}],
    weapons: [{id: 'rod', nftId: 'rod', fishingRod: true}, {id: 'sword', nftId: 'sword'}]
};

let launch;
beforeAll(() => {
    jest.replaceProperty(process, 'env', {...process.env, APP_URL: base});
    jest.spyOn(console, 'log').mockImplementation(() => {});
    jest.spyOn(preview, 'startWorldPreview').mockReturnValue({
        worldsMap: {burrwood: {map: {isLoaded: true}}},
        app: {get(routes, handler) { launch = handler; }}
    });
    require('./local-burrwood-webgpu');
});
afterAll(() => jest.restoreAllMocks());

async function open(id, session, path = '/gpu/', art) {
    const res = {set: jest.fn(), sendStatus: jest.fn(), status: jest.fn().mockReturnThis(), send: jest.fn(), redirect: jest.fn()};
    const request = jest.spyOn(global, 'fetch').mockReset()
        .mockResolvedValueOnce(Response.json(catalog))
        .mockResolvedValueOnce(Response.json(session));
    await launch({params: {id}, path, query: {sky: 'dusk', art}}, res);
    return {res, request};
}

test('each link starts a fresh local session on open ground in its own Burrwood scene', async () => {
    const destinations = {falls: 206, mere: 205, heron: 2, square: 4, orchard: 975, grove: 405, trail: 12,
        woodland: 4, brook: 2, dock: 2, kite: 7, pads: 205, dam: 3, lamps: 4, campfire: 2};
    for (const [index, id] of [undefined, ...Object.keys(destinations)].entries()) {
        const sessionId = 'local-' + index;
        const {res, request} = await open(id, {sessionId});
        expect(request).toHaveBeenCalledWith(base + '/local/api/catalog');
        expect(request).toHaveBeenCalledWith(base + '/local/api/session', expect.objectContaining({method: 'POST'}));
        const settings = JSON.parse(request.mock.calls[1][1].body);
        expect(settings).toMatchObject({mapId: 'burrwood', nftId: 'nell', level: 50, weaponId: 'sword', timeOfDay: '21:30'});
        const {x, y, checkpointId} = settings;
        const spot = id ?? 'heron';
        const scene = map.scenes.find(s => x >= s.x && y >= s.y && x < s.x + s.w && y < s.y + s.h);
        expect(scene?.id).toBe(destinations[spot]);
        expect(map.checkpoints.some(c => c.id === checkpointId)).toBe(true);
        expect(blocked.has(y * map.width + x)).toBe(false);
        expect(map.doors.some(d => d.x === x && d.y === y)).toBe(false);
        expect(res.redirect).toHaveBeenCalledWith(303, expect.stringMatching(/^\/\?/));
        const url = new URL(res.redirect.mock.calls[0][1], base);
        expect(Object.fromEntries(url.searchParams)).toMatchObject({sessionId, spot, burrwoodGPU: '1', landscape: '1', previewClock: '1'});
    }
});

test.each([[undefined, 'main'], ['original', 'original'], ['unknown', 'main']])('native comparison with art=%s selects %s', async (art, selected) => {
    const {res} = await open('mere', {sessionId: 'native'}, '/native/mere', art);
    const url = new URL(res.redirect.mock.calls[0][1], base);
    expect(Object.fromEntries(url.searchParams)).toMatchObject({
        sessionId: 'native', spot: 'mere', sky: 'dusk', previewClock: '1', renderer: 'webgpu', art: selected
    });
    expect(url.searchParams.has('burrwoodGPU')).toBe(false);
    expect(url.searchParams.has('landscape')).toBe(false);
});

test.each(['missing', 'constructor'])('rejects %s without creating a session', async id => {
    const {res, request} = await open(id, {});
    expect(res.sendStatus).toHaveBeenCalledWith(404);
    expect(request).not.toHaveBeenCalled();
});

test('a missing session ID never redirects into the game', async () => {
    jest.spyOn(console, 'error').mockImplementation(() => {});
    const {res} = await open('falls', {});
    expect(res.status).toHaveBeenCalledWith(500);
    expect(res.redirect).not.toHaveBeenCalled();
});
