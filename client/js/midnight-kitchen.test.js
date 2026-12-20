global.Types = {};
const vm = require('vm');
const fs = require('fs');
const {NpcMemory} = require('../../server/js/npcmemory');
const {createScene} = require('../../server/world-definitions/burrwood-kitchen');
const {applyMap} = require('../../server/js/localtilebuilder');

function station(still = false) {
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
    const game = {map, player: {}, mapId: 'burrwood', sessionId: 'S', showTileActionBubble: jest.fn(),
        app: {settings: {getReducedMotion: () => still}}, isNearTileAction: () => true};
    const tile = {...map.authoringActions['145.279'], gridX: 145, gridY: 279};
    map.findNearestActionTileAround = () => tile;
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
    expect(actions.inspectAt(145, 279)).toBe(true);
    await new Promise(setImmediate);
    const ui = actions.kitchen;
    expect(ui.dialog.open).toBe(true);
    expect(nodes['.ingredients'].children.every(button => button.disabled)).toBe(true);
    axios.post.mockResolvedValue({data: {...ticket, active: true}});
    await ui.action.onclick();
    expect(axios.post.mock.calls[0].slice(0, 2)).toEqual(['/session/S/midnight-kitchen', {action: 'accept', key: ticket.key}]);
    expect(ui.feedback.textContent).toContain('Hints');
    ui.action.onclick();
    expect(game.showTileActionBubble).toHaveBeenCalledWith(tile, tile.inspection);
    expect(ui.dialog.open).toBe(false);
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
