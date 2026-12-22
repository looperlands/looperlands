global.Types = {};
const fs = require('fs');
const vm = require('vm');

function sheet(name) {
    const bytes = fs.readFileSync(require.resolve('../img/burrwood-' + name + '.png'));
    return {width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20)};
}

async function worker(name) {
    const image = sheet(name);
    const registry = require('./render-extensions-worker')();
    const time = {now: () => 400};
    vm.runInNewContext(fs.readFileSync(require.resolve('./burrwood-' + name + '-worker'), 'utf8'), {
        self: {RendererExtensions: registry},
        fetch: async () => ({blob: () => image}), createImageBitmap: blob => blob, Date: time
    });
    await new Promise(resolve => setImmediate(resolve));
    const frames = [];
    let depth;
    const ctx = {canvas: {width: 320, height: 240}, save() {}, restore() {}, fillRect() {}, beginPath() {}, arc() {}, fill() {},
        drawImage(source, sx, sy, width, height, x, y) {
            expect(source).toBe(image);
            expect(sx >= 0 && sx + width <= image.width && sy >= 0 && sy + height <= image.height).toBe(true);
            frames.push({sx, sy, x, y, depth});
        }};
    const player = {x: 16, y: 16};
    const view = {scale: 2, mapId: 'burrwood', cameraX: 0, cameraY: 0, player, sceneId: 5,
        entityData: [{localPlayer: player, depthY: 32}]};
    return (at, data, options) => {
        time.now = () => at;
        frames.length = 0;
        const packet = {['burrwood-' + name]: data}, camera = {...view, ...options};
        depth = undefined;
        registry.draw('ground', ctx, packet, camera);
        for (const entry of registry.sorted(packet, camera)) {
            expect(entry.renderAbove).toBe(false);
            depth = entry.y;
            entry.draw(ctx);
        }
        return frames.slice();
    };
}

test('land and water sprites stay inside the exported sheet and freeze under reduced motion', async () => {
    const draw = await worker('botanicals');
    const sites = require('../../server/world-definitions/burrwood-botanicals').plants
        .map(({item}) => ({...item, x: 2, y: 3}));
    const data = {scene: 5, sites};
    expect(draw(480, data)).toHaveLength(sites.length);
    expect(draw(480, data)).not.toEqual(draw(880, data));
    expect(draw(480, data, {sceneId: 4})).toEqual([]);
    expect(draw(480, data, {reducedMotion: true})).toEqual(draw(880, data, {reducedMotion: true}));
});

test('sip burst settles, shows only in-range plants and expires even if the next packet is late', async () => {
    const draw = await worker('brewing');
    const data = {fx: 'firefly', seconds: 40, startedAt: 0, plants: [[2, 1], [16, 1]], radius: 6};
    expect(draw(400, data)).toHaveLength(9);
    expect(draw(400, data, {reducedMotion: true})).toHaveLength(2);
    expect(draw(1200, data)).toHaveLength(2);
    expect(draw(41000, data)).toHaveLength(0);
});

test('potion FX sit below overhead art and sort with the visible avatar or the affected tile', async () => {
    const draw = await worker('brewing');
    const data = {fx: 'spark', seconds: 40, startedAt: 0, plants: [[1, 0]], radius: 6,
        piers: [[1, 3]], burst: {x: 2, y: 2, at: 1000}};
    const [plant, aura, burst, pier] = draw(1200, data);
    expect(plant.depth).toBe(16);
    expect(aura.depth).toBeGreaterThan(32);
    expect(aura.depth).toBeLessThan(33);
    expect(burst.depth).toBeGreaterThan(48);
    expect(burst.depth).toBeLessThan(49);
    expect(pier.depth).toBe(64);
    expect(draw(1200, data, {entityData: []})).toEqual([]);
    expect(draw(1200, data, {entityData: [{localPlayer: {x: 16, y: 16}, depthY: 32, dissolve: {visible: 0}}]})).toEqual([]);
});

test('water prompts yield to fishing and only issue one harvest while awaiting a response', async () => {
    let pick;
    const axios = {post: jest.fn(async () => ({data: {name: 'Whorlweed'}}))};
    const prompt = (game, nearby) => nearby(game)?.target;
    vm.runInNewContext(fs.readFileSync(require.resolve('./burrwood-botanicals'), 'utf8'), {
        define: (_, factory) => {pick = factory(prompt, jest.fn());}, axios
    });
    const target = {id: 'whorlweed', x: 3, y: 5, water: true};
    const config = {rendererExtensions: [{id: 'burrwood-botanicals', data: {sites: [target]}}]};
    const game = {mapId: 'burrwood', player: {gridX: 2, gridY: 4}, worldAmbience: {config}, sessionId: 'one',
        showNotification: jest.fn(), showFishingPrompt: jest.fn(), app: {settings: {getReducedMotion: () => true}}};
    expect(pick.interact(game)).toBe(false);
    game.player.gridX++;
    game.player.isFishing = true;
    expect(pick.interact(game)).toBe(false);
    game.player.isFishing = false;
    expect(pick.prompt(game)).toBe(target);
    expect(pick.interact(game)).toBe(true);
    expect(pick.interact(game)).toBe(true);
    await new Promise(resolve => setImmediate(resolve));
    expect(axios.post).toHaveBeenCalledTimes(1);
    expect(game.showFishingPrompt).toHaveBeenCalledTimes(1);
    expect(game.showNotification).toHaveBeenCalledWith(expect.stringContaining('Whorlweed'));
});

