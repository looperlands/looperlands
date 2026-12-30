const fs = require('fs'), path = require('path'), vm = require('vm'), _ = require('underscore');
jest.setTimeout(20000);

function fixture(rendererOptions = {}) {
    const authored = require('../../shared/js/mapmakerentities.json');
    const modules = {mapmakerentities: authored}, requests = [];
    modules.sprites = new Proxy(Object.fromEntries(authored.map(entry => [entry.sprite.id, entry.sprite])), {
        get(target, name) {
            return target[name] || JSON.parse(fs.readFileSync(path.join(__dirname, '../sprites', name + '.json'), 'utf8'));
        }
    });
    const sandbox = {_, URL, setTimeout: jest.fn(), clearTimeout: jest.fn(),
        window: {location: {href: 'http://localhost:8000/'}}, console: {log() {}},
        Image: function () {Object.defineProperty(this, 'src', {set: url => requests.push(url)});},
        define(deps, factory) {
            modules.current = typeof deps === 'function' ? deps() : factory(...deps.map(name => modules[name] || function () {}));
        }
    };
    vm.createContext(sandbox);
    for (const file of ['./lib/class', '../../shared/js/gametypes', './sprite', './game']) {
        vm.runInContext(fs.readFileSync(require.resolve(file), 'utf8'), sandbox);
        if (file === './sprite') modules.sprite = modules.current;
    }
    const source = fs.readFileSync(require.resolve('./game'), 'utf8');
    const names = vm.runInContext(source.match(/this\.spriteNames = (\[[\s\S]*?\n\s*\]);/)[1], sandbox);
    const game = Object.assign(Object.create(modules.current.prototype), {
        spriteNames: names, storage: {data: {player: {armor: 'clotharmor', weapon: 'sword1'}}},
        renderer: {scale: 2, upscaledRendering: true, worker: {postMessage: jest.fn()}, ...rendererOptions}
    });
    return {game, requests, types: sandbox.Types};
}

test('cold startup loads only main-thread artwork from the real sprite catalog', () => {
    const {game, requests, types} = fixture();
    game.loadSprites(); game.setSpriteScale(2);
    const eager = requests.length;
    const previous = game.spriteNames.filter(name => !name.startsWith('NFT_')).length;
    expect(eager).toBeLessThan(previous / 2);
    expect(requests).toEqual(expect.arrayContaining(['img/1/target.png', 'img/1/chest.png', 'img/1/item-cake.png',
        'img/1/clotharmor.png', 'img/1/sword1.png']));
    expect(requests).not.toContain('img/1/rat.png');
    for (const [name, sprite] of Object.entries(game.sprites)) {
        if (types.isNpc(types.getKindFromString(name))) expect(sprite.image).toBeDefined();
    }
    expect(game.sprites.rat.isLoaded).toBe(true);
    const rod = game.sprites.burrwood_willowrod;
    expect(rod.animationData.atk_down.length).toBe(5);
    expect(game.sprites['float-burrwood_willowrod'].animationData.idle.length).toBe(2);
    const sunrise = game.sprites['float-burrwood_sunrise'];
    for (const scale of [1, 2, 3]) {
        const sheet = fs.readFileSync(path.join(__dirname, '../img', String(scale), sunrise.name + '.png'));
        expect(sheet.readUInt32BE(16)).toBe(sunrise.width * sunrise.animationData.idle.length * scale);
        expect(sheet.readUInt32BE(20)).toBe(sunrise.height * scale);
    }
});

test.each([{mobile: true}, {mobile: false}])('scaled rendering retains deferred sprites and main-thread images (%j)', options => {
    const {game, requests} = fixture({upscaledRendering: false, ...options});
    game.loadSprites();
    expect(requests).toContain('img/2/target.png');
    expect(requests).not.toContain('img/2/rat.png');
    if (!options.mobile) {
        expect(requests).toContain('img/3/target.png');
        expect(game.spritesets[2].rat.isLoaded).toBe(true);
    }
    expect(game.spritesets[1].rat.isLoaded).toBe(true);
});

