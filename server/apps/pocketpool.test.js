const {installPocketPool} = require('./pocketpool');

function publicTable() {
    let connect;
    installPocketPool({of: () => ({on: (name, fn) => {connect = fn;}})});
    return name => {
        const listeners = {};
        const socket = {handshake:{auth:{name}}, events: [], on(name, fn) {listeners[name] = fn;},
            emit(name, payload) {this.events.push([name,structuredClone(payload)]);},
            send(name, data) {listeners[name]?.(data);},
            disconnect() {this.send('disconnect');},
            last() {return this.events.at(-1);}};
        connect(socket);
        return socket;
    };
}

test('two arrivals start one match, a third cannot take a seat, and either seat can refill', () => {
    const join = publicTable(), a = join(), b = join();
    expect(a.events[0][0]).toBe('waiting');
    expect(a.last()[1].seat).toBe(0);
    expect(b.last()[1].seat).toBe(1);
    expect(join().last()[0]).toBe('table-full');
    a.disconnect();
    expect(b.last()).toEqual(['waiting', {opponentLeft:true}]);
    const c = join();
    expect(b.last()[1].seat).toBe(0);
    expect(c.last()[1].seat).toBe(1);
    b.disconnect(); c.disconnect();
    expect(join().last()[0]).toBe('waiting');
});

test('only the current seat can shoot once per revision and a departing opponent cancels settlement', () => {
    jest.useFakeTimers();
    try {
        const join = publicTable(), a = join(), b = join(), input = {angle:Math.PI/2,power:.05,revision:0};
        b.send('shoot', input); a.send('shoot', {...input,power:4}); a.send('shoot', {...input,revision:3});
        expect(b.events).toHaveLength(1);
        a.send('shoot', input); a.send('shoot', input);
        expect(b.events.filter(([type]) => type === 'shot')).toHaveLength(1);
        jest.runAllTimers();
        expect(b.last()[1]).toMatchObject({revision:1,game:{turn:1,phase:'aim'}});
        b.send('shoot', input);
        expect(b.last()[0]).toBe('table');
        b.send('shoot', {...input,revision:1});
        a.disconnect(); join();
        const newRack = b.last();
        jest.runAllTimers();
        expect(b.last()).toBe(newRack);
        expect(newRack[1]).toMatchObject({seat:0,game:{turn:0,phase:'aim'}});
    } finally {jest.useRealTimers();}
});

test('both seats must request a rematch, and the next rack rotates the opening shot', () => {
    jest.useFakeTimers();
    const pool = require('../../client/apps/pocketpool/pool');
    const rack = pool.create('match');
    Object.assign(rack.balls.find(ball => ball.id === 8), pool.pockets[0]);
    const opening = jest.spyOn(pool, 'create').mockReturnValueOnce(rack);
    try {
        const join = publicTable(), first = join(), second = join();
        first.send('shoot', {revision:0,angle:0,power:.05});
        jest.runAllTimers();
        expect(second.last()[1].game).toMatchObject({phase:'finished',winner:1});
        first.send('rematch'); first.send('rematch');
        expect(second.last()[0]).toBe('rematch-offer');
        expect(first.last()[1].game.phase).toBe('finished');
        second.send('rematch');
        expect(first.last()[1].game).toMatchObject({phase:'aim',turn:1,winner:null});
        expect(second.last()[1].game.balls.every(ball => !ball.sunk)).toBe(true);
    } finally {opening.mockRestore(); jest.useRealTimers();}
});

test('the optional CPU takes only seat two, shoots on its turn, and frees the table when the human leaves', () => {
    jest.useFakeTimers();
    try {
        const join = publicTable(), human = join();
        human.send('add-cpu'); human.send('add-cpu');
        expect(human.last()[1]).toMatchObject({seat:0,cpu:true,game:{turn:0}});
        expect(join().last()[0]).toBe('table-full');
        human.send('shoot', {angle:Math.PI/2,power:.05,revision:0});
        jest.runOnlyPendingTimers();
        expect(human.last()[1].game.turn).toBe(1);
        jest.advanceTimersByTime(850);
        expect(human.last()[0]).toBe('shot');
        human.disconnect();
        const newPlayer = join();
        jest.runAllTimers();
        expect(newPlayer.last()[0]).toBe('waiting');
    } finally {jest.useRealTimers();}
});

test('the CPU plans a playable pot with the same physics as its opponent', () => {
    const pool = require('../../client/apps/pocketpool/pool'), {chooseShot} = require('./pocketpool-cpu');
    const game = pool.create('match',1);
    game.balls.forEach(b => {b.sunk = ![0,8,9].includes(b.id);});
    Object.assign(game.balls[0],{x:256,y:170});
    Object.assign(game.balls.find(b => b.id===9),{x:256,y:82});
    const {angle,power} = chooseShot(game);
    pool.shoot(game,angle,power);
    while(game.phase==='rolling') pool.tick(game);
    expect(game.balls.find(b => b.id===9).sunk).toBe(true);
    expect(game.turn).toBe(1);
});

test('chat is scoped to the current human pair and attributed to the sending seat', () => {
    const join = publicTable(), first = join('River');
    first.send('chat', 'waiting');
    expect(first.last()[0]).toBe('waiting');
    const second = join();
    expect(second.last()[1].opponent).toBe('River');
    second.send('chat', 'Nice shot!');
    expect(first.last()).toEqual(['chat', {seat:1, text:'Nice shot!'}]);
    expect(second.last()).toEqual(first.last());
    second.disconnect();
    first.send('add-cpu');
    first.send('chat', 'Anyone here?');
    expect(first.last()[1].opponent).toBe('CPU');
});

test('only the current human shooter can preview a cue on the resting table', () => {
    const join = publicTable(), a = join(), b = join();
    const aim = {angle:0.4, power:0.6, revision:0};
    b.send('aim', aim);
    a.send('aim', {...aim, revision:1});
    a.send('aim', {...aim, power:NaN});
    expect(a.last()[0]).toBe('table');
    expect(b.last()[0]).toBe('table');
    a.send('aim', aim);
    expect(b.last()).toEqual(['aim', aim]);
    a.send('shoot', aim);
    a.send('aim', aim);
    expect(b.last()[0]).toBe('shot');
    a.disconnect();
});
