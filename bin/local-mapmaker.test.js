const fs = require('fs');
const os = require('os');
const path = require('path');
const {EventEmitter} = require('events');
global.Types = {};
const {MapmakerToolbox, createToolboxApp, validateMap, rewriteSession, runCommand} = require('./local-mapmaker');

let root, toolbox, server;
const output = {width: 10, height: 10, collisions: []};
function write(relative, content) {
    const file = path.join(root, relative);
    fs.mkdirSync(path.dirname(file), {recursive: true});
    fs.writeFileSync(file, content);
}
function generated(mode) {
    if (mode === 'server') write('server/maps/world_server_testmap.json', JSON.stringify(output));
    else {
        write('client/maps/world_client_testmap.json', JSON.stringify(output));
        write('client/maps/world_client_testmap.js', 'var mapData = ' + JSON.stringify(output));
    }
}
beforeEach(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'looperlands toolbox '));
    write('server/config.json', JSON.stringify({maps: ['testmap', 'missing']}));
    write('tools/maps/tmx/testmap.tmx', '<map/>');
    write('tools/maps/tmx2json.py', '# test converter');
    write('tools/maps/exportmap.js', '// test exporter');
    write('.nvmrc', process.versions.node);
    write('client-build/index.html', 'old client');
    generated('server'); generated('client');
    toolbox = new MapmakerToolbox({root, gameUrl: 'http://127.0.0.1:8000', fetch: jest.fn().mockResolvedValue({ok: true}),
        run: jest.fn(async (command, args, options) => {
            options.onLog?.('building\n');
            if (command === process.execPath && args[0] === 'exportmap.js') generated(args[3]);
            else if (command === process.execPath) write('client-build/index.html', 'new client');
        })});
    toolbox.stopGame = jest.fn().mockResolvedValue(undefined);
    toolbox.startGame = jest.fn().mockResolvedValue(undefined);
    toolbox.gameReady = true;
});
afterEach(async () => {
    if (server) {await new Promise(resolve => server.close(resolve)); server = null;}
    fs.rmSync(root, {recursive: true, force: true});
});

test('map validation rejects traversal, Windows paths and unconfigured or missing source files', () => {
    expect(validateMap(root, 'testmap')).toBe(path.join(root, 'tools/maps/tmx/testmap.tmx'));
    for (const invalid of ['../testmap', '..\\testmap', 'C:\\testmap', 'testmap;echo bad', 'unknown', 'missing', null]) {
        expect(() => validateMap(root, invalid)).toThrow();
    }
});

test('a build runs exports and client compilation in order, restarts the game, and excludes concurrent jobs', async () => {
    toolbox.encounterSaveCount = 1;
    expect(() => toolbox.startBuild('testmap')).toThrow(/encounter save/);
    toolbox.encounterSaveCount = 0;
    toolbox.entitySaveCount = 1;
    expect(() => toolbox.startBuild('testmap')).toThrow('placement save');
    toolbox.entitySaveCount = 0;
    expect(toolbox.startBuild('testmap').job.status).toBe('running');
    expect(() => toolbox.startBuild('testmap')).toThrow('already running');
    await toolbox.buildPromise;
    const calls = toolbox.run.mock.calls;
    expect(calls[0][0]).toBe('python3');
    expect(calls[0][1].slice(0, 2)).toEqual(['tmx2json.py', path.join('tmx', 'testmap.tmx')]);
    expect(calls[1].slice(0, 2)).toEqual([process.execPath, ['exportmap.js', calls[0][1][2], path.join(root, 'server/maps/world_server_testmap.json'), 'server']]);
    expect(calls[2].slice(0, 2)).toEqual([process.execPath, ['exportmap.js', calls[0][1][2], path.join(root, 'client/maps/world_client_testmap'), 'client']]);
    expect(calls[3].slice(0, 2)).toEqual([process.execPath, [path.join(root, 'bin/build-client.js')]]);
    expect(toolbox.run.mock.calls[0][2].cwd).toBe(path.join(root, 'tools/maps'));
    expect(toolbox.run.mock.calls[3][2].cwd).toBe(root);
    expect(toolbox.stopGame).toHaveBeenCalledTimes(1);
    expect(toolbox.startGame).toHaveBeenCalledTimes(1);
    expect(toolbox.job).toMatchObject({status: 'succeeded', step: 'Ready to play'});
});

