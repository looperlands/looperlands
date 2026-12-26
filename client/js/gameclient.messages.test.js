const fs = require('fs');
const vm = require('vm');
const _ = require('underscore');

function setup() {
    let GameClient;
    const errors = jest.fn();
    const sandbox = {
        _, console: {log() {}, error: errors},
        define: (dependencies, factory) => {
            if (dependencies[0] === 'mapmakerentities') {
                return factory(require('../../shared/js/mapmakerentities.json'));
            }
            GameClient = factory(null, {createEntity: (kind, id) => ({kind, id})});
        },
    };
    vm.createContext(sandbox);
    for (const file of ['./lib/class', '../../shared/js/gametypes', './gameclient']) {
        vm.runInContext(fs.readFileSync(require.resolve(file), 'utf8'), sandbox);
    }
    const client = new GameClient('localhost', 8000, 'http', 'session', 'main');
    // Construct incoming arrays in the client's realm, as Socket.IO does in-browser.
    sandbox.client = client;
    const receive = actions => vm.runInContext(`client.receiveMessage(${JSON.stringify(actions)})`, sandbox);
    return {client, receive, errors, messages: sandbox.Types.Messages};
}

test('roster packets pass the optional new login ID through to chat', () => {
    const {client, receive, messages: M} = setup();
    const chat = jest.fn(), roster = [{id: 'bob', label: 'Bob'}];
    client.onSocialChat(chat);
    receive([[M.CHAT_PLAYERS, roster, 'bob'], [M.CHAT_PLAYERS, roster]]);
    expect(chat.mock.calls).toEqual([[M.CHAT_PLAYERS, roster, 'bob'], [M.CHAT_PLAYERS, roster, undefined]]);
});

test('the courier setting waits for a compatible server and can sync during a cutscene', () => {
    const {client, receive, messages: M} = setup();
    client.connection = {connected: true, emit: jest.fn()};
    client.sequencePlayer = {locked: true};
    const welcome = [M.WELCOME, 42, 'Player', 1, 2, 100, '', 1000];
    receive(welcome);
    client.sendCourierTrail(true);
    expect(client.connection.emit).not.toHaveBeenCalled();
    receive([...welcome, {courierTrail: true}]);
    client.sendCourierTrail(false);
    expect(client.connection.emit).toHaveBeenCalledWith('message', [M.COURIER_TRAIL, false]);
});

test('title updates reach existing players without spawning them again', () => {
    const {client, receive, messages: M} = setup();
    const renamed = jest.fn();
    client.onPlayerTitle(renamed);
    receive([[M.PLAYER_TITLE, 42, 'New Looper', 'New Looper']]);
    expect(renamed).toHaveBeenCalledWith(42, 'New Looper', 'New Looper');
});

test('confirmed fishing receipts have their own callback and never count as a combat kill', () => {
    const {client, receive, messages: M} = setup();
    const caught = jest.fn(), killed = jest.fn();
    client.onFishingCatch(caught); client.onPlayerKillMob(killed);
    const receipt = {fish:'m88njellyfish',name:'A jellyfish',rarity:'epic',quantity:2,experience:150,perfect:true,mapId:'m88n2',requiredLevel:10};
    receive([[M.FISHING_CATCH, receipt]]);
    expect(caught).toHaveBeenCalledWith(receipt);
    expect(killed).not.toHaveBeenCalled();
    client.dispose(); receive([[M.FISHING_CATCH, receipt]]);
    expect(caught).toHaveBeenCalledTimes(1);
});

test('private Field Guide notifications carry earned monster milestones alongside the toast', () => {
    const {client, receive, messages: M} = setup(), notify = jest.fn();
    client.onNotify(notify);
    const details = {fieldGuide: [{id: 'ab'.repeat(12), discovered: true, completed: false}]};
    receive([[M.NOTIFY, 'New discovery: Rat', details], [M.NOTIFY, 'Hello']]);
    expect(notify.mock.calls).toEqual([['New discovery: Rat', details], ['Hello', undefined]]);
});

test('local clock updates are delivered after WELCOME on joining and reviving', () => {
    const {client, receive, messages: M} = setup();
    const order = [];
    client.onWelcome(() => order.push('welcome'));
    client.onWorldTime(time => order.push(time));
    for (const time of [3000000, 3002500]) {
        receive([[M.WELCOME, 42, 'Player', 1, 2, 100, '', 1234], [M.WORLD_TIME, time]]);
    }
    expect(order).toEqual(['welcome', 3000000, 'welcome', 3002500]);
});

test('a failed damage callback does not discard mob/chest despawns and the following drop', () => {
    const {client, receive, errors, messages: M} = setup();
    const failure = new Error('Damage feedback failed');
    const entities = new Set([42, 43]);
    const handled = [];
    client.onPlayerDamageMob(() => { throw failure; });
    client.onDespawnEntity(id => { entities.delete(id); handled.push(['despawn', id]); });
    client.onDropItem((item, mobId) => { handled.push(['drop', mobId, item]); });

    expect(() => receive([
        [M.DAMAGE, 42, 10], [M.DESPAWN, 42], [M.DESPAWN, 43], [M.DROP, 42, 99, 35, []],
    ])).not.toThrow();
    expect([...entities]).toEqual([]);
    expect(handled).toEqual([['despawn', 42], ['despawn', 43],
        ['drop', 42, {id: 99, kind: 35, wasDropped: true, playersInvolved: []}]]);
    expect(errors).toHaveBeenCalledWith('Failed to process game action', M.DAMAGE, failure);
    expect(errors).toHaveBeenCalledTimes(1);
});

test('a failed despawn does not prevent other entities from despawning', () => {
    const {client, receive, errors, messages: M} = setup();
    const removed = [];
    client.onDespawnEntity(id => {
        if (id === 42) throw new Error('Broken entity animation');
        removed.push(id);
    });
    expect(() => receive([[M.DESPAWN, 42], [M.DESPAWN, 43]])).not.toThrow();
    receive([[M.DESPAWN, 44]]);
    expect(removed).toEqual([43, 44]);
    expect(errors).toHaveBeenCalledTimes(1);
});

test('single actions report callback failures and later messages still work', () => {
    const {client, receive, errors, messages: M} = setup();
    const removed = jest.fn();
    client.onPlayerDamageMob(() => { throw new Error('Damage feedback failed'); });
    client.onDespawnEntity(removed);
    expect(() => receive([M.DAMAGE, 42, 10])).not.toThrow();
    receive([M.DESPAWN, 42]);
    expect(removed).toHaveBeenCalledWith(42);
    expect(errors).toHaveBeenCalledTimes(1);
});

test('successful batches preserve order and disabled clients ignore incoming actions', () => {
    const {client, receive, errors, messages: M} = setup();
    const handled = [];
    client.onPlayerDamageMob(id => handled.push(['damage', id]));
    client.onDespawnEntity(id => handled.push(['despawn', id]));
    receive([[M.DAMAGE, 42, 10], [M.DESPAWN, 42]]);
    client.disable();
    receive([[M.DESPAWN, 43]]);
    expect(handled).toEqual([['damage', 42], ['despawn', 42]]);
    expect(errors).not.toHaveBeenCalled();
});

test('disposing from a callback stops the remaining actions in the same batch', () => {
    const {client, receive, messages: M} = setup();
    const removed = jest.fn();
    client.onPlayerDamageMob(() => client.dispose());
    client.onDespawnEntity(removed);
    receive([[M.DAMAGE, 42, 10], [M.DESPAWN, 42]]);
    expect(removed).not.toHaveBeenCalled();
    expect(client.isDisposed).toBe(true);
});
