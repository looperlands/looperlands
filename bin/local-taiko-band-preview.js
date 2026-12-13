#!/usr/bin/env node
const {randomBytes} = require('crypto');
const {startWorldPreview} = require('./local-world-preview');
const {mapId, instruments, center} = require('../shared/js/taiko-stage');

const port = Number(process.env.BAND_PORT || 8098);
const server = startWorldPreview({name: 'taiko-band', port, page: '/band', maps: [mapId]});
let visits = 0;
server.app.get(['/band', '/band/listen'], async (req, res) => {
    try {
        const base = process.env.APP_URL;
        const {defaults, avatars} = await (await fetch(base + '/local/api/catalog')).json();
        const listener = req.path.endsWith('/listen');
        const id = visits++;
        const player = {...defaults, mapId, walletId: '0x' + randomBytes(20).toString('hex'),
            nftId: avatars[id % avatars.length].nftId,
            x: listener ? Math.round(center.x) : instruments[id % instruments.length].x, y: listener ? 311 : 309,
            title: (listener ? 'Listener ' : 'Musician ') + (id + 1)};
        const response = await fetch(base + '/local/api/session', {
            method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(player)
        });
        const session = await response.json();
        if (!response.ok) return res.status(response.status).type('text').send(session.error);
        // Keep the local lighting inspector from obscuring the stage marquee.
        const url = new URL(session.url, base);
        url.searchParams.delete('previewClock');
        url.searchParams.delete('shadowProxies');
        res.set('Cache-Control', 'no-store').redirect(303, url.pathname + url.search);
    } catch (error) {
        res.status(503).type('text').send(error.message);
    }
});
console.log('Taiko Live ' + process.env.APP_URL + '/band');