test('an exporter that exits zero without output fails and restores the previous generated maps', async () => {
    const before = fs.readFileSync(path.join(root, 'server/maps/world_server_testmap.json'), 'utf8');
    toolbox.run.mockResolvedValue(undefined);
    toolbox.startBuild('testmap'); await toolbox.buildPromise;
    expect(toolbox.job.status).toBe('failed');
    expect(fs.readFileSync(path.join(root, 'server/maps/world_server_testmap.json'), 'utf8')).toBe(before);
    expect(toolbox.run).toHaveBeenCalledTimes(2);
    expect(toolbox.startGame).toHaveBeenCalledTimes(1);
});

test('failed client compilation restores the previous build and keeps the toolbox available', async () => {
    toolbox.run.mockImplementation(async (command, args) => {
        if (command === 'python3') return;
        if (args[0] === 'exportmap.js') generated(args[3]);
        else {write('client-build/index.html', 'broken client'); throw new Error('compiler failed');}
    });
    toolbox.startBuild('testmap'); await toolbox.buildPromise;
    expect(toolbox.job).toMatchObject({status: 'failed', error: 'compiler failed'});
    expect(fs.readFileSync(path.join(root, 'client-build/index.html'), 'utf8')).toBe('old client');
    expect(toolbox.startGame).toHaveBeenCalledTimes(1);
    expect(toolbox.closed).toBe(false);
});

function certifyClient() {
    for (const file of ['client-build/js/home.js', 'client-build/js/game.js', 'client-build/js/lib/require-jquery.js',
        'bin/build-client.js', 'bin/mapmaker-client.js', 'bin/r.js', 'package-lock.json', 'shared/js/placedfxconfig.js', 'shared/js/pixelfxcatalog.js']) write(file, '// fixture');
    write('shared/js/mapmakerentities.json', '[]');
    const {clientFingerprint, recordClientBuild} = require('./mapmaker-client');
    recordClientBuild(root, clientFingerprint(root));
}
test('map-only builds publish JSON and worker exports without compiling or copying the client tree', async () => {
    certifyClient();
    const copy = jest.spyOn(fs, 'cpSync');
    try {
        toolbox.startBuild('testmap'); await toolbox.buildPromise;
        expect(toolbox.job.status).toBe('succeeded');
        expect(toolbox.run).toHaveBeenCalledTimes(3);
        expect(copy).not.toHaveBeenCalled();
        expect(fs.readFileSync(path.join(root, 'client-build/index.html'), 'utf8')).toBe('old client');
        for (const extension of ['js', 'json']) expect(fs.readFileSync(path.join(root, 'client-build/maps/world_client_testmap.' + extension)))
            .toEqual(fs.readFileSync(path.join(root, 'client/maps/world_client_testmap.' + extension)));
    } finally {copy.mockRestore();}
});
test('an interrupted map-only publication restores both built map files and source exports', async () => {
    write('client-build/maps/world_client_testmap.json', 'previous JSON');
    write('client-build/maps/world_client_testmap.js', 'previous worker');
    certifyClient();
    const copy = fs.copyFileSync;
    const spy = jest.spyOn(fs, 'copyFileSync').mockImplementation((source, target) => {
        if (source === path.join(root, 'client/maps/world_client_testmap.js') && target === path.join(root, 'client-build/maps/world_client_testmap.js')) throw new Error('disk full');
        return copy(source, target);
    });
    try {
        toolbox.startBuild('testmap'); await toolbox.buildPromise;
        expect(toolbox.job).toMatchObject({status: 'failed', error: 'disk full'});
        expect(fs.readFileSync(path.join(root, 'client-build/maps/world_client_testmap.json'), 'utf8')).toBe('previous JSON');
        expect(fs.readFileSync(path.join(root, 'client-build/maps/world_client_testmap.js'), 'utf8')).toBe('previous worker');
        expect(toolbox.startGame).toHaveBeenCalledTimes(1);
    } finally {spy.mockRestore();}
});