test('speech bubbles follow the active artwork anchor without moving the character', () => {
    const {game} = fixture();
    const element = {outerWidth: () => 100, outerHeight: () => 30, css: jest.fn()};
    game.bubbleManager = {getBubbleById: () => ({element})};
    game.camera = {x: 0, y: 0};
    const character = {id: 1, x: 32, y: 100, sprite: {groundOffsetY: 0}, normalSprite: {groundOffsetY: -4}};
    const top = () => {
        element.css.mockClear(); game.assignBubbleTo(character);
        return parseInt(element.css.mock.calls.find(([property]) => property === 'top')[1], 10);
    };
    const legacy = top();
    character.sprite = {groundOffsetY: -4};
    expect(top()).toBe(legacy - 4 * game.renderer.scale);
    character.sprite = {};
    expect(top()).toBe(legacy);
    expect(character.y).toBe(100);
});

test('dialogue bubbles stay inside both edges of the game viewport', () => {
    const {game} = fixture();
    const style = {setProperty: jest.fn()};
    const element = {0: {style}, outerWidth: () => 200, outerHeight: () => 30, css: jest.fn(), toggleClass: jest.fn()};
    game.bubbleManager = {container: [{clientWidth: 480, clientHeight: 224}], getBubbleById: () => ({element, dialogueText: {}})};
    game.camera = {x: 0, y: 0};
    const character = {id: 1, x: 0, y: 100};
    game.assignBubbleTo(character);
    expect(element.css).toHaveBeenCalledWith('left', '8px');
    character.x = 480 / game.renderer.scale;
    game.assignBubbleTo(character);
    expect(element.css).toHaveBeenCalledWith('left', '272px');
    expect(style.setProperty).toHaveBeenLastCalledWith('--dialogue-tail-x', '191px');
    character.x = 0;
    character.y = 25;
    element.css.mockClear();
    game.assignBubbleTo(character);
    expect(style.setProperty).toHaveBeenLastCalledWith('--dialogue-tail-x', '9px');
    expect(element.css).toHaveBeenCalledWith('top', '90px');
    expect(element.toggleClass).toHaveBeenLastCalledWith('dialogue-below', true);
    character.y = 100;
    game.assignBubbleTo(character);
    expect(element.toggleClass).toHaveBeenLastCalledWith('dialogue-below', false);
    character.y = 25;
    game.bubbleManager.container[0].clientHeight = 100;
    game.assignBubbleTo(character);
    expect(style.setProperty).toHaveBeenLastCalledWith('--dialogue-tail-x', '9px');
    expect(element.toggleClass).toHaveBeenLastCalledWith('dialogue-below', false);
});

test.each([true, false])('moving speech reuses its size until a resize or new message (dialogue=%s)', dialogue => {
    const {game} = fixture();
    const element = {
        0: {style: {setProperty: jest.fn()}}, hasClass: () => true,
        outerWidth: jest.fn(() => 100), outerHeight: jest.fn(() => 30),
        css: jest.fn(), toggleClass: jest.fn()
    };
    const bubble = {element, dialogueText: dialogue ? {} : null, resize: {}};
    game.bubbleManager = {container: [{clientWidth: 480, clientHeight: 224}], getBubbleById: () => bubble};
    game.camera = {x: 0, y: 0};
    const speaker = {id: 1, x: 100, y: 100};
    game.assignBubbleTo(speaker);
    for (let i = 1; i <= 60; i++) {
        game.camera.x = i;
        game.positionBubble(bubble);
    }
    expect(element.outerWidth).toHaveBeenCalledTimes(1);
    expect(element.outerHeight).toHaveBeenCalledTimes(1);
    expect(element.css).toHaveBeenCalledWith('left', '46px');
    element.outerWidth.mockReturnValue(120);
    bubble.assignedTo.size = null;
    game.positionBubble(bubble);
    expect(element.css).toHaveBeenCalledWith('left', '36px');
    game.assignBubbleTo(speaker);
    expect(element.outerWidth).toHaveBeenCalledTimes(3);
});
