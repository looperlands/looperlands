const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function loadModule(name, dependencies = {}) {
    let exported;
    vm.runInNewContext(fs.readFileSync(path.join(__dirname, name + '.js'), 'utf8'), {
        define: (imports, factory) => {
            exported = typeof imports === 'function' ? imports() : factory(...imports.map(id => dependencies[id]));
        },
        URLSearchParams,
        performance,
        setTimeout: jest.fn(), window: {crypto: {subtle: {}}},
        Types: {Messages: {WORLD_PHOTO_PRINT: 89}},
        document: {createElement: () => ({})},
        requestAnimationFrame: jest.fn()
    });
    return exported;
}

const mapNames = loadModule('mapnames');
const store = {save: jest.fn().mockResolvedValue(17), label: jest.fn()};
const wallprint = {prepare: jest.fn()};
const Camera = loadModule('christmaspostcards', { wallprint, mapnames: mapNames, 'christmaspostcard-art': require('./christmaspostcard-art'), photostore: store });

function createCamera(mapId, scene, seasonal = false) {
    const camera = Object.create(Camera.prototype);
    Object.assign(camera, {
        game: {
            map: {mapId},
            sessionId: 1,
            player: {name: 'Tester'},
            getViewScene: () => scene,
            renderer: {captureWorldPhoto: jest.fn().mockResolvedValue({bitmap: {}, focus: null})}
        },
        seasonal,
        albumStatus: {},
        photoResult: {append(node) {this.textContent += node.textContent;}},
        worldPhotoCanvas: jest.fn(),
        encodeWorldPhoto: jest.fn().mockResolvedValue('print'),
        draft: {},
        trigger: {focus: jest.fn()},
        dialog: {classList: {toggle: jest.fn()}, showModal: jest.fn()},
        viewfinder: {classList: {add: jest.fn()}},
        listeners: {signal: {aborted: false}},
        title: {},
        png: {},
        preview: {setAttribute: jest.fn()},
        shutterMode: {},
        greeting: {},
        canCapture: () => true,
        playShutter: jest.fn(),
        resetLens: jest.fn(),
        updateCard: jest.fn(),
        resetViewfinder: jest.fn()
    });
    return camera;
}

test.each([
    ['robits', undefined, 'Cyber City'],
    ['robits', {name: 'robits'}, 'Cyber City'],
    ['cobsfarm', {name: 'The Barn'}, "Cob's Farm"],
    ['m88n2', undefined, 'The Nexus'],
    ['local-custom', {name: '  Test Garden  '}, 'Test Garden'],
    ['local-custom', {name: 'local-custom'}, 'LooperLands'],
    ['constructor', undefined, 'LooperLands']
])('world camera labels %s from the shared map catalogue or a safe fallback', async (mapId, scene, place) => {
    const camera = createCamera(mapId, scene);
    await camera.takePhoto();
    expect(camera.game.renderer.captureWorldPhoto).toHaveBeenCalledWith(mapId);
    expect(camera.photo.place).toBe(place);
    expect(camera.preview.setAttribute).toHaveBeenCalledWith('aria-label', 'Photo at ' + place);
    expect(camera.dialog.showModal).toHaveBeenCalledTimes(1);
    expect(camera.updateCard).toHaveBeenCalledTimes(1);
});

test('seasonal postcards use the same public name', async () => {
    const camera = createCamera('robits', {name: 'robits'}, true);
    await camera.takePhoto();
    expect(camera.photo.place).toBe('Cyber City');
    expect(camera.preview.setAttribute).toHaveBeenCalledWith(
        'aria-label', 'Christmas postcard from Tester at Cyber City'
    );
    expect(camera.dialog.showModal).toHaveBeenCalledTimes(1);
});

