const {once} = require('node:events');
const express = require('express');
const {installFishingPreview} = require('./local-fishing-preview');

test('reopening a fishing link starts a fresh session without invalidating the other spots', async () => {
    const app = express();
    const server = app.listen(0, '127.0.0.1');
    await once(server, 'listening');
    const base = 'http://127.0.0.1:' + server.address().port;
    installFishingPreview(app, base);
    const sessions = new Map();
    const gear = [0, 1, 2, 3].map(id => ({id: 'rod' + id, nftId: 'rod' + id, fishingRod: true}));
    app.get('/local/api/catalog', (_, res) => res.json({
        defaults: {nftId: 'default'}, avatars: ['default', 'a', 'b', 'c'].map(nftId => ({nftId})), weapons: gear
    }));
    let next = 0;
    app.post('/local/api/session', express.json(), (req, res) => {
        const sessionId = String(++next);
        sessions.set(req.body.walletId, {...req.body, sessionId});
        res.json({sessionId});
    });
    try {
        for (const spot of ['lava', 'dock', 'party', 'lava']) {
            const response = await fetch(base + '/fishing/' + spot, {redirect: 'manual'});
            expect(response.status).toBe(303);
            expect(response.headers.get('cache-control')).toBe('no-store');
            expect(response.headers.get('location')).toBe('/?sessionId=' + next);
        }
        const players = [...sessions.values()];
        expect(players.map(p => [p.x, p.y, p.weaponLevel, p.sessionId])).toEqual([
            [43, 54, 4, '4'], [60, 305, 3, '2'], [52, 473, 3, '3']
        ]);
        expect(new Set(players.map(p => p.nftId)).size).toBe(3);
        expect(new Set(players.map(p => p.weaponId)).size).toBe(3);
        expect((await fetch(base + '/fishing/unknown')).status).toBe(404);
        expect(next).toBe(4);
    } finally {
        server.close();
    }
});
