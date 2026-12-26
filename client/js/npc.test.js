const fs = require('fs');
const path = require('path');
const vm = require('vm');
global.Types = {};
const Types = require('../../shared/js/gametypes');

function createNpc(animations = ['idle_down']) {
    let methods;
    vm.runInNewContext(fs.readFileSync(path.join(__dirname, 'npc.js'), 'utf8'), {
        Types, define: (dependencies, factory) => { methods = factory({extend: value => value}, require('../../shared/js/npctalk')); }, setTimeout
    });
    return {...methods, orientation: Types.Orientations.DOWN, idleSpeed: 450, isLoaded: true,
        _super: jest.fn(), hasAnimation: name => animations.includes(name), setAnimation: jest.fn(),
        currentAnimation: {setSpeed: jest.fn()}, setOrientation: jest.fn(), isMoving: () => false, idle: jest.fn()};
}

test('front-facing NPCs safely reuse idle frames for all walking directions', () => {
    const npc = createNpc();
    for (const direction of Object.values(Types.Orientations)) {
        npc.orientation = direction;
        npc.animate('walk', 100);
        expect(npc.setAnimation).toHaveBeenLastCalledWith('idle_down', 180, undefined, undefined);
    }
    expect(npc._super).not.toHaveBeenCalled();
});

test('directional sprites retain their normal walking animation', () => {
    const npc = createNpc(['walk_right', 'idle_down']);
    npc.orientation = Types.Orientations.LEFT;
    npc.animate('walk', 100);
    expect(npc._super).toHaveBeenCalledWith('walk', 100, undefined, undefined);
});

test('idle frames slow down again after walking with a legacy sprite', () => {
    const npc = createNpc();
    npc.sprite = {animationData: {idle_down: {speed: [300, 100]}}};
    npc.currentAnimation.name = 'idle_down';
    npc.animate('walk', 100);
    expect(npc.currentAnimation.setSpeed).toHaveBeenLastCalledWith(180);
    npc.animate('idle', 450);
    expect(npc.currentAnimation.setSpeed).toHaveBeenLastCalledWith(450);
});

test('a directional NPC keeps its authored idle rhythm after walking and turning', () => {
    const speed = [300, 100];
    const npc = createNpc(['idle_down', 'idle_up', 'walk_down']);
    npc.sprite = {animationData: {idle_down: {speed}, idle_up: {}, walk_down: {speed: [200, 200]}}};
    npc._super = animation => {
        npc.currentAnimation.name = animation + '_' + Types.getOrientationAsString(npc.orientation);
    };
    npc.animate('walk', 100);
    expect(npc.currentAnimation.setSpeed).toHaveBeenLastCalledWith(100);
    npc.orientation = Types.Orientations.UP;
    npc.animate('idle', 450);
    expect(npc.currentAnimation.setSpeed).toHaveBeenLastCalledWith(450);
    npc.orientation = Types.Orientations.DOWN;
    npc.animate('idle', 450);
    expect(npc.currentAnimation.setSpeed).toHaveBeenLastCalledWith(speed);
});

test('a placed NPC can use its custom idle without overriding the sheet timing', () => {
    const npc = createNpc(['idle_down', 'idle_party']);
    npc.applyBehaviorState({key: 'festival:performer', idleAnimation: 'idle_party'});
    npc.animate('idle', npc.idleSpeed);
    expect(npc._super).toHaveBeenLastCalledWith('idle_party', 450, undefined, undefined);
    expect(npc.currentAnimation.setSpeed).not.toHaveBeenCalled();
});

test('a missing work pose uses the directional idle and never changes walking', () => {
    const npc = createNpc(['idle_down', 'idle_right', 'walk_right']);
    npc.orientation = Types.Orientations.LEFT;
    npc.applyBehaviorState({key: 'work', idleAnimation: 'idle_pencil_mark'});
    npc.animate('idle', npc.idleSpeed);
    expect(npc._super).toHaveBeenLastCalledWith('idle', 450, undefined, undefined);
    npc.animate('walk', 100);
    expect(npc._super).toHaveBeenLastCalledWith('walk', 100, undefined, undefined);
});

test('Reduced Motion holds only opted-in work poses and responds to live preference changes', () => {
    let updater;
    vm.runInNewContext(fs.readFileSync(path.join(__dirname, 'updater.js'), 'utf8'), {
        Class: {extend: value => value}, define: (dependencies, factory) => { updater = factory(); }
    });
    const sprite = require('../sprites/burrwood_pike.json');
    const entity = (name, idleAnimation) => ({
        idleAnimation, sprite: {animationData: sprite.animations}, setDirty: jest.fn(),
        currentAnimation: {name, currentFrame: {index: 2}, update: jest.fn(), reset() {this.currentFrame.index = 0;}}
    });
    const work = entity('idle_inspect_gear', 'idle_inspect_gear');
    const walk = entity('walk_right');
    const other = entity('idle_party', 'idle_party');
    let reduced = true;
    updater.game = {currentTime: 1234, app: {settings: {getReducedMotion: () => reduced}},
        forEachEntity: visit => [work, walk, other].forEach(visit)};
    updater.updateAnimations();
    updater.updateAnimations();
    expect(work.currentAnimation.currentFrame.index).toBe(0);
    expect(work.currentAnimation.update).not.toHaveBeenCalled();
    expect(work.setDirty).toHaveBeenCalledTimes(1);
    expect(walk.currentAnimation.update).toHaveBeenCalledTimes(2);
    expect(other.currentAnimation.update).toHaveBeenCalledTimes(2);
    reduced = false;
    updater.updateAnimations();
    expect(work.currentAnimation.update).toHaveBeenCalledWith(1234);
});

test('late-spawn behaviour state restores the NPC name, speed and orientation', () => {
    const npc = createNpc();
    npc.applyBehaviorState({key: 'watch', label: 'Town Watch', moveSpeed: 450,
        orientation: Types.Orientations.LEFT, activity: 'watching'});
    expect(npc.behaviorControlled).toBe(true);
    expect(npc.name).toBe('Town Watch');
    expect(npc.moveSpeed).toBe(450);
    expect(npc.setOrientation).toHaveBeenCalledWith(Types.Orientations.LEFT);
    expect(npc.idle).toHaveBeenCalled();
    npc.applyBehaviorState(undefined);
    expect(npc.name).toBe('Town Watch');
});

test('finishing legacy dialogue returns a blank step and can start again', () => {
    const npc = createNpc();
    npc._super = (id, kind) => { npc.kind = kind; };
    npc.init(1, Types.Entities.VILLAGER);
    for (let index = 0; index < npc.talkCount; index++) expect(npc.talk('wallet')).toBeTruthy();
    expect(npc.talk('wallet')).toBeNull();
    expect(npc.talk('wallet')).toBeTruthy();
});
