const fs = require('fs');
const vm = require('vm');
const _ = require('underscore');

const moduleStub = {exports: {}};
const gameLog = require('./gameloglore');
const discord = {sendMessage: jest.fn()};
vm.runInNewContext(fs.readFileSync(require.resolve('./worldserver'), 'utf8'), {
    module: moduleStub, Date,
    require: name => {
        if (name === './lib/class') return {Class: {extend: methods => methods}};
        if (name === 'underscore') return _;
        if (name === './gameloglore') return gameLog;
        if (name === './discord.js') return discord;
        if (name === '../../shared/js/altnames') return {getName: key => key};
        if (name === './properties') return {rat: {}};
        if (name === './message') return {Damage: function (entity, points, critical) {Object.assign(this, {entity, points, critical});}};
        if (name === '../../shared/js/gametypes') return {getKindAsString: () => 'rat', Entities: {}};
        return {};
    },
});

test('a lethal hit marks only the defeated companion session before despawn', () => {
    const world = Object.create(moduleStub.exports);
    for (const name of ['pushToPlayer', 'handlePlayerVanish', 'pushToAdjacentGroups', 'removeEntity']) world[name] = jest.fn();
    const session = {entityId: 7, xp: 1800};
    world.server = {cache: {get: () => ({...session}), set: jest.fn()}};
    const companion = {id: 7, type: 'player', sessionId: 'bot', isBot: () => true, hitPoints: 1,
        health: jest.fn(), despawn: jest.fn(), playerEventBroker: {deathEvent: jest.fn()}};
    const attacker = {type: 'mob', id: 8};
    world.handleHurtEntity(companion, attacker, 5);
    expect(world.server.cache.set).not.toHaveBeenCalled();
    companion.hitPoints = 0;
    const before = Date.now();
    world.handleHurtEntity(companion, attacker, 1);
    expect(world.server.cache.set).toHaveBeenCalledWith('bot', {...session, companionDefeatedAt: expect.any(Number)});
    expect(world.server.cache.set.mock.calls[0][1].companionDefeatedAt).toBeGreaterThanOrEqual(before);
    expect(world.removeEntity).toHaveBeenCalledWith(companion);
});

test.each([false, true])('critical=%s survives the world notification boundary', critical => {
    const world = Object.create(moduleStub.exports);
    world.pushToPlayer = jest.fn();
    const mob = {id: 7, type: 'mob', hitPoints: 100};
    const attacker = {id: 1, type: 'player'};
    world.handleHurtEntity(mob, attacker, 20, critical);
    expect(world.pushToPlayer).toHaveBeenCalledWith(attacker, expect.objectContaining({entity: mob, points: 20, critical}));
});

test('an enemy death reaches its own and adjacent groups once, before loot', () => {
    const delivered = {own: [], adjacent: []};
    const world = Object.create(moduleStub.exports);
    world.map = {forEachAdjacentGroup: (_, callback) => ['own', 'adjacent'].forEach(callback)};
    world.pushToGroup = (group, message) => delivered[group].push(message);
    world.getDroppedItem = () => ({id: 'loot'});
    for (const name of ['handleRedPacket', 'handleItemDespawn', 'distributeExp', 'handleExpMultiplierOnDeath', 'removeEntity']) world[name] = jest.fn();
    const mob = {type: 'mob', kind: 1, hitPoints: 0, group: 'own', despawn: () => 'death', drop: () => 'loot'};
    world.handleHurtEntity(mob, {type: 'mob'}, 1);
    expect(delivered.own).toEqual(['death', 'loot']);
    expect(delivered.adjacent).toEqual(['death', 'loot']);
    expect(world.removeEntity).toHaveBeenCalledWith(mob);
});

test('a fixed loot override creates one item and skips the normal loot roll',()=>{
    const world=Object.create(moduleStub.exports);
    for(const name of ['pushToPlayer','pushToAdjacentGroups','handleRedPacket','handleItemDespawn','distributeExp','handleExpMultiplierOnDeath','removeEntity'])world[name]=jest.fn();
    world.getDroppedItem=jest.fn();world.createItem=jest.fn(kind=>({kind}));world.addItem=jest.fn(item=>item);
    const mob={type:'mob',kind:1,hitPoints:0,group:'own',x:3,y:4,dmgTakenArray:[],despawn:()=>['death'],drop:item=>item};
    world.handleHurtEntity(mob,{type:'player',dropOverride:99},1);
    expect(world.getDroppedItem).not.toHaveBeenCalled();expect(world.createItem).toHaveBeenCalledTimes(1);
    expect(world.createItem).toHaveBeenCalledWith(99,3,4);expect(world.handleItemDespawn).toHaveBeenCalledTimes(1);
});

test('the server reports a zero-damage contact as an armor deflection', () => {
    const world = Object.create(moduleStub.exports);
    world.pushToPlayer = jest.fn();
    const health = {packet: 'deflected'};
    const player = {id: 1, type: 'player', hitPoints: 100, health: jest.fn(() => health)};
    const attacker = {id: 7, type: 'mob'};
    world.handleHurtEntity(player, attacker, 0);
    expect(player.health).toHaveBeenCalledWith(attacker.id, true);
    expect(world.pushToPlayer).toHaveBeenCalledWith(player, health);
});

test('the finishing player alone can close a case in #game-log', () => {
    discord.sendMessage.mockClear();
    const world = Object.create(moduleStub.exports);
    for (const method of ['pushToPlayer', 'pushToAdjacentGroups', 'getDroppedItem', 'handleRedPacket',
        'distributeExp', 'handleExpMultiplierOnDeath', 'removeEntity']) world[method] = jest.fn();
    const attacker = {type: 'player', name: 'Nova', mapId: 'main'};
    const helper = {type: 'player', name: 'Pip', mapId: 'main', isBot: () => false,
        playerEventBroker: {killMobEvent: jest.fn().mockResolvedValue()}};
    world.getEntityById = () => helper;
    gameLog.death(attacker, {kind: 'rat', name: 'rat', type: 'mob'});
    gameLog.death(helper, {kind: 'rat', name: 'rat', type: 'mob'});
    const mob = {type: 'mob', kind: 1, hitPoints: 0, despawn: () => [], dmgTakenArray: [{id: 42, dmg: 20}]};
    world.handleHurtEntity(mob, attacker, 1);
    world.handleHurtEntity(mob, attacker, 1);
    expect(discord.sendMessage).toHaveBeenCalledTimes(1);
    expect(discord.sendMessage.mock.calls[0][0]).toContain('Nova defeated');
    expect(discord.sendMessage.mock.calls[0][0]).not.toContain('Pip');
    expect(helper.playerEventBroker.killMobEvent).toHaveBeenCalledWith(mob);
});
