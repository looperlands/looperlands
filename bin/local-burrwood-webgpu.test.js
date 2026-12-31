const preview = require('./local-world-preview');
const map = require('../server/maps/world_server_burrwood.json');
const blocked = new Set(map.collisions);
const base = 'http://127.0.0.1:18993';
const catalog = {
    defaults: {mapId: 'main', nftId: 'default', weaponId: 'sword1', weaponLevel: 0},
    avatars: [{name: 'Woodland Folk · Nell Quill', nftId: 'nell'}],
    weapons: [{id: 'rod', nftId: 'rod', fishingRod: true}, {id: 'sword', nftId: 'sword'}]
};

let launch, paths, launchPhotoWalk;
beforeAll(() => {
    jest.replaceProperty(process, 'env', {...process.env, APP_URL: base});
    jest.spyOn(console, 'log').mockImplementation(() => {});
    jest.spyOn(preview, 'startWorldPreview').mockReturnValue({
        worldsMap: {burrwood: {map: {isLoaded: true}}},
        app: {get(routes, handler) {
            if (routes.includes('/moments/')) launchPhotoWalk = handler;
            else {paths = routes; launch = handler;}
        }}
    });
    require('./local-burrwood-webgpu');
});
afterAll(() => jest.restoreAllMocks());

async function open(id, session, path = '/gpu/', query = {}) {
    const res = {set: jest.fn(), sendStatus: jest.fn(), status: jest.fn().mockReturnThis(), send: jest.fn(), redirect: jest.fn()};
    const request = jest.spyOn(global, 'fetch').mockReset()
        .mockResolvedValueOnce(Response.json(catalog))
        .mockResolvedValueOnce(Response.json(session));
    await launch({params: {id}, path, query}, res);
    return {res, request};
}