test('game startup failure is reported and job logs have bounded size', async () => {
    toolbox.startGame.mockRejectedValue(new Error('game could not start'));
    toolbox.startBuild('testmap'); await toolbox.buildPromise;
    expect(toolbox.job).toMatchObject({status: 'failed', error: 'game could not start'});
    toolbox.job.status = 'running';
    toolbox.log(Array.from({length: 250}, (_, index) => String(index) + 'x'.repeat(2000)).join('\n'));
    expect(toolbox.job.logs).toHaveLength(200);
    expect(toolbox.job.logs.every(line => line.length <= 1000)).toBe(true);
});

test('game child receives the toolbox URL without shell interpolation', async () => {
    const child = new EventEmitter(); child.stdout = new EventEmitter(); child.stderr = new EventEmitter();
    toolbox.spawn = jest.fn().mockReturnValue(child);
    toolbox.waitForGame = jest.fn().mockResolvedValue(undefined);
    await MapmakerToolbox.prototype.startGame.call(toolbox);
    expect(toolbox.spawn).toHaveBeenCalledWith(process.execPath, [path.join(root, 'server/js/main.js')], expect.objectContaining({
        cwd: root, shell: false, env: expect.objectContaining({LOOPERLANDS_TOOLBOX_URL: 'http://127.0.0.1:8010/local/'})
    }));
});

test('game readiness waits for every configured map rather than the first successful catalog', async () => {
    toolbox.child = {};
    toolbox.fetch.mockResolvedValueOnce({ok: true, json: async () => ({maps: [{id: 'testmap'}]})})
        .mockResolvedValue({ok: true, json: async () => ({maps: [{id: 'testmap'}, {id: 'missing'}]})});
    await toolbox.waitForGame(2000);
    expect(toolbox.fetch).toHaveBeenCalledTimes(2);
});

test('build readiness requires checkpoints on its selected map', async () => {
    toolbox.child = {};
    toolbox.fetch.mockResolvedValueOnce({ok: true, json: async () => ({maps: [{id: 'testmap', checkpoints: []}, {id: 'missing', checkpoints: []}]})})
        .mockResolvedValue({ok: true, json: async () => ({maps: [{id: 'testmap', checkpoints: [{id: 1}]}, {id: 'missing', checkpoints: []}]})});
    await toolbox.waitForGame(2000, 'testmap');
    expect(toolbox.fetch).toHaveBeenCalledTimes(2);
});

test('build readiness waits for other configured maps after the rebuilt map is ready', async () => {
    toolbox.child = {};
    toolbox.fetch.mockResolvedValueOnce({ok: true, json: async () => ({maps: [{id: 'testmap', checkpoints: [{id: 1}]}]})})
        .mockResolvedValue({ok: true, json: async () => ({maps: [{id: 'testmap', checkpoints: [{id: 1}]}, {id: 'missing', checkpoints: []}]})});
    await toolbox.waitForGame(2000, 'testmap');
    expect(toolbox.fetch).toHaveBeenCalledTimes(2);
});

test('session links always return to the game port', () => {
    expect(rewriteSession({url: '/?sessionId=abc', sessionId: 'abc'}, 'http://127.0.0.1:8128')).toEqual({url: 'http://127.0.0.1:8128/?sessionId=abc', sessionId: 'abc'});
    expect(rewriteSession({url: 'http://127.0.0.1:8010/?sessionId=abc'}, 'http://127.0.0.1:8000').url).toBe('http://127.0.0.1:8000/?sessionId=abc');
});

