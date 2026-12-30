const fs = require('fs');
const vm = require('vm');
const _ = require('underscore');

function setup() {
    const modules = {mapmakerentities: require('../../shared/js/mapmakerentities.json')}, callbacks = {};
    const sandbox = {
        _, console: {log() {}, debug() {}, error: jest.fn()}, setTimeout, clearTimeout,
        AltNames: {getAltNameFromKind() {}},
        define(dependencies, factory) {
            modules.current = typeof dependencies === 'function' ? dependencies()
                : factory(...dependencies.map(name => modules[name] || function () {}));
        },
    };
    vm.createContext(sandbox);
    for (const file of ['./lib/class', '../../shared/js/gametypes']) {
        vm.runInContext(fs.readFileSync(require.resolve(file), 'utf8'), sandbox);
    }
    const Types = sandbox.Types;
    for (const name of ['entity', 'transition', 'timer', 'character', 'player', 'item', 'chest', 'mob', 'mobs']) {
        vm.runInContext(fs.readFileSync(require.resolve('./' + name), 'utf8'), sandbox);
        modules[name] = modules.current;
    }
    modules.npc = modules.character.extend({setShowIndicator() {}, applyBehaviorState() {}});
    modules.projectile = modules.entity.extend({});
    vm.runInContext(fs.readFileSync(require.resolve('./game'), 'utf8'), sandbox);
    modules.game = modules.current;
    const cells = () => Array.from({length: 8}, () => Array.from({length: 8}, () => ({})));
    const game = Object.assign(Object.create(modules.game.prototype), {
        playerId: 42, entities: {}, currentTime: 0,
        renderer: {mobile: true}, camera: {isVisible: () => false},
        entityGrid: cells(), renderingGrid: cells(), itemGrid: cells(),
        pathingGrid: Array.from({length: 8}, () => Array(8).fill(0)),
        map: {isOutOfBounds: () => false, getCurrentTrigger: () => null},
        sprites: {rat: {name: 'rat', createAnimations: () => ({})},
            clotharmor: {name: 'clotharmor', createAnimations: () => ({})}},
        getServerInfo: jest.fn(), handleScene: jest.fn(),
        assignBubbleTo: jest.fn(),
        onCharacterUpdate: jest.fn(), makeCharacterGoTo: jest.fn(),
        findPath: jest.fn((entity, x, y) => Promise.resolve([[entity.gridX, entity.gridY], [x, y]])),
    });
    const actor = (id, Type = modules.mob, x = 1, y = 1) => {
        const entity = Type === modules.player ? new Type(id, 'Player', Types.Entities.WARRIOR)
            : new Type(id, Types.Entities.RAT);
        entity.idle = jest.fn();
        entity.walk = jest.fn();
        entity.setGridPosition(x, y);
        return entity;
    };
    game.player = actor(42, modules.player, 2, 2);
    game.addEntity(game.player);
    game.client = {sendWho: jest.fn()};
    for (const name of ['EntityState', 'EntityList', 'WorldTime', 'SpawnCharacter', 'EntityMove',
        'EntityDestroy', 'PlayerMoveToItem', 'EntityAttack']) {
        game.client['on' + name] = fn => {callbacks[name] = fn;};
    }
    const text = fs.readFileSync(require.resolve('./game'), 'utf8');
    for (const [start, end] of [
        ['this.client.onEntityState(', 'this.client.onWelcome('],
        ['self.client.onSpawnCharacter(', 'self.client.onDespawnEntity('],
        ['self.client.onEntityMove(', 'self.client.onPlayerDamageMob('],
    ]) {
        const from = text.indexOf(start), to = text.indexOf(end, from);
        vm.runInContext(text.slice(from, to), Object.assign(sandbox, {
            self: game, client: game.client, Player: modules.player, Character: modules.character,
            Mob: modules.mob, Npc: modules.npc, Item: modules.item, Projectile: modules.projectile,
        }));
    }
    return {game, actor, modules, callbacks, Types, sandbox};
}