test('each link starts a fresh local session on open ground in its own Burrwood scene', async () => {
    const destinations = {falls: 206, cascade: 206, mere: 205, heron: 2, square: 4, clubhouse: 599, windows: 599, toothmark: 3, orchard: 975, grove: 405, trail: 12,
        siphon: 11, run: 12, crossing: 7, crown: 8, yard: 204, lower: 206, upside: 207, pool: 4, steps: 2, roots: 207,
        glen: 4, bank: 2, briar: 1, hollow: 1, log: 1, rookery: 6, spring: 2, koi: 205,
        plumpetal: 4, plumgate: 4, plumforest: 991, plumpool: 991, plum: 4, plumpond: 1, plumrun: 12, plumfalls: 206,
        shrubs: 4, bracken: 5, woodland: 4, brook: 2, dock: 2, jetty: 2, kite: 7, pads: 205, dam: 3, lamps: 4, campfire: 2, autumn: 5, pier: 206};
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

test.each([
    ['glen', {}, 'sunrise', 'all','0'],
    ['glen', {sky:'rainnight'}, 'rainnight', 'all','0'],
    ['rookery', {}, 'dusk', 'all','0'],
    ['plumpetal', {}, 'day', 'all','0'],
    ['plumgate', {}, 'day', 'all','0'],
    ['plumforest', {}, 'day', 'all','0'],
    ['plumpool', {}, 'day', 'all','0'],
    ['plum', {}, 'day', 'all','0'],
    ['plumpond', {}, 'day', 'all','0'],
    ['plumrun', {}, 'day', 'all','0'],
    ['plumfalls', {}, 'day', 'all','0'],
    ['square', {}, 'rain', 'all','0'],
    ['square', {simulation:'birds'}, 'day','birds','0'],
    ['square', {simulation:'fauna'}, 'day','fauna','0'],
    ['square', {simulation:'light'}, 'day','light','0'],
    ['square', {simulation:'birds',sky:'night'}, 'night','birds','0'],
    ['toothmark', {simulation:'waves'}, 'day','waves','0'],
    ['shrubs', {simulation:'foliage'}, 'day','foliage','0'],
    ['lamps', {simulation:'lanterns',sky:'night'}, 'night','lanterns','0'],
    ['windows', {sky:'dusk',simulation:'light',baseline:'1'},'dusk','light','1'],
    ['woodland', {simulation:'constructor'},'day','all','0']
])('world comparison opens %s on the native renderer with the requested controls', async (spot,query,sky,simulation,baseline) => {
    expect(paths).toContain('/world/:id');
    const {res} = await open(spot,{sessionId:'local'},'/world/'+spot,query);
    const params = new URL(res.redirect.mock.calls[0][1],base).searchParams;
    expect(Object.fromEntries(params)).toMatchObject({sky,simulation,baseline,spot,renderer:'webgpu',art:'main'});
    expect(params.has('living')).toBe(false);
    expect(params.has('camera')).toBe(false);
});

test.each([
    ['square', {}, '12:00'],
    ['shrubs', {}, '12:00'],
    ['shrubs', {sky:'night'}, '21:30'],
    ['lamps', {}, '21:30'],
    ['dock', {sky:'day'}, '12:00']
])('regular %s walk starts at the requested time without comparison controls (%j)', async (spot,query,timeOfDay) => {
    const {res,request} = await open(spot, {sessionId:'local'}, '/play/'+spot, query);
    expect(JSON.parse(request.mock.calls[1][1].body)).toMatchObject({mapId:'burrwood',timeOfDay});
    expect(res.redirect).toHaveBeenCalledWith(303, '/?sessionId=local');
});

test('the dive preview starts on the open Flying Yard rim with the starter weapon', async () => {
    const {request} = await open('dive', {sessionId: 'local'}, '/play/dive', {sky: 'day'});
    const settings = JSON.parse(request.mock.calls[1][1].body);
    expect(settings).toMatchObject({mapId: 'burrwood', x: 21, y: 504, checkpointId: 13, timeOfDay: '12:00'});
    expect(settings.weaponId).toBe(catalog.defaults.weaponId);
    expect(blocked.has(settings.y * map.width + settings.x)).toBe(false);
});

test('ordinary clubhouse play uses saved gameplay defaults without any renderer or camera overrides', async () => {
    expect(paths).toContain('/play/:id');
    const {res, request} = await open('clubhouse', {sessionId: 'local'}, '/play/clubhouse', {camera:'wide',mode:'0'});
    expect(JSON.parse(request.mock.calls[1][1].body)).toMatchObject({mapId:'burrwood',checkpointId:45,localDoorAccess:'allow-all'});
    expect(res.redirect).toHaveBeenCalledWith(303, '/?sessionId=local');
});

test.each([[undefined, 'main'], ['original', 'original'], ['unknown', 'main']])('native comparison with art=%s selects %s', async (art, selected) => {
    const {res} = await open('mere', {sessionId: 'native'}, '/native/mere', {sky: 'dusk', art, surfaces: '1', camera: 'ahead'});
    const url = new URL(res.redirect.mock.calls[0][1], base);
    expect(Object.fromEntries(url.searchParams)).toMatchObject({
        sessionId: 'native', spot: 'mere', sky: 'dusk', previewClock: '1', renderer: 'webgpu', art: selected
    });
    expect(url.searchParams.has('burrwoodGPU')).toBe(false);
    expect(url.searchParams.has('landscape')).toBe(false);
    expect(url.searchParams.has('surfaces')).toBe(false);
    expect(url.searchParams.has('wide')).toBe(false);
    expect(url.searchParams.has('camera')).toBe(false);
});

test('the surface preview opens at Stump Square on a rainy night', async () => {
    expect(paths).toEqual(expect.arrayContaining(['/surfaces/', '/surfaces/:id']));
    const {res, request} = await open(undefined, {sessionId: 'local'}, '/surfaces/');
    expect(JSON.parse(request.mock.calls[1][1].body)).toMatchObject({mapId: 'burrwood', x: 86, y: 117});
    const url = new URL(res.redirect.mock.calls[0][1], base);
    expect(Object.fromEntries(url.searchParams)).toMatchObject({
        spot: 'square', art: 'main', renderer: 'webgpu', sky: 'rainnight', surfaces: '1', mode: '1', wide: '0', camera: 'smooth'
    });
});

test.each([
    [{camera: 'standard'}, 'standard', '0'],
    [{camera: 'standard', wide: '1'}, 'standard', '0'],
    [{camera: 'ahead'}, 'ahead', '0'],
    [{camera: 'smooth'}, 'smooth', '0'],
    [{camera: 'smooth', wide: '1'}, 'smooth', '0'],
    [{camera: 'unknown'}, 'smooth', '0'],
    [{zoom: 'motion'}, 'smooth', '0'],
    [{zoom: 'motion', wide: '1'}, null, '1'],
    [{wide: '1'}, null, '1']
])('the camera preview chooses one mode for %j', async (query, camera, wide) => {
    const {res} = await open('jetty', {sessionId: 'local'}, '/surfaces/jetty', query);
    const url = new URL(res.redirect.mock.calls[0][1], base);
    expect(url.searchParams.has('zoom')).toBe(false);
    expect(url.searchParams.get('camera')).toBe(camera);
    expect(url.searchParams.get('wide')).toBe(wide);
});

test.each([['0', '0'], ['2', '2'], ['3', '3'], ['other', '1']])('a new surface stop with mode=%s selects %s', async (mode, expected) => {
    const {res} = await open('mere', {sessionId: 'local'}, '/surfaces/mere', {sky: 'day', art: 'original', mode, wide: '1'});
    const url = new URL(res.redirect.mock.calls[0][1], base);
    expect(Object.fromEntries(url.searchParams)).toMatchObject({
        spot: 'mere', art: 'original', sky: 'day', renderer: 'webgpu', surfaces: '1', mode: expected, wide: '1'
    });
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

test('the photo walk opens the real book or an authored watch point, never an arbitrary stage', async () => {
    const res = {redirect:jest.fn(),sendStatus:jest.fn()};
    const request = jest.spyOn(global,'fetch').mockReset();
    for (const [id,stage] of [[undefined,'BURR_MOMENTS'],['deep','moment-deep']]) {
        request.mockResolvedValueOnce(Response.json({sessionId:'local'}));
        await launchPhotoWalk({params:{id}},res);
        expect(JSON.parse(request.mock.calls.at(-1)[1].body)).toEqual({burrwoodStage:stage});
        expect(res.redirect).toHaveBeenLastCalledWith(303,'/?sessionId=local');
    }
    await launchPhotoWalk({params:{id:'BURR_MOMENTS-return'}},res);
    expect(res.sendStatus).toHaveBeenCalledWith(404);
    expect(request).toHaveBeenCalledTimes(2);
});
