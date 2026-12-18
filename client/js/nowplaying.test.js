const fs = require('fs');
const vm = require('vm');

test('the compact player follows media playback and releases old listeners on teardown', () => {
    let NowPlaying;
    vm.runInNewContext(fs.readFileSync(require.resolve('./nowplaying'), 'utf8'), {
        define: factory => {NowPlaying = factory();}
    });
    const children = {};
    function element() {
        return {style: {}, listeners: {}, addEventListener(event, callback) {this.listeners[event] = callback;},
            removeEventListener(event, callback) {if (this.listeners[event] === callback) delete this.listeners[event];}};
    }
    const root = {...element(), querySelector: key => (children[key] = element())};
    const sound = {...element(), duration: 80, currentTime: 20, paused: true};
    const skip = jest.fn(), restore = jest.fn();
    const view = new NowPlaying(root, skip, restore);
    const queue = {theme: 'burrwoodpostmark', tracks: ['burrwoodpostmark', 'burrwoodcogs']};
    view.setTrack({name: queue.theme, sound, queue});
    expect(root.hidden).toBe(true);
    sound.paused = false;
    sound.listeners.playing();
    expect(root.hidden).toBe(false);
    expect(children['[role=status]'].textContent).toBe('First Post');
    expect(children['.track-home'].disabled).toBe(true);
    expect(children['.track-next'].hidden).toBe(false);
    expect(children['.track-progress i'].style.transform).toBe('scaleX(0.25)');
    children['.track-next'].listeners.click();
    expect(skip).toHaveBeenCalledTimes(1);
    view.setTrack({name: 'burrwoodcogs', sound, queue});
    expect(children['[role=status]'].textContent).toBe('Cogs and Catkins');
    expect(children['.track-home'].disabled).toBe(false);
    children['.track-home'].listeners.click();
    expect(restore).toHaveBeenCalledTimes(1);
    view.setTrack({name: 'forest', sound, queue: {theme: 'forest', tracks: ['forest']}});
    expect(children['.track-next'].hidden).toBe(true);
    view.setTrack(null);
    expect(root.hidden).toBe(true);
    expect(sound.listeners.playing).toBeUndefined();
    expect(sound.listeners.timeupdate).toBeUndefined();
});