test('a sparse bridge restores terrain without losing moving entity reservations', () => {
    const {game, actor, modules, sandbox} = setup();
    sandbox.isInt = Number.isInteger;
    vm.runInContext(fs.readFileSync(require.resolve('./map'), 'utf8'), sandbox);
    const grid = game.pathingGrid.map(row => row.slice());
    grid[3][0] = grid[3][1] = grid[3][3] = 1;
    const bridge = [];
    bridge[24] = bridge[25] = 7;
    game.map = Object.assign(Object.create(modules.current.prototype), {
        game, grid, width: 8, height: 8, hiddenLayers: {bridge}, collidingTiles: {},
    });
    game.toggledLayers = {};
    game.initPathingGrid();
    game.handleLayer('bridge', true);
    expect(game.map.isColliding(3, 3)).toBe(true);
    expect(game.finalPathingGrid[3].slice(0, 4)).toEqual([0, 0, 0, 1]);
    expect(game.pathingGrid[3][1]).toBe(1);

    const mob = actor(8, modules.mob, 2, 3);
    game.registerEntityPosition(mob);
    mob.nextGridX = 1;
    mob.nextGridY = 3;
    game.registerEntityDualPosition(mob);
    expect(game.finalPathingGrid[3].slice(1, 3)).toEqual([8, 8]);
    game.applyToggledLayers();
    expect(game.finalPathingGrid[3][1]).toBe(8);
    game.unregisterEntityPosition(mob);
    expect(game.finalPathingGrid[3].slice(1, 3)).toEqual([0, 0]);
    game.registerEntityDualPosition(mob);

    game.handleLayer('bridge', false);
    expect(game.finalPathingGrid[3][1]).toBe(8);
    game.unregisterEntityPosition(mob);
    expect(game.finalPathingGrid[3]).toEqual(grid[3]);
});

test('area entry refreshes known IDs and removes stale mobs from all grids', () => {
    const {game, actor, callbacks} = setup();
    const stale = actor(7), known = actor(8);
    game.addEntity(stale);
    game.addEntity(known);
    callbacks.EntityList([null, 8, 42]);
    expect(game.entities[7]).toBeUndefined();
    expect(game.entityGrid[1][1][7]).toBeUndefined();
    expect(game.renderingGrid[1][1][7]).toBeUndefined();
    expect(game.client.sendWho).toHaveBeenCalledWith([8]);
    expect(game.entities[8]).toBe(known);
    expect(game.entities[42]).toBe(game.player);
});

test('area cleanup also removes obsolete item-grid entries', () => {
    const {game, modules, callbacks, Types} = setup();
    const item = new modules.item(7, Types.Entities.FLASK, 'object');
    item.setGridPosition(1, 1);
    game.addEntity(item);
    callbacks.EntityList([]);
    expect(game.entities[7]).toBeUndefined();
    expect(game.itemGrid[1][1][7]).toBeUndefined();
    expect(game.renderingGrid[1][1][7]).toBeUndefined();
    expect(game.client.sendWho).not.toHaveBeenCalled();
});

test('an off-grid chest cannot prevent the next area from requesting its entities', () => {
    const {game, actor, modules, callbacks} = setup();
    const chest = new modules.chest(7);
    chest.setGridPosition(91, 112.375);
    // A failed spawn can leave an entry in the entity lookup without a grid cell.
    game.entities[chest.id] = chest;
    const staleMob = actor(8);
    game.addEntity(staleMob);

    callbacks.EntityList([9, 42]);

    expect(Object.keys(game.entities)).toEqual(['42']);
    expect(game.entityGrid[1][1][staleMob.id]).toBeUndefined();
    expect(game.client.sendWho).toHaveBeenCalledWith([9]);
});

