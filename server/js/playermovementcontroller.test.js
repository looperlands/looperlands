const PlayerMovementController = require('./playermovementcontroller');

function setup() {
    const session = {walletId: 'wallet', entityId: 42, mapId: 'main', movementSpeedLimit: 100};
    const cache = {get: jest.fn(() => session), set: jest.fn()};
    const player = {
        id: 42, sessionId: 'session', walletId: 'wallet', mapId: 'main', hasEnteredGame: true, x: 10, y: 20,
        movementSpeedLimit: 100, isBot: () => false,
        setMovementSpeedLimit: jest.fn(function (limit) { this.movementSpeedLimit = limit; }),
        getMoveSpeed: jest.fn(() => 64)
    };
    const world = {getPlayerById: jest.fn(id => id === player.id ? player : null)};
    const worlds = {main: world};
    const controller = new PlayerMovementController(cache, () => worlds);
    const req = {params: {sessionId: 'session'}, body: {movementSpeedLimit: 75}};
    const res = {status: jest.fn().mockReturnThis(), json: jest.fn()};
    return {controller, req, res, cache, session, player, world, worlds};
}

test.each([50, 67, 75, 100])('saves an authenticated player ceiling of %i%% and returns authoritative timing', limit => {
    const {controller, req, res, cache, session, player} = setup();
    req.body = {movementSpeedLimit: limit, walletId: 'forged', entityId: 99};
    controller.save(req, res);
    expect(player.setMovementSpeedLimit).toHaveBeenCalledWith(limit);
    expect(cache.set).toHaveBeenCalledWith('session', {...session, movementSpeedLimit: limit});
    expect(res.json).toHaveBeenCalledWith({movementSpeedLimit: limit, moveSpeed: 64});
});

test.each([undefined, null, false, '75', NaN, Infinity, -Infinity, 49, 101, 75.5, {}, []])(
    'rejects invalid ceiling %p without changing the player or cached preference', limit => {
        const {controller, req, res, cache, player, session} = setup();
        req.body.movementSpeedLimit = limit;
        controller.save(req, res);
        expect(res.status).toHaveBeenCalledWith(400);
        expect(player.setMovementSpeedLimit).not.toHaveBeenCalled();
        expect(cache.set).not.toHaveBeenCalled();
        expect(session.movementSpeedLimit).toBe(100);
    }
);

test('a missing request body is rejected', () => {
    const {controller, req, res, player} = setup();
    delete req.body;
    controller.save(req, res);
    expect(res.status).toHaveBeenCalledWith(400);
    expect(player.setMovementSpeedLimit).not.toHaveBeenCalled();
});

test.each([null, false, '10,20', [], {}, {x: 10}, {x: '10', y: 20}, {x: 10, y: 20.5}, {x: Infinity, y: 20}])(
    'rejects invalid completed tile position %p without updating movement', position => {
        const {controller, req, res, cache, player} = setup();
        req.body.position = position;
        controller.save(req, res);
        expect(res.status).toHaveBeenCalledWith(400);
        expect(player.setMovementSpeedLimit).not.toHaveBeenCalled();
        expect(cache.set).not.toHaveBeenCalled();
    }
);

test.each([{x: 11, y: 20}, {x: 10, y: 21}])('waits for completed tile %p before applying the cap', position => {
    const {controller, req, res, cache, player, session} = setup();
    req.body.position = position;
    controller.save(req, res);
    expect(res.status).toHaveBeenCalledWith(409);
    expect(res.json).toHaveBeenCalledWith({error: 'Waiting for your movement to finish.'});
    expect(player.setMovementSpeedLimit).not.toHaveBeenCalled();
    expect(cache.set).not.toHaveBeenCalled();
    expect(player).toMatchObject({x: 10, y: 20, movementSpeedLimit: 100});
    expect(session.movementSpeedLimit).toBe(100);

    // The existing game socket confirms the tile before the client retries HTTP.
    Object.assign(player, position);
    controller.save(req, res);
    expect(player.setMovementSpeedLimit).toHaveBeenCalledWith(75);
    expect(res.json).toHaveBeenLastCalledWith({movementSpeedLimit: 75, moveSpeed: 64});
});

test.each([
    ['expired session', s => s.cache.get.mockReturnValue(undefined)],
    ['missing world', s => delete s.worlds.main],
    ['missing player', s => s.world.getPlayerById.mockReturnValue(undefined)],
    ['not yet logged in', s => {s.player.hasEnteredGame = false;}],
    ['disconnected', s => {s.player.disconnected = true;}],
    ['reloading client', s => {s.player.clientReloadPending = {};}],
    ['another session', s => {s.player.sessionId = 'other';}],
    ['another wallet', s => {s.player.walletId = 'other';}],
    ['another map', s => {s.player.mapId = 'other';}],
    ['companion', s => {s.player.isBot = () => true;}]
])('%s cannot alter a movement preference', (_, invalidate) => {
    const s = setup();
    invalidate(s);
    s.controller.save(s.req, s.res);
    expect(s.res.status).toHaveBeenCalledWith(401);
    expect(s.player.setMovementSpeedLimit).not.toHaveBeenCalled();
    expect(s.cache.set).not.toHaveBeenCalled();
});

test.each(['isDead', 'sequenceLock', 'turtleRide'])('the preference can be saved while %s', state => {
    const {controller, req, res, player} = setup();
    player[state] = true;
    controller.save(req, res);
    expect(player[state]).toBe(true);
    expect(res.json).toHaveBeenCalledWith({movementSpeedLimit: 75, moveSpeed: 64});
});
