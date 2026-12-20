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

test('the station previews quantities, accepts a shift and rearms E after leaving to gather drops', async () => {
    const {actions, game, tile, axios, ticket, nodes} = station();
    axios.get.mockResolvedValue({data: ticket});
    expect(actions.inspectAt(149, 478)).toBe(true);
    await new Promise(setImmediate);
    const ui = actions.kitchen;
    expect(ui.dialog.open).toBe(true);
    expect(nodes['header small'].textContent).toBe('The Dry Sock Inn');
    const [, soup, soupItems, hotpot, hotpotItems] = nodes['.upcoming'].children;
    expect(soup.textContent).toBe('Glowcap fish soup');
    expect(soupItems.children.map(stack => stack.children[1].textContent)).toEqual(['×2', '×10', '×5']);
    expect(hotpot.textContent).toBe('Last Kiln hotpot');
    expect(hotpotItems.children.map(stack => stack.children[0].title)).toEqual([
        'Alder dace', 'Acorn chub', expect.stringMatching(/Burr Pear|Fiddle Curl/), 'Cindertail Chili', 'Claw Dumpling'
    ]);
    expect(hotpotItems.children.map(stack => stack.children[1].textContent)).toEqual(['×2', '×2', '×7', '×5', '×4']);
    expect(nodes['.effort'].textContent).toContain('0 / 13 collected');
    expect(ui.feedback.textContent).toContain('Pick up fresh drops');
    expect(nodes['.ingredients'].children.every(button => button.disabled)).toBe(true);
    axios.post.mockResolvedValue({data: {...ticket, active: true}});
    await ui.action.onclick();
    expect(axios.post.mock.calls[0].slice(0, 2)).toEqual(['/session/S/midnight-kitchen', {action: 'accept', key: ticket.key}]);
    expect(ui.feedback.textContent).toContain('Hints');
    expect(ui.action.textContent).toBe('Gather drops');
    ui.action.onclick();
    expect(game.showTileActionBubble).toHaveBeenCalledWith(tile, tile.inspection);
    expect(ui.dialog.open).toBe(false);
});

test.each([[145, 279], [149, 480], [66, 759], [67, 759], [68, 755], [69, 755]])(
    'the inn, dungeon and clubhouse cookware open from the visible pot or E at %i,%i', async (x, y) => {
        const {actions, game, tile, axios, ticket, nodes} = station(false, x, y);
        axios.get.mockResolvedValue({data: ticket});
        for (const row of [y - 3, y - 2, y - 1]) {
            expect(actions.inspectAt(x, row)).toBe(true);
            await new Promise(setImmediate);
            expect(nodes['header small'].textContent).toBe(y === 279 ? 'Spore Warrens' : y === 480 ? 'The Dry Sock Inn' : 'The Long Table');
            expect(actions.kitchen.tile).toEqual(tile);
            actions.kitchen.close();
        }
        game.runTileAction(tile);
        await new Promise(setImmediate);
        expect(actions.kitchen.dialog.open).toBe(true);
        actions.destroy();
    });

test('a partial stack keeps its pickup directions and the last drop unlocks one tap per ingredient', async () => {
    const {actions, game, tile, axios, ticket, nodes} = station();
    ticket.active = true;
    const [pear, curl] = ticket.ingredients;
    pear.collected = 3;
    curl.collected = 3;
    axios.get.mockResolvedValue({data: ticket});
    game.runTileAction(tile);
    await new Promise(setImmediate);
    const ui = actions.kitchen;
    const [pearSlot, curlSlot] = nodes['.ingredients'].children;
    expect(pearSlot.children[1].children[2].textContent).toBe('Collected');
    expect(curlSlot.children[1].children.map(node => node.textContent)).toEqual([
        'Fiddle Curl', '3 / 10', curl.enemy + ' · ' + curl.directions
    ]);
    expect(nodes['.effort'].textContent).toContain('6 / 13 collected');
    expect(ui.feedback.textContent).toContain('Pick up the drops');
    expect(ui.action.textContent).toBe('Gather drops');
    curl.collected = 9;
    await ui.request();
    expect(nodes['.ingredients'].children.every(button => button.disabled)).toBe(true);
    expect(ui.action.textContent).toBe('Gather drops');
    curl.collected = 10;
    await ui.request();
    const [a, b] = nodes['.ingredients'].children;
    expect(b.children[1].children[1].textContent).toBe('10 / 10');
    expect(ui.action.textContent).toBe('Cook');
    a.onclick();
    b.onclick();
    expect(ui.action.disabled).toBe(false);
    b.onclick();
    expect(ui.action.disabled).toBe(true);
    b.onclick();
    axios.post.mockResolvedValue({data: {heat: {period: 4000, opens: 1200, closes: 2800}}});
    await ui.action.onclick();
    expect(axios.post.mock.lastCall[1].items).toEqual(['pear', 'curl']);
    actions.destroy();
});

