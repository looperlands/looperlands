const fs = require('fs');
const os = require('os');
const path = require('path');
const {spawnSync} = require('child_process');

let fixture;
beforeEach(() => {
    fixture = fs.mkdtempSync(path.join(os.tmpdir(), 'looperlands-runtime-assets-'));
    fs.mkdirSync(path.join(fixture, 'js'));
    fs.writeFileSync(path.join(fixture, 'index.html'), '');
});
afterEach(() => fs.rmSync(fixture, {recursive: true, force: true}));

function write(file, source = '') {
    fs.mkdirSync(path.dirname(path.join(fixture, file)), {recursive: true});
    fs.writeFileSync(path.join(fixture, file), source);
}

function check(...options) {
    return spawnSync(process.execPath, [path.join(__dirname, 'check-client-assets.js'), fixture, ...options], {encoding: 'utf8'});
}

test('rejects missing entry scripts and accepts complete local entries with external URLs', () => {
    write('index.html', '<script src="https://cdn.example/lib.js"></script><script src="js/settings.js?v=1"></script><script data-main="js/home" src="js/loader.js"></script>');
    const result = check();
    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain('js/settings.js');
    expect(result.stderr).toContain('js/home.js');
    expect(result.stderr).toContain('js/loader.js');
    for (const file of ['settings.js', 'home.js', 'loader.js']) write('js/' + file);
    expect(check().status).toBe(0);
});

test('detects missing renderer and pathfinder workers referenced by built JavaScript', () => {
    write('js/game.js', 'new Worker("js/renderer-webworker.js");');
    write('js/pathfinder.js', "new Worker('js/pathfinder-webworker.js');");
    let result = check();
    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain('js/renderer-webworker.js');
    expect(result.stderr).toContain('js/pathfinder-webworker.js');
    write('js/renderer-webworker.js');
    write('js/pathfinder-webworker.js');
    expect(check().status).toBe(0);
});

test('resolves arcade entry scripts against the cabinet directory and the build root', () => {
    write('apps/darts/index.html', '<script src="../../js/infomanager.js?v=1"></script><script src="/js/lib/class.js"></script><script src="board.js"></script>');
    write('board.js');
    const result = check();
    expect(result.status).not.toBe(0);
    for (const file of ['js/infomanager.js', 'js/lib/class.js', 'apps/darts/board.js']) {
        expect(result.stderr).toContain(file);
        write(file);
    }
    expect(check().status).toBe(0);
});

test('checks static worker imports relative to the worker and leaves dynamic map imports to runtime', () => {
    write('js/mapworker.js', "importScripts('lib/underscore.min.js'); importScripts('../maps/world_client_' + event.data + '.js');");
    write('js/renderer-webworker.js', "loadImg('../img/common/height-proxies/main.png');");
    const result = check();
    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain('js/lib/underscore.min.js');
    expect(result.stderr).toContain('img/common/height-proxies/main.png');
    write('js/lib/underscore.min.js');
    write('img/common/height-proxies/main.png');
    expect(check().status).toBe(0);
});

test('checks literal dynamic imports relative to the importing script', () => {
    write('js/minigame.js', `import('./arcade.js?v=1'); import('https://cdn.example/game.js'); import('../apps/' + game + '/index.js');`);
    const result = check();
    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain('js/arcade.js');
    write('js/arcade.js');
    expect(check().status).toBe(0);
});

test('production pruning retains the highscores and record UI scripts, on-demand arcade and shadow dependencies', () => {
    write('index.html', '<script src="js/minigame-highscores.js"></script><script src="js/minigame-record.js"></script>');
    write('js/minigame-highscores.js');
    write('js/minigame-record.js');
    write('js/minigame.js', "import('./arcade.js');");
    write('js/arcade.js');
    write('js/renderer-webworker.js', "importScripts('height-shadows-worker.js'); importScripts('sceneenvironment.js');");
    write('js/height-shadows-worker.js');
    write('js/sceneenvironment.js');
    const darts = 'apps/darts/index.html';
    const html = fs.readFileSync(path.join(__dirname, '../client', darts), 'utf8');
    write(darts, html);
    for (const [, src] of html.matchAll(/<script src="([^"]+)"/g)) write(path.posix.join(path.posix.dirname(darts), src));
    write('js/unused-module.js');
    const result = check('--prune-js');
    expect(result.status).toBe(0);
    expect(fs.existsSync(path.join(fixture, 'js/unused-module.js'))).toBe(false);
    expect(fs.existsSync(path.join(fixture, 'js/arcade.js'))).toBe(true);
    expect(check().status).toBe(0);
});