test('area snapshots preserve client-owned projectiles', () => {
    const {game, modules, callbacks, Types} = setup();
    const projectile = new modules.projectile('projectile_1', Types.Entities.RAT);
    projectile.setGridPosition(1, 1);
    game.addEntity(projectile);
    callbacks.EntityList([]);
    expect(game.entities[projectile.id]).toBe(projectile);
});

test('visibility cleanup clears both tiles reserved by an entity in motion', () => {
    const {game, actor, callbacks} = setup();
    const mob = actor(7);
    game.addEntity(mob);
    mob.nextGridX = 2; mob.nextGridY = 1;
    game.registerEntityDualPosition(mob);
    callbacks.EntityList([]);
    expect(game.entityGrid[1][1][7]).toBeUndefined();
    expect(game.entityGrid[1][2][7]).toBeUndefined();
    expect(game.pathingGrid[1][2]).toBe(0);
});

test('a fresh mob snapshot requests walking while preserving its current grid reservations', () => {
    const {game, actor, callbacks, Types} = setup();
    const mob = actor(7);
    mob.nextGridX = 2; mob.nextGridY = 1;
    game.addEntity(mob);
    game.registerEntityDualPosition(mob);
    callbacks.EntityState({id: 7, kind: mob.kind, x: 5, y: 4, orientation: Types.Orientations.LEFT, level: 20});
    expect(game.entities[7]).toBe(mob);
    expect([mob.gridX, mob.gridY, mob.level]).toEqual([1, 1, 20]);
    expect(mob.nextGridX).toBe(2);
    expect(game.entityGrid[1][1][7]).toBe(mob);
    expect(game.entityGrid[1][2][7]).toBe(mob);
    expect(game.makeCharacterGoTo).toHaveBeenCalledWith(mob, 5, 4);
});

test.each(['Tentacle', 'Tentacle2', 'SeaCreature'])('%s stays at its spawn tile through snapshots, movement and teleports', name => {
    const {game, actor, modules, callbacks, Types} = setup();
    const mob = actor(7, modules.mobs[name], 1, 3);
    const target = actor(8, modules.player, 4, 4);
    game.addEntity(mob);
    game.addEntity(target);
    const requestPath = jest.fn();
    mob.onRequestPath(requestPath);
    const expectAnchored = () => {
        expect([mob.gridX, mob.gridY, mob.x, mob.y]).toEqual([1, 3, 16, 48]);
        expect(game.entityGrid[3][1][7]).toBe(mob);
        expect(game.renderingGrid[3][1][7]).toBe(mob);
    };
    expectAnchored();
    for (const [x, y] of [[5, 4], [6, 5]]) {
        callbacks.EntityState({id: 7, kind: mob.kind, x, y, orientation: Types.Orientations.LEFT, target: 8});
        expect(mob.target).toBe(target);
        expect(mob.isAttacking()).toBe(true);
        expectAnchored();
        expect(game.entityGrid[y][x][7]).toBeUndefined();
    }
    mob.moveTo_(6, 6);
    game.makeCharacterTeleportTo(mob, 5, 5);
    mob.setPosition(96, 96);
    expectAnchored();
    expect(requestPath).not.toHaveBeenCalled();
    expect(game.entityGrid[5][5][7]).toBeUndefined();

    game.removeEntity(mob);
    const replacement = actor(7, modules.mobs[name], 6, 6);
    game.addEntity(replacement);
    expect([replacement.gridX, replacement.gridY, replacement.x, replacement.y]).toEqual([6, 6, 96, 96]);
});

test('a known remote player keeps its loaded object while position and identity refresh', () => {
    const {game, actor, modules, callbacks, Types} = setup();
    const remote = actor(7, modules.player);
    remote.networkArmor = Types.Entities.CLOTHARMOR;
    remote.networkWeapon = Types.Entities.SWORD1;
    game.addEntity(remote);
    const state = {id: 7, kind: remote.kind, x: 4, y: 4, name: 'Renamed', title: 'New title', level: 30,
        armor: remote.networkArmor, weapon: remote.networkWeapon};
    expect(callbacks.EntityState(state)).toBe(true);
    expect(game.entities[7]).toBe(remote);
    expect(remote.name).toBe('Renamed');
    expect(remote.title).toBe('New title');
    expect([remote.gridX, remote.gridY, remote.level]).toEqual([4, 4, 30]);
});

