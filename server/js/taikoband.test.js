global.Types = {};
const {Messages} = require('../../shared/js/gametypes');
const songs = require('../../shared/js/band-songs');
const TaikoBand = require('./taikoband');

function setup() {
    let now = 100000;
    const world = {id: 'world_taikotown', players: {}, releasePlayerAggro: jest.fn()};
    const band = new TaikoBand(world, () => now);
    function player(name, x, y = 309) {
        const events = [];
        return world.players[name] = {id: name, name, x, y, events, isBot: () => false, clearTarget: jest.fn(),
            send([opcode, event]) {
                expect(opcode).toBe(Messages.BAND);
                events.push(event);
            },
            command(action, value = 0, elapsed = 0) { band.command(this, action, value, elapsed); },
            last() { return events.at(-1); },
            hits() { return events.filter(event => event.type === 'hit'); }
        };
    }
    const a = player('Alice', 75), b = player('Ben', 78);
    const crowd = player('Crowd', 79, 316), far = player('Far', 79, 360);
    function advance(ms) { now += ms; band.tick(); }
    return {world, band, a, b, crowd, far, advance, player};
}

test('only players on the Taiko stage can claim an instrument and play it', () => {
    const {world, band, a, b, crowd, far} = setup();
    expect(TaikoBand.fromMap(world)).toBeInstanceOf(TaikoBand);
    expect(TaikoBand.fromMap({id: 'world_main'})).toBeNull();
    crowd.command('join');
    expect(crowd.last().type).toBe('error');
    b.isBot = () => true;
    b.command('join');
    for (const slot of [NaN, -1, 0.1, 4]) a.command('join', slot);
    expect(world.releasePlayerAggro).not.toHaveBeenCalled();
    a.command('join');
    expect(band.isPlaying(a)).toBe(true);
    expect(world.releasePlayerAggro).toHaveBeenCalledWith(a);
    expect(a.clearTarget).toHaveBeenCalled();
    expect(a.last()).toMatchObject({type: 'sync', own: 0, leader: 0, song: -1});
    crowd.command('hit');
    for (const key of [NaN, -1, 1.1, 8, 60]) a.command('hit', key);
    a.command('hit', 0);
    expect(crowd.hits()).toEqual([expect.objectContaining({slot: 0, pitches: [60]})]);
    expect(a.hits()).toEqual([]);
    expect(b.events).toEqual([]);
    expect(far.events).toEqual([]);
});

test('each instrument is exclusive and changing slots retains the part on a failed switch', () => {
    const {a, b, crowd, player} = setup();
    const four = [a, b, player('Cam', 81), player('Dee', 84)];
    four.forEach((p, index) => p.command('join', index));
    a.command('join', 1);
    expect(a.last().type).toBe('error');
    expect(crowd.last()).toMatchObject({own: -1, leader: 0,
        members: four.map(p => ({id: p.id, name: p.name, auto: false}))});
    four.forEach(p => p.command('hit', 1));
    expect(crowd.hits().map(hit => [hit.slot, hit.pitches])).toEqual([[0, [62]], [1, [38]], [2, [1]], [3, [62]]]);
    expect(b.hits().map(hit => hit.slot)).toEqual([0, 2, 3]);
    b.command('leave');
    a.command('join', 1);
    expect(a.last()).toMatchObject({own: 1, leader: 1});
    expect(b.last().members[0]).toBeNull();
});

test('the leader cues one shared song and manual parts use the authoritative song clock', () => {
    const {a, b, crowd, far, advance} = setup();
    const song = songs[0], hit = song.parts[0][0];
    a.command('join');
    b.command('join', 1);
    b.command('start');
    expect(b.last().type).toBe('error');
    a.command('start', songs.length);
    a.command('start', 0);
    expect(crowd.last()).toMatchObject({song: 0, elapsed: expect.closeTo(-song.countIn, 5)});
    b.command('stop');
    a.command('start', 1);
    expect(crowd.last().song).toBe(0);
    far.y = 318;
    advance(song.countIn + hit.at);
    expect(far.last()).toMatchObject({type: 'sync', song: 0, elapsed: expect.closeTo(hit.at, 5)});
    a.command('hit', 4);
    a.command('hit', hit.lane);
    expect(b.hits()).toEqual([{type: 'hit', slot: 0, pitches: hit.pitches, length: hit.length, at: expect.closeTo(hit.at, 5)}]);
    expect(far.hits()).toEqual(b.hits());
    a.command('auto', 1);
    expect(b.last().members[0]).toEqual({id: a.id, name: 'Alice', auto: true});
    a.command('hit', hit.lane);
    expect(b.hits()).toHaveLength(1);
    advance(song.duration);
    expect(a.last()).toMatchObject({song: -1, own: 0});
    a.command('hit', 7);
    expect(b.last()).toMatchObject({type: 'hit', slot: 0, pitches: [72]});
});

test('a delayed Duckville Shuffle tap keeps the pitch and timing the guitarist heard', () => {
    const {a, b, crowd, advance} = setup();
    a.command('join', 0);
    b.command('join', 1);
    a.command('start', 1);
    // Both guitar notes use F. By the time the first tap arrives, the next is closer.
    advance(songs[1].countIn + 3182 + 120);
    a.command('hit', 1, 3182);
    expect(crowd.last()).toMatchObject({type: 'hit', slot: 0, pitches: [65], at: 3182});
    expect(b.last()).toEqual(crowd.last());
    advance(227);
    a.command('hit', 1, 3409);
    expect(crowd.last()).toMatchObject({pitches: [69], at: 3409});
});

