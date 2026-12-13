const BandPerformance = require('./band-performance');
const songs = require('../../shared/js/band-songs');

test('each chart note earns feedback once and a miss breaks the streak', () => {
    const play = new BandPerformance();
    const part = songs[0].parts[0];
    const [first, second, third, fourth] = part;
    play.follow(part, -2000);
    expect(play.tap(first, -400)).toBeUndefined();
    expect(play.tap(first, -120)).toBe('Early');
    expect(play.tap(first, 0)).toBeUndefined();
    expect(play.tap(second, second.at + 15)).toBe('Perfect!');
    expect(play.advance(third.at + 150)).toBe(false);
    expect(play.advance(third.at + 200)).toBe(true);
    expect(play.advance(third.at + 300)).toBe(false);
    expect(play.tap(fourth, fourth.at + 160)).toBe('Late');
    expect(play).toMatchObject({hits: 3, misses: 1, perfect: 1, best: 2, streak: 1});
});

test('manual feedback excludes auto-play, late entry and previously played parts', () => {
    const play = new BandPerformance();
    const [guitar, bass] = songs[0].parts;
    play.follow(guitar, guitar[3].at - 100);
    play.tap(guitar[3], guitar[3].at);
    play.follow(guitar, guitar[3].at + 2);
    expect(play.streak).toBe(1);
    play.follow(null, guitar[3].at + 10);
    expect(play.tap(guitar[4], guitar[4].at)).toBeUndefined();
    expect(play.advance(12000)).toBe(false);
    play.follow(bass, 12000);
    const note = bass.find(n => n.at >= 12000);
    play.tap(note, note.at);
    expect(play).toMatchObject({hits: 2, perfect: 2, misses: 0, best: 1, streak: 1});
});

test('an early hit on a fast phrase cannot double-count the preceding note', () => {
    const play = new BandPerformance();
    const part = [{at: 0}, {at: 240}, {at: 480}];
    play.follow(part, 0);
    play.tap(part[0], 0);
    expect(play.tap(part[2], 350)).toBe('Early');
    expect(play.tap(part[1], 370)).toBeUndefined();
    expect(play.advance(1000)).toBe(false);
    expect(play).toMatchObject({hits: 2, misses: 1, best: 1});
});
