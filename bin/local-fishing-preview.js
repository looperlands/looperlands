const {startWorldPreview} = require('./local-world-preview');

const spots = {
    lava: {x: 43, y: 54, weaponLevel: 4, slot: 1},
    dock: {x: 60, y: 305, weaponLevel: 3, slot: 2},
    party: {x: 52, y: 473, weaponLevel: 3, slot: 3}
};

function installFishingPreview(app, base) {
    app.get('/fishing/:spot', async (req, res) => {
        if (!Object.hasOwn(spots, req.params.spot)) return res.sendStatus(404);
        const {slot, ...spawn} = spots[req.params.spot];
        res.set('Cache-Control', 'no-store');
        try {
            const catalog = await fetch(base + '/local/api/catalog');
            if (!catalog.ok) return res.status(503).send('Main is still loading. Refresh in a moment.');
            const {defaults, avatars, weapons} = await catalog.json();
            // The game allows one session per wallet. Keep the launcher defaults and
            // each spot's avatar and rod independent so all three can fish together.
            const avatar = avatars.filter(a => a.nftId !== defaults.nftId)[slot - 1];
            const [, ...rods] = weapons.filter(w => w.fishingRod && w.nftId);
            const rod = rods[slot - 1];
            if (!avatar || !rod) return res.status(503).send('Missing a local fishing avatar or rod.');
            const response = await fetch(base + '/local/api/session', {
                method: 'POST', headers: {'Content-Type': 'application/json'},
                body: JSON.stringify({...defaults, ...spawn, mapId: 'main', title: 'Angler ' + slot,
                    walletId: '0x' + String(slot).padStart(40, '0'), nftId: avatar.nftId, weaponId: rod.id})
            });
            const session = await response.json();
            if (!response.ok) return res.status(response.status).type('text').send(session.error);
            res.redirect(303, '/?sessionId=' + encodeURIComponent(session.sessionId));
        } catch (error) {
            res.status(503).type('text').send('Could not launch fishing. ' + error.message);
        }
    });
}

if (require.main === module) {
    const port = Number(process.env.FISHING_PREVIEW_PORT || 8170);
    const server = startWorldPreview({name: 'main-fishing-preview', port, page: '/fishing/lava', maps: ['main']});
    installFishingPreview(server.app, process.env.APP_URL);
    for (const spot of Object.keys(spots)) console.log(process.env.APP_URL + '/fishing/' + spot);
}

module.exports = {installFishingPreview};