test('the shutter counts only the current crop and sends no pixels, even on a motion retake', async () => {
    const camera = createCamera('burrwood');
    const bitmap = {width: 1000, height: 600, close: jest.fn()};
    const subjects = [
        {id: '812', points: [500, 300]}, {id: '813', points: [110, 300]},
        {id: 'fx:duck', points: [560, 340, 580, 320]}, {id: 'fx:empty', points: []}
    ];
    const sendWorldPhoto = jest.fn();
    Object.assign(camera, {settings: {zoom: 1}, status: {}, retake: {}});
    Object.assign(camera.game, {client: {supportsPhotoQuests: true, sendWorldPhoto}, audioManager: {playSound: jest.fn()}});
    camera.game.renderer.captureWorldPhoto.mockResolvedValue({bitmap, focus: {x: 500, y: 300}, subjects});
    await camera.takePhoto();
    expect(sendWorldPhoto).toHaveBeenCalledWith(1, ['812', 'fx:duck']);
    camera.settings = {zoom: 3, x: -350};
    camera.dialog.open = true;
    camera.shutterMode.value = 'motion';
    await camera.retakePhoto();
    expect(camera.game.renderer.captureWorldPhoto).toHaveBeenLastCalledWith('burrwood', true);
    expect(sendWorldPhoto).toHaveBeenLastCalledWith(2, ['813']);
    camera.showPhotoResult(2, {added: ['Petal'], done: 3, total: 11});
    camera.showPhotoResult(1, {added: [], done: 2, total: 11});
    expect(camera.photoResult.textContent).toContain('3/11');
    expect(camera.photoResult.textContent).toContain('Petal');
    expect(camera.photoResult.textContent).toContain('New portrait!');
    expect(camera.photoResult.className).toBe('portrait-added');
    expect(camera.game.audioManager.playSound).toHaveBeenLastCalledWith('achievement');
    await camera.saving;
    expect(store.label).toHaveBeenCalledWith(17, ['Petal']);
    camera.game.renderer.captureWorldPhoto.mockRejectedValueOnce(new Error('timeout'));
    await camera.retakePhoto();
    expect(sendWorldPhoto).toHaveBeenCalledTimes(2);
});

test('the album records every shutter including non-quest shots and retakes, never a lens change', async () => {
    const camera = createCamera('main');
    camera.game.audioManager = {playSound: jest.fn()};
    camera.game.storage = {walletId: 'w', nftId: 'a'};
    camera.game.renderer.captureWorldPhoto.mockResolvedValue({bitmap: {close: jest.fn()}});
    camera.status = camera.retake = {};
    store.save.mockClear();
    await camera.takePhoto();
    camera.dialog.open = true;
    camera.updateCard();
    await camera.retakePhoto();
    expect(store.save).toHaveBeenCalledTimes(2);
    expect(store.save).toHaveBeenLastCalledWith(camera.game.storage, camera.photo.place, camera.draft.image);
    expect(camera.encodeWorldPhoto).toHaveBeenCalledTimes(2);
});

test('unavailable browser storage leaves the shutter and journal independent', async () => {
    const camera = createCamera('burrwood');
    camera.game.renderer.captureWorldPhoto.mockResolvedValue({bitmap: {width: 500, height: 300}, subjects: []});
    camera.game.client = {supportsPhotoQuests: true, sendWorldPhoto: jest.fn()};
    camera.settings = {zoom: 1};
    store.save.mockRejectedValueOnce(new Error('QuotaExceededError'));
    await camera.takePhoto();
    await camera.saving;
    expect(camera.albumStatus.textContent).toContain('Download');
    expect(camera.game.client.sendWorldPhoto).toHaveBeenCalledWith(1, []);
    expect(camera.dialog.showModal).toHaveBeenCalledTimes(1);
});

test('a late photo after changing maps does not report any sightings', async () => {
    const camera = createCamera('burrwood');
    const bitmap = {close: jest.fn()};
    camera.game.client = {supportsPhotoQuests: true, sendWorldPhoto: jest.fn()};
    camera.game.renderer.captureWorldPhoto.mockResolvedValue({bitmap, subjects: [{id: '812', points: [1, 1]}]});
    const pending = camera.takePhoto();
    camera.game.map = {mapId: 'main'};
    await pending;
    expect(bitmap.close).toHaveBeenCalled();
    expect(camera.game.client.sendWorldPhoto).not.toHaveBeenCalled();
});

test('the wall receives only a digest at capture and out-of-order receipts label their own album records', async () => {
    const camera = createCamera('burrwood');
    const client = {photoWall: {x: 39, y: 752}, supportsPhotoQuests: true, sendMessage: jest.fn()};
    camera.game.client = client;
    camera.settings = {zoom: 1};
    camera.photo = {image: {width: 1000, height: 600}, focus: {x: 500, y: 300}};
    const subject = [{id: '812', points: [500, 300]}];
    for (const shot of [1, 2]) {
        camera.shot = shot;
        camera.saving = Promise.resolve(shot + 100);
        wallprint.prepare.mockResolvedValueOnce({digest: 'digest-' + shot, pixels: 'private-' + shot});
        camera.reportPhoto(subject, {});
        await Promise.resolve();
        expect(client.sendMessage).toHaveBeenLastCalledWith([89, shot, ['812'], 'digest-' + shot]);
    }
    const print = {book: 'BURR_PHOTOS', proof: 'proof'};
    camera.showPhotoResult(2, {added: [], print});
    camera.showPhotoResult(1, {added: ['Petal'], print});
    await camera.saving;
    expect(store.label).toHaveBeenCalledWith(101, ['Petal'], {...print, pixels: 'private-1'});
    expect(store.label).toHaveBeenCalledWith(102, [], {...print, pixels: 'private-2'});
});
