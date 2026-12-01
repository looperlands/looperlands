#!/usr/bin/env node
const {startWorldPreview} = require('./local-world-preview');
const port = Number(process.env.UFO_CHASE_PORT || 8088);
const page = '/ufo-chase';
const server = startWorldPreview({name: 'ufo-chase', port, page, maps: ['duckville','m88n2']});

server.app.get([page, '/penguin-glide'], async (req, res) => {
    try {
        const base = process.env.APP_URL;
        const catalog = await fetch(base + '/local/api/catalog');
        if (!catalog.ok) return res.status(503).send('Duckville is still loading. Refresh to enter Nexus Arcade.');
        const {defaults} = await catalog.json();
        const response = await fetch(base + '/local/api/session', {
            method: 'POST', headers: {'Content-Type': 'application/json'},
            body: JSON.stringify({...defaults, mapId: 'duckville', x: req.path === '/penguin-glide' ? 95 : 97, y: 139, title: 'Arcade explorer'})
        });
        const session = await response.json();
        if (!response.ok) return res.status(response.status).type('text').send(session.error);
        res.set('Cache-Control', 'no-store').redirect(303, session.url);
    } catch (error) {
        res.status(503).type('text').send(error.message);
    }
});
console.log('Nexus Arcade: ' + process.env.APP_URL + page);
