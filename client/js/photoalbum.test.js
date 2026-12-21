const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const Sky = require('./burrwoodsky-worker');

function node(children = {}) {
    return {
        dataset: {}, hidden: false, querySelector: key => children[key],
        setAttribute(name, value) {this[name] = value;},
        removeAttribute(name) {delete this[name];},
        addEventListener(name, callback) {this[name] = callback;},
        replaceChildren() {}, append() {}
    };
}

function albumFixture() {
    const app = {sessionId: 'me/one', settings: {getReducedMotion: () => false}};
    app.game = {mapId: 'main', storage: {}, renderer: {registerExtension: jest.fn(), setExtensionData: jest.fn()}};
    const store = {keys: jest.fn().mockResolvedValue([]), read: jest.fn()};
    const axios = {get: jest.fn().mockResolvedValue({data: []})};
    const URL = {createObjectURL: photo => photo, revokeObjectURL: jest.fn()};
    const motion = node();
    const ctx = {drawImage: jest.fn(), clearRect: jest.fn()};
    const canvas = {...node(), width: 320, height: 160, getContext: () => ctx};
    const status = node(), note = node(), pause = node();
    const toggle = node(), companion = node({input: toggle});
    const panorama = node({canvas, button: pause, '[role="status"]': status, '.panorama-note': note, '.panorama-butterfly': companion});
    const photo = node(), download = node(), caption = node();
    const photos = node({
        img: photo, a: download, figure: node(), figcaption: caption, '[role="status"]': node(),
        '.album-strip': node(), '.album-previous': node(), '.album-next': node()
    });
    const panel = node({
        '#album-photos': photos, '#album-panorama': panorama,
        '[aria-controls="album-photos"]': node(), '[aria-controls="album-panorama"]': node()
    });
    function load(name, ...deps) {
        let Module;
        vm.runInNewContext(fs.readFileSync(require.resolve('./' + name), 'utf8'), {
            define: (_, factory) => {Module = factory(...deps);},
            document: {createElement: () => node()}, window: {matchMedia: () => motion},
            Image: class {async decode() {}}, AbortController, setInterval, clearInterval, axios, URL
        });
        return Module;
    }
    const Album = load('photoalbum', store, load('sky-panorama', Sky, load('burrwood-sky', Sky)));
    const album = new Album(panel, new AbortController().signal, {app});
    return {app, album, ctx, status, note, pause, motion, axios, URL, store, photo, photos, download, caption, companion, toggle};
}

beforeEach(() => {jest.useFakeTimers();});
afterEach(() => {jest.useRealTimers();});

test('switching album views preserves the selected local print even when the Journal is unavailable', async () => {
    const {album, store, axios, status, photo, download, caption, URL} = albumFixture();
    store.keys.mockResolvedValue([1, 2]);
    store.read.mockResolvedValue([{image: 'first', taken: 1}, {image: 'second', taken: 2, place: 'Burrwood'}]);
    await album.open({});
    await album.select(1);
    expect(axios.get).not.toHaveBeenCalled();
    axios.get.mockRejectedValue(new Error('Offline'));
    await album.showPanorama(true);
    expect(status.textContent).toMatch(/Can’t load/);
    album.showPanorama(false);
    expect(photo.src).toBe('second');
    expect(caption.textContent).toContain('Burrwood');
    expect(download.download).toBe('looperlands-2.png');
    expect(URL.revokeObjectURL).not.toHaveBeenCalled();
    album.close();
    expect(URL.revokeObjectURL).toHaveBeenCalledTimes(2);
});

test('before meeting Iris the album shows a still sketch and directions, even without browser storage', async () => {
    const {album, store, ctx, note, status} = albumFixture();
    store.keys.mockRejectedValue(new Error('Storage unavailable'));
    await album.open({});
    await album.showPanorama(true);
    expect(status.textContent).toContain('0 / 16');
    expect(note.textContent).toContain('Stump Pond');
    expect(ctx.drawImage).toHaveBeenCalledTimes(1);
    expect(ctx.drawImage).toHaveBeenCalledWith(expect.objectContaining({src: 'img/journal/sky-panorama.png'}),
        0, 0, 320, 160, 0, 0, 320, 160);
    expect(jest.getTimerCount()).toBe(0);
});