async function listen() {
    server = createToolboxApp(toolbox).listen(0, '127.0.0.1');
    await new Promise(resolve => server.once('listening', resolve));
    return 'http://127.0.0.1:' + server.address().port;
}
test('proxy rejects cross-origin and non-JSON writes and drops browser headers when forwarding', async () => {
    const base = await listen();
    toolbox.fetch.mockResolvedValue({status: 200, json: async () => ({url: '/?sessionId=abc'})});
    expect((await fetch(base + '/local/api/session', {method: 'POST', headers: {origin: 'https://untrusted.example', 'content-type': 'application/json'}, body: '{}'})).status).toBe(403);
    expect((await fetch(base + '/local/api/session', {method: 'POST', headers: {origin: base, 'content-type': 'text/plain'}, body: '{}'})).status).toBe(415);
    const response = await fetch(base + '/local/api/session', {method: 'POST', headers: {origin: base, 'content-type': 'application/json', 'x-api-key': 'never-forward'}, body: JSON.stringify({mapId: 'testmap'})});
    expect(await response.json()).toEqual({url: 'http://127.0.0.1:8000/?sessionId=abc'});
    const forwarded = toolbox.fetch.mock.calls[0];
    expect(forwarded[0].href).toBe('http://127.0.0.1:8000/local/api/session');
    expect(forwarded[1].headers).toEqual({'Content-Type': 'application/json', Host: '127.0.0.1:8000'});
});

test('build API reports 400 for missing sources, 202 on start and 409 while busy', async () => {
    const base = await listen(), headers = {origin: base, 'content-type': 'application/json'};
    expect((await fetch(base + '/local/api/build', {method: 'POST', headers, body: '{"mapId":"missing"}'})).status).toBe(400);
    let release;
    toolbox.stopGame.mockImplementationOnce(() => new Promise(resolve => {release = resolve;}));
    const started = await fetch(base + '/local/api/build', {method: 'POST', headers, body: '{"mapId":"testmap"}'});
    expect(started.status).toBe(202);
    expect((await started.json()).job.status).toBe('running');
    expect((await fetch(base + '/local/api/build', {method: 'POST', headers, body: '{"mapId":"testmap"}'})).status).toBe(409);
    release(); await toolbox.buildPromise;
    expect((await (await fetch(base + '/local/api/build')).json()).job.status).toBe('succeeded');
});

test('the toolbox catalog stays unavailable until complete startup readiness', async () => {
    const base = await listen();
    toolbox.gameReady = false;
    expect((await fetch(base + '/local/api/catalog')).status).toBe(503);
    expect(toolbox.fetch).not.toHaveBeenCalled();
    toolbox.gameReady = true;
    toolbox.fetch.mockResolvedValue({status: 200, json: async () => ({maps: [{id: 'testmap'}]})});
    expect((await fetch(base + '/local/api/catalog')).status).toBe(200);
});

test('environment checks report missing Python and a stopped game with actionable fixes', async () => {
    toolbox.run.mockRejectedValue(new Error('python3 missing'));
    toolbox.fetch.mockRejectedValue(new Error('connection refused'));
    const result = await toolbox.checks();
    expect(result.checkedAt).toMatch(/^\d{4}-\d{2}-\d{2}T/);
    expect(result.checks).toEqual(expect.arrayContaining([
        expect.objectContaining({id: 'python', status: 'fail', fix: expect.any(String)}),
        expect.objectContaining({id: 'game', status: 'fail', fix: expect.any(String)}),
        expect.objectContaining({id: 'map-sources', status: 'pass'}),
        expect.objectContaining({id: 'map-output', status: 'pass'})
    ]));
    expect(toolbox.run).toHaveBeenCalledWith('python3', expect.arrayContaining(['-c']), expect.objectContaining({timeout: 5000}));
});

test('checks identify missing sources and client output, and expose results over HTTP', async () => {
    fs.rmSync(path.join(root, 'tools/maps/tmx'), {recursive: true});
    fs.rmSync(path.join(root, 'client-build'), {recursive: true});
    const base = await listen();
    const response = await fetch(base + '/local/api/checks');
    expect(response.status).toBe(200);
    expect((await response.json()).checks).toEqual(expect.arrayContaining([
        expect.objectContaining({id: 'map-sources', status: 'fail'}), expect.objectContaining({id: 'client-build', status: 'fail'}),
        expect.objectContaining({id: 'game', status: 'pass'})
    ]));
});

