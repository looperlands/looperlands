const fs = require('fs'), vm = require('vm');
const Sky = require('./burrwoodsky-worker');
const Art = require('./christmaspostcard-art');

function setup(id, scale = 2) {
    const {stand} = Sky.scenes.find(row => row.id === id);
    const extensions = require('./render-extensions-worker')();
    class Stamp {
        constructor(width, height) {Object.assign(this, {width, height});}
        getContext() {return {fillRect() {}};}
    }
    const sandbox = vm.createContext({self: {RendererExtensions: extensions}, OffscreenCanvas: Stamp});
    sandbox.importScripts = name => vm.runInContext(fs.readFileSync(require.resolve('./' + name), 'utf8'), sandbox);
    sandbox.importScripts('burrwood-sky-worker.js');
    const stamps = sandbox.self.BurrwoodSkyArt;
    const sky = {active: true, preparations: {dive: 1, frogs: 3, kites: 3, blue: 4}, done: [],
        conditions: {sunrise: true, moonlight: true, rain: true, snow: true}};
    const ctx = {canvas: {width: 480 * scale, height: 224 * scale}, save() {}, restore() {}, scale: jest.fn(),
        drawImage: jest.fn(), translate: jest.fn(), fillRect: jest.fn(), createRadialGradient: () => ({addColorStop() {}})};
    const player = {x: stand.x * 16, y: stand.y * 16};
    const view = {scale, mapId: 'burrwood', sceneId: id === 'frogs' ? 4 : undefined, cameraX: player.x - 240, cameraY: player.y - 112,
        player, worldTime: 5000, parallaxTime: 0, entityData: [], photoSubjects: []};
    const render = (data = {'burrwood-sky': sky}) => {
        view.photoSubjects = [];
        ctx.drawImage.mockClear();
        extensions.draw('ground', ctx, data, {...view, scale: 1});
        extensions.draw('foreground', ctx, data, view);
        return ctx.drawImage.mock.calls.map(([stamp]) => stamp);
    };
    return {ctx, sky, view, stamps, render, extensions};
}

test('the frog pond receives world lighting while the next reed marker stays in the foreground', () => {
    const {ctx, sky, view, stamps, extensions} = setup('frogs');
    const draw = layer => {
        ctx.drawImage.mockClear();
        ctx.fillRect.mockClear();
        extensions.draw(layer, ctx, {'burrwood-sky': sky}, view);
        return ctx.drawImage.mock.calls.map(([stamp]) => stamp);
    };
    sky.preparations.frogs = 1;
    sky.conditions.rain = false;
    view.photoSubjects = null;
    expect(draw('ground')).toEqual([stamps.reed, stamps.pad, stamps.pad, stamps.pad]);
    expect(draw('foreground')).toEqual([]);
    expect(ctx.fillRect).toHaveBeenCalled();
    sky.conditions.rain = true;
    expect(draw('ground')).toContain(stamps.frog);
    expect(draw('foreground')).toEqual([]);
    view.sceneId = 5;
    expect(draw('ground')).toEqual([]);
});

test.each(Sky.scenes)('the suggested $id position frames a pending subject at real shutter zoom', ({id}) => {
    for (const scale of [1, 2, 3]) {
        const {ctx, sky, view, render} = setup(id, scale);
        render();
        const subject = view.photoSubjects[0];
        expect(subject.id).toBe('sky:' + id);
        const [x, y, w, h] = Art.framePhoto(ctx.canvas.width, ctx.canvas.height, subject.focus, Art.defaultFraming).crop;
        let inside = 0;
        for (let i = 0; i < subject.points.length; i += 2) {
            const [px, py] = subject.points.slice(i, i + 2);
            if (px >= x && px < x + w && py >= y && py < y + h) inside++;
        }
        expect(inside).toBeGreaterThanOrEqual(subject.points.length / 2 * (subject.whole ? 1 : .25));
        view.displayScale = scale;
        view.displayWidth = ctx.canvas.width;
        view.displayHeight = ctx.canvas.height;
        view.scale = 1;
        ctx.canvas = {width: 480, height: 224};
        render();
        expect(view.photoSubjects[0]).toEqual(subject);
        sky.done = [id];
        render();
        expect(view.photoSubjects.some(s => s.id === subject.id)).toBe(false);
        view.mapId = 'main';
        expect(render()).toEqual([]);
        expect(view.photoSubjects).toEqual([]);
    }
});

