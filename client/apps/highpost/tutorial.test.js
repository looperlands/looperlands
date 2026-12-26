const tableTutorial = require('./tutorial');

const state = (changes = {}) => ({seat: 1, active: {
    seats: [{}, {}], strategic: true, roundCount: 0, ...changes
}});
beforeEach(() => {
    const saved = new Map();
    global.window = {localStorage: {getItem: key => saved.get(key), setItem: (key, value) => saved.set(key, value)}};
});
afterEach(() => { delete global.window; });

test('the first hand teaches by playing, through ties and from either side of the table', () => {
    const guide = tableTutorial();
    guide.start(state());
    expect(guide.tip(state())[0]).toContain('Pick one');
    expect(guide.tip(state({seats: [{}, {ready: true}]}))[1]).toContain('Both cards flip');
    expect(guide.tip(state({roundCount: 1, potSize: 2}))[0]).toContain('Tied');
    const reveal = state({roundCount: 2, last: {winner: 1, shown: [{face: 13}, {face: 52}]}});
    expect(guide.tip(reveal)[0]).toBe('Joker beats Ace. You take the pile!');
    expect(guide.tip({...reveal, seat: 0})[0]).toContain('They take');
    expect(guide.tip(state({result: {winner: 1}}))).toBeNull();
    expect(guide.tip(state({roundCount: 2, seats: [{ready: true}, {}]}))).toBeNull();
    expect(guide.tip(state({roundCount: 3, potSize: 2}))).toBeNull();
    const next = tableTutorial();
    next.start(state());
    expect(next.tip(state())).toBeNull();
});

test('dismissal persists separately for Classic and two-card, with manual replay', () => {
    const a = tableTutorial();
    a.start(state());
    a.dismiss();
    const b = tableTutorial();
    b.start(state());
    expect(b.tip(state())).toBeNull();
    const classic = state({strategic: false});
    b.start(classic);
    expect(b.tip(classic)[0]).toContain('Flip');
    b.start(state(), true);
    expect(b.tip(state())).not.toBeNull();
});

test('spectators and mid-game reconnects skip onboarding, including when storage is blocked', () => {
    Object.defineProperty(window, 'localStorage', {get() { throw new Error('blocked'); }});
    const guide = tableTutorial();
    guide.start({...state(), seat: -1});
    expect(guide.tip(state())).toBeNull();
    guide.start(state({roundCount: 3}));
    expect(guide.tip(state())).toBeNull();
    guide.start(state());
    expect(guide.tip(state())).not.toBeNull();
    guide.dismiss();
    guide.start(state());
    expect(guide.tip(state())).toBeNull();
});
