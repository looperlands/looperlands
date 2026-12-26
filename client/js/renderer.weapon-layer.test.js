const fs = require('fs');
const vm = require('vm');
const typeContext = {
    define: (dependencies, factory) => factory(require('../../shared/js/mapmakerentities.json')),
};
vm.runInNewContext(fs.readFileSync(require.resolve('../../shared/js/gametypes'), 'utf8'), typeContext);
const GameTypes = typeContext.Types;

class Character {}
class Mob extends Character {}
class Item {}
class Npc extends Character {}
let renderer;
vm.runInNewContext(fs.readFileSync(require.resolve('./renderer'), 'utf8'), {
    Class: {extend: methods => methods},
    Types: GameTypes,
    define: (_, factory) => { renderer = factory(null, Item, Character, Character, null, Mob, Npc); },
});

let assetId = 0;
function dynamicWeapon(options, assetType = 'weapon') {
    return GameTypes.addDynamicNFT({nftId: `0xweapon-layer-${assetId++}`, assetType, options});
}

function drawEquipment(weaponName, orientation, animation = 'walk_up', actionToolName, canHoldWeapon = true,
    {weaponGrip, index = 0, scale = 2} = {}) {
    const actor = Object.assign(new Character(), {
        id: 1, x: 32, y: 48, orientation, actionToolName, canHoldWeapon,
        sprite: {id: 'body', name: 'body', weaponGrip, width: 32, height: 32, offsetX: -8, offsetY: -12},
        currentAnimation: {name: animation, currentFrame: {x: index * 32, y: 0, index}},
        hasShadow: () => false, hasWeapon: () => true,
        getWeaponName: () => weaponName, isVisible: () => true,
    });
    const equipmentName = actionToolName || weaponName;
    const host = {
        scale, tilesize: 16, upscaledRendering: true, drawEntityName: () => [],
        game: {shadows: {}, sprites: {[equipmentName]: {
            id: equipmentName, width: 48, height: 48, offsetX: -16, offsetY: -20,
            animationData: {[animation]: {length: 4, row: 0}},
        }}},
    };
    return renderer.drawEntity.call(host, actor)[1].drawData;
}

function drawOrder(...args) {
    return Array.from(drawEquipment(...args), draw => draw.spriteName);
}

test.each([
    [true, true], ['true', true], [false, false], ['false', false], [undefined, false],
])('upward walking respects the platform alwaysOnTopOfPlayer option %s', (value, onTop) => {
    const weapon = dynamicWeapon(value === undefined ? undefined : {alwaysOnTopOfPlayer: value});
    expect(drawOrder(weapon, GameTypes.Orientations.UP)).toEqual(onTop ? ['body', weapon] : [weapon, 'body']);
});

test.each(['weapon', 'ranged_weapon', 'fishingrod'])('%s stays above the player for upward idle, walking and attacks when enabled', assetType => {
    const weapon = dynamicWeapon({alwaysOnTopOfPlayer: true}, assetType);
    for (const animation of ['idle_up', 'walk_up', 'atk_up']) {
        expect(drawOrder(weapon, GameTypes.Orientations.UP, animation)).toEqual(['body', weapon]);
    }
});

test('unchecked weapons still render above the player when facing sideways or down', () => {
    const weapon = dynamicWeapon({alwaysOnTopOfPlayer: false});
    for (const direction of ['LEFT', 'RIGHT', 'DOWN']) {
        expect(drawOrder(weapon, GameTypes.Orientations[direction])).toEqual(['body', weapon]);
    }
});

test('static weapons and temporary action tools keep their upward layering', () => {
    expect(drawOrder('redsword', GameTypes.Orientations.UP)).toEqual(['redsword', 'body']);
    const weapon = dynamicWeapon({alwaysOnTopOfPlayer: true});
    expect(drawOrder(weapon, GameTypes.Orientations.UP, 'atk_up', 'tool-shovel')).toEqual(['tool-shovel', 'body']);
});


test('built-in attack forms omit both held layers in every direction while retaining selected equipment', () => {
    const weapon = dynamicWeapon({alwaysOnTopOfPlayer: true});
    for (const direction of ['UP', 'LEFT', 'RIGHT', 'DOWN']) {
        expect(drawOrder(weapon, GameTypes.Orientations[direction], 'atk_up', undefined, false)).toEqual(['body']);
        expect(drawOrder(weapon, GameTypes.Orientations[direction], 'atk_up', 'tool-shovel', false)).toEqual(['body']);
    }
});

