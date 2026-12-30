const fs = require('fs'), vm = require('vm');
class Character {}
class Player extends Character {}
class Mob extends Character {}
class Item {}
class Npc extends Character {}
let renderer;
vm.runInNewContext(fs.readFileSync(require.resolve('./renderer'), 'utf8'), {
    Class: {extend: methods => methods},
    Types: {Orientations: {UP: 1}, alwaysOnTop: () => false, isFieldEffect: () => false, isChest: kind => kind === 'chest'},
    define: (_, factory) => { renderer = factory(null, Item, Character, Player, null, Mob, Npc); },
});
test.each([Player, Mob])('%p uses the water at its feet for immersion and wakes', Actor => {
    const actor = Object.assign(new Actor(), {id: 4, x: 16, y: 32, hasShadow: () => false, canHoldWeapon: false,
        sprite: {name: 'body', width: 16, height: 16, offsetX: 0, offsetY: 0}, isVisible: () => true,
        currentAnimation: {name: 'idle_down', currentFrame: {x: 0, y: 0}}});
    const sample = jest.fn(() => ({depth: .7, area: {id: 'sea'}}));
    const map = {waterSurfaces: {sample}, waterReflections: {reflectsActor: () => false}};
    const host = {scale: 2, tilesize: 16, drawEntityName: jest.fn(), game: {map, shadows: {small: {width: 16, height: 16}}}};
    const draw = () => renderer.drawEntity.call(host, actor)[1];
    expect(draw()).toMatchObject({waterActor: 4, waterArea: 'sea', immersion: .7, waterBody: 'body'});
    expect(sample).toHaveBeenCalledWith(24, 47);
    sample.mockReturnValue(null);
    expect(draw().immersion).toBeUndefined();
    actor.surfPose = true;
    expect(draw().waterActor).toBeUndefined();
});
test.each([
    ['nexan25', true], ['nexan26', true], ['nexan27', true], ['m88nswan', true], ['m88nflamingo', true],
    ['m88ndaddyturtle', true], ['m88nbabyturtle', true],
    ['sharkboss', true], ['m88njaws', true], ['m88nparrot', false], ['m88ntoucan', false], ['m88nvulture', false]
])('%s retains its authored frame over water and only surface swimmers leave wakes', (name, wakes) => {
    let Sprite;
    vm.runInNewContext(fs.readFileSync(require.resolve('./sprite'), 'utf8'), {
        Class: {extend: methods => methods}, define: (_, factory) => {Sprite = factory();},
    });
    const sprite = {name, load() {}};
    Sprite.loadJSON.call(sprite, require('../sprites/' + name + '.json'));
    const actor = Object.assign(new Mob(), {id: 4, x: 16, y: 32, hasShadow: () => false, canHoldWeapon: false,
        normalSprite: sprite, sprite, isVisible: () => true, currentAnimation: {currentFrame: {x: 0, y: 0}}});
    const sample = jest.fn(() => ({depth: 1, area: {id: 'ocean'}}));
    const map = {waterSurfaces: {sample}, waterReflections: {reflectsActor: () => true}};
    const host = {scale: 2, tilesize: 16, drawEntityName: jest.fn(), game: {map, shadows: {}}};
    for (const pose of [sprite, {...sprite, waterPose: undefined, name: name + '_silhouette'}]) {
        actor.sprite = pose;
        const [, data] = renderer.drawEntity.call(host, actor);
        expect(data.waterMirror).toBe(true);
        expect(data.immersion).toBeUndefined();
        expect(data.waterActor).toBe(wakes ? 4 : undefined);
        expect(data.waterArea).toBe(wakes ? 'ocean' : undefined);
    }
    if (!wakes) expect(sample).not.toHaveBeenCalled();
});

test.each([false, true])('body and equipment recoil together with flipped=%s; shadow stays planted', flip => {
    const actor = Object.assign(new Mob(), {id:7,hitPoints:60,maxHitPoints:100,x: 32, y: 48, flipSpriteX: flip, orientation: 2,
        sprite: {id: 1, name: 'body', width: 32, height: 32, offsetX: -8, offsetY: -12},
        currentAnimation: {name: 'atk_down', currentFrame: {x: 0, y: 0, index: 0}},
        hasShadow: () => true, hasWeapon: () => true, getWeaponName: () => 'sword', isVisible: () => true});
    const host = {scale: 2, tilesize: 16, upscaledRendering: true, drawEntityName: jest.fn(),
        game: {currentTime: 1000, combatFeedback: {getOffset: () => ({x: 2, y: 0})},
            shadows: {small: {id: 2, width: 16, height: 16}},
            sprites: {sword: {id: 3, width: 24, height: 24, offsetX: -4, offsetY: -8,
                animationData: {atk_down: {length: 5, row: 0}}}}}};
    actor.shadowOffsetX = actor.shadowOffsetY = 0;
    const [, data] = renderer.drawEntity.call(host, actor);
    const amount = flip ? -4 : 4;
    expect(data.drawData.find(draw => draw.spriteName === 'body').dx).toBe(-16 + amount);
    expect(data.drawData.find(draw => draw.spriteName === 'sword').dx).toBe(-8 + amount);
    expect(data.drawData.find(draw => draw.spriteName === 'shadow16').dx).toBe(0);
    expect(actor.x).toBe(32);
    expect(data.healthBar).toBeUndefined();
    host.game.combatPrototype={state:{live:true,mob:null},getHealthTargetId:()=>host.game.player?.target?.id};
    host.game.player={target:actor};
    expect(renderer.drawEntity.call(host,actor)[1].healthBar).toMatchObject({id:7,hp:60,maxHp:100});
    host.game.app={settings:{getMobHealthBarsEnabled:()=>false}};
    expect(renderer.drawEntity.call(host,actor)[1].healthBar).toBeUndefined();
    expect(host.game.player.target).toBe(actor);expect(actor.hitPoints).toBe(60);
    host.game.app.settings.getMobHealthBarsEnabled=()=>true;
    host.game.player.target={id:8};
    expect(renderer.drawEntity.call(host,actor)[1].healthBar).toBeUndefined();
});


