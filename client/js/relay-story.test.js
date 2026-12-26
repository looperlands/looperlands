const {Story, entries} = require('./relay-story');
const {dispatchPacket} = require('../../server/world-definitions/relay-dispatch');

const player = (gridX, gridY) => ({gridX, gridY});
const factory = data => ({id: 'relay-factory', data: {light: false, awake: false, archiveRead: false, ...data}});
const labs = data => ({id: 'relay-labs', data: {archive: [42,137], secure: false, archiveRead: false, ...data}});
const journal = (...found) => ({archives: [[35,29], [96,22], [19,58], [64,97], [19,121]], found});

test('the opening and shared milestones are announced once and survive leaving the Works', () => {
    const story = new Story();
    expect(story.update(factory(), journal())).toEqual(['night-shift']);
    expect(story.update(factory({light: true}), journal())).toEqual(['echo']);
    const awake = factory({light: true, awake: true});
    expect(story.update(awake, journal())).toEqual(['heartbeat']);
    expect(story.update(awake, journal())).toEqual([]);
    expect(story.update(labs())).toEqual(['containment']);
    const returning = new Story([...story.recovered, 'obsolete', 'toString']);
    expect(returning.recovered).toEqual(story.recovered);
    expect(returning.update(awake, journal())).toEqual([]);
    expect(returning.update(labs())).toEqual([]);
});

test('walking up to a tape waits for the personal discovery and only replays after leaving', () => {
    const story = new Story(['night-shift']);
    const works = factory();
    const beside = player(35,30);
    expect(story.update(works, journal(), beside)).toEqual([]);
    expect(story.update(works, journal(0), beside)).toEqual(['reactor']);
    expect(story.update(works, journal(0), player(35,29))).toEqual([]);
    expect(story.update(works, journal(0), player(36,30))).toEqual([]);
    expect(story.update(works, journal(0), beside)).toEqual(['reactor']);
});

test('an awake core still needs all five current tapes, even with a complete saved collection', () => {
    const story = new Story(['night-shift', 'reactor', 'rail', 'intake', 'bypass', 'tunnel']);
    const awake = factory({awake: true});
    expect(story.update(awake, journal(3,0,2,1))).toEqual([]);
    expect(story.recovered.has('second')).toBe(false);
    expect(story.update(awake, journal(3,0,2,1,4))).toEqual(['second']);
    expect(story.update(awake, journal(3,0,2,1,4))).toEqual([]);
});

test('collecting every tape first reveals the missing second only when the core wakes', () => {
    const story = new Story();
    const all = journal(0,1,2,3,4);
    expect(story.update(factory(), all)).toEqual(['night-shift']);
    expect(story.recovered.has('second')).toBe(false);
    expect(story.update(factory({awake: true}), all)).toEqual(['heartbeat', 'second']);
});

test.each([['Works', factory], ['Labs', labs]])('a teammate playing the archive reaches the %s once', (_, floor) => {
    const story = new Story();
    const away = player(42,47);
    story.update(floor({secure: true}), journal(), away);
    const played = floor({secure: true, archiveRead: true});
    expect(story.update(played, journal(), away)).toEqual(['archive']);
    expect(story.update(played, journal(), away)).toEqual([]);
    expect(entries.archive.text).toContain('The voice on the recording is yours.');
});

test('a sealed terminal stays silent and the player who activates PLAY receives only one copy', () => {
    const story = new Story();
    const play = player(42,137);
    expect(story.update(labs({secure: true}), undefined, play)).toEqual([]);
    expect(story.recovered.has('archive')).toBe(false);
    expect(story.update(labs({secure: true, archiveRead: true}), undefined, play)).toEqual(['archive']);
});

test('late arrivals can hear the last transmission at PLAY without a spoiler on entry', () => {
    const story = new Story();
    const played = labs({secure: true, archiveRead: true});
    const visit = y => story.update(played, undefined, player(42,y));
    expect(visit(47)).toEqual([]);
    expect(story.guideData.archivePending).toBe(true);
    expect(played.data.archivePending).toBeUndefined();
    expect(story.recovered.has('archive')).toBe(false);
    expect(visit(137)).toEqual(['archive']);
    expect(story.guideData).toBe(played.data);
    expect(visit(136)).toEqual([]);
    expect(visit(135)).toEqual([]);
    expect(visit(136)).toEqual(['archive']);
});

test('Dead Letters unlock one reply per flight and earlier mail can be read during a new flight', () => {
    const story = new Story(['night-shift']);
    const {mailboxes} = dispatchPacket();
    const read = (box, round, launchedAt) => {
        const dispatch = dispatchPacket({round, launchedAt, levels: [round+3,round+3,0], lights: Array(9).fill(true)});
        return story.update(factory({dispatch}), journal(), player(...mailboxes[box]));
    };
    expect(read(0, 1, null)).toEqual([]);
    expect(read(0, 1, 4000)).toEqual(['address']);
    expect(read(0, 1, 4000)).toEqual([]);
    expect(read(1, 2, null)).toEqual([]);
    expect(read(0, 2, null)).toEqual(['address']);
    expect(read(1, 2, 8000)).toEqual(['tomorrow']);
    expect(read(2, 3, 12000)).toEqual(['key']);
});

test('Bell answers a new whistle, while returning to a running train recovers the entry quietly', () => {
    const story = new Story(['night-shift']);
    const running = factory({rail: {running: true}});
    story.update(factory({rail: {running: false}}), journal());
    expect(story.update(running, journal())).toEqual(['whistle']);
    expect(entries.whistle.from).toBe('Bell');
    expect(story.update(running, journal())).toEqual([]);
    const returning = new Story(['night-shift']);
    expect(returning.update(running, journal())).toEqual([]);
    expect(returning.recovered.has('whistle')).toBe(true);
});
