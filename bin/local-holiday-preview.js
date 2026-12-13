#!/usr/bin/env node
const {startWorldPreview} = require('./local-world-preview');
const {createAccess, previewOrigin} = require('./holiday-preview-access');

const island = {label: 'Santa’s Island · meet Pip', mapId: 'duckville', x: 160, y: 12, timeOfDay: '12:00'};
const workshop = {label: 'Paradise Point West · rigging workshop', mapId: 'm88n2', x: 7, y: 259, timeOfDay: '12:00'};
const puzzle = {label: 'Santa’s Island · penguin ice puzzle', mapId: 'duckville', x: 148, y: 27, timeOfDay: '12:00'};
const town = {label: 'Town · the snowman', mapId: 'main', x: 42, y: 216, timeOfDay: '14:00'};
const bridge = {label: 'Forest · sleigh crossing', mapId: 'main', x: 43, y: 192, timeOfDay: '11:57'};
const beach = {label: 'Party Beach · fireworks', mapId: 'main', x: 63, y: 465, timeOfDay: '19:57'};
const fireworksNotice = {label: 'Town · Party Beach fireworks notice', mapId: 'main', x: 57, y: 220, timeOfDay: '19:50'};
const lounge = {label: 'Champagne Lounge · downstairs', mapId: 'm88n', x: 89, y: 111, timeOfDay: '20:00'};
const upstairs = {label: 'Champagne Lounge · upstairs', mapId: 'm88n2', x: 89, y: 112, timeOfDay: '20:00'};
const winterSky = {label: 'Duckville · New Year fireworks', mapId: 'duckville', x: 160, y: 12, timeOfDay: '20:00'};
const newYearStops = {beach, fireworksNotice, winterSky, lounge, upstairs, town};
const packs = {
    christmas: {name: 'Christmas', date: '2026-12-24', port: 8076, stops: {island, workshop, puzzle, town, bridge}},
    'christmas-morning': {name: 'Christmas morning', date: '2026-12-25', port: 8079, stops: {town, island, workshop, puzzle, bridge}},
    'new-years-eve': {name: 'New Year’s Eve', date: '2026-12-31', port: 8084, stops: newYearStops, maps: require('../server/config.json').maps},
    'new-year': {name: 'New Year', date: '2027-01-01', port: 8077, stops: newYearStops},
    'off-season': {name: 'Off-season', date: '2027-01-04', port: 8078, stops: {island, puzzle, town, bridge, beach, lounge, upstairs}}
};
const id = process.argv[2];
if (!Object.hasOwn(packs, id)) {
    console.error('Usage: node bin/local-holiday-preview.js christmas | christmas-morning | new-years-eve | new-year | off-season [--private]');
    process.exit(1);
}
const pack = packs[id];
const port = Number(process.env.HOLIDAY_PREVIEW_PORT || pack.port);
const localOrigin = 'http://127.0.0.1:' + port;
const privatePreview = process.argv.includes('--private');
if (process.env.HOLIDAY_PREVIEW_URL && !privatePreview) {
    throw new Error('Use --private to expose a holiday preview via a dedicated HTTPS origin.');
}
const appUrl = previewOrigin(process.env.HOLIDAY_PREVIEW_URL, port);
const access = privatePreview ? createAccess(appUrl, process.env.HOLIDAY_PREVIEW_PASSWORD) : undefined;
if (privatePreview) {
    delete process.env.LOOPERLANDS_OWNERSHIP_BASE_URL;
    delete process.env.LOOPERLANDS_OWNERSHIP_API_KEY;
}
process.env.LOOPERLANDS_CONTENT_DATE = pack.date + 'T12:00:00Z';
const server = startWorldPreview({
    name: 'holiday-' + id, port, appUrl, access,
    page: '/holiday/', maps: pack.maps || [...new Set(Object.values(pack.stops).map(stop => stop.mapId))],
    dataDirectory: process.env.HOLIDAY_PREVIEW_DATA_DIR
});

server.app.get('/holiday/', (req, res) => {
    const stops = Object.entries(pack.stops).map(([key, stop]) =>
        '<button name="stop" value="' + key + '">' + stop.label + '</button>').join('');
    res.type('html').send(`<!doctype html><html lang="en"><meta charset="utf-8">
<link rel="icon" href="/img/common/favicon.png">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>${pack.name} · LooperLands</title>
<style>
:root{color-scheme:dark;font:17px/1.5 system-ui;background:#142332;color:#f2edda}
main{max-width:34rem;margin:8vh auto;padding:1.5rem}h1{font:700 2.4rem/1.1 Georgia,serif}
button,select{font:inherit;color:inherit;background:#244052;border:1px solid #738988;border-radius:.3rem;padding:.6rem 1rem}
button{display:block;text-align:left;width:100%;margin:.6rem 0;cursor:pointer}button:hover{background:#335468}a{color:#f6d58d}
</style><main><h1>${pack.name} in LooperLands</h1>
<p>The preview calendar is set to ${pack.date}. Choose a starting point. Progress is saved per test character.</p>
<form method="post" action="/holiday/play"><label>Character <select name="profile">
<option value="1">One</option><option value="2">Two</option><option value="3">Three</option></select></label>${stops}</form>
${privatePreview ? '' : '<p><a href="/local/">Custom playtest settings</a></p>'}</main></html>`);
});
server.app.post('/holiday/play', require('express').urlencoded({extended: false}), async (req, res) => {
    if (req.headers.origin && req.headers.origin !== process.env.APP_URL) return res.sendStatus(403);
    if (!Object.hasOwn(pack.stops, req.body.stop) || !['1', '2', '3'].includes(req.body.profile)) return res.sendStatus(400);
    const {label, ...destination} = pack.stops[req.body.stop];
    try {
        const headers = req.headers.cookie ? {Cookie: req.headers.cookie} : {};
        const catalogResponse = await fetch(localOrigin + '/local/api/catalog', {headers});
        if (!catalogResponse.ok) return res.status(503).send('Maps are still loading. Return to the preview and try again.');
        const {defaults, avatars} = await catalogResponse.json();
        const characters = [defaults.nftId, ...avatars.map(avatar => avatar.nftId).filter(nft => nft !== defaults.nftId)];
        // The game permits one active session per wallet. Give each character its own local wallet so friends can watch together.
        const walletId = req.body.profile === '1' ? defaults.walletId : '0x' + req.body.profile.padStart(40, '0');
        const response = await fetch(localOrigin + '/local/api/session', {
            method: 'POST', headers: {...headers, 'Content-Type': 'application/json'},
            body: JSON.stringify({...defaults, ...destination, walletId, nftId: characters[Number(req.body.profile) - 1], title: 'Holiday visitor'})
        });
        const session = await response.json();
        if (!response.ok) return res.status(response.status).type('text').send(session.error);
        res.redirect(303, session.url);
    } catch (error) {
        res.status(500).type('text').send('Could not start ' + label + '. ' + error.message);
    }
});
console.log(pack.name + ' playtest at ' + process.env.APP_URL + '/holiday/');
