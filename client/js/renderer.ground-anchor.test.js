const fs = require('fs'), vm = require('vm');
const template = require('../sprites/clotharmor.json');

class Character {}
class Player extends Character {}
class Mob extends Character {}
class Item {}
class Npc extends Character {}
let renderer, spriteMethods;
const Class = {extend: methods => methods};
vm.runInNewContext(fs.readFileSync(require.resolve('./renderer'), 'utf8'), {
    Class,
    Types: {Orientations: {UP: 1}, alwaysOnTop: () => false, isFieldEffect: () => false, isChest: () => false},
    define: (_, factory) => {renderer = factory(null, Item, Character, Player, null, Mob, Npc);},
});
vm.runInNewContext(fs.readFileSync(require.resolve('./sprite'), 'utf8'), {
    Class, define: (_, factory) => {spriteMethods = factory();},
});

function fixture({groundOffsetY, scale = 1, upscaledRendering = true, Actor = Player, orientation = 2,
    flipSpriteX = false, flipSpriteY = false, recoil} = {}) {
    const sprite = {...spriteMethods, name: 'body', baseImageURL: 'img/', scale: 1, load() {}};
    sprite.loadJSON({...template, id: 'body'});
    // The main-thread sprite receives this once from the image-loading worker.
    if (groundOffsetY !== undefined) {
        sprite.groundOffsetY = groundOffsetY;
        sprite.groundAnchorSpriteName = 'body';
    }
    const actor = Object.assign(new Actor(), {
        id: 1, x: 32, y: 48, gridX: 2, gridY: 3, orientation, flipSpriteX, flipSpriteY,
        name: 'Hero', title: 'Explorer', level: 1, nameOffsetY: -4, hitPoints: 60, maxHitPoints: 100,
        sprite, shadowOffsetX: 0, shadowOffsetY: 0,
        currentAnimation: {name: 'idle_down', currentFrame: {x: 0, y: 0, index: 0}},
        hasShadow: () => true, hasWeapon: () => true, getWeaponName: () => 'sword', isVisible: () => true,
    });
    const host = Object.assign({}, renderer, {
        scale, tilesize: 16, upscaledRendering, camera: {x: 0, y: 0},
        game: {
            playerId: 1, player: {target: actor}, currentTime: 100,
            app: {settings: {getRenderText: () => true, getRenderMyText: () => true}},
            combatFeedback: {getOffset: () => recoil},
            shadows: {small: {id: 'shadow', width: 16, height: 16}},
            sprites: {sword: {id: 'sword', width: 48, height: 48, offsetX: -16, offsetY: -20,
                animationData: {idle_down: {length: 2, row: 0}}}},
        },
    });
    const [text, data] = host.drawEntity(actor);
    return {actor, host, text, data, body: data.drawData.find(draw => draw.spriteName === 'body')};
}

test.each([1, 2, 3])('full-height artwork stops at the roof-interior boundary at scale %s', scale => {
    // A high roof-edge tile occupies y=48..63; the blocked interior below is background.
    // A fully opaque frame must not leak into that next row at y=64..67.
    const legacy = fixture({scale}), anchored = fixture({scale, groundOffsetY: -4});
    const bottom = result => (result.data.translateY + result.body.dy + result.body.dH) / scale;
    expect(bottom(legacy)).toBe(68);
    expect(bottom(anchored)).toBe(64);
    expect(anchored.body).toMatchObject({sx: 0, sy: 0, sW: 32, sH: 32, dW: 32 * scale, dH: 32 * scale});
    expect(anchored.data).toMatchObject({translateX: 32 * scale, translateY: 48 * scale, depthY: 64});
    expect(anchored.actor).toMatchObject({x: 32, y: 48, gridX: 2, gridY: 3});
    expect(anchored.data.drawData[0]).toEqual(legacy.data.drawData[0]);
});

