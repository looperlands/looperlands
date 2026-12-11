const fs = require('fs');
const path = require('path');
const vm = require('vm');

function fixture() {
    let NexusPiano;
    let inScene = true;
    const audio = {sync: jest.fn(), on: jest.fn(), off: jest.fn(), quiet: jest.fn(), destroy: jest.fn()};
    const renderer = {registerExtension: jest.fn(), setExtensionData: jest.fn()};
    const game = {
        renderer, player: {gridX: 145, gridY: 145},
        map: {getCurrentScene: () => ({contains: () => inScene})},
        currentTime: 100
    };
    vm.runInNewContext(fs.readFileSync(path.join(__dirname, 'nexuspiano.js'), 'utf8'), {
        define: (_, factory) => { NexusPiano = factory({Keys: class {}}, function () { return audio; }); }
    });
    const piano = new NexusPiano(game, {x: 145, y: 147, width: 1, promptAnchor: {x: 145.5, y: 145.5}});
    return {piano, audio, game, renderer, leave() { inScene = false; }};
}

test('existing spectator notes drive pitch-colored visuals at the mapped piano even when sound is muted', () => {
    const {piano, audio, renderer} = fixture();
    expect(renderer.registerExtension).toHaveBeenCalledWith('piano-audience-worker.js');
    piano.receive({type: 'sync', own: false, mode: 'free'});
    piano.receive({type: 'on', pitch: 60, at: 33});
    expect(audio.on).toHaveBeenCalledWith(60, 33);
    expect(renderer.setExtensionData).toHaveBeenLastCalledWith('piano-audience', {
        anchor: {x: 145.5, y: 145.5}, notes: [{pitch: 60, at: 100}]
    });
    piano.receive({type: 'quiet'});
    expect(renderer.setExtensionData).toHaveBeenLastCalledWith('piano-audience', null);
});

test('quiet, room exit, player-owned events and invalid pitches cannot add visuals', () => {
    const {piano, renderer, leave} = fixture();
    piano.receive({type: 'on', pitch: 60});
    piano.receive({type: 'sync', own: false, mode: 'free'});
    piano.receive({type: 'on', pitch: '60'});
    piano.own = true;
    piano.receive({type: 'on', pitch: 60});
    piano.own = false;
    leave();
    piano.receive({type: 'on', pitch: 61});
    expect(renderer.setExtensionData).not.toHaveBeenCalled();
});

test('fast chords cannot flood the renderer and notes disappear with the map lifecycle', () => {
    const {piano, game, renderer} = fixture();
    piano.receive({type: 'sync', own: false, mode: 'song'});
    for (let i = 0; i < 50; i++) {
        game.currentTime = 100 + i * 40;
        piano.receive({type: 'on', pitch: 60 + i % 12});
    }
    const notes = renderer.setExtensionData.mock.calls.at(-1)[1].notes;
    expect(notes).toHaveLength(8);
    expect(notes.every(note => game.currentTime - note.at < 950)).toBe(true);
    expect(renderer.setExtensionData).toHaveBeenCalledTimes(25);
    piano.destroy();
    expect(renderer.setExtensionData).toHaveBeenLastCalledWith('piano-audience', null);
});

test('worker avoids expired notes or drift with reduced motion', () => {
    let draw;
    vm.runInNewContext(fs.readFileSync(path.join(__dirname, 'piano-audience-worker.js'), 'utf8'), {
        self: {RendererExtensions: {register: (_, feature) => { draw = feature.draw; }}}
    });
    const ctx = {canvas: {width: 240, height: 240}, save: jest.fn(), restore: jest.fn(), scale: jest.fn(), fillRect: jest.fn()};
    const state = {anchor: {x: 5, y: 5}, notes: [{at: 0, pitch: 60}]};
    draw(ctx, state, {cameraX: 0, cameraY: 0, scale: 2, healthTime: 200, reducedMotion: true});
    const still = ctx.fillRect.mock.calls[0];
    expect(ctx.scale).toHaveBeenLastCalledWith(2, 2);
    ctx.fillRect.mockClear();
    draw(ctx, state, {cameraX: 0, cameraY: 0, scale: 2, healthTime: 200, reducedMotion: false});
    expect(ctx.fillRect.mock.calls[0][1]).toBeLessThan(still[1]);
    ctx.fillRect.mockClear();
    draw(ctx, state, {cameraX: 0, cameraY: 0, scale: 2, healthTime: 951, reducedMotion: false});
    expect(ctx.fillRect).not.toHaveBeenCalled();
});
