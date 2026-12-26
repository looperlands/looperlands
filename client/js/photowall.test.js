const fs = require('node:fs');
const vm = require('node:vm');

const tile = {x: 39, y: 752};
function load(name, env) {
    vm.runInNewContext(fs.readFileSync(require.resolve('./' + name), 'utf8'), env);
}

test('the room display never competes with the dialog and ignores late prints after departure', () => {
    let wall;
    const client = {photoWall: tile, sendMessage: jest.fn(), wallReply: jest.fn()};
    const renderer = {worker: {postMessage: jest.fn()}};
    const bitmap = {}, drawImage = jest.fn();
    load('photowall', {
        define: (_, factory) => {wall = factory({}, {draw: pixels => pixels});},
        Types: {Messages: {PHOTO_WALL: 123}},
        OffscreenCanvas: class {
            getContext() {return {drawImage};}
            transferToImageBitmap() {return bitmap;}
        }
    });
    wall.syncDisplay(renderer, client, undefined);
    expect(client.sendMessage).not.toHaveBeenCalled();
    wall.syncDisplay(renderer, client, 0);
    wall.syncDisplay(renderer, client, 0);
    expect(client.sendMessage).toHaveBeenCalledTimes(1);
    expect(client.sendMessage).toHaveBeenCalledWith([123, -1, ['display']]);
    client.wallDisplayReply(-1, {prints: ['photo']});
    expect(drawImage).toHaveBeenCalledWith('photo', 0, 0, 30, 16);
    expect(renderer.worker.postMessage).toHaveBeenCalledWith({type: 'wallPrints', images: [bitmap]}, [bitmap]);
    wall.syncDisplay(renderer, client, 1);
    expect(renderer.worker.postMessage).toHaveBeenCalledTimes(1);
    client.wallDisplayReply(-2, {error: 'access'});
    expect(renderer.worker.postMessage).toHaveBeenLastCalledWith({type: 'wallPrints', images: []});
    wall.syncDisplay(renderer, client, 2);
    const pending = client.wallDisplayReply;
    wall.syncDisplay(renderer, client, undefined);
    pending(-3, {prints: ['withdrawn']});
    expect(drawImage).toHaveBeenCalledTimes(1);
    expect(client.wallReply).not.toHaveBeenCalled();
    expect(renderer.worker.postMessage).toHaveBeenLastCalledWith({type: 'wallPrints', images: []});
});

test('the six positions follow the camera, replace only tapestry tiles, and release withdrawn images', () => {
    let receive, display;
    const self = {};
    load('photo-wall-layout-worker', {self});
    load('photo-wall-worker', {importScripts() {}, self: {...self,
        addEventListener: (_, listener) => {receive = listener;},
        RendererExtensions: {register: (_, extension) => {display = extension;}}
    }});
    const map = require('../maps/world_client_burrwood.json');
    const replacements = display.tileAppearance(tile);
    expect(replacements).toHaveLength(24);
    for (const {x, y, from} of replacements) expect([].concat(map.data[y * map.width + x])).toContain(from);
    const images = Array.from({length: 6}, () => ({close: jest.fn()}));
    receive({data: {type: 'wallPrints', images}});
    const ctx = {canvas: {width: 480, height: 224}, drawImage: jest.fn(), fillRect: jest.fn()};
    const view = {cameraX: 500, cameraY: 11940};
    display.draw(ctx, tile, view);
    const calls = ctx.drawImage.mock.calls;
    expect(calls.map(call => call[0])).toEqual(images);
    expect(new Set(calls.map(call => call[1])).size).toBe(2);
    expect(new Set(calls.map(call => call[2])).size).toBe(3);
    display.draw(ctx, tile, {...view, cameraX: view.cameraX + 16});
    expect(calls[6][1]).toBe(calls[0][1] - 16);
    receive({data: {type: 'wallPrints', images: []}});
    display.draw(ctx, tile, view);
    expect(calls).toHaveLength(12);
    for (const image of images) expect(image.close).toHaveBeenCalledTimes(1);
});

test('the fireplace offers an interaction even when the game session lacks wall access', () => {
    let map, Wall;
    load('map', {Class: {extend: methods => methods}, define: (_, factory) => {map = factory();}});
    Object.assign(map, {mapId: 'burrwood', photoWallTile: tile, tilesize: 16, isOutOfBounds: () => true});
    const action = map.findNearestActionTileAround(39, 753, 1);
    expect(action.inspection.name).toBe('View photo wall');
    expect(map.findNearestActionTileAround(39, 754, 1)).toBeFalsy();
    load('photowall', {define: (_, factory) => {Wall = factory();}});
    const game = {client: {sendMessage: jest.fn()}, showNotification: jest.fn()};
    Wall.prototype.open.call({game, dialog: {open: false}}, action);
    expect(game.showNotification).toHaveBeenCalledWith(expect.stringContaining('lobby'));
    expect(game.client.sendMessage).not.toHaveBeenCalled();
});

