const {readFileSync} = require('node:fs');
const {join} = require('node:path');
const vm = require('node:vm');
const pie = require('../../shared/js/rye-pie');

const source = readFileSync(join(__dirname, 'rye-bakery.js'), 'utf8');
const ranked = 'burrwood.rye.ranked-cuts.best';
const legacy = 'burrwood.rye.whole-cuts.best';

function openBakery(data, api = {post: jest.fn()}) {
    const element = {querySelector: () => ({}), querySelectorAll: () => [],
        setAttribute: () => {}, addEventListener: () => {}};
    const localStorage = {getItem: key => data[key] ?? null,
        setItem: (key, value) => { data[key] = value; }};
    let Bakery;
    vm.runInNewContext(source, {
        define: (_, factory) => { Bakery = factory(pie, {board: () => ({}), trim: []}); },
        document: {createElement: () => element},
        localStorage, axios: api, performance: {now: () => 0}, requestAnimationFrame: () => 0
    });
    return new Bakery({mapId: 'burrwood', sessionId: 'test'});
}

test('loads legacy records on the ranked scale without writing either key', () => {
    const data = {[legacy]: '{"0-3":1104,"1-3":1300,"2-3":0,"3-3":1301,"4-3":"900","5-3":-1}'};
    expect(openBakery(data).best.slice(0, 7)).toEqual([1204,1400,0,0,0,0,0]);
    expect(Object.keys(data)).toEqual([legacy]);
});

test('keeps the larger score on each pie and tolerates either malformed store', () => {
    const old = '{"0-3":1104,"1-3":900}';
    const current = '{"0-3":1200,"1-3":1240,"2-3":1401,"3-3":1.5}';
    expect(openBakery({[legacy]: old, [ranked]: current}).best.slice(0, 4)).toEqual([1204,1240,0,0]);
    expect(openBakery({[legacy]: '{', [ranked]: current}).best[1]).toBe(1240);
    expect(openBakery({[legacy]: old, [ranked]: '{'}).best[0]).toBe(1204);
});

test('a normal serving saves the new map without adding the legacy bonus again or posting legacy scores', () => {
    const old = '{"0-3":1104,"1-3":1200}';
    const data = {[legacy]: old};
    const api = {post: jest.fn().mockResolvedValue({status: 204})};
    const bakery = openBakery(data, api);
    bakery.cuts = [[0, 90], [180, 270]];
    bakery.result = pie.divide(pie.levels[0], bakery.cuts);
    expect(bakery.result.score).toBeLessThan(1204);
    bakery.finish();
    expect(data[legacy]).toBe(old);
    expect(JSON.parse(data[ranked])).toMatchObject({'0-3': 1204, '1-3': 1300});
    expect(openBakery(data).best.slice(0, 2)).toEqual([1204,1300]);
    expect(api.post).toHaveBeenCalledTimes(1);
    expect(api.post.mock.calls[0][1]).toEqual({level: 1, cuts: bakery.cuts});
});
