global.Types = {};
const vm = require('vm');
const fs = require('fs');
const {NpcMemory} = require('../../server/js/npcmemory');
const {createScene} = require('../../server/world-definitions/burrwood-kitchen');
const {applyMap} = require('../../server/js/localtilebuilder');
const client = require('../maps/world_client_burrwood.json');

function station(still = false, x = 149, y = 480) {
    const classes = new Set(), nodes = {};
    let animate, watch;
    const element = () => ({
        style: {}, children: [], setAttribute() {}, addEventListener() {}, remove() {}, focus() {},
        classList: {remove: key => classes.delete(key), contains: key => classes.has(key),
            toggle: (key, on) => on ? classes.add(key) : classes.delete(key)},
        append(...items) {this.children.push(...items);},
        replaceChildren() {this.children = [];},
        querySelector(key) {return nodes[key] ||= element();},
        querySelectorAll: () => nodes['.ingredients'].children,
        showModal() {this.open = true;}, close() {this.open = false;}
    });
    const map = applyMap({}, require('../../tools/tiles/burrwood.json'));
    const player = {getScene: () => client.scenes.find(s => x >= s.x && y >= s.y && x < s.x + s.w && y < s.y + s.h)};
    const game = {map, player, mapId: 'burrwood', sessionId: 'S', showTileActionBubble: jest.fn(),
        app: {settings: {getReducedMotion: () => still}},
        isNearTileAction: t => Math.max(Math.abs(t.gridX - x), Math.abs(t.gridY - y)) <= 1};
    map.isColliding = (i, j) => client.collisions.includes(j * client.width + i);
    map.findNearestActionTileAround = (gridX, gridY) => {
        const placed = map.authoringActions[gridX + '.' + gridY];
        return placed && {...placed, gridX, gridY};
    };
    const tile = map.findNearestActionTileAround(x, y);
    const axios = {get: jest.fn(), post: jest.fn()};
    function load(file, globals) {
        return vm.runInNewContext(fs.readFileSync(require.resolve(file), 'utf8'),
            {define: (_, factory) => factory(), ...globals});
    }
    const Kitchen = load('./midnight-kitchen', {
        axios, document: {body: element(), createElement: element},
        performance: {now: () => 0}, requestAnimationFrame: fn => {animate = fn;}, cancelAnimationFrame: () => {animate = null;},
        setInterval: fn => {watch = fn;}, clearInterval: () => {watch = null;}
    });
    const actions = load('./tileactions', {
        Class: {extend: config => config},
        require: (ids, callback) => {expect(ids).toEqual(['midnight-kitchen']); callback(Kitchen);}
    });
    actions.init(game);
    game.runTileAction = t => actions.executeStage(t, actions.getImmediateStage(t));
    const ticket = createScene({server: {npcMemory: new NpcMemory()}}).ticket({nftId: 'avatar'}, '2026-12-20');
    return {actions, game, tile, axios, ticket, nodes, frame: t => animate(t), watch: () => watch()};
}

test('clicking the actual authored station accepts a shift and E is rearmed after leaving to hunt', async () => {
    const {actions, game, tile, axios, ticket, nodes} = station();
    axios.get.mockResolvedValue({data: ticket});
    expect(actions.inspectAt(149, 478)).toBe(true);
    await new Promise(setImmediate);
    const ui = actions.kitchen;
    expect(ui.dialog.open).toBe(true);
    expect(nodes['header small'].textContent).toBe('The Dry Sock Inn');
    expect(nodes['.ingredients'].children.every(button => button.disabled)).toBe(true);
    axios.post.mockResolvedValue({data: {...ticket, active: true}});
    await ui.action.onclick();
    expect(axios.post.mock.calls[0].slice(0, 2)).toEqual(['/session/S/midnight-kitchen', {action: 'accept', key: ticket.key}]);
    expect(ui.feedback.textContent).toContain('Hints');
    ui.action.onclick();
    expect(game.showTileActionBubble).toHaveBeenCalledWith(tile, tile.inspection);
    expect(ui.dialog.open).toBe(false);
});

test.each([[126, 135], [127, 135], [128, 135], [66, 759], [67, 759], [68, 755], [69, 755]])(
    'the lakeside stall and clubhouse cookware open from the visible pot or E at %i,%i', async (x, y) => {
        const {actions, game, tile, axios, ticket, nodes} = station(false, x, y);
        axios.get.mockResolvedValue({data: ticket});
        for (const row of [y - 3, y - 2, y - 1]) {
            expect(actions.inspectAt(x, row)).toBe(true);
            await new Promise(setImmediate);
            expect(nodes['header small'].textContent).toBe(y === 135 ? 'Kingfisher Reach' : 'The Long Table');
            expect(actions.kitchen.tile).toEqual(tile);
            actions.kitchen.close();
        }
        game.runTileAction(tile);
        await new Promise(setImmediate);
        expect(actions.kitchen.dialog.open).toBe(true);
        actions.destroy();
    });

