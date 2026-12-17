const {levels, chord, minimumCuts, cutLimit, maxScore, partition, divide, radius, rim} = require('../../shared/js/rye-pie');

const solutions = [
    [[161,310],[338,128]],
    [[161,310],[338,128]],
    [[50,200],[232,21]],
    [[308,97],[133,282]],
    [[268,58],[98,246]],
    [[308,97],[133,282]],
    [[250,38],[82,232]],
    [[0,180],[90,270]],
    [[7,187],[97,277]],
    [[39,219],[129,309]],
    [[0,180],[90,270]],
    [[4,184],[94,274]],
    [[72,195],[63,255],[195,345]],
    [[241,4],[237,74],[7,158]],
    [[72,195],[63,255],[195,345]],
    [[37,166],[22,218],[169,322]],
    [[192,342],[11,160],[260,85]],
    [[259,52],[81,231],[333,155]],
    [[122,272],[302,92],[197,17]],
    [[302,90],[121,274],[13,193]]
];

test('every level can fill every order with the minimum number of full cuts', () => {
    expect(levels).toHaveLength(20);
    levels.forEach((level, index) => {
        const cuts = solutions[index];
        const guests = index < 7 ? 3 : index < 12 ? 4 : index < 16 ? 5 : 6;
        expect(minimumCuts(level)).toBe(guests <= 4 ? 2 : 3);
        expect(cutLimit(level)).toBe(minimumCuts(level) + Number(guests > 3));
        expect(divide(level, cuts.slice(1))).toBeNull();
        const result = divide(level, cuts);
        expect(result.slices).toHaveLength(guests);
        expect(result.bonus).toBe(300);
        expect(result.efficiency).toBe(100);
        expect(result.score).toBeLessThanOrEqual(maxScore);
        expect(result.slices.reduce((sum, s) => sum + s.size, 0)).toBeCloseTo(1, 10);
        const fruit = result.slices.flatMap(s => s.fruit);
        expect(fruit).toHaveLength(level.berries.length);
        expect(new Set(fruit)).toEqual(new Set(level.berries));
        expect(divide(level, cuts.map(([a,b]) => [b,a]).reverse())).toEqual(result);
        if (index < 3) expect(level.orders.flatMap(order => Object.keys(order))).toHaveLength(1);
        if (index > 0) expect(level.berries.length).toBeGreaterThanOrEqual(levels[index-1].berries.length);
    });
});

test('even a short off-centre stroke makes one complete cut', () => {
    const y = -radius / 2;
    const line = chord({x: -8, y}, {x: 16, y});
    expect(line.map(i => rim[i].y)).toEqual([expect.closeTo(y), expect.closeTo(y)]);
    expect(chord({x: 4,y: 0}, {x: 4,y: 1})).toBeNull();
    expect(chord({x: 1,y: 100}, {x: 15,y: 100})).toBeNull();
    for (const [a,b] of solutions.flat()) expect(chord(rim[a], rim[b]).sort()).toEqual([a,b].sort());
});

test('crossings, a shared endpoint and three concurrent cuts produce different piece counts', () => {
    const level = levels.at(-1);
    const count = cuts => partition(level, cuts).length;
    expect(count([[0,180],[0,90]])).toBe(3);
    expect(count([[0,180],[90,270]])).toBe(4);
    expect(count([[0,180],[90,270],[285,342]])).toBe(5);
    expect(count([[0,180],[90,270],[300,30]])).toBe(6);
    const diameters = [[0,180],[60,240],[120,300]];
    expect(divide(level, diameters).fair).toBe(1000);
    const seven = [[0,180],[60,240],[120,299]];
    expect(count(seven)).toBe(7);
    expect(divide(level, seven)).toBeNull();
});

test('area includes curved crust and unbalanced pieces can still be served', () => {
    const quarter = divide(levels[7], [[0,180],[90,270]]);
    expect(quarter).toMatchObject({fair:1000, bonus:300, efficiency:100, score:1400});
    const sliver = divide(levels[0], [[0,90],[180,270]]);
    const expected = (Math.PI / 2 - 1) / (2 * Math.PI);
    expect(Math.min(...sliver.slices.map(s => s.size))).toBeCloseTo(expected, 10);
    expect(sliver).toMatchObject({fair:273, bonus:300, efficiency:100, score:673});
    expect(divide(levels[0], [[15,165],[195,345]])).toMatchObject({fair:989, bonus:0});
});

test('Rye reserves the only two-berry piece for the guest who needs both', () => {
    const berries = [{kind:'blue',x:0,y:-55}, {kind:'red',x:8,y:-55},
        {kind:'blue',x:0,y:0}, {kind:'red',x:0,y:55}];
    const orders = [{blue:1}, {blue:1, red:1}, {red:1}];
    const result = divide({orders, berries}, [[60,300],[120,240]]);
    expect(result.slices.map(s => s.counts.total)).toEqual([1,2,1]);
    expect(result).toMatchObject({bonus:300, completeOrders:3});
});

test('a berry on an intersection goes to one piece and tied bonuses favour complete orders', () => {
    const orders = [{blue:1, red:1}, {blue:1}, {}, {}];
    const berry = {kind:'blue',x:0,y:0};
    const result = divide({orders, berries:[berry]}, [[0,180],[90,270]]);
    expect(result).toMatchObject({bonus:100, completeOrders:1});
    expect(result.slices[1].fruit).toEqual([berry]);
    expect(result.slices.flatMap(s => s.fruit)).toHaveLength(1);
});

test('rejects radial, malformed, duplicate, over-budget and wrong-piece submissions', () => {
    for (const cuts of [null, {}, [0,120,240], [[1,2,3],[4,5]], [[0,360],[15,45]], [[2,2],[5,30]],
        [[0,60],[60,0]], [[0,90],[100,180],[200,270]], [[0,180],[90,270]], [[1,2.4],[2,50]], [[0,'90'],[135,340]]]) {
        expect(divide(levels[0], cuts)).toBeNull();
    }
});

test('with identical slice fairness and wishes, one fewer cut adds 100 points', () => {
    const level = levels[7];
    const efficient = divide(level, [[0,179],[103,283]]);
    const spare = divide(level, [[59,301],[108,252],[274,86]]);
    expect(efficient).toMatchObject({fair:900, bonus:300, efficiency:100, score:1300});
    expect(spare).toMatchObject({fair:900, bonus:300, efficiency:0, score:1200});
});

test('with identical cut and wish points, more even portions score higher', () => {
    const level = levels[0];
    const uneven = divide(level, [[0,90],[180,270]]);
    const even = divide(level, solutions[0]);
    expect(even.efficiency).toBe(uneven.efficiency);
    expect(even.bonus).toBe(uneven.bonus);
    expect(even.fair).toBeGreaterThan(uneven.fair);
    expect(even.score).toBeGreaterThan(uneven.score);
});

test('with identical cut and fairness points, satisfying more wishes scores higher', () => {
    const level = levels[0];
    const missed = divide(level, [[279,277],[92,266]]);
    const fulfilled = divide(level, [[14,196],[349,340]]);
    expect(fulfilled).toMatchObject({fair:500, bonus:300, efficiency:100, score:900});
    expect(missed).toMatchObject({fair:500, bonus:0, efficiency:100, score:600});
});
