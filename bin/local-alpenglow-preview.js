const {startWorldPreview} = require('./local-world-preview');

const mapId = 'alpenglow';
const page = '/' + mapId;
const port = Number(process.env.ALPENGLOW_PREVIEW_PORT || 18422);
// Show the golden meadow outside the seasonal snow event in this local preview.
process.env.LOOPERLANDS_CONTENT_DATE ??= '2026-08-15T12:00:00Z';
const server = startWorldPreview({name: 'alpenglow-preview', port, page, maps: [mapId]});
const base = process.env.APP_URL;

// Each visit creates a fresh session, even after restarting the local server.
server.app.get([page, page + '/:checkpointId'], async (req, res) => {
    res.set('Cache-Control', 'no-store');
    try {
        const catalog = await fetch(base + '/local/api/catalog');
        if (!catalog.ok) return res.status(503).send('Alpenglow Pass is still loading. Refresh in a moment.');
        const {defaults, maps, avatars} = await catalog.json();
        const {checkpointId} = req.params;
        const checkpoint = maps.find(map => map.id === mapId)?.checkpoints.find(point =>
            checkpointId === undefined ? point.starting : String(point.id) === checkpointId);
        if (!checkpoint) return res.status(404).send('Unknown checkpoint in Alpenglow Pass.');

        const response = await fetch(base + '/local/api/session', {
            method: 'POST', headers: {'Content-Type': 'application/json'},
            body: JSON.stringify({...defaults, mapId, checkpointId: checkpoint.id,
                nftId: avatars.find(avatar => avatar.name.includes('Pico Wick'))?.nftId ?? defaults.nftId,
                title: 'Explorer', timeOfDay: req.query.time ?? '06:00'})
        });
        const session = await response.json();
        if (!response.ok) return res.status(response.status).type('text').send(session.error);
        res.redirect(303, '/?sessionId=' + encodeURIComponent(session.sessionId));
    } catch (error) {
        res.status(503).type('text').send('Could not launch Alpenglow Pass. ' + error.message);
    }
});

console.log('Alpenglow Pass ' + base + page);
