const client = require('../../client/maps/world_client_main.json');
const server = require('../../server/maps/world_server_main.json');

test('players can cross behind the town event board and interact at its solid base', () => {
    const board = {x: 52, y: 214, w: 4, h: 4};
    const clientWalls = new Set([...client.collisions, ...client.blocking]);
    const serverWalls = new Set(server.collisions);

    for (const map of [client, server]) {
        expect(map.eventBoards).toContainEqual(expect.objectContaining(board));
    }

    const baseY = board.y + board.h - 1;
    for (let y = board.y; y < baseY; y++) {
        for (let x = board.x - 1; x <= board.x + board.w; x++) {
            const cell = y * client.width + x;
            expect(clientWalls.has(cell)).toBe(false);
            expect(serverWalls.has(y * server.width + x)).toBe(false);
            if (x >= board.x && x < board.x + board.w) {
                expect(client.high).toContain(client.data[cell].at(-1));
            }
        }
    }

    for (let x = board.x; x < board.x + board.w; x++) {
        const cell = baseY * client.width + x;
        expect(clientWalls.has(cell)).toBe(true);
        expect(serverWalls.has(baseY * server.width + x)).toBe(true);
        expect(client.actionTiles[client.data[cell].at(-1)]?.action).toBe('event_board');
    }
});