test('command cancellation waits until its tracked process closes before rollback can begin', async () => {
    const child = new EventEmitter(); child.stdout = new EventEmitter(); child.stderr = new EventEmitter(); child.kill = jest.fn();
    const controller = new AbortController();
    let settled = false;
    const command = runCommand('python3', ['tmx2json.py'], {spawn: () => child, signal: controller.signal}).finally(() => {settled = true;});
    const rejected = expect(command).rejects.toThrow('Build cancelled');
    controller.abort();
    expect(child.kill).toHaveBeenCalledWith('SIGTERM');
    await Promise.resolve();
    expect(settled).toBe(false);
    child.emit('close', null, 'SIGTERM');
    await rejected;
    expect(settled).toBe(true);
});

test('spawn errors settle only after close and do not start subsequent build steps', async () => {
    const child = new EventEmitter(); child.stdout = new EventEmitter(); child.stderr = new EventEmitter();
    let settled = false;
    const command = runCommand('missing-python', [], {spawn: () => child}).finally(() => {settled = true;});
    const rejected = expect(command).rejects.toThrow('not found');
    child.emit('error', new Error('not found'));
    await Promise.resolve(); expect(settled).toBe(false);
    child.emit('close', -2);
    await rejected; expect(settled).toBe(true);
});

// The first quest request loads the bundled quest registry and catalog under coverage.
// Allow for cold module instrumentation on shared CI runners.
test('quest API persists a validated map file, enforces origin and revision checks, and blocks writes during builds', async () => {
    const Types = require('../shared/js/gametypes');
    write('server/maps/world_server_testmap.json', JSON.stringify({...output, staticEntities: {1: 'guard', 2: 'rat'}}));
    const base = await listen(), headers = {origin: base, 'content-type': 'application/json'};
    const initial = await (await fetch(base + '/local/api/quests?mapId=testmap')).json();
    expect(initial.quests).toEqual([]);
    expect(initial.catalog.npcs).toContainEqual({id: Types.Entities.GUARD, name: 'guard'});
    const quest = {id: 'TOOLBOX_PATROL', name: 'Gate patrol', npc: Types.Entities.GUARD, startText: 'Defeat a rat.', endText: 'Thank you.',
        objectives: [{id: 'rat', eventType: 'KILL_MOB', target: Types.Entities.RAT}]};
    const body = JSON.stringify({mapId: 'testmap', revision: initial.revision, quests: [quest]});
    expect((await fetch(base + '/local/api/quests', {method: 'POST', headers: {...headers, origin: 'https://untrusted.example'}, body})).status).toBe(403);
    expect(fs.existsSync(path.join(root, 'tools/quests/testmap.json'))).toBe(false);
    const saved = await fetch(base + '/local/api/quests', {method: 'POST', headers, body});
    expect(saved.status).toBe(200);
    expect((await saved.json()).quests).toEqual([quest]);
    expect(JSON.parse(fs.readFileSync(path.join(root, 'tools/quests/testmap.json'), 'utf8'))).toEqual({version: 1, quests: [quest]});
    expect((await fetch(base + '/local/api/quests', {method: 'POST', headers, body})).status).toBe(409);
    toolbox.job = {status: 'running'};
    expect((await fetch(base + '/local/api/quests', {method: 'POST', headers, body})).status).toBe(409);
}, 30000);

test('only allowed Map Maker documentation sources can be opened through the toolbox', async () => {
    write('docs/mapmaker-toolbox.md', '# Mapmaker Toolbox\n');
    write('docs/private-note.md', 'Do not serve this file');
    const base = await listen();
    const response = await fetch(base + '/local/guides/mapmaker-toolbox.md');
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toContain('text/plain');
    expect(await response.text()).toBe('# Mapmaker Toolbox\n');
    expect((await fetch(base + '/local/guides/private-note.md')).status).toBe(404);
});