function openGallery(result) {
    let Wall;
    const element = tag => ({
        tag, children: [], isConnected: true, classList: {toggle() {}},
        append(...nodes) {this.children.push(...nodes);},
        replaceChildren(...nodes) {this.children = nodes;},
        addEventListener(event, callback) {this[event] = callback;},
        setAttribute(name, value) {this[name] = value;},
        focus() {}
    });
    const album = {
        keys: async () => [1, 2, 3, 4, 5, 6, 7],
        read: async ids => ids.map(id => ({image: id, place: 'Picture ' + id}))
    };
    const print = {draw: () => element('canvas'), prepare: image => image.src};
    load('photowall', {
        define: (_, factory) => {Wall = factory(album, print);},
        document: {createElement: element}, crypto: require('node:crypto'),
        URL: {createObjectURL: id => 'image-' + id, revokeObjectURL() {}}
    });
    const wall = new Wall({});
    wall.request = jest.fn();
    wall.wall = {slots: [{label: 'Pip', pixels: 'original'}], capacity: 30, waitingCount: 0,
        myEntries: [{id: 42, position: 1}], books: [{book: 'BURR_PHOTOS', name: 'Wildlife', quantity: 2}], ...result};
    wall.show();
    const all = node => [node, ...node.children.flatMap(all)];
    const find = label => all(wall.dialog).find(node => node.textContent === label || node['aria-label'] === label);
    const pick = label => {
        const photo = all(wall.dialog).find(node => node.tag === 'button' && node.children.some(child => child.textContent === label));
        photo.children[0].onload();
        photo.click();
    };
    return {wall, find, pick};
}

test('a new photo spends a chosen frame even when the player already has a print', async () => {
    const {wall, find, pick} = openGallery({books: [{book: 'BURR_PHOTOS', name: 'Wildlife', quantity: 2},
        {book: 'BURR_PORTRAITS', name: 'Portraits', quantity: 1}]});
    expect(find('3 empty frames')).toBeDefined();
    await find('Hang another photo').click();
    pick('Picture 2');
    find('Frame to spend').value = 'BURR_PORTRAITS';
    expect(find('Change photo · Free')).toBeUndefined();
    find('Hang photo · 1 frame').click();
    expect(wall.request).toHaveBeenCalledWith('hang', 'BURR_PORTRAITS', expect.stringMatching(/^[a-f0-9]{32}$/), 'image-2', true);
});

test('a selected queued print remains editable through album navigation and withdrawal even on a full wall', async () => {
    const {wall, find, pick} = openGallery({slots: Array(6).fill({label: 'Pip', pixels: 'visible'}), waitingCount: 24,
        myEntries: [{id: 42, position: 1}, {id: 73, position: 9}]});
    expect(find('Hang another photo')).toBeUndefined();
    expect(find('Print #73 · In line at 3')).toBeDefined();
    const select = find('Your print');
    select.selectedIndex = 1;
    select.change();
    await find('Change photo · Free').click();
    await find('Next').click();
    pick('Picture 7');
    await find('Back to album').click();
    pick('Picture 7');
    find('Change photo · Free').click();
    expect(wall.request).toHaveBeenCalledWith('replace', 73, 'image-7', true);
    wall.show();
    find('Withdraw').click();
    expect(find('Withdraw print #73?')).toBeDefined();
    expect(wall.request).toHaveBeenCalledTimes(1);
    find('Withdraw').click();
    expect(wall.request).toHaveBeenLastCalledWith('withdraw', 73);
});

test('an empty inventory still permits free changes and read-only visitors never get print controls', async () => {
    const {find, pick, wall} = openGallery({books: []});
    expect(find('Hang another photo')).toBeUndefined();
    await find('Change photo · Free').click();
    pick('Picture 1');
    find('Change photo · Free').click();
    expect(wall.request).toHaveBeenCalledWith('replace', 42, 'image-1', true);
    const guest = openGallery({readOnly: true, myEntries: undefined, books: undefined});
    for (const label of ['Choose from album', 'Change photo · Free', 'Withdraw']) expect(guest.find(label)).toBeUndefined();
});
