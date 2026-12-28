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
        document: {createElement: () => ({})},
        requestAnimationFrame: jest.fn()
    });
    return exported;
}

const mapNames = loadModule('mapnames');
const store = {save: jest.fn().mockResolvedValue(17), label: jest.fn()};
const Camera = loadModule('christmaspostcards', { mapnames: mapNames, 'christmaspostcard-art': require('./christmaspostcard-art'), photostore: store });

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
        trigger: {blur: jest.fn(), focus: jest.fn()},
        dialog: {classList: {toggle: jest.fn()}, showModal: jest.fn(function () { this.open = true; })},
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

test('closing a photo restores a menu selection but leaves Enter and Space free after a world shot', async () => {
    const camera = createCamera('main');
    camera.clearDraft = jest.fn();
    const menuButton = {focus: jest.fn()};
    await camera.takePhoto(menuButton);
    camera.dialog.open = false;
    camera.onDialogClose();
    expect(menuButton.focus).toHaveBeenCalledTimes(1);

    await camera.takePhoto();
    camera.dialog.open = false;
    camera.onDialogClose();
    expect(menuButton.focus).toHaveBeenCalledTimes(1);
    expect(camera.trigger.focus).not.toHaveBeenCalled();
});

test('an unavailable camera releases the clicked button even without opening a preview', async () => {
    const camera = createCamera('main');
    camera.canCapture = () => false;
    camera.game.showNotification = jest.fn();
    await camera.takePhoto();
    expect(camera.trigger.blur).toHaveBeenCalled();
    expect(camera.dialog.showModal).not.toHaveBeenCalled();
});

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
    expect(camera.trigger.focus).not.toHaveBeenCalled();
    expect(camera.game.client.sendWorldPhoto).not.toHaveBeenCalled();
});

test('a composition must fit the whole crop, keeps priority in a crowd and gives a scene-specific hint', () => {
    const camera = createCamera('burrwood');
    const sendWorldPhoto = jest.fn();
    camera.game.client = {sendWorldPhoto};
    camera.game.player.id = 7;
    camera.dialog.open = true;
    camera.shot = 2;
    camera.settings = {zoom: 1};
    camera.photo = {image: {width: 1000, height: 600}, focus: {x: 500, y: 300}};
    const crowd = Array.from({length: 80}, (_, i) => ({id: String(i), points: [500, 300]}));
    camera.reportPhoto([...crowd, {id: 'sky:tea', whole: true, points: [500, 300, -5, 15]},
        {id: 'sky:market', whole: true, points: [500, 300, 450, 320]}]);
    const [, ids] = sendWorldPhoto.mock.calls[0];
    expect(ids).toHaveLength(64);
    expect(ids.slice(0, 2)).toEqual(['7', 'sky:market']);
    expect(ids).not.toContain('sky:tea');
    camera.showPhotoResult(2, {scene: true, message: 'Wait for rain.', added: [], done: 5, total: 16});
    expect(camera.photoResult.textContent).toContain('Wait for rain.');
    camera.showPhotoResult(2, {scene: true, added: ['Dry Sock Inn'], done: 6, total: 16});
    expect(camera.photoResult.textContent).toContain('New scene!');
});

test('camera sends only quest subjects and labels out-of-order album records', async () => {
    const camera = createCamera('burrwood');
    const client = {photoWall: {x: 39, y: 752}, supportsPhotoQuests: true, sendWorldPhoto: jest.fn()};
    camera.game.client = client;
    camera.settings = {zoom: 1};
    camera.photo = {image: {width: 1000, height: 600}, focus: {x: 500, y: 300}};
    for (const shot of [1, 2]) {
        camera.shot = shot;
        camera.saving = Promise.resolve(shot + 100);
        camera.reportPhoto([{id: '812', points: [500, 300]}]);
        expect(client.sendWorldPhoto).toHaveBeenLastCalledWith(shot, ['812']);
    }
    camera.showPhotoResult(2, {added: ['Iris']});
    camera.showPhotoResult(1, {added: ['Petal']});
    await camera.saving;
    expect(store.label).toHaveBeenCalledWith(101, ['Petal']);
    expect(store.label).toHaveBeenCalledWith(102, ['Iris']);
});
