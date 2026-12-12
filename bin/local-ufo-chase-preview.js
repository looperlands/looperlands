#!/usr/bin/env node
const {startWorldPreview} = require('./local-world-preview');
const port = Number(process.env.UFO_CHASE_PORT || 8088);
const page = '/ufo-chase';
const server = startWorldPreview({name: 'ufo-chase', port, page, maps: ['duckville','m88n2']});

// Give multiplayer playtesters independent world sessions and approach tiles.
let visits = 0;
// The pinball cabinets have a walkable approach immediately to their left.
const pinballApproaches = {'/pinball/dragonforge': 114, '/pinball/lunaria-orbit': 116, '/pinball/nexus-undertow': 118};
const midway = {
    '/skeeball': [142, 138], '/crossing': [144, 138], '/duck-snap': [146, 138],
    '/midway/watch': [143, 139], '/duck-snap/dock': [27, 192]
};
server.app.get([page, ...Object.keys(midway), '/penguin-glide', '/pocket-pool', '/darts', '/bowling', '/bowling/listen', '/piano', '/piano/listen', ...Object.keys(pinballApproaches)], async (req, res) => {
    try {
        const base = process.env.APP_URL;
        const catalog = await fetch(base + '/local/api/catalog');
        if (!catalog.ok) return res.status(503).send('Duckville is still loading. Refresh to enter Nexus Arcade.');
        const {defaults, avatars} = await catalog.json();
        let player = {...defaults, mapId: 'duckville', x: req.path === '/penguin-glide' ? 95 : 97, y: 139, title: 'Arcade explorer'};
        if (pinballApproaches[req.path]) player = {...player, x: pinballApproaches[req.path], y: 138};
        if (midway[req.path] || ['/pocket-pool', '/darts', '/bowling', '/bowling/listen', '/piano', '/piano/listen'].includes(req.path)) {
            const visit = visits++;
            const walletId = '0x' + require('crypto').randomBytes(20).toString('hex');
            player = {...player, walletId, nftId: avatars[visit % avatars.length].nftId,
                x: [112, 111, 113][visit % 3], y: 142, title: 'Pool player ' + (visit + 1)};
            if (midway[req.path]) {
                const [x, y] = midway[req.path];
                Object.assign(player, {x, y, title: 'Arcade explorer ' + (visit + 1)});
            }
            if (req.path === '/bowling') Object.assign(player, {x:128 + visit % 2, y:144, title:'Bowler ' + (visit + 1)});
            if (req.path === '/bowling/listen') Object.assign(player, {x:132, y:144, title:'Lane spectator'});
            if (req.path === '/darts') Object.assign(player, {
                x: 137 + visit % 2, y: 138 - Math.floor(visit / 2) % 3, title: 'Darts player ' + (visit + 1)
            });
            if (req.path === '/piano') Object.assign(player, {x: 145, y: 148, title: 'Pianist ' + (visit + 1)});
            if (req.path === '/piano/listen') Object.assign(player, {x: 140, y: 138, title: 'Listener ' + (visit + 1)});
        }
        const response = await fetch(base + '/local/api/session', {
            method: 'POST', headers: {'Content-Type': 'application/json'},
            body: JSON.stringify(player)
        });
        const session = await response.json();
        if (!response.ok) return res.status(response.status).type('text').send(session.error);
        if (midway[req.path]) {
            // Leave the playfield clear of the local lighting inspector.
            const url = new URL(session.url, base);
            url.searchParams.delete('previewClock');
            url.searchParams.delete('shadowProxies');
            return res.set('Cache-Control', 'no-store').redirect(303, url.pathname + url.search);
        }
        res.set('Cache-Control', 'no-store').redirect(303, session.url);
    } catch (error) {
        res.status(503).type('text').send(error.message);
    }
});
console.log('Nexus Arcade: ' + process.env.APP_URL + page);
