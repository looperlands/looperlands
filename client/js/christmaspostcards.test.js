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
        requestAnimationFrame: jest.fn()
    });
    return exported;
}

const mapNames = loadModule('mapnames');
const Camera = loadModule('christmaspostcards', { mapnames: mapNames });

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
