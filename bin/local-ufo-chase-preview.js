#!/usr/bin/env node
const {startWorldPreview} = require('./local-world-preview');
const port = Number(process.env.UFO_CHASE_PORT || 8088);
const page = '/ufo-chase';
const server = startWorldPreview({name: 'ufo-chase', port, page, maps: ['duckville','m88n2']});

// Give successive pool playtesters different avatars and approach tiles so both
// can reach the table while the first Looper stands at the rail.
let poolVisits = 0;
let dartsVisits = 0;
// The pinball cabinets have a walkable approach immediately to their left.
const pinballApproaches = {'/pinball/dragonforge': 114, '/pinball/lunaria-orbit': 116, '/pinball/nexus-undertow': 118};
server.app.get([page, '/penguin-glide', '/pocket-pool', '/darts', ...Object.keys(pinballApproaches)], async (req, res) => {
    try {
        const base = process.env.APP_URL;
        const catalog = await fetch(base + '/local/api/catalog');
        if (!catalog.ok) return res.status(503).send('Duckville is still loading. Refresh to enter Nexus Arcade.');
        const {defaults, avatars} = await catalog.json();
        let player = {...defaults, mapId: 'duckville', x: req.path === '/penguin-glide' ? 95 : 97, y: 139, title: 'Arcade explorer'};
        if (pinballApproaches[req.path]) player = {...player, x: pinballApproaches[req.path], y: 138};
        if (req.path === '/darts') {
            const visit = dartsVisits++;
            player = {...player, walletId: '0x' + require('crypto').randomBytes(20).toString('hex'),
                nftId: avatars[visit % avatars.length].nftId, x: 137 + visit % 2, y: 138 - Math.floor(visit / 2) % 3,
                title: 'Darts player ' + (visit + 1)};
        }
        if (req.path === '/pocket-pool') {
            const visit = poolVisits++;
            const walletId = '0x' + require('crypto').randomBytes(20).toString('hex');
            player = {...player, walletId, nftId: avatars[visit % avatars.length].nftId,
                x: [112, 111, 113][visit % 3], y: 142, title: 'Pool player ' + (visit + 1)};
        }
        const response = await fetch(base + '/local/api/session', {
            method: 'POST', headers: {'Content-Type': 'application/json'},
            body: JSON.stringify(player)
        });
        const session = await response.json();
        if (!response.ok) return res.status(response.status).type('text').send(session.error);
        res.set('Cache-Control', 'no-store').redirect(303, session.url);
    } catch (error) {
        res.status(503).type('text').send(error.message);
    }
});
console.log('Nexus Arcade: ' + process.env.APP_URL + page);