test('the Journal reopens a labelled recipe at the kettle and never starts a mix after leaving it', async () => {
    const node = (tag, className, textContent) => ({
        tag, className, textContent, dataset: {}, children: [],
        get childElementCount() {return this.children.length;},
        append(...nodes) {this.children.push(...nodes);},
        prepend(child) {this.children.unshift(child);},
        setAttribute(name, value) {this[name] = value;},
        replaceChildren(...nodes) {this.children = nodes;},
        querySelector(name) {return this.children.find(child => child.tag === name);}
    });
    const button = (text, click, className) => Object.assign(node('button', className, text), {click});
    const recipe = {items: ['woodmint', 'sunplum'], charm: 'starletter'};
    const shelf = [...require('../../server/world-definitions/burrwood-ingredients').values()].map(item => ({...item, qty: 1}));
    const data = {recipes: [recipe], discoveries: {pockets: recipe}, shelf, now: Date.now()};
    const Brewing = {icon: () => node('img'), result: jest.fn(), open: jest.fn(), habitat: item => item.source};
    let notebook;
    vm.runInNewContext(fs.readFileSync(require.resolve('./burrwood-notebook'), 'utf8'), {
        define: (_, factory) => {notebook = factory(require('../../shared/js/burrwood-brewing'), Brewing);},
        axios: {get: async () => ({data})}
    });
    const pot = {action: 'lookMorelPot'};
    const game = {mapId: 'burrwood', player: {}, map: {findNearestActionTileAround: () => pot}, isNearTileAction: jest.fn(() => true)};
    const journal = {app: {game}, close: jest.fn()}, panel = node('section');
    const page = notebook.open(journal, panel, {node, button});
    await new Promise(resolve => setImmediate(resolve));
    const [index, detail] = panel.children[0].children;
    expect(Brewing.result).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({name: 'Lucky Pockets'}));
    expect(detail.children.some(item => item.textContent?.includes('Wisp’s Star Letter'))).toBe(true);
    const mix = detail.querySelector('button');
    game.isNearTileAction.mockReturnValueOnce(false);
    mix.click();
    expect(Brewing.open).not.toHaveBeenCalled();
    index.children[0].children[2].click();
    expect(detail.children.some(item => item.textContent?.includes('Sunplum'))).toBe(true);
    expect(detail.querySelector('button')).toBeUndefined();
    expect(index.children[1].children.some(row => row.textContent?.includes('Legendary · 0 / 6'))).toBe(true);
    index.children[0].children[1].click();
    page.update();
    expect(detail.children.some(item => item.textContent === 'Stump Square')).toBe(true);
    expect(detail.querySelector('button')).toBeUndefined();
    index.children[0].children[0].click();
    detail.querySelector('button').click();
    expect(journal.close).toHaveBeenCalled();
    expect(Brewing.open).toHaveBeenCalledWith(game, pot, recipe);
});

test('opening the herb notebook or the replacement satchel HUD keeps taps and clicks off the map', () => {
    class Control extends EventTarget {
        constructor() {super(); this.style = {};}
        set onclick(fn) {this.addEventListener('click', fn);}
        append() {}
        remove() {}
        setAttribute() {}
    }
    const dialog = Object.assign(new Control(), {querySelector: () => new Control(), contains: () => true, showModal: jest.fn()});
    const document = {getElementById: () => new Control(), body: new Control(), querySelector: () => null,
        createElement: tag => tag === 'dialog' ? dialog : new Control()};
    let brewing;
    vm.runInNewContext(fs.readFileSync(require.resolve('./burrwood-brewing'), 'utf8'), {
        define: (_, factory) => {brewing = factory(require('../../shared/js/burrwood-brewing'));},
        document, setInterval: jest.fn(), clearInterval, axios: {get: () => new Promise(() => {})}
    });
    const game = {mapId: 'burrwood', player: {}, app: {fieldGuide: {open: jest.fn()}}};
    for (const count of [0, 1]) {
        brewing.sync(game, {count, herbCount: 1}, Date.now());
        for (const type of ['pointerdown', 'touchstart', 'mousedown', 'pointerup', 'touchend', 'mouseup', 'click']) {
            const event = new Event(type, {bubbles: true, cancelable: true});
            game.brewHud.node.dispatchEvent(event);
            expect(event.cancelBubble).toBe(true);
            expect(event.defaultPrevented).toBe(false);
        }
    }
    expect(game.app.fieldGuide.open).toHaveBeenCalledWith('brewing', 'Plants');
    expect(dialog.showModal).toHaveBeenCalledTimes(1);
});