test('a snapshot never replaces or repositions the local avatar', () => {
    const {game, callbacks} = setup();
    const cancel = jest.spyOn(game.player, 'cancelPath');
    expect(callbacks.EntityState({id: 42, x: 6, y: 6})).toBe(true);
    expect([game.player.gridX, game.player.gridY]).toEqual([2, 2]);
    expect(cancel).not.toHaveBeenCalled();
});

test('appearance changes wait for assets and refresh the existing avatar without breaking target references', () => {
    const {game, actor, modules, callbacks, Types} = setup();
    const remote = actor(7, modules.player);
    remote.networkArmor = Types.Entities.CLOTHARMOR;
    remote.networkWeapon = Types.Entities.SWORD1;
    game.addEntity(remote);
    game.player.target = remote;
    expect(callbacks.EntityState({id: 7, kind: remote.kind, x: 4, y: 4,
        armor: remote.networkArmor, weapon: Types.Entities.SWORD2})).toBe(false);
    expect(game.entities[7]).toBe(remote);
    expect([remote.gridX, remote.gridY]).toEqual([1, 1]);
    const appearance = actor(7, modules.player);
    appearance.networkArmor = remote.networkArmor;
    appearance.networkWeapon = Types.Entities.SWORD2;
    appearance.weaponName = 'sword2';
    appearance.selectedTrail = 'trail:golden-sparks';
    appearance.courierTrail = true;
    callbacks.SpawnCharacter(appearance, 4, 4, Types.Orientations.DOWN);
    expect(game.entities[7]).toBe(remote);
    expect(game.player.target).toBe(remote);
    expect(remote.weaponName).toBe('sword2');
    expect(remote.networkWeapon).toBe(Types.Entities.SWORD2);
    expect(remote.selectedTrail).toBe('trail:golden-sparks');
    expect(remote.courierTrail).toBe(true);
    expect([remote.gridX, remote.gridY]).toEqual([4, 4]);
});

test.each([false, true])('combat restores when target loads after attacker (packet first=%s)', packetFirst => {
    const {game, actor, modules, callbacks, Types} = setup();
    const mob = actor(7), target = actor(8, modules.player, 3, 3);
    if (packetFirst) callbacks.EntityAttack(7, 8);
    callbacks.SpawnCharacter(mob, 1, 1, Types.Orientations.DOWN, 8);
    expect(mob.target).toBeNull();
    callbacks.SpawnCharacter(target, 3, 3, Types.Orientations.DOWN);
    expect(mob.target).toBe(target);
    expect(mob.isAttacking()).toBe(true);
    expect(game.pendingEntityTargets.size).toBe(0);
    expect(game.pendingEntityAttackers.size).toBe(0);
});

test.each(['isDead', 'isDying'])('a mob snapshot drops an obsolete %s target without moving the mob', flag => {
    const {game, actor, modules, callbacks} = setup();
    const mob = actor(7), target = actor(8, modules.player, 3, 3);
    game.addEntity(mob);
    game.addEntity(target);
    mob.engage(target);
    target.addAttacker(mob);
    target[flag] = true;
    callbacks.EntityState({id: mob.id, kind: mob.kind, x: 5, y: 4, target: target.id});
    expect(mob.target).toBeNull();
    expect(target.attackers[mob.id]).toBeUndefined();
    expect([mob.gridX, mob.gridY]).toEqual([1, 1]);
    expect(game.makeCharacterGoTo).toHaveBeenCalledWith(mob, 5, 4);
});