test('production keeps HTML and transitive worker dependencies without listing their names', () => {
    write('index.html', '<script src="js/new-ui.js?v=2"></script>');
    write('js/new-ui.js');
    write('js/taiko-band-worker.js', "importScripts('band-art.js', 'palette.js');");
    write('js/band-art.js', "importScripts('./lighting.js');");
    write('js/lighting.js', "importScripts('band-art.js');");
    write('js/palette.js');
    write('js/unused.js', "importScripts('not-shipped.js');");
    expect(check('--prune-js').status).toBe(0);
    expect(fs.readdirSync(path.join(fixture, 'js')).sort()).toEqual([
        'band-art.js', 'lighting.js', 'new-ui.js', 'palette.js', 'taiko-band-worker.js'
    ]);
    expect(check().status).toBe(0);
});

test('production validates and keeps the side-effect import of the postcard GIF worker', () => {
    const worker = 'js/christmaspostcard-gif-worker.mjs';
    const art = 'js/christmaspostcard-art.js';
    write(worker, fs.readFileSync(path.join(__dirname, '../client', worker)));
    write('js/lib/gifenc/gifenc.mjs');
    expect(check('--prune-js').stderr).toContain(art);

    write(art);
    write('js/unused.js');
    expect(check('--prune-js').status).toBe(0);
    expect(fs.existsSync(path.join(fixture, art))).toBe(true);
    expect(fs.existsSync(path.join(fixture, 'js/unused.js'))).toBe(false);
});

test('production validates the native renderer worker chain and keeps the text atlas dependencies', () => {
    const scripts = path.join(__dirname, '../client/js');
    const water = 'gpu-terrain-water-worker.js';
    const font = 'fonts/graphicpixel-webfont.svg';
    for (const name of fs.readdirSync(scripts).filter(name => /^gpu-[^.]+\.js$/.test(name))) {
        if (name !== water) write('js/' + name, fs.readFileSync(path.join(scripts, name)));
    }
    write('js/mobhealthbar-worker.js');
    write('js/hitfeel-worker.js');
    write('js/scenery-snow-worker.js');
    for (const helper of ['burrwood-wildlife-worker.js', 'burrwood-surface-map.js','burrwood-simulation-worker.js',
        'burrwood-flock-worker.js','burrwood-window-worker.js','burrwood-waves-worker.js','burrwood-weather-worker.js',
        'burrwood-shrubs-worker.js', 'burrwood-wind-worker.js', 'burrwood-fauna-worker.js',
        'burrwood-canopy-worker.js', 'burrwood-trees.js', 'burrwood-woodland-worker.js',
        'burrwood-koi-worker.js', 'burrwood-encounters-worker.js', 'burrwood-flight-worker.js', 'burrwood-waterside-worker.js']) {
        write('js/' + helper, fs.readFileSync(path.join(scripts, helper)));
    }
    write('js/burrwood-light-worker.js');
    const missing = check('--prune-js');
    expect(missing.status).not.toBe(0);
    expect(missing.stderr).toContain('js/' + water);
    expect(missing.stderr).toContain(font);
    expect(missing.stderr).toContain('js/surface-material-style-worker.js');

    write('js/surface-material-style-worker.js', fs.readFileSync(path.join(scripts, 'surface-material-style-worker.js')));
    write('js/' + water, fs.readFileSync(path.join(scripts, water)));
    write(font);
    expect(check('--prune-js').status).toBe(0);
    for (const helper of ['gpu-actors-batch.js', 'gpu-actors-font.js', 'burrwood-surface-map.js', 'surface-material-style-worker.js']) {
        expect(fs.existsSync(path.join(fixture, 'js', helper))).toBe(true);
    }
    expect(check().status).toBe(0);
});

test('production validates and keeps the shaders fetched by the Burrwood renderer', () => {
    const scripts = path.join(__dirname, '../client/js');
    const worker = 'burrwood-webgpu-worker.js';
    write('js/' + worker, fs.readFileSync(path.join(scripts, worker)));
    for (const dependency of ['burrwood-trees.js', 'burrwood-landscape.js', 'burrwood-wind-worker.js', 'watersurfaces.js', 'burrwood-light-worker.js']) {
        write('js/' + dependency);
    }
    for (const file of ['burrwood-plum-atlas.mjs','burrwood-plum.mjs','lib/pixelfx/core/math.mjs']) {
        write('js/' + file, fs.readFileSync(path.join(scripts, file)));
    }
    const shaders = fs.readdirSync(scripts).filter(name => /^burrwood-.*\.wgsl$/.test(name));
    const missing = 'burrwood-river.wgsl';
    for (const shader of shaders) if (shader !== missing) write('js/' + shader);
    write('js/unused.wgsl');
    const result = check('--prune-js');
    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain('js/' + missing);
    expect(fs.existsSync(path.join(fixture, 'js/unused.wgsl'))).toBe(true);

    write('js/' + missing);
    expect(check('--prune-js').status).toBe(0);
    expect(fs.readdirSync(path.join(fixture, 'js')).filter(name => name.endsWith('.wgsl')).sort()).toEqual(shaders.sort());
});

