const {chambers, COMPLETE_MASK} = require('../../shared/js/echovaultlayout');
const {paired, puzzleProgress, visitEcho} = require('./echo-vault-rules');

const point = ([x,y]) => ({x,y});
const memory = () => ({progress:0,last:-1});
const replay = (chamber, echo, ...path) => {
    for (const tile of path) {
        echo.point = point(tile);
        visitEcho(chamber,echo,echo.point);
    }
};
const stands = (chamber, echo, tile) => paired(chamber,echo,point(tile));

test('rune archive requires ordered distinct runes from the replay, not the live player', () => {
    const room = chambers[3], echo = memory(), [one,two,three] = room.markers;
    replay(room,echo,three,two,one,room.a);
    expect(stands(room,echo,room.b)).toBe(false);
    expect(puzzleProgress(room,echo)).toBe(1);
    stands(room,echo,two);
    stands(room,echo,three);
    expect(puzzleProgress(room,echo)).toBe(1);
    replay(room,echo,one,one,two,three);
    expect(stands(room,echo,room.b)).toBe(false);
    replay(room,echo,room.a);
    expect(stands(room,echo,room.b)).toBe(true);
});

test('lamp relay needs all three live markers while the echo remains continuously on its anchor', () => {
    const room = chambers[4], echo = memory(), [one,two,three] = room.markers;
    replay(room,echo,one,two,three,room.a);
    expect(stands(room,echo,room.b)).toBe(false);
    stands(room,echo,one);
    stands(room,echo,one);
    stands(room,echo,two);
    expect(puzzleProgress(room,echo)).toBe(2);
    replay(room,echo,[75,8]);
    expect(stands(room,echo,three)).toBe(false);
    replay(room,echo,room.a);
    stands(room,echo,three);
    expect(stands(room,echo,room.b)).toBe(false);
    for (const tile of [one,two,three]) expect(stands(room,echo,tile)).toBe(false);
    expect(stands(room,echo,room.b)).toBe(true);
    expect(puzzleProgress(room,echo)).toBe(3);
});

test('mirror lock needs the live player on the clock before the echo reaches seal II', () => {
    const room = chambers[5], echo = memory();
    replay(room,echo,room.a,room.b);
    expect(stands(room,echo,room.clock)).toBe(false);
    expect(stands(room,echo,room.a)).toBe(false);
    replay(room,echo,room.a);
    stands(room,echo,room.clock);
    expect(puzzleProgress(room,echo)).toBe(1);
    expect(stands(room,echo,room.a)).toBe(false);
    replay(room,echo,room.clock,room.b);
    expect(stands(room,echo,room.a)).toBe(true);
    expect(puzzleProgress(room,echo)).toBe(2);
    expect(COMPLETE_MASK).toBe(63);
});

test('memory detects a clock passage shorter than one display segment and expires at last overlap', () => {
    const {readMemory} = require('./echo-vault-rules');
    const room=chambers[2];
    const track = [{x:39,y:12,at:0}, {...point(room.clock),at:875}, {x:39,y:12,at:1000},
        {...point(room.a),at:1400}];
    expect(readMemory(room,track,255,6255).clock).toBe(true);
    expect(readMemory(room,track,999,6999).clock).toBe(true);
    expect(readMemory(room,track,1000,7000).clock).toBe(false);
});