test('attached effects get the visible local player position independently of shadow and camera settings', () => {
    const {actor, host, data} = fixture({scale: 3, groundOffsetY: -4});
    expect(data.localPlayer).toBeUndefined();
    host.game.player = actor;
    actor.hasShadow = () => false;
    host.game.worldFx = {motion: new Map([[actor, {height: 5}]])};
    expect(host.drawEntity(actor)[1]).toMatchObject({localPlayer: {x: 32, y: 39}, depthY: 64});
    expect(host.drawEntity(actor, {x: 84, y: 96})[1]).toMatchObject({localPlayer: {x: 84, y: 92}, depthY: 112});
    actor.isDead = true;
    expect(host.drawEntity(actor)[1].localPlayer).toBeUndefined();
    actor.isDead = false;
    actor.isVisible = () => false;
    expect(host.drawEntity(actor)[1].localPlayer).toBeUndefined();
});

test('a padded avatar retains legacy placement when the detector returns zero', () => {
    const legacy = fixture(), actual = fixture({groundOffsetY: 0});
    const {bodySpriteName, groundOffsetY, ...data} = actual.data;
    expect(bodySpriteName).toBe('body');
    expect(groundOffsetY).toBe(0);
    expect(data).toEqual(legacy.data);
    expect(actual.text.map(({bodySpriteName, groundOffsetY, ...label}) => {
        expect(bodySpriteName).toBe('body');
        expect(groundOffsetY).toBe(0);
        return label;
    })).toEqual(legacy.text);
    expect(actual.host.getEntityBoundingRect(actual.actor)).toEqual(legacy.host.getEntityBoundingRect(legacy.actor));
});

test.each([true, false])('source and destination sizes stay intact with upscaled rendering %s', upscaledRendering => {
    const legacy = fixture({upscaledRendering, scale: 3});
    const anchored = fixture({upscaledRendering, scale: 3, groundOffsetY: -4});
    for (const key of ['sx', 'sy', 'sW', 'sH', 'dx', 'dW', 'dH']) expect(anchored.body[key]).toBe(legacy.body[key]);
    expect(anchored.body.dy - legacy.body.dy).toBe(-12);
    anchored.actor.shadowOffsetY = -2;
    const contact = anchored.host.drawEntity(anchored.actor)[1].drawData[0];
    expect(contact).toMatchObject({spriteName: 'shadow16', dy: -6, dW: 48, dH: 48});
});

test.each([1, 2])('held equipment stays aligned on both sides of the body in orientation %s', orientation => {
    const legacy = fixture({orientation, scale: 2});
    const anchored = fixture({orientation, scale: 2, groundOffsetY: -4});
    expect(anchored.data.drawData.map(draw => draw.spriteName)).toEqual(legacy.data.drawData.map(draw => draw.spriteName));
    for (const name of ['body', 'sword']) {
        expect(anchored.data.drawData.find(draw => draw.spriteName === name).dy)
            .toBe(legacy.data.drawData.find(draw => draw.spriteName === name).dy - 8);
    }
});

test.each([
    {flipSpriteX: true}, {flipSpriteY: true}, {flipSpriteX: true, flipSpriteY: true},
])('the anchor moves world-up under the actual flip transform %p', flip => {
    const legacy = fixture({...flip, scale: 2, recoil: {x: 2, y: 1}});
    const anchored = fixture({...flip, scale: 2, recoil: {x: 2, y: 1}, groundOffsetY: -4});
    const direction = anchored.data.scaleY || 1;
    expect((anchored.body.dy - legacy.body.dy) * direction).toBe(-8);
    expect(anchored.data.drawData[0]).toEqual(legacy.data.drawData[0]);
    expect(anchored.body.dx).toBe(legacy.body.dx);
});

test('name, title and visual bounds follow the anchored body and equipment', () => {
    const legacy = fixture({scale: 2}), anchored = fixture({scale: 2, groundOffsetY: -4});
    expect(anchored.text.map(label => label.y)).toEqual(legacy.text.map(label => label.y - 8));
    for (const label of anchored.text) expect(label).toMatchObject({bodySpriteName: 'body', groundOffsetY: -4});
    expect(anchored.host.getEntityBoundingRect(anchored.actor)).toMatchObject({y: 48, bottom: 144});
    anchored.actor.hasWeapon = () => false;
    expect(anchored.host.getEntityBoundingRect(anchored.actor)).toMatchObject({y: 64, bottom: 128});
});