test('production rejects missing worker scripts before deleting anything', () => {
    write('js/taiko-band-worker.js', "importScripts('band-art.js');");
    write('js/unused.js');
    expect(check('--prune-js').stderr).toContain('js/band-art.js');
    expect(fs.existsSync(path.join(fixture, 'js/unused.js'))).toBe(true);
});

function startupSprites(names, metadata) {
    const modules = metadata.map(data => `define(${JSON.stringify('text!../sprites/' + data.id + '.json')}, function () {
        return ${JSON.stringify(JSON.stringify(data))};
    });`).join('\n');
    write('js/game.js', modules + `\ndefine('game', function () {
        this.spriteNames = ${JSON.stringify(names)};
        throw new Error('Asset validation must not execute the bundle');
    });`);
}

test('rejects missing startup sprite images from embedded custom metadata', () => {
    startupSprites(['hand', 'custom-garden-creature'], [{id: 'hand'}, {id: 'custom-garden-creature'}]);
    write('img/1/hand.png');
    let result = check();
    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain('img/1/custom-garden-creature.png');
    write('img/1/custom-garden-creature.png');
    result = check();
    expect(result.status).toBe(0);
});

test('ignores unused sprite metadata and scales the renderer does not load', () => {
    startupSprites(['hand'], [{id: 'hand'}, {id: 'arrow'}, {id: 'impact'}]);
    write('img/1/hand.png');
    expect(check().status).toBe(0);
});

test('rejects startup sprites absent from the embedded metadata', () => {
    startupSprites(['custom-garden-creature'], [{id: 'hand'}]);
    const result = check();
    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain('missing startup sprite metadata: custom-garden-creature');
});

test('validates automatically registered Toolbox sprites embedded in the bundle', () => {
    startupSprites([], []);
    fs.appendFileSync(path.join(fixture,'js/game.js'), `\ndefine('mapmakerentities', function () {return ${JSON.stringify([{sprite:{id:'item-moon_shard'}}])};});`);
    expect(check().stderr).toContain('img/1/item-moon_shard.png');
    write('img/1/item-moon_shard.png');
    expect(check().status).toBe(0);
});

test('verifies the atlas and optional paint images registered by the built shadow catalog', () => {
    const id = 'text!../img/common/height-proxies/catalog.json', folder = 'img/common/height-proxies/';
    const profiles = {harbor: {height: 'quay.png', paint: 'quay-paint.png'}, caves: {height: 'rock.png'}};
    write('js/game.js', `define('${id}', function () {return ${JSON.stringify(JSON.stringify(profiles))};});
        define('mapassets', ['${id}'], function () {});`);
    // Stale loose metadata cannot satisfy the catalog used inside the game bundle.
    write(folder + 'catalog.json', '{}');
    write(folder + 'quay.png');
    const incomplete = check();
    expect(incomplete.status).not.toBe(0);
    expect(incomplete.stderr).toContain(folder + 'quay-paint.png');
    expect(incomplete.stderr).toContain(folder + 'rock.png');
    write(folder + 'quay-paint.png'); write(folder + 'rock.png');
    expect(check().status).toBe(0);

    write('js/game.js', `define('mapassets', ['${id}'], function () {});`);
    fs.unlinkSync(path.join(fixture, folder, 'catalog.json'));
    expect(check().stderr).toContain(folder + 'catalog.json');
    write(folder + 'catalog.json', JSON.stringify({island: {height: 'island.png'}}));
    expect(check().stderr).toContain(folder + 'island.png');
    write(folder + 'island.png');
    expect(check().status).toBe(0);
});

test('a bundled chess app includes its private CPU worker and local rules modules', () => {
    write('apps/chess/index.html', '<script src="play.js"></script>');
    write('apps/chess/play.js', "new Worker('cpu-worker.mjs', {type: 'module'});");
    expect(check().stderr).toContain('apps/chess/cpu-worker.mjs');
    write('apps/chess/cpu-worker.mjs', "import {Chess} from './chess-engine.mjs'; import './cpu-opponent.js';");
    const result = check();
    expect(result.stderr).toContain('apps/chess/chess-engine.mjs');
    expect(result.stderr).toContain('apps/chess/cpu-opponent.js');
    write('apps/chess/chess-engine.mjs');
    write('apps/chess/cpu-opponent.js');
    expect(check().status).toBe(0);
});