test('the server bounds lag correction, never schedules future hits and ignores stale song hits in free jam', () => {
    const {a, crowd, advance} = setup();
    a.command('join');
    a.command('start');
    advance(songs[0].countIn + 1000);
    a.command('hit', 0, NaN);
    a.command('hit', 0, Infinity);
    expect(crowd.hits()).toHaveLength(0);
    a.command('hit', 0, -50000);
    expect(crowd.last().at).toBeCloseTo(750);
    a.command('hit', 0, 50000);
    expect(crowd.last().at).toBeCloseTo(1000);
    a.command('stop');
    a.command('hit', 0, 1000);
    expect(crowd.hits()).toHaveLength(2);
});

test('a musician can replace or withdraw one request and keep it when changing instrument', () => {
    const {a, b, crowd} = setup();
    a.command('join');
    b.command('join', 1);
    b.command('request', 0);
    expect(a.last().members[1].request).toBe(0);
    b.command('request', 3);
    b.command('join', 2);
    expect(a.last().members[1]).toBeNull();
    expect(a.last().members[2].request).toBe(3);
    expect(crowd.last().members).toEqual(a.last().members);
    b.command('request', -1);
    expect(a.last().members[2]).not.toHaveProperty('request');
});

test('only non-leader musicians can request valid tracks between songs, and starting clears every request', () => {
    const {a, b, crowd, player} = setup();
    const c = player('Cam', 81);
    a.command('join');
    b.command('join', 1);
    c.command('join', 2);
    const before = crowd.events.length;
    a.command('request', 0);
    crowd.command('request', 0);
    for (const invalid of [-2, songs.length, 1.5, NaN]) b.command('request', invalid);
    expect(crowd.events).toHaveLength(before);
    b.command('request', 1);
    c.command('request', 2);
    a.command('start', 1);
    const started = crowd.last();
    expect(started.song).toBe(1);
    expect(started.members[1]).not.toHaveProperty('request');
    expect(started.members[2]).not.toHaveProperty('request');
    c.command('request', 3);
    expect(crowd.last()).toBe(started);
    a.command('stop');
    expect(a.last().members[2]).not.toHaveProperty('request');
});

test('requests clear on departure or promotion and survive a different musician leaving', () => {
    const {a, b, band, player} = setup();
    const c = player('Cam', 81);
    a.command('join');
    b.command('join', 1);
    c.command('join', 2);
    b.command('request', 2);
    c.command('request', 3);
    a.disconnected = true;
    band.forget(a);
    expect(b.last().leader).toBe(1);
    expect(b.last().members[1]).not.toHaveProperty('request');
    expect(b.last().members[2].request).toBe(3);
    c.command('leave');
    c.command('join', 2);
    expect(b.last().members[2]).not.toHaveProperty('request');
});

test('joining, taking over as leader and stopping preserve the other performers', () => {
    const {band, a, b, crowd, advance} = setup();
    a.command('join', 3);
    a.command('start');
    advance(songs[0].countIn + 750);
    b.command('join', 1);
    expect(b.last()).toMatchObject({own: 1, song: 0, elapsed: expect.closeTo(750, 5), leader: 3});
    a.disconnected = true;
    band.forget(a);
    expect(b.last()).toMatchObject({own: 1, song: 0, elapsed: expect.closeTo(750, 5), leader: 1});
    expect(crowd.last().members[3]).toBeNull();
    b.command('stop');
    expect(b.last()).toMatchObject({song: -1, own: 1});
    b.command('start');
    b.command('leave');
    expect(crowd.last().type).toBe('quiet');
    b.command('join', 3);
    expect(b.last()).toMatchObject({song: -1, own: 3});
});

test('moving out of range immediately blocks notes and releases the part on the next tick', () => {
    const {band, a, b, crowd, advance} = setup();
    a.command('join');
    b.command('join', 1);
    crowd.y = 360;
    a.command('hit');
    expect(crowd.hits()).toHaveLength(0);
    a.y = 317;
    expect(band.isPlaying(a)).toBe(false);
    a.command('hit');
    expect(b.hits()).toHaveLength(1);
    advance(110);
    expect(a.last()).toMatchObject({own: -1, leader: 1});
    expect(crowd.last().type).toBe('quiet');
    b.isDead = true;
    advance(20);
    expect(a.last().type).toBe('quiet');
    expect(band.isPlaying(b)).toBe(false);
});

test('rate limits survive rejoining, allow leaving at any time and recover', () => {
    const {a, crowd, advance} = setup();
    a.command('join');
    for (let i = 0; i < 80; i++) a.command('hit', i % 8);
    const heard = crowd.hits().length;
    expect(heard).toBeGreaterThanOrEqual(8);
    expect(heard).toBeLessThan(80);
    a.command('leave');
    a.command('join');
    a.command('hit');
    expect(crowd.hits()).toHaveLength(heard);
    const count = crowd.events.length;
    for (let i = 0; i < 80; i++) a.command('auto', i % 2);
    expect(crowd.events.length - count).toBeLessThan(10);
    a.command('leave');
    expect(crowd.last().type).toBe('quiet');
    advance(1001);
    a.command('join');
    a.command('hit');
    expect(crowd.hits()).toHaveLength(heard + 1);
});
