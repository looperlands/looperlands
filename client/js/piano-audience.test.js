const fs = require('fs');
const path = require('path');
const vm = require('vm');

function fixture() {
    let NexusPiano;
    let inScene = true;
    const audio = {sync: jest.fn(), elapsed: 0, on: jest.fn(), off: jest.fn(), quiet: jest.fn(), destroy: jest.fn()};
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
    expect(renderer.setExtensionData).toHaveBeenLastCalledWith('piano-audience', expect.objectContaining({
        anchor: {x: 145.5, y: 145.5}, title: 'Free play', duration: 0, notes: [{pitch: 60, at: 100}]
    }));
    piano.receive({type: 'quiet'});
    expect(renderer.setExtensionData).toHaveBeenLastCalledWith('piano-audience', null);
});

test('quiet, room exit, player-owned events and invalid pitches cannot add visuals', () => {
    const {piano, renderer, leave} = fixture();
    piano.receive({type: 'on', pitch: 60});
    expect(renderer.setExtensionData).not.toHaveBeenCalled();
    piano.receive({type: 'sync', own: false, mode: 'free'});
    renderer.setExtensionData.mockClear();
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
    expect(renderer.setExtensionData).toHaveBeenCalledTimes(26); // One plaque and 25 throttled notes.
    piano.destroy();
    expect(renderer.setExtensionData).toHaveBeenLastCalledWith('piano-audience', null);
});

test('a late listener sees the current practice chart before any notes and clears it when the pianist stops', () => {
    const {piano, audio, renderer} = fixture();
    audio.song = {title: 'Moonlit Pier', duration: 56000};
    audio.elapsed = 14000;
    piano.receive({type: 'sync', mode: 'song', song: 3, own: false, practice: true});
    expect(renderer.setExtensionData).toHaveBeenLastCalledWith('piano-audience', expect.objectContaining({
        title: 'Moonlit Pier', duration: 56000, startedAt: -13900, notes: []
    }));
    piano.receive({type: 'sync', mode: 'idle', own: false});
    expect(renderer.setExtensionData).toHaveBeenLastCalledWith('piano-audience', null);
});

test('joining the queue shows the current performance, follows changes and hands off to the player', () => {
    const {piano, renderer} = fixture();
    piano.receive({type: 'sync', mode: 'song', song: 3, own: false, practice: true});
    const view = piano.view = {queued: jest.fn(), nowPlaying: jest.fn(), seat: jest.fn(), sync: jest.fn()};
    piano.receive({type: 'queued'});
    expect(view.queued).toHaveBeenCalled();
    expect(view.nowPlaying).toHaveBeenCalledWith('song', 3, true);
    piano.receive({type: 'sync', mode: 'free', song: -1, own: false});
    expect(view.nowPlaying).toHaveBeenLastCalledWith('free', -1, false);
    piano.receive({type: 'seat', canRank: true, chartVariants: true, practice: true});
    piano.receive({type: 'sync', mode: 'song', song: 0, own: true, practice: true, difficulty: 'expert'});
    expect(view.seat).toHaveBeenCalledWith(true, true, true);
    expect(view.sync).toHaveBeenCalledWith('song', 0, false, 'expert', true);
    expect(view.nowPlaying).toHaveBeenCalledTimes(2);
    expect(renderer.setExtensionData).toHaveBeenLastCalledWith('piano-audience', null);
});

function worker() {
    let draw;
    vm.runInNewContext(fs.readFileSync(path.join(__dirname, 'piano-audience-worker.js'), 'utf8'), {
        self: {RendererExtensions: {register: (_, feature) => { draw = feature.draw; }}}
    });
    const ctx = {canvas: {width: 240, height: 240}, save: jest.fn(), restore: jest.fn(), scale: jest.fn(),
        fillRect: jest.fn(), measureText: () => ({width: 50}), fillText: jest.fn()};
    return {ctx, draw};
}

test('the progress strip follows the listener clock, clamped during count-in and decay', () => {
    const {ctx, draw} = worker();
    const state = {anchor: {x: 5, y: 5}, notes: [], title: 'Moonlit Pier', startedAt: 100, duration: 5000};
    function width(healthTime) {
        draw(ctx, state, {cameraX: 0, cameraY: 0, scale: 2, healthTime, reducedMotion: true});
        return ctx.fillRect.mock.lastCall[2];
    }
    expect(width(0)).toBe(0);
    const full = width(5100);
    expect(width(2600)).toBe(full / 2);
    expect(width(5400)).toBe(full);
    expect(ctx.fillText.mock.lastCall[0]).toBe(state.title);
});

test('worker avoids expired notes or drift with reduced motion', () => {
    const {ctx, draw} = worker();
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
