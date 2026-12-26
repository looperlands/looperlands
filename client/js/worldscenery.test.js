const fs = require('fs'), vm = require('vm');
function setup(PenguinCrossing) {
    let scenery;
    const modules = {penguincrossing: PenguinCrossing, 'relay-audio': require('./relay-audio')};
    vm.runInNewContext(fs.readFileSync(require.resolve('./worldscenery'), 'utf8'), {
        define: (names, factory) => {scenery = factory(...names.map(name => modules[name]));}
    });
    return scenery;
}

test('renderer descriptors load external scripts, reject invalid names and clear removed scenery', () => {
    const scenery = setup(), renderer = {registerExtension: jest.fn(), setExtensionData: jest.fn()};
    scenery.update(renderer, {rendererExtensions: [{id: 'first', script: 'first-worker.js', data: {frame: 1}}, {id: 'second', script: 'second-worker.js', data: {frame: 2}}, {id: 'bad', script: '../escape-worker.js'}]});
    expect(renderer.registerExtension.mock.calls.map(call => call[0])).toEqual(['first-worker.js', 'second-worker.js']);
    scenery.update(renderer, {rendererExtensions: [{id: 'second', script: 'second-worker.js', data: {frame: 3}}]});
    expect(renderer.setExtensionData).toHaveBeenCalledWith('first', null); scenery.update(renderer, null);
    expect(renderer.setExtensionData).toHaveBeenCalledWith('second', null);
});
test('registered music is replaced and cleared without disturbing map music', () => {
    const scenery = setup(), renderer = {registerExtension: jest.fn(), setExtensionData: jest.fn()};
    const original = {track: 'map'}, audio = {areas: [original], addArea(...args) {this.areas.push({args});}, updateMusic: jest.fn()}, game = {audioManager: audio};
    scenery.update(renderer, {musicAreas: [{x: 1, y: 2, width: 3, height: 4, track: 'music'}]}, game);
    expect(audio.areas).toHaveLength(2); scenery.update(renderer, null, game); expect(audio.areas).toEqual([original]);
    expect(audio.updateMusic).toHaveBeenCalledTimes(2);
});

test('island updates preserve a visitor’s crossing until the seasonal board disappears', () => {
    const puzzle = {place: jest.fn(), dispose: jest.fn()};
    const Crossing = jest.fn(() => puzzle), scenery = setup(Crossing);
    const renderer = {registerExtension: jest.fn(), setExtensionData: jest.fn()};
    const game = {app: {settings: {}}};
    const sign = {id: 'winter-penguin-puzzle', script: 'winter-penguin-puzzle-worker.js', data: {sceneId: 742}};
    const island = {rendererExtensions: [sign]};
    scenery.update(renderer, island, game);
    scenery.update(renderer, island, game);
    expect(Crossing).toHaveBeenCalledTimes(1);
    expect(puzzle.place).toHaveBeenCalledWith(sign);
    scenery.update(renderer, null, game);
    expect(puzzle.dispose).toHaveBeenCalledTimes(1);
    expect(game.penguinCrossing).toBeNull();
    expect(renderer.setExtensionData).toHaveBeenCalledWith(sign.id, null);
});


test('world packets pass the current preview actors to the active game client', () => {
    const scenery = setup(), renderer = {registerExtension: jest.fn(), setExtensionData: jest.fn()};
    const game = {client: {syncHolidayPreviewActors: jest.fn()}};
    const actor = [1234, 'winter_pip', 12, 34, false, {label: 'Pip'}];
    scenery.update(renderer, {holidayPreviewActors: [actor]}, game);
    expect(game.client.syncHolidayPreviewActors).toHaveBeenLastCalledWith([actor]);
    scenery.update(renderer, {}, game);
    expect(game.client.syncHolidayPreviewActors).toHaveBeenLastCalledWith([]);
});