test.each(['main', 'duckville'])('character and chest body draws honor shadow settings on %s', mapId => {
    const sprite = {id: 1, name: 'body', width: 16, height: 16, offsetX: 0, offsetY: 0};
    const base = {x: 0, y: 0, sprite, currentAnimation: {currentFrame: {x: 0, y: 0}},
        isVisible: () => true, hasShadow: () => false};
    const host = {scale: 1, tilesize: 16, drawEntityName: jest.fn(),
        game: {map: {mapId}, shadows: {small: {id: 2, width: 16, height: 16}}}};
    const draws = actor => renderer.drawEntity.call(host, actor)[1].drawData.map(part => [part.spriteName, part.shadowBody]);
    const player = Object.assign(new Player(), base, {canHoldWeapon: false});
    host.game.player = player;
    expect(draws(player)).toEqual([['body', undefined]]);
    player.hasShadow = () => true;
    expect(draws(player)).toEqual([['shadow16', undefined], ['body', 'player']]);
    const visitor = Object.assign(new Player(), player);
    expect(draws(visitor)).toEqual([['shadow16', undefined], ['body', 'remotePlayer']]);
    visitor.isDead = true;
    expect(draws(visitor)).toEqual([['shadow16', undefined], ['body', undefined]]);
    expect(draws(Object.assign(new Npc(), player))).toEqual([['shadow16', undefined], ['body', 'scenery']]);
    const chest = {...base, kind: 'chest'};
    expect(draws(chest)).toEqual([['body', 'scenery']]);
    chest.sprite = {...sprite, hasShadow: false};
    expect(draws(chest)).toEqual([['body', undefined]]);
});

test('a standing hero animates while casting from one pose for the current direction', () => {
    const player = Object.assign(new Player(), {
        x: 20, y: 40, sprite: {name: 'hero', width: 16, height: 24, offsetX: 0, offsetY: -8},
        isVisible: () => true, hasShadow: () => true, canHoldWeapon: false,
        currentAnimation: {name: 'idle_left', currentFrame: {x: 16, y: 48}}
    });
    const host = {scale: 1, tilesize: 16, drawEntityName: jest.fn(), game: {player, shadows: {small: {width: 16, height: 16}}}};
    const body = () => renderer.drawEntity.call(host, player)[1].drawData.find(draw => draw.shadowBody);
    expect(body()).toMatchObject({sx: 16, sy: 48, shadowSx: 0});
    player.currentAnimation.name = 'walk_left';
    expect(body()).not.toHaveProperty('shadowSx');
});

test('trainer uses only its custom level/nameplate, while ordinary mob labels remain', () => {
    const actor=Object.assign(new Mob(), {id:7,name:'ogre',level:6,x:0,y:0});
    const host={...renderer,scale:2,getHpIndicatorColor:()=> '#fff',game:{combatPrototype:{state:{mob:{id:7}}},
        app:{settings:{getRenderText:()=>true}}}};
    expect(renderer.drawEntityName.call(host,actor,-20)).toEqual([]);
    actor.id=8;
    expect(renderer.drawEntityName.call(host,actor,-20)[0].text).toBe('6 ogre');
});

test('live combat without a trainer renders avatar and mob names',()=>{
    const host={...renderer,scale:2,getHpIndicatorColor:()=> '#fff',game:{playerId:1,combatPrototype:{state:{live:true,mob:null}},
        app:{settings:{getRenderText:()=>true,getRenderMyText:()=>true}}}};
    for(const actor of [Object.assign(new Player(),{id:1,name:'Local Looper',level:30,x:0,y:0}),
        Object.assign(new Mob(),{id:7,name:'spectre',level:6,x:0,y:0})]) {
        expect(renderer.drawEntityName.call(host,actor,-20)[0].text).toBe(actor.level+' '+actor.name);
    }
});