test('a player render pose keeps the body and equipment together outside the original tile', () => {
    const weapon = dynamicWeapon({alwaysOnTopOfPlayer: false});
    const player = Object.assign(new Character(), {
        id: 1, x: 32, y: 48, isLoaded: true, flipSpriteX: true, orientation: GameTypes.Orientations.LEFT,
        sprite: {id: 'body', name: 'body', width: 32, height: 32, offsetX: -8, offsetY: -12},
        currentAnimation: {name: 'idle_right', currentFrame: {x: 0, y: 0, index: 0}},
        hasShadow: () => false, hasWeapon: () => true, getWeaponName: () => weapon, isVisible: () => true,
    });
    const host = Object.assign(Object.create(renderer), {
        scale: 2, tilesize: 16, upscaledRendering: true, drawEntityName: jest.fn(() => []),
        game: {player, forEachVisibleEntityByDepth: () => {}, shadows: {}, sprites: {[weapon]: {
            id: weapon, width: 48, height: 48, offsetX: -16, offsetY: -20,
            animationData: {idle_right: {length: 4, row: 0}, idle_up: {length: 2, row: 5}},
        }}},
        playerRenderPose: {x: 320, y: 224},
    });

    const [, entities] = host.drawEntities();
    expect(entities).toHaveLength(1);
    expect(entities[0]).toMatchObject({translateX: 672, translateY: 448, depthY: 240, scaleX: -1});
    expect(entities[0].drawData.map(part => part.spriteName)).toEqual(['body', weapon]);
    expect(host.drawEntityName).not.toHaveBeenCalled();
    expect(player).toMatchObject({x: 32, y: 48});

    const up = {name: 'idle_up', currentFrame: {x: 32, y: 160, index: 1}};
    Object.assign(host.playerRenderPose, {animation: up, orientation: GameTypes.Orientations.UP});
    const projectedUp = host.drawEntities()[1][0];
    expect(projectedUp).toMatchObject({translateX: 640, translateY: 448});
    expect(projectedUp.drawData).toMatchObject([
        {spriteName: weapon, sx: 48, sy: 240},
        {spriteName: 'body', sx: 32, sy: 160}
    ]);

    const left = {name: 'idle_left', currentFrame: {x: 32, y: 192, index: 1}};
    Object.assign(host.playerRenderPose, {animation: left, orientation: GameTypes.Orientations.LEFT});
    const projectedLeft = host.drawEntities()[1][0];
    expect(projectedLeft).toMatchObject({translateX: 672, translateY: 448, scaleX: -1});
    expect(projectedLeft.drawData).toMatchObject([
        {spriteName: 'body', sx: 32, sy: 192},
        {spriteName: weapon, sx: 48, sy: 0}
    ]);
    expect(player.currentAnimation.name).toBe('idle_right');

    host.playerRenderPose.hidden = true;
    host.game.forEachVisibleEntityByDepth = visit => visit(player);
    expect(host.drawEntities()[1]).toHaveLength(0);
    host.playerRenderPose = null;
    expect(host.drawEntities()[1][0]).toMatchObject({translateX: 96, translateY: 96, depthY: 64});
});

const woodland = require('../sprites/NFT_33ac5e2db1593cbf6f55d44314113970f5370fb6f943e380d4a7cd533269f4db.json');

test.each([1, 2, 3])('Woodland Folk melee grip follows the paw up one pixel while breathing at scale %i', scale => {
    const weapon = dynamicWeapon();
    const [rest, inhale] = [0, 1].map(index => drawEquipment(weapon, GameTypes.Orientations.DOWN,
        'idle_down', undefined, true, {weaponGrip: woodland.weaponGrip, index, scale}));
    // Grip in each 48px weapon frame relative to the 32px body's top left.
    const paw = ([body, item], gripY) => [
        (item.dx - body.dx) / scale + 20,
        (item.dy - body.dy) / scale + gripY
    ];
    expect(paw(rest, 30)).toEqual([9, 22]);
    expect(paw(inhale, 31)).toEqual([9, 21]);
    expect(inhale[1].sx).toBe(48);
});

test('the walking adjustment moves only melee artwork and preserves upward draw order', () => {
    const walk = (item, weaponGrip, tool) => drawEquipment(item, GameTypes.Orientations.UP,
        'walk_up', tool, true, {weaponGrip, index: 1});
    const [weapon, body] = walk('sword1', woodland.weaponGrip);
    expect(weapon).toMatchObject({spriteName: 'sword1', dx: -32, dy: -34});
    expect(walk('sword1')).toEqual([{...weapon, dy: -40}, body]);
    for (const item of [dynamicWeapon({}, 'fishingrod'), dynamicWeapon({}, 'ranged_weapon')]) {
        expect(walk(item, woodland.weaponGrip)).toEqual(walk(item));
    }
    expect(walk('sword1', woodland.weaponGrip, 'tool-shovel')).toEqual(walk('sword1', undefined, 'tool-shovel'));
});
