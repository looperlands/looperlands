const fs = require('fs');
const vm = require('vm');

function camera({systemMotion = false, gameMotion = false} = {}) {
    let Postcards;
    const timers = [];
    vm.runInNewContext(fs.readFileSync(require.resolve('./christmaspostcards'), 'utf8'), {
        define: (_, factory) => {Postcards = factory();},
        URLSearchParams, performance, requestAnimationFrame: jest.fn(),
        setTimeout: (callback, delay) => timers.push({callback, delay})
    });
    const bitmap = {close: jest.fn()};
    const renderer = {captureWorldPhoto: jest.fn(async () => ({bitmap, focus: {x: 2, y: 3}}))};
    const game = {
        renderer, started: true, playerPositionReady: true, player: {name: 'Looper'},
        map: {mapId: 'main'}, sessionId: 'local', getViewScene: () => ({name: 'Town'}),
        app: {settings: {getReducedMotion: () => gameMotion}},
        audioManager: {playSound: jest.fn()}, showNotification: jest.fn()
    };
    const postcards = Object.assign(Object.create(Postcards.prototype), {
        game, available: true, motionPreference: {matches: systemMotion},
        trigger: {focus: jest.fn()}, listeners: {signal: {aborted: false}},
        viewfinder: {classList: {add: jest.fn(), toggle: jest.fn(), remove: jest.fn()}},
        dialog: {classList: {toggle: jest.fn()}, showModal: jest.fn()},
        preview: {setAttribute: jest.fn()}, greeting: {}, updateCard: jest.fn(), clearDraft: jest.fn()
    });
    return {postcards, game, bitmap, timers};
}

test.each([
    ['ordinary', {}, false, 215],
    ['system reduced motion', {systemMotion: true}, true, 85],
    ['game reduced motion', {gameMotion: true}, true, 85]
])('a successful capture plays one %s shutter confirmation', async (_, modes, quiet, duration) => {
    const {postcards, game, timers} = camera(modes);
    const capture = postcards.takePhoto();
    expect(postcards.viewfinder.classList.add).toHaveBeenCalledWith('framing');
    expect(game.audioManager.playSound).not.toHaveBeenCalled();
    await new Promise(setImmediate);
    expect(game.audioManager.playSound).toHaveBeenCalledTimes(1);
    expect(game.audioManager.playSound).toHaveBeenCalledWith('postcard-shutter');
    expect(postcards.viewfinder.classList.toggle).toHaveBeenCalledWith('quiet', quiet);
    expect(postcards.viewfinder.classList.add).toHaveBeenCalledWith('snapped');
    expect(timers[0].delay).toBe(duration);
    timers[0].callback();
    await capture;
    expect(postcards.dialog.showModal).toHaveBeenCalledTimes(1);
    expect(postcards.viewfinder.classList.remove).toHaveBeenCalledWith('framing', 'snapped', 'quiet');
});

test('a failed or stale photo never confirms nor opens a postcard', async () => {
    const failed = camera();
    failed.game.renderer.captureWorldPhoto.mockRejectedValueOnce(new Error('capture failed'));
    await failed.postcards.takePhoto();
    expect(failed.game.showNotification).toHaveBeenCalledWith('The photo could not be taken. Try again.');
    expect(failed.game.audioManager.playSound).not.toHaveBeenCalled();
    expect(failed.postcards.dialog.showModal).not.toHaveBeenCalled();
    expect(failed.postcards.viewfinder.classList.add).not.toHaveBeenCalledWith('snapped');

    const stale = camera();
    const capture = stale.postcards.takePhoto();
    stale.game.sessionId = 'new session';
    await capture;
    expect(stale.bitmap.close).toHaveBeenCalledTimes(1);
    expect(stale.game.audioManager.playSound).not.toHaveBeenCalled();
    expect(stale.postcards.dialog.showModal).not.toHaveBeenCalled();
    expect(stale.postcards.viewfinder.classList.add).not.toHaveBeenCalledWith('snapped');
});
