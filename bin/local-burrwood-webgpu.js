#!/usr/bin/env node
// Play the real Burrwood worlds with the local provider and a dedicated save directory.
const {startWorldPreview} = require('./local-world-preview');
const spots = {
    dam: {x: 43, y: 118, checkpointId: 2},
    // The island itself redirects new characters to the workshop until the mill quest is complete.
    toothmark: {x: 24, y: 122, checkpointId: 2},
    windows: {x: 43, y: 754, checkpointId: 45},
    shrubs: {x: 102, y: 119, checkpointId: 1},
    bracken: {x: 125, y: 120, checkpointId: 5},
    lamps: {x: 98, y: 118, checkpointId: 1},
    campfire: {x: 121, y: 63, checkpointId: 5},
    autumn: {x: 131, y: 133, checkpointId: 3},
    plumpetal: {x: 103, y: 108, checkpointId: 1},
    plumgate: {x: 86, y: 151, checkpointId: 64},
    plumforest: {x: 131, y: 919, checkpointId: 63},
    plumpool: {x: 128, y: 945, checkpointId: 63},
    plum: {x: 64, y: 137, checkpointId: 1},
    plumpond: {x: 23, y: 27, checkpointId: 4},
    plumrun: {x: 128, y: 377, checkpointId: 12},
    plumfalls: {x: 144, y: 568, checkpointId: 15},
    woodland: {x: 87, y: 97, checkpointId: 1},
    glen: {x: 87, y: 99, checkpointId: 1},
    bank: {x: 135, y: 21, checkpointId: 5},
    briar: {x: 29, y: 34, checkpointId: 4},
    hollow: {x: 42, y: 17, checkpointId: 4},
    rookery: {x: 25, y: 188, checkpointId: 6},
    log: {x: 78, y: 23, checkpointId: 4},
    siphon: {x: 41, y: 387, checkpointId: 11},
    run: {x: 144, y: 396, checkpointId: 12},
    crossing: {x: 85, y: 184, checkpointId: 7},
    crown: {x: 154, y: 186, checkpointId: 8},
    dive: {x: 21, y: 504, checkpointId: 13},
    steps: {x: 103, y: 51, checkpointId: 5},
    roots: {x: 85, y: 611, checkpointId: 40},
    yard: {x: 38, y: 545, checkpointId: 13},
    lower: {x: 118, y: 552, checkpointId: 15},
    upside: {x: 75, y: 597, checkpointId: 40},
    pool: {x: 68, y: 116, checkpointId: 1},
    spring: {x: 97, y: 18, checkpointId: 5},
    koi: {x: 80, y: 518, checkpointId: 14},
    brook: {x: 91, y: 10, checkpointId: 5},
    dock: {x: 146, y: 18, checkpointId: 5},
    jetty: {x: 145, y: 60, checkpointId: 5},
    kite: {x: 85, y: 184, checkpointId: 7},
    pads: {x: 78, y: 519, checkpointId: 14},
    falls: {x: 132, y: 544, checkpointId: 15},
    cascade: {x: 119, y: 534, checkpointId: 15},
    pier: {x: 134, y: 548, checkpointId: 15},
    mere: {x: 81, y: 533, checkpointId: 14},
    heron: {x: 130, y: 30, checkpointId: 5},
    square: {x: 86, y: 117, checkpointId: 1},
    clubhouse: {x: 43, y: 762, checkpointId: 45},
    orchard: {x: 44, y: 951, checkpointId: 61},
    // Glowcap Basin shares the connected Copperroot checkpoint.
    grove: {x: 127, y: 630, checkpointId: 43},
    trail: {x: 134, y: 390, checkpointId: 12}
};

// Keep seasonal events from changing the appearance of the preview.
process.env.LOOPERLANDS_CONTENT_DATE ??= '2026-08-15T12:00:00Z';
const server = startWorldPreview({
    name: 'burrwood-landscape', port: Number(process.env.BURRWOOD_WEBGPU_PORT || 18993),
    page: '/gpu/', maps: ['main', 'burrwood']
});
const base = process.env.APP_URL;
const wildlifeSkies = new Map([
    ['run','dusk'], ['crown','morning'], ['crossing','dusk'], ['pool','rain'],
    ['glen','sunrise'], ['bank','sunrise'], ['rookery','dusk'], ['hollow','night'], ['koi','morning']
]);

