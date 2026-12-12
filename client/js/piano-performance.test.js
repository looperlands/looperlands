const Performance = require('../../shared/js/piano-performance');
const {songs} = require('../../shared/js/piano');
const note = (beat, lane=0, hold=0) => ({at: beat * 1000, pitch: 60 + lane, lane, hold});
const run = notes => new Performance({notes, good: 240, perfect: 120}, jest.fn());

test.each(songs.filter(s => s.level === 'Easy'))('$title can be finished with two fingers and a generous window', easy => {
    expect(new Set(easy.notes.map(n => n.lane))).toEqual(new Set([0,1]));
    expect(easy.notes.every((n,i) => n.hold === 0 && (!i || n.at - easy.notes[i-1].at >= 800))).toBe(true);
    const p = new Performance(easy, () => {});
    for (const n of easy.notes) expect(p.strike(n.lane, n.at + 210)).toBeTruthy();
    expect(p.best).toBe(easy.notes.length);
    expect(p.accuracy).toBe(60);
});

test('an early strike sounds the upcoming pitch without consuming its head or starting a hold', () => {
    const p = run([note(1,0,800), {...note(3), pitch:67}]);
    const early = p.strike(0, 700);
    expect(early).toEqual({pitch:60, heldNote:null});
    p.lift(early.heldNote, 920);
    expect(p.feedback).not.toHaveBeenCalled();
    const onTime = p.strike(0,1000);
    p.lift(onTime.heldNote,1800);
    expect(p.score).toBe(200);
    expect(p.strike(0,2500).pitch).toBe(67);
    expect(p.strike(0,3000).pitch).toBe(67);
    expect(p.streak).toBe(2);
    expect(p.accuracy).toBe(100);
});

test('a late strike sounds the missed pitch once per press without extra credit or extra misses', () => {
    const p = run([note(1), {...note(2,1,500), pitch:72}, note(4,1)]);
    expect(p.strike(0,1000).pitch).toBe(60);
    expect(p.strike(2,1500)).toBeNull();
    expect(p.strike(1,2241)).toEqual({pitch:72, heldNote:null});
    expect(p.strike(1,2350).pitch).toBe(72);
    expect(p.streak).toBe(0);
    expect(p.strike(1,4180).pitch).toBe(61);
    expect(p.strike(1,4500).pitch).toBe(61);
    expect(p.score).toBe(160);
    expect(p.feedback.mock.calls.map(([f]) => f.grade)).toEqual(['Perfect','Miss','Good']);
    expect(p.best).toBe(1);
});

test('an unplayed hit within reach takes priority over a nearby scored note', () => {
    const p = run([note(1), {...note(1.3), pitch:67}]);
    expect(p.strike(0,1000).pitch).toBe(60);
    expect(p.strike(0,1120).pitch).toBe(67);
    expect(p.score).toBe(160);
});

test('equal distances prefer the earlier pitch unless the later note is still playable', () => {
    const p = run([note(1), {...note(1.4), pitch:67}]);
    expect(p.strike(0,1200).pitch).toBe(60);
    expect(p.strike(0,1200).pitch).toBe(67);
    expect(p.strike(0,1200).pitch).toBe(60);
    expect(p.score).toBe(120);
});

test('a later settled chord cannot hide a still-sounding hold from the clock', () => {
    const p = run([note(0,0,3200),note(1,1),note(1,2),note(2,1)]);
    for (const n of p.notes) p.strike(n.lane,n.at);
    p.advance(3200); p.advance(4200);
    expect(p.score).toBe(500);
    expect(p.grades).toEqual({perfect:4,good:0,missed:0});
    expect(p.streak).toBe(3);
});

test('a chord advances once and pays all heads and its hold at the onset multiplier', () => {
    const p = run([...Array.from({length:10},(_,i) => note(i)),note(10,0,800),note(10,1)]);
    for (let i=0; i<10; i++) p.strike(0,i*1000);
    const held = p.strike(0,10000);
    expect(p.streak).toBe(10); expect(p.score).toBe(1200);
    p.strike(1,10180);
    expect(p.streak).toBe(11); expect(p.score).toBe(1320);
    p.lift(held.heldNote,10700); p.advance(12000);
    expect(p.score).toBe(1520); expect(p.accuracy).toBe(97);
});

test('a broken chord and an early release each reset a streak without taking earned head points back', () => {
    const p = run([note(1,0,1000),note(3,0),note(3,1),note(4,0,1000)]);
    const held=p.strike(0,1000); p.lift(held.heldNote,1200); expect(p.streak).toBe(0);
    p.strike(1,3010); p.advance(3300); expect(p.streak).toBe(0);
    p.strike(0,4000); p.advance(5200); expect(p.score).toBe(400);
    expect(p.accuracy).toBe(67);
    expect(p.grades).toEqual({perfect: 2, good: 0, missed: 2});
});

test('the ranked breakdown counts individual keys, without counting hold bonuses as extra notes', () => {
    const p = new Performance({notes:[note(1,0,800),note(1,1),note(2,2),note(2,3)], good:240, perfect:120}, undefined, true);
    const held = p.strike(0,1120);
    expect(held.rating).toBe('perfect');
    expect(p.strike(1,1121).rating).toBe('good');
    p.lift(held.heldNote,1800);
    p.advance(2300);
    expect(p.grades).toEqual({perfect: 1, good: 1, missed: 2});
    expect(p.score).toBe(80 + 79 + 100);
});

test.each(songs.map(s=>[s.title,s]))('%s can reach full accuracy without an impossible hold or overlapping lane', (_,song) => {
    const p = new Performance(song, () => {}), held = new Map();
    for (const n of song.notes) {
        expect([0,1,2,3]).toContain(n.lane);
        expect(n.at + n.hold).toBeLessThanOrEqual(song.duration);
        expect(n.at).toBeGreaterThanOrEqual(held.get(n.lane) ?? 0);
        const hit = p.strike(n.lane,n.at); expect(hit).toBeTruthy();
        held.set(n.lane,n.at+n.hold);
    }
    p.advance(song.duration);
    expect(p.accuracy).toBe(100); expect(p.best).toBe(new Set(song.notes.map(n=>n.at)).size);
    expect(song.backing.every(n => ['bass','chord','brush'].includes(n.voice) &&
        Number.isInteger(n.pitch) && n.at >= 0 && n.at < song.duration && n.duration > 0)).toBe(true);
});

test('releasing the first half of a held chord early cannot restore the streak with the second key', () => {
    const p = run([note(1,0,1000),note(1,1)]);
    p.lift(p.strike(0,1000).heldNote,1040); p.strike(1,1080);
    expect(p.score).toBe(200); expect(p.streak).toBe(0);
});

test.each([[0, 100], [60, 90], [120, 80], [121, 79], [180, 70], [240, 60]])(
    'ranked onset precision scores %i ms offset as %i points on either side',
    (offset, score) => {
        for (const sign of [-1, 1]) {
            const p = new Performance({notes:[note(1)], good:240, perfect:120}, undefined, true);
            p.strike(0, 1000 + sign * offset);
            expect(p.score).toBe(score);
        }
    }
);

test('fractional beat clock roundoff does not cost a precision point', () => {
    const p = new Performance({notes:[note(1)], good:240, perfect:120}, undefined, true);
    p.strike(0, 1000 + 1e-10);
    expect(p.score).toBe(100);
});
