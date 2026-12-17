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