test('the visual guide serves only curated local images and supports video range requests', async () => {
    write('docs/mapmaker-visuals.md', '# Visual recipes');
    write('docs/images/source-glow-town.png', Buffer.from([1, 2, 3]));
    write('docs/images/town-firelight-walk.mp4', Buffer.from([1, 2, 3]));
    write('docs/images/private.png', Buffer.from([1, 2, 3]));
    const base = await listen();
    expect((await fetch(base + '/local/guides/mapmaker-visuals.md')).status).toBe(200);
    const image = await fetch(base + '/local/guide-media/source-glow-town.png');
    expect(image.status).toBe(200);
    expect(image.headers.get('content-type')).toBe('image/png');
    expect([...new Uint8Array(await image.arrayBuffer())]).toEqual([1, 2, 3]);
    const video = await fetch(base + '/local/guide-media/town-firelight-walk.mp4', {headers: {range: 'bytes=0-1'}});
    expect(video.status).toBe(206);
    expect(video.headers.get('content-type')).toBe('video/mp4');
    expect(video.headers.get('content-range')).toBe('bytes 0-1/3');
    expect((await fetch(base + '/local/guide-media/private.png')).status).toBe(404);
    expect((await fetch(base + '/local/guide-media/%2e%2e%2fmapmaker-visuals.md')).status).toBe(404);
});

test('the light texture library stores square PNGs immutably and browses existing names', async () => {
    const pixels = fs.readFileSync(path.resolve(__dirname, '../client/img/lighting/cottage-window.png'));
    write('client/img/lighting/lantern.png', pixels);
    write('client/img/lighting/not-a-texture.svg', '<svg/>');
    const base = await listen(), url = base + '/local/api/light-textures';
    const headers = {origin: base, 'content-type': 'application/json'};
    const upload = (name, buffer) => fetch(url, {method: 'POST', headers, body: JSON.stringify({name, image: 'data:image/png;base64,' + buffer.toString('base64')})});
    expect(await (await fetch(url)).json()).toEqual({textures: ['lantern']});
    const result = await upload('Pixel Glow.png', pixels);
    const data = await result.json();
    expect(result.status).toBe(200);
    expect(data).toMatchObject({name: expect.stringMatching(/^custom-pixel-glow-[a-f0-9]{16}$/), width: data.height});
    expect(fs.readFileSync(path.join(root, 'client/img/lighting', data.name + '.png'))).toEqual(pixels);
    expect(await (await upload('Pixel Glow.png', pixels)).json()).toEqual(data);
    expect(await (await fetch(url)).json()).toEqual({textures: [data.name, 'lantern']});
    expect((await upload('bad.png', Buffer.from('not a PNG'))).status).toBe(400);
    toolbox.job = {status: 'running'};
    expect((await upload('new.png', pixels)).status).toBe(409);
});

test('polygon shadow owner links save and clear without changing unknown properties', async () => {
    write('tools/maps/tmx/testmap.tmx', '<map width="10" height="10" tilewidth="16" tileheight="16"><objectgroup id="1" name="shadows"><object id="1" x="16" y="16"><properties><property name="unrelated" value="keep"/></properties><polygon points="0,0 8,0 8,8"/></object></objectgroup></map>');
    const base = await listen(), url = base + '/local/api/lighting?mapId=testmap';
    const load = async () => (await fetch(url)).json();
    const update = (current, value) => fetch(url, {method: 'POST', headers: {origin: base, 'content-type': 'application/json'}, body: JSON.stringify({
        mapId: 'testmap', operation: 'update', objectId: '1', revision: current.revision,
        object: {...current.objects[0], properties: {...current.objects[0].properties, proxyOwner: value}}
    })});
    const before = await load();
    expect((await update(before, 'tree:96,-24<script>')).status).toBe(400);
    const saved = await update(before, 'tree:96,-24');
    expect(saved.status).toBe(200);
    const linked = await saved.json();
    expect(linked.objects[0].properties).toEqual({proxyOwner: 'tree:96,-24', unrelated: 'keep'});
    const cleared = await update(linked, null);
    expect(cleared.status).toBe(200);
    expect((await cleared.json()).objects[0].properties).toEqual({unrelated: 'keep'});
});