test('a mixed order shows the requested fish, rod help and all three portions before cooking', async () => {
    const {actions, axios, ticket, nodes} = station(false, 127, 135);
    const fish = {item: 'alderdace', source: 'catch', name: 'Alder dace', directions: 'Stump Square pier. Cast two tiles south.'};
    const mixed = {...ticket, active: true, effort: 'Long', ingredients: [fish, ...ticket.ingredients]};
    axios.get.mockResolvedValue({data: mixed});
    expect(actions.inspectAt(127, 133)).toBe(true);
    await new Promise(setImmediate);
    const ui = actions.kitchen;
    expect(ui.feedback.textContent).toContain('Willow Rod');
    expect(ui.action.textContent).toBe('Go fishing');
    expect(nodes['.effort'].textContent).toContain('Long route · 0 / 3');
    const [image, name] = nodes['.ingredients'].children[0].children;
    expect(image.src).toBe('img/1/alderdace.png');
    expect(name.children[0].textContent).toBe('Alder dace');
    expect(name.children[1].textContent).toContain('two tiles south');
    fish.collected = true;
    await ui.request();
    expect(ui.action.textContent).toBe('Go hunting');
    for (const item of mixed.ingredients) item.collected = true;
    await ui.request();
    const [a, b, c] = nodes['.ingredients'].children;
    a.onclick();
    b.onclick();
    expect(ui.action.disabled).toBe(true);
    c.onclick();
    expect(ui.action.disabled).toBe(false);
    axios.post.mockResolvedValue({data: {heat: {period: 4000, opens: 1200, closes: 2800}}});
    await ui.action.onclick();
    expect(axios.post.mock.lastCall[1].items).toEqual(['alderdace', 'pear', 'curl']);
    actions.destroy();
});

test('a remote counter, the old bench and neighbouring fixtures cannot open the kitchen', () => {
    const {actions, axios} = station();
    expect(actions.inspectAt(67, 757)).toBe(false);
    expect(actions.inspectAt(145, 279)).toBe(false);
    expect(actions.inspectAt(147, 478)).toBe(false);
    expect(actions.inspectAt(149, 476)).toBe(false);
    expect(axios.get).not.toHaveBeenCalled();
});

test.each([true, false])('both portions, cooking, a miss and a confirmed serving with reduced motion %s', async still => {
    const {actions, game, tile, axios, ticket, frame, nodes} = station(still);
    ticket.active = true;
    for (const item of ticket.ingredients) item.collected = true;
    axios.get.mockResolvedValue({data: ticket});
    game.runTileAction(tile);
    await new Promise(setImmediate);
    const ui = actions.kitchen;
    const [a, b] = nodes['.ingredients'].children;
    a.onclick();
    expect(ui.action.disabled).toBe(true);
    b.onclick();
    expect(ui.action.disabled).toBe(false);
    axios.post.mockResolvedValueOnce({data: {heat: {period: 4000, opens: 1200, closes: 2800}}})
        .mockResolvedValueOnce({data: {miss: true}})
        .mockResolvedValueOnce({data: {...ticket, servedGuest: ticket.guest, points: 5, served: 1}});
    await ui.action.onclick();
    expect(axios.post.mock.calls[0][1]).toEqual({key: ticket.key, action: 'cook', items: ['pear', 'curl']});
    expect(nodes['.gauge i'].hidden).toBe(still);
    frame(100);
    expect(ui.action.textContent).toBe('Wait…');
    await ui.action.onclick();
    expect(ui.feedback.textContent).toMatch(/missed/i);
    frame(1900);
    expect(ui.action.textContent).toBe('Serve now');
    await Promise.all([ui.action.onclick(), ui.action.onclick()]);
    expect(axios.post).toHaveBeenCalledTimes(3);
    expect(axios.post.mock.lastCall[1]).toEqual({key: ticket.key, action: 'serve'});
    expect(nodes['.points'].textContent).toBe('5 / 15 points');
    expect(ui.gauge.hidden).toBe(true);
    actions.destroy();
    expect(ui.dialog.open).toBe(false);
    expect(game.showTileActionBubble).not.toHaveBeenCalled();
});

test('a late response cannot reopen the stove after the session changes', async () => {
    const {actions, game, tile, axios, ticket, watch} = station();
    axios.get.mockResolvedValue({data: ticket});
    game.runTileAction(tile);
    game.sessionId = 'new';
    watch();
    await new Promise(setImmediate);
    expect(actions.kitchen.dialog.open).toBe(false);
    expect(actions.kitchen.order).toBeUndefined();
});
