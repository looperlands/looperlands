const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

let handoff;
vm.runInNewContext(fs.readFileSync(path.join(__dirname, 'memoryhandoff.js'), 'utf8'), {
    define: factory => { handoff = factory(); }, URL, Set
});

const nonce = 'b7be7725-4c62-4989-b727-3d45a88a20e9';
const ready = {type: 'looperlands.memory.ready', nonce};
const blob = {type: 'image/png', size: 33};
const site = 'https://looperlands.io';

function setup(location = 'https://game.looperlands.io/') {
    let handler;
    let timeout;
    const popup = {postMessage: jest.fn(), closed: false};
    const window = {
        location: {href: location, origin: new URL(location).origin},
        open: jest.fn().mockReturnValue(popup),
        crypto: {randomUUID: () => nonce},
        addEventListener: jest.fn((type, callback) => { handler = callback; }),
        removeEventListener: jest.fn(),
        setTimeout: jest.fn(callback => { timeout = callback; return 1; }),
        clearTimeout: jest.fn()
    };
    const report = jest.fn();
    const makePng = jest.fn().mockResolvedValue(blob);
    const lifetime = new AbortController();
    return {window, popup, report, makePng, lifetime, expire: () => timeout(),
        message: (overrides = {}) => handler({source: popup, origin: site, data: ready, ...overrides})};
}

test('photo leaves the game only for the expected window, origin and handshake', async () => {
    const h = setup('https://game.looperlands.io/?memorySite=https://elsewhere.test');
    handoff.share(h.window, h.makePng, h.report, h.lifetime.signal, 'The Nexus');
    expect(h.window.open).toHaveBeenCalledWith(
        site + '/player/memories?cameraOrigin=https%3A%2F%2Fgame.looperlands.io&cameraDraft=' + nonce, '_blank'
    );
    await h.message({source: {}});
    await h.message({origin: 'https://elsewhere.test'});
    await h.message({data: {...ready, nonce: 'wrong'}});
    expect(h.makePng).not.toHaveBeenCalled();
    await h.message();
    await h.message();
    expect(h.popup.postMessage).toHaveBeenCalledTimes(1);
    expect(h.popup.postMessage).toHaveBeenCalledWith({type: 'looperlands.memory.photo', nonce, blob, location: 'The Nexus'}, site);
    expect(h.report).toHaveBeenLastCalledWith(expect.stringContaining('Nothing has been uploaded'));
});

test('waiting for the website can time out while the PNG is still being encoded', async () => {
    const h = setup();
    let finish;
    h.makePng.mockImplementation(() => new Promise(resolve => { finish = resolve; }));
    handoff.share(h.window, h.makePng, h.report, h.lifetime.signal);
    const pending = h.message();
    h.expire();
    finish(blob);
    await pending;
    expect(h.popup.postMessage).not.toHaveBeenCalled();
    expect(h.report).toHaveBeenLastCalledWith(expect.stringContaining('download'));
});

test('blocked pop-ups never generate or send a PNG', () => {
    const h = setup();
    h.window.open.mockReturnValue(null);
    handoff.share(h.window, h.makePng, h.report, h.lifetime.signal);
    expect(h.makePng).not.toHaveBeenCalled();
    expect(h.popup.postMessage).not.toHaveBeenCalled();
    expect(h.report).toHaveBeenCalledWith(expect.stringContaining('Download PNG'));
});