test('a newer MOVE cancels an unresolved attack before the target loads', () => {
    const {game, actor, modules, callbacks, Types} = setup();
    const mob = actor(7), target = actor(8, modules.player);
    game.addEntity(mob);
    callbacks.EntityAttack(7, 8);
    callbacks.EntityMove(7, 4, 4);
    callbacks.SpawnCharacter(target, 3, 3, Types.Orientations.DOWN);
    expect(mob.target).toBeNull();
    expect(game.pendingEntityTargets.size).toBe(0);
});

test('a newer snapshot target supersedes an unresolved attack', () => {
    const {game, actor, modules, callbacks, Types} = setup();
    const mob = actor(7), target = actor(8, modules.player);
    game.addEntity(mob);
    callbacks.EntityAttack(7, 8);
    callbacks.EntityState({id: 7, kind: mob.kind, x: 1, y: 1});
    callbacks.SpawnCharacter(target, 3, 3, Types.Orientations.DOWN);
    expect(mob.target).toBeNull();
    expect(game.pendingEntityTargets.size).toBe(0);
});

test('leaving interest clears pending links even if the entity has not loaded', () => {
    const {game, callbacks} = setup();
    callbacks.EntityAttack(7, 8);
    callbacks.EntityList([]);
    expect(game.pendingEntityTargets.size).toBe(0);
    expect(game.pendingEntityAttackers.size).toBe(0);
});

test('DESTROY invalidates pending links to a target that never finished loading', () => {
    const {game, actor, modules, callbacks, Types} = setup();
    const mob = actor(7);
    game.addEntity(mob);
    callbacks.EntityAttack(7, 8);
    callbacks.EntityDestroy(8);
    callbacks.SpawnCharacter(actor(8, modules.player), 3, 3, Types.Orientations.DOWN);
    expect(mob.target).toBeNull();
    expect(game.pendingEntityTargets.size).toBe(0);
});

test('an old death-animation callback cannot remove a new incarnation with the same ID', () => {
    const {game, actor} = setup();
    const old = actor(7), replacement = actor(7, undefined, 4, 4);
    game.addEntity(old);
    game.removeEntity(old);
    game.addEntity(replacement);
    game.removeEntity(old);
    expect(game.entities[7]).toBe(replacement);
    expect(game.renderingGrid[4][4][7]).toBe(replacement);
});

test('late rendering cleanup cannot remove a replacement at the same tile', () => {
    const {game, actor} = setup();
    const old = actor(7), replacement = actor(7);
    game.addEntity(old);
    game.removeEntity(old);
    game.addEntity(replacement);
    game.removeFromRenderingGrid(old, 1, 1);
    expect(game.renderingGrid[1][1][7]).toBe(replacement);
});

test('removal invalidates a pending path-worker response', async () => {
    const {game, actor} = setup();
    const mob = actor(7);
    game.addEntity(mob);
    let resolve;
    mob.onRequestPath(() => new Promise(done => {resolve = done;}));
    mob.moveTo_(4, 4);
    game.removeEntity(mob);
    resolve([[1, 1], [2, 1], [3, 1], [4, 4]]);
    await Promise.resolve();
    await Promise.resolve();
    expect(mob.path).toBeNull();
    expect(mob.isMoving()).toBe(false);
    expect(game.entities[7]).toBeUndefined();
});

test.each([false, true])('the delayed reciprocal attack respects a newer move (interrupted=%s)', interrupted => {
    jest.useFakeTimers();
    try {
        const {game, actor, modules, callbacks} = setup();
        const mob = actor(7), target = actor(8, modules.player, 2, 1);
        target.target = mob;
        game.addEntity(mob);
        game.addEntity(target);
        callbacks.EntityAttack(7, 8);
        expect(mob.target).toBeNull();
        if (interrupted) callbacks.EntityMove(7, 4, 4);
        jest.advanceTimersByTime(200);
        expect(mob.target).toBe(interrupted ? null : target);
    } finally {
        jest.useRealTimers();
    }
});