test('only matches from this player’s paused sketchbook animate, regardless of map, order or other quests', async () => {
    const {album, app, ctx, axios, status, note, pause, motion} = albumFixture();
    app.game = {mapId: 'main'};
    axios.get.mockResolvedValue({data: [
        {id: 'BURR_PHOTOS', objectives: [{id: 'dam', done: true}]},
        {id: Sky.id, status: 'IRIS_PAUSED', objectives: [
            {id: 'blue', done: true}, {id: 'dam', done: false}, {id: 'balloon', done: true}
        ]}
    ]});
    await album.showPanorama(true);
    expect(axios.get).toHaveBeenCalledWith('/session/me%2Fone/quests?includePaused=1', expect.anything());
    expect(note.textContent).toContain('resume');
    expect(status.textContent).toContain('2 / 16');
    const destinations = () => ctx.drawImage.mock.calls.map(args => args.slice(5));
    expect(destinations()).toEqual([[0, 0, 320, 160], [80, 0, 40, 80], [240, 80, 40, 80]]);
    ctx.drawImage.mockClear();
    jest.advanceTimersByTime(200);
    expect(destinations()).toEqual([[80, 0, 40, 80], [240, 80, 40, 80]]);
    pause.click();
    expect(jest.getTimerCount()).toBe(0);
    pause.click();
    expect(jest.getTimerCount()).toBe(1);
    motion.matches = true;
    motion.change();
    expect(jest.getTimerCount()).toBe(0);
    album.close();
    expect(ctx.clearRect).toHaveBeenCalled();
});

test('the private album offers a companion switch only after hand-in, independent of panorama playback', async () => {
    const {album, app, toggle, companion, axios, pause} = albumFixture();
    const book = {id: Sky.id, status: 'IN_PROGRESS', readyToReport: true, objectives: [{id: 'blue', done: true}]};
    axios.get.mockResolvedValue({data: [book]});
    await album.showPanorama(true);
    expect(companion.hidden).toBe(true);
    await album.showPanorama(false);
    book.status = 'COMPLETED';
    await album.showPanorama(true);
    expect(companion.hidden).toBe(false);
    expect(toggle.checked).toBe(true);
    toggle.checked = false;
    toggle.change();
    expect(app.game.renderer.setExtensionData).toHaveBeenLastCalledWith('burrwood-blue', null);
    expect(pause.textContent).toBe('Pause');
    await album.showPanorama(false);
    await album.showPanorama(true);
    expect(toggle.checked).toBe(false);
    toggle.checked = true;
    toggle.change();
    expect(app.game.blueButterfly).toBe(true);
    album.close();
    expect(companion.hidden).toBe(true);
});

test('a completed book colours every part under the in-game reduced motion setting', async () => {
    const {album, ctx, axios, app, status, pause} = albumFixture();
    app.settings.getReducedMotion = () => true;
    const objectives = Sky.scenes.map(({id}) => ({id, done: true}));
    axios.get.mockResolvedValue({data: [{id: Sky.id, status: 'COMPLETED', objectives}]});
    await album.showPanorama(true);
    expect(status.textContent).toContain('16 / 16');
    const paints = ctx.drawImage.mock.calls.slice(1);
    expect(new Set(paints.map(call => call.slice(5).join(','))).size).toBe(16);
    expect(pause.hidden).toBe(true);
    expect(jest.getTimerCount()).toBe(0);
    const png = fs.readFileSync(path.join(__dirname, '../img/journal/sky-panorama.png'));
    expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([960, 480]);
});

test('the eight colour frames loop until the player returns to Photos', async () => {
    const {album, ctx, axios, note} = albumFixture();
    const objectives = Sky.scenes.map(({id}) => ({id, done: true}));
    axios.get.mockResolvedValue({data: [{id: Sky.id, objectives, readyToReport: true, desc: 'Return to Iris.'}]});
    await album.showPanorama(true);
    expect(note.textContent).toBe('Return to Iris.');
    jest.advanceTimersByTime(1600);
    const origins = ctx.drawImage.mock.calls.filter(call => call[5] === 0 && call[6] === 0);
    expect(origins.map(call => call.slice(1, 3))).toEqual([
        [0, 0], [320, 0], [640, 0], [0, 160], [320, 160], [640, 160], [0, 320], [320, 320], [640, 320], [320, 0]
    ]);
    album.showPanorama(false);
    expect(jest.getTimerCount()).toBe(0);
});

test('a late response from a closed album cannot repaint another session’s page', async () => {
    const {album, app, ctx, axios, status} = albumFixture();
    let reply;
    axios.get.mockImplementationOnce(() => new Promise(resolve => {reply = resolve;}));
    const pending = album.showPanorama(true);
    album.close();
    app.sessionId = 'two';
    await album.showPanorama(true);
    reply({data: [{id: Sky.id, objectives: [{id: 'dam', done: true}]}]});
    await pending;
    expect(ctx.drawImage).toHaveBeenCalledTimes(1);
    expect(status.textContent).toContain('0 / 16');
    expect(jest.getTimerCount()).toBe(0);
});