test('the hotpot keeps the rod hint until every fish is caught and needs all five stacks', async () => {
    const {actions, axios, ticket, nodes} = station(false, 145, 279);
    const ingredients = ticket.upcoming[1].ingredients.map(item => ({...item, collected: 0}));
    const [fish, chub] = ingredients;
    fish.directions = 'Stump Square pier. Cast two tiles south.';
    chub.directions = 'West bank.';
    const mixed = {...ticket, active: true, effort: 'Long', upcoming: [], ingredients};
    axios.get.mockResolvedValue({data: mixed});
    expect(actions.inspectAt(145, 277)).toBe(true);
    await new Promise(setImmediate);
    const ui = actions.kitchen;
    expect(ui.feedback.textContent).toContain('Willow Rod');
    expect(ui.action.textContent).toBe('Go fishing');
    expect(nodes['.effort'].textContent).toContain('Long route · 0 / 20');
    const [image, name] = nodes['.ingredients'].children[0].children;
    expect(image.src).toBe('img/1/alderdace.png');
    expect(name.children[0].textContent).toBe('Alder dace');
    expect(name.children[1].textContent).toBe('0 / 2');
    expect(name.children[2].textContent).toContain('two tiles south');
    fish.collected = 1;
    chub.collected = 2;
    await ui.request();
    expect(ui.action.textContent).toBe('Go fishing');
    fish.collected = 2;
    await ui.request();
    expect(ui.action.textContent).toBe('Gather drops');
    expect(nodes['.upcoming'].hidden).toBe(true);
    for (const item of mixed.ingredients) item.collected = item.required;
    await ui.request();
    const slots = nodes['.ingredients'].children;
    for (const slot of slots.slice(0, -1)) slot.onclick();
    expect(ui.action.disabled).toBe(true);
    slots.at(-1).onclick();
    expect(ui.action.disabled).toBe(false);
    axios.post.mockResolvedValue({data: {heat: {period: 4000, opens: 1200, closes: 2800}}});
    await ui.action.onclick();
    expect(axios.post.mock.lastCall[1].items).toEqual(['alderdace', 'acornchub', 'pear', 'chili', 'dumpling']);
    actions.destroy();
});

test('a remote counter, the former lakeside stall and neighbouring fixtures cannot open the kitchen', () => {
    const {actions, axios} = station();
    expect(actions.inspectAt(67, 757)).toBe(false);
    expect(actions.inspectAt(127, 135)).toBe(false);
    expect(actions.inspectAt(147, 478)).toBe(false);
    expect(actions.inspectAt(149, 476)).toBe(false);
    expect(axios.get).not.toHaveBeenCalled();
});

test.each([true, false])('both stacks, cooking, a miss and a confirmed serving with reduced motion %s', async still => {
    const {actions, game, tile, axios, ticket, frame, nodes} = station(still);
    ticket.active = true;
    for (const item of ticket.ingredients) item.collected = item.required;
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
    expect(nodes['.simmer'].classList.contains('still')).toBe(still);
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

test('the inn and dungeon pots simmer in a loop and respect reduced motion', async () => {
    const sheet = fs.readFileSync(require.resolve('../img/1/burrwood-midnight-kitchen.png'));
    const image = {width: sheet.readUInt32BE(16), height: sheet.readUInt32BE(20)};
    expect(image.width / image.height).toBe(10);
    let worker;
    vm.runInNewContext(fs.readFileSync(require.resolve('./burrwood-kitchen-worker'), 'utf8'), {
        self: {RendererExtensions: {register: (_, extension) => {worker = extension;}}},
        fetch: async () => ({blob: () => sheet}), createImageBitmap: async () => image
    });
    await new Promise(setImmediate);
    const ctx = {drawImage: jest.fn(), canvas: {width: 240, height: 240}};
    const view = {mapId: 'burrwood', cameraX: 0, cameraY: 0, scale: 1};
    const draw = (sceneId, parallaxTime, reducedMotion = false) =>
        worker.draw(ctx, {x: 4, y: 5}, {...view, sceneId, parallaxTime, reducedMotion});
    draw(5, 0);
    expect(ctx.drawImage).not.toHaveBeenCalled();
    draw(10, 0);
    draw(10, 100);
    draw(10, 900);
    draw(18, 1000);
    draw(18, 300, true);
    expect(ctx.drawImage.mock.calls.map(call => call[1])).toEqual([0, 48, 432, 0, 0]);
});