// Exercise the real book and server clock without previewing a frozen hour.
server.app.get(['/moments/', '/moments/:id'], async (req,res) => {
    const {id} = req.params;
    const book = require('../client/js/burrwood-moments-worker');
    if (id && !book.scenes.some(spot=>spot.id===id)) return res.sendStatus(404);
    const response = await fetch(base + '/local/api/session', {
        method:'POST', headers:{'Content-Type':'application/json'},
        body: JSON.stringify({burrwoodStage:id ? 'moment-'+id : book.id})
    });
    const session = await response.json();
    if (!response.ok || !session.sessionId) return res.status(500).send('Could not start the photo walk.');
    res.redirect(303, '/?' + new URLSearchParams({sessionId:session.sessionId}));
});

server.app.get(['/gpu/', '/gpu/:id', '/native/', '/native/:id', '/surfaces/', '/surfaces/:id', '/play/', '/play/:id',
    '/world/', '/world/:id'], async (req, res) => {
    const preview = req.path.split('/')[1];
    const world = preview === 'world';
    const surfaces = preview === 'surfaces';
    const native = world || surfaces || preview === 'native';
    res.set('Cache-Control', 'no-store');
    const spot = req.params.id ?? (preview === 'gpu' ? 'heron' : 'square');
    if (!Object.hasOwn(spots, spot)) return res.sendStatus(404);
    // Regular sessions use the game clock. Start the square walks while
    // the flocks are out, keeping night available for checking lanterns.
    const dayWalk = preview === 'play' && (req.query.sky === 'day' ||
        (!req.query.sky && (spot === 'square' || spot === 'shrubs')));
    if (!server.worldsMap.burrwood.map?.isLoaded) return res.status(503).send('Burrwood is loading. Try again shortly.');
    try {
        const catalog = await (await fetch(base + '/local/api/catalog')).json();
        const avatar = catalog.avatars.find(a => a.name.startsWith('Woodland Folk · Nell Quill'));
        const weapon = catalog.weapons.find(w => w.nftId && !w.fishingRod);
        const response = await fetch(base + '/local/api/session', {
            method: 'POST', headers: {'Content-Type': 'application/json'},
            body: JSON.stringify({
                ...catalog.defaults, mapId: 'burrwood', ...spots[spot],
                nftId: avatar?.nftId ?? catalog.defaults.nftId, title: 'Scout', level: 50,
                // Keep the diver's silhouette clear of oversized collectible weapons.
                ...(spot === 'dive' ? {} : {weaponId: weapon.id, weaponLevel: 50}),
                timeOfDay: dayWalk ? '12:00' : '21:30', localDoorAccess: 'allow-all'
            })
        });
        const session = await response.json();
        if (!response.ok || !session.sessionId) throw new Error(session.error || 'Missing playtest session');
        if (preview === 'play') {
            return res.redirect(303, '/?' + new URLSearchParams({sessionId: session.sessionId}));
        }
        const camera = ['standard', 'smooth', 'ahead'].includes(req.query.camera) ? req.query.camera :
            req.query.wide === '1' ? 'wide' : 'smooth';
        const params = new URLSearchParams({
            sessionId: session.sessionId, stops: Object.keys(spots).join(','),
            spot, previewClock: '1', weather: 'clear',
            ...(native ? {
                renderer: 'webgpu', sky: req.query.sky || (surfaces ? 'rainnight' : ''),
                art: req.query.art === 'original' ? 'original' : 'main'
            } : {burrwoodGPU: '1', landscape: '1', renderer: 'webgl2'}),
            ...(world && {
                simulation: ['weather','waves','light','birds','fauna','foliage','lanterns'].includes(req.query.simulation) ? req.query.simulation : 'all',
                baseline: req.query.baseline === '1' ? '1' : '0',
                sky: req.query.sky || wildlifeSkies.get(spot) || (spot === 'square' && !['light','birds','fauna'].includes(req.query.simulation) ? 'rain' : 'day')
            }),
            ...(surfaces && {
                surfaces: '1', mode: ['0', '2', '3'].includes(req.query.mode) ? req.query.mode : '1',
                wide: camera === 'wide' ? '1' : '0',
                ...(camera !== 'wide' && {camera})
            })
        });
        res.redirect(303, '/?' + params);
    } catch (error) {
        console.error(error);
        res.status(500).send('Unable to start Burrwood. Check the local preview log.');
    }
});

console.log('Burrwood simulation at ' + base + '/world/, renderer comparison at ' + base + '/native/ and surfaces at ' + base + '/surfaces/');