test.each([['dive', 'kingfisher'], ['frogs', 'throat'], ['kites', 'owl'], ['blue', 'blue']])(
    'the complete %s pose needs preparation and weather, including in reduced motion', (id, name) => {
        const {sky, view, render, stamps} = setup(id);
        const {condition} = Sky.scenes.find(row => row.id === id);
        sky.conditions[condition] = false;
        expect(render()).not.toContain(stamps[name]);
        sky.conditions[condition] = true;
        sky.preparations[id] = 0;
        expect(render()).not.toContain(stamps[name]);
        sky.preparations[id] = Sky.scenes.find(row => row.id === id).preps.length;
        for (const quiet of [false, true]) {
            view.reducedMotion = quiet;
            const images = render();
            expect(images).toContain(stamps[name]);
            if (id === 'frogs') expect(images.filter(s => s === stamps.throat)).toHaveLength(3);
        }
    });

test('the tea cups travel with the actual guests and disappear outside the scene', () => {
    const {view, render, stamps} = setup('tea');
    const guest = (name, x) => ({photoActor: {x: x * 16 + 8, y: 546 * 16 + 4},
        drawData: [{spriteName: 'burrwood_' + name}]});
    expect(render()).not.toContain(stamps.cup);
    view.entityData = [guest('kip', 82), guest('oona', 86)];
    expect(render().filter(s => s === stamps.cup)).toHaveLength(2);
    view.entityData[0] = guest('kip', 75);
    expect(render().filter(s => s === stamps.cup)).toHaveLength(1);
    view.scene = {x: 0, y: 0, width: 86, height: 80};
    expect(render()).not.toContain(stamps.cup);
    expect(view.photoSubjects).toEqual([]);
});

test('the butterfly visits a bloom, returns to the shoulder and stays perched in reduced motion', () => {
    const {view, ctx, extensions} = setup('blue', 3);
    view.entityData = [{localPlayer: view.player, depthY: view.player.y + 16}];
    const step = t => {
        view.parallaxTime = t;
        const [companion] = extensions.sorted({'burrwood-blue': {flower: {x: view.player.x - 40, y: view.player.y}}}, view);
        companion.draw(ctx);
        return ctx.translate.mock.lastCall;
    };
    for (let t = 0; t < 1800; t += 100) step(t);
    expect(step(1800)).toEqual([200, 112]);
    for (let t = 1900; t < 4300; t += 100) step(t);
    expect(step(4300)).toEqual([255, 118]);
    view.player.x += 16;
    view.reducedMotion = true;
    expect(step(4400)).toEqual([271, 118]);
    expect(step(4900)).toEqual([271, 118]);
});

test('the companion uses the visible player pose, including when a stencil replays the frame', () => {
    const {view, ctx, extensions, render} = setup('blue');
    const data = {'burrwood-blue': {}};
    const sorted = () => extensions.sorted(data, view);
    expect(sorted()).toEqual([]);
    const actor = {localPlayer: {x: view.cameraX + 30, y: view.cameraY + 40}, depthY: 215, globalAlpha: .5};
    view.entityData = [actor];
    view.reducedMotion = true;
    const [frame] = sorted();
    expect(frame.y).toBeGreaterThan(actor.depthY);
    expect(frame.y).toBeLessThan(actor.depthY + 1);
    expect(frame.renderAbove).toBe(false);
    frame.draw(ctx);
    expect(ctx.translate.mock.lastCall).toEqual([45, 46]);
    expect(ctx.globalAlpha).toBe(.5);
    actor.localPlayer.x += 20;
    sorted()[0].draw(ctx);
    expect(ctx.translate.mock.lastCall).toEqual([65, 46]);
    frame.draw(ctx);
    expect(ctx.translate.mock.lastCall).toEqual([45, 46]);
    expect(render(data)).toEqual([]);
    actor.globalAlpha = 0;
    expect(sorted()).toEqual([]);
});
