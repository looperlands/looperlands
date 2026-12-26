const {findNpcPath, distance} = require('./npcpathfinder');

const room = {x: 1, y: 1, width: 20, height: 20};

test('a budget counts explored tiles, not the area of a long unobstructed walk', () => {
    const world = {entities: {}, map: {isOutOfBounds: () => false, isColliding: () => false}};
    const area = {...room, width: 400, height: 400};
    const from = {x: 5, y: 200}, to = {x: 395, y: 200};
    expect(findNpcPath(world, area, from, to, 390)).toEqual([]);
    const path = findNpcPath(world, area, from, to, 391);
    expect(path).toHaveLength(390);
    expect(path.at(-1)).toEqual(to);
});

test('taking the longer-looking way around a wall still finds a shortest legal route', () => {
    const world = {entities: {}, map: {isOutOfBounds: () => false,
        isColliding: (x, y) => x === 9 && y < 16 || x === 12 && y > 6, doors: [{x: 9, y: 16}]}};
    const from = {x: 2, y: 2}, to = {x: 18, y: 16};
    const path = () => findNpcPath(world, room, from, to, 400);
    // Must climb to row 17, return to 6, then reach 16, plus 16 horizontal moves.
    const route = path();
    expect(route).toHaveLength(15 + 11 + 10 + 16);
    expect(route.at(-1)).toEqual(to);
    expect(route.every((tile, i) => distance(tile, route[i - 1] || from) === 1)).toBe(true);
    expect(route).not.toContainEqual(world.map.doors[0]);
    world.entities.guard = {type: 'mob', x: 9, y: 17};
    expect(path()).toHaveLength(route.length + 2);
    world.entities.guard = {type: 'player', ...to};
    expect(path()).toEqual([]);
    delete world.entities.guard;
    expect(path()).toEqual(route);
});

test('a portal can be the endpoint but a second door cannot become a shortcut', () => {
    const door = {x: 4, y: 2};
    const world = {entities: {}, map: {isOutOfBounds: () => false, isColliding: () => false,
        doors: [door, {x: 3, y: 2}]}};
    const start = {x: 2, y: 2};
    expect(findNpcPath(world, room, start, door, 100)).toEqual([]);
    expect(findNpcPath(world, room, start, {...door, portal: door}, 100)).toHaveLength(4);
    expect(findNpcPath(world, room, start, {x: 0, y: 2}, 100)).toEqual([]);
});