test('a target health bar follows the body without shifting its depth', () => {
    const legacy = fixture({Actor: Mob}), anchored = fixture({Actor: Mob, groundOffsetY: -4});
    expect(anchored.data.healthBar.y).toBe(legacy.data.healthBar.y - 4);
    expect(anchored.data.depthY).toBe(legacy.data.depthY);
});

test('a remote potion costume follows the visible actor and restores their equipment on expiry', () => {
    const {host, actor} = fixture();
    const visual = {expiresAt: Date.now() + 30000, costume: {sprite: 'burrwood_skipper'}};
    host.game.brewActors = {[actor.id]: visual};
    host.game.sprites.burrwood_skipper = {...host.game.sprites.sword, name: 'burrwood_skipper', isLoaded: true};
    const render = () => host.drawEntity(actor)[1];
    const sprites = () => render().drawData.map(draw => draw.spriteName);
    expect(sprites()).toEqual(['shadow16', 'burrwood_skipper']);
    expect(render().brewActor).toEqual({id: 1, x: 32, y: 48});
    visual.costume = {opacity: .52};
    expect(render().globalAlpha).toBe(.52);
    actor.isVisible = () => false;
    expect(render().brewActor).toBeUndefined();
    actor.isVisible = () => true;
    visual.expiresAt = Date.now() - 1;
    expect(render().globalAlpha).toBeUndefined();
    expect(render().brewActor).toBeUndefined();
    expect(sprites()).toContain('sword');
});

test('divers draw once at their visual depth even when their landing is outside the visible grid', () => {
    const {host, actor} = fixture();
    const diver = id => Object.assign(new Player(), actor, {id, x: id * 16, y: 192, isLoaded: true});
    const local = diver(1), remote = diver(2), visible = diver(3), bystander = diver(4);
    bystander.y = 48;
    const poses = new Map([
        [visible, {x: 48, y: 48}], [remote, {x: 32, y: 48}], [local, {x: 16, y: 64}],
    ]);
    host.game.player = local;
    host.game.cliffDive = {get activeActors() {return poses.keys();}, poseFor: actor => poses.get(actor)};
    host.game.forEachVisibleEntityByDepth = visit => [bystander, visible, local].forEach(visit);
    const positions = () => host.drawEntities()[1].map(({translateX, translateY}) => [translateX, translateY]);
    expect(positions()).toEqual([[64, 48], [48, 48], [32, 48], [16, 64]]);
    host.playerRenderPose = {x: 16, y: 32};
    expect(positions()).toEqual([[16, 32], [64, 48], [48, 48], [32, 48]]);
    host.game.arcadeSession = {scene: {}};
    expect(positions()).toEqual([[16, 32]]);
});

test('a dive carries the visible costume over water and immerses it at the fixed landing line', () => {
    const {host, actor} = fixture();
    const sample = jest.fn(() => ({depth: 1, area: {id: 'pond'}}));
    host.game.map = {waterSurfaces: {sample}, waterReflections: {reflectsActor: () => false}};
    host.game.brewActors = {[actor.id]: {expiresAt: Date.now() + 30000, costume: {sprite: 'burrwood_skipper'}}};
    const suit = {...actor.sprite, name: 'burrwood_skipper', isLoaded: true};
    host.game.sprites.burrwood_skipper = suit;
    const pose = {x: 32, y: 32, airborne: true, keepCostume: true};
    const flight = host.drawEntity(actor, pose)[1];
    expect(flight.skipFootprints).toBe(true);
    expect(flight.drawData.map(draw => draw.spriteName)).toEqual(['burrwood_skipper']);
    expect(sample).not.toHaveBeenCalled();
    Object.assign(pose, {airborne: false, y: 48, sink: 20});
    const wet = host.drawEntity(actor, pose)[1];
    expect(wet).toMatchObject({immersion: 1, waterY: 63, waterBody: 'burrwood_skipper'});
    expect(wet.drawData.find(draw => draw.spriteName === suit.name).dy).toBe(suit.offsetY + 20);
});