test('tile glow uses the terrain tile ID, preserves light metadata and terrain, and refreshes the map revision', async () => {
    const filename = 'tools/maps/tmx/testmap.tmx';
    const unrelated = '<layer id="1" name="terrain"><data encoding="csv">1,7,9</data></layer>';
    const tile = '<tile id="6"><properties><property name="light" value="0.5"/><property name="c" value=""/></properties><animation><frame tileid="6" duration="100"/></animation></tile>';
    const original = '<map width="10" height="10" tilewidth="16" tileheight="16"><tileset name="tilesheet" firstgid="1">'
        + tile + '<tile id="8"><properties><property name="c" value=""/></properties></tile></tileset>'
        + '<tileset name="Mobs" firstgid="10"><tile id="0"><properties><property name="light" value="1"/></properties></tile></tileset>'
        + unrelated + '</map>';
    write(filename, original);
    const base = await listen(), url = base + '/local/api/lighting?mapId=testmap';
    const before = await (await fetch(url)).json();
    expect(before.tileGlows).toEqual([{id: 7, properties: {}, light: true}]);
    const save = (revision, id, properties) => fetch(url, {method: 'POST', headers: {origin: base, 'content-type': 'application/json'}, body: JSON.stringify({
        mapId: 'testmap', revision, tileGlow: {id, properties}
    })});
    expect((await save(before.revision, 9, {glowIntensity: '1'})).status).toBe(400);
    expect((await save(before.revision, 7, {glowOffsetX: '-33'})).status).toBe(400);
    expect((await save(before.revision, 7, {c: 'never set'})).status).toBe(400);
    const response = await save(before.revision, 7, {glowIntensity: '0.9', glowTexture: 'cottage-dormer', glowOffsetX: '-7'});
    expect(response.status).toBe(200);
    const updated = await response.json();
    expect(updated.tileGlows).toEqual([{id: 7, properties: {glowIntensity: '0.9', glowTexture: 'cottage-dormer', glowOffsetX: '-7'}, light: true}]);
    expect(updated.revision).not.toBe(before.revision);
    const text = fs.readFileSync(path.join(root, filename), 'utf8');
    expect(text).toContain(unrelated);
    expect(text).toContain('<property name="light" value="0.5"');
    expect(text).toContain('<property name="c"');
    expect(text).toContain('<frame tileid="6" duration="100"');
    expect((await save(before.revision, 7, {glowOffsetX: '0'})).status).toBe(409);
    expect((await save(updated.revision, 7, {glowOffsetX: null})).status).toBe(200);
});

test('the walkthrough endpoint checks both walking legs without moving or creating map objects', async () => {
    const source = 'server/maps/world_server_testmap.json';
    const map = {width:10,height:10,collisions:[23,33,43],doors:[{x:7,y:2,tx:2,ty:8}]};
    write(source,JSON.stringify(map));
    const base=await listen(), url=base+'/local/api/map-validation/walkthrough?';
    const check = (overrides={}) => fetch(url+new URLSearchParams({mapId:'testmap',startX:'2',startY:'2',spotX:'4',spotY:'2',exitX:'6',exitY:'2',...overrides}));
    const response=await check();expect(response.status).toBe(200);
    const {legs}=await response.json();
    expect(legs.map(leg=>leg.error)).toEqual([undefined,undefined]);
    expect(legs[0].path[0]).toEqual({x:2,y:2});
    expect(legs[0].path.at(-1)).toEqual({x:4,y:2});
    expect(legs[0].path.length).toBeGreaterThan(3);
    expect(legs[1].path).toEqual([{x:4,y:2},{x:5,y:2},{x:6,y:2}]);
    const door=await (await check({exitX:'7'})).json();
    expect(door.legs[1].error).toMatch(/door.*adjacent/);
    const blocked=await (await check({exitX:'3',exitY:'3'})).json();
    expect(blocked.legs[0].error).toBeUndefined();
    expect(blocked.legs[1].error).toMatch(/collision tile/);
    const separated={...map,collisions:[...Array(9)].map((_,i)=>(i+1)*10+5)};
    write(source,JSON.stringify(separated));
    const isolated=await (await check()).json();
    expect(isolated.legs[0].error).toBeUndefined();
    expect(isolated.legs[1].error).toMatch(/No walkable route/);
    expect((await check({startX:''})).status).toBe(400);
    expect((await check({mapId:'../testmap'})).status).toBe(400);
    expect(await (await check({exitX:'10'})).json()).toMatchObject({legs:[{}, {error:expect.stringMatching(/outside playable/)}]});
    expect(JSON.parse(fs.readFileSync(path.join(root,source),'utf8'))).toEqual(separated);
    toolbox.job={status:'running'};
    expect((await check()).status).toBe(409);
});
