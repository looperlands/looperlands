const InventoryExchanges = require('./inventoryexchanges');

function fixture() {
    const session = {nftId: 'avatar', gameData: {items: {wood: 10}}};
    const cache = {get: id => id === 'session' ? session : undefined, set: jest.fn(), keys: () => ['session']};
    const dao = {exchangeInventory: jest.fn()};
    const exchanges = new InventoryExchanges(dao, cache);
    const request = {sessionId: 'session', costs: [{item: 'wood', amount: 2}], rewards: [{item: 'souvenir', amount: 1}]};
    return {session, dao, exchanges, request};
}

test('duplicate costs reserve their combined quantity and release that quantity on a definite failure', async () => {
    const f = fixture(); let fail;
    f.request.costs = [{item: 'wood', amount: 3}, {item: 'wood', amount: 4}];
    f.dao.exchangeInventory.mockReturnValue(new Promise((resolve, reject) => {fail = reject;}));
    const buying = f.exchanges.exchange(f.request);
    expect(f.session.gameData.items.wood).toBe(3);
    expect(f.exchanges.isPending('avatar')).toBe(true);
    expect(f.dao.exchangeInventory).toHaveBeenCalledWith({nftId: 'avatar', costs: [{item: 'wood', amount: 7}], rewards: f.request.rewards});
    fail(new Error('inventory_unavailable'));
    await expect(buying).rejects.toThrow('inventory_unavailable');
    expect(f.session.gameData.items.wood).toBe(10);
    expect(f.exchanges.isPending('avatar')).toBe(false);
});

test('duplicate costs cannot reserve more inventory than the session owns', async () => {
    const f = fixture(); f.request.costs = [{item: 'wood', amount: 6}, {item: 'wood', amount: 6}];
    await expect(f.exchanges.exchange(f.request)).rejects.toMatchObject({code: 'insufficient_items'});
    expect(f.session.gameData.items.wood).toBe(10);
    expect(f.dao.exchangeInventory).not.toHaveBeenCalled();
});

test.each([undefined, [], [null], [{item: '', amount: 1}], [{item: 'wood', amount: -2}],
    [{item: 'wood', amount: Number.MAX_SAFE_INTEGER}, {item: 'wood', amount: 1}]])('invalid exchange rows never change cached inventory: %j', async costs => {
    const f = fixture(); f.request.costs = costs;
    await expect(f.exchanges.exchange(f.request)).rejects.toMatchObject({code: 'invalid_exchange'});
    expect(f.session.gameData.items.wood).toBe(10);
    expect(f.exchanges.isPending('avatar')).toBe(false);
    expect(f.dao.exchangeInventory).not.toHaveBeenCalled();
});

test('invalid rewards and expired sessions fail before reserving any inputs', async () => {
    const f = fixture();
    await expect(f.exchanges.exchange({...f.request, rewards: []})).rejects.toMatchObject({code: 'invalid_exchange'});
    await expect(f.exchanges.exchange({...f.request, sessionId: 'expired'})).rejects.toMatchObject({code: 'session_unavailable'});
    expect(f.session.gameData.items.wood).toBe(10);
    expect(f.dao.exchangeInventory).not.toHaveBeenCalled();
});

test('a pending spend reserves duplicate rows together and blocks both spending and shopping until settled', async () => {
    const {exchanges, dao, session, request} = fixture();
    let settle;
    dao.exchangeInventory.mockReturnValue(new Promise(resolve => {settle = resolve;}));
    const spend = () => exchanges.spend({sessionId: 'session', costs: [{item: 'wood', amount: 3}, {item: 'wood', amount: 2}]});
    const first = spend();
    expect(session.gameData.items.wood).toBe(5);
    await expect(spend()).rejects.toMatchObject({code: 'exchange_in_progress'});
    await expect(exchanges.exchange(request)).rejects.toMatchObject({code: 'exchange_in_progress'});
    expect(dao.exchangeInventory).toHaveBeenCalledTimes(1);
    expect(dao.exchangeInventory).toHaveBeenCalledWith({nftId: 'avatar', operation: 'spend', costs: [{item: 'wood', amount: 5}]});
    settle({quantities: {wood: 6}});
    await first;
    expect(session.gameData.items.wood).toBe(6);
    expect(exchanges.isPending('avatar')).toBe(false);
});

test('a rejected spend releases its reservation but an uncertain spend cannot be retried', async () => {
    const {exchanges, dao, session} = fixture();
    const spend = () => exchanges.spend({sessionId: 'session', costs: [{item: 'wood', amount: 4}]});
    dao.exchangeInventory.mockRejectedValueOnce(new Error('offline'))
        .mockRejectedValueOnce(Object.assign(new Error('pending'), {exchangeUncertain: true}));
    await expect(spend()).rejects.toThrow('offline');
    expect(session.gameData.items.wood).toBe(10);
    await expect(spend()).rejects.toThrow('pending');
    await expect(spend()).rejects.toMatchObject({code: 'exchange_unconfirmed'});
    expect(session.gameData.items.wood).toBe(6);
    expect(dao.exchangeInventory).toHaveBeenCalledTimes(2);
});

test('a free session spends only its own stock and is isolated from persisted avatar changes', async () => {
    const cache = new (require('node-cache'))();
    const dao = {exchangeInventory: jest.fn().mockResolvedValue({quantities: {alderdace: 5}})};
    const exchanges = new InventoryExchanges(dao, cache);
    for (const id of ['free', 'guest', 'owner']) {
        cache.set(id, {nftId: 'shared', f2p: id !== 'owner', gameData: {items: {alderdace: id === 'owner' ? 7 : 3, wood: 1}}});
    }
    const spend = sessionId => exchanges.spend({sessionId, costs: [{item: 'alderdace', amount: 2}]});
    const paid = spend('owner');
    await expect(spend('free')).resolves.toEqual({quantities: {alderdace: 1}});
    await paid;
    await expect(spend('free')).rejects.toMatchObject({code: 'insufficient_items'});
    expect(dao.exchangeInventory).toHaveBeenCalledTimes(1);
    expect(cache.get('owner').gameData.items.alderdace).toBe(5);
    expect(cache.get('free').gameData.items).toEqual({alderdace: 1, wood: 1});
    expect(cache.get('guest').gameData.items.alderdace).toBe(3);
    cache.close();
});
