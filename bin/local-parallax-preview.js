#!/usr/bin/env node
// The real game, with outdoor shadow and parallax viewpoints and isolated local progress. No Platform account needed.
const path = require('path');
const root = path.resolve(__dirname, '..');
const server = require('./local-world-preview').startWorldPreview({
    name: 'parallax-preview', port: Number(process.env.PARALLAX_PREVIEW_PORT || 8064),
    page: '/parallax/', dataDirectory: process.env.PARALLAX_PREVIEW_DATA_DIR,
    maps: require('../server/config.json').maps
});
// The advanced launcher reads the selected map as a stream before starting a session.
require('../server/js/localmapworkspace').install(server.app, {root});
server.app.get('/tour/', (req, res) => res.sendFile(path.join(__dirname, 'renderer-tour.html')));
const living = require('../client/js/living-world-presets');
const environment = require('../client/js/sceneenvironment');
const destinations = {
    ...living,
    'dreamland-grove': {label: 'DreamLand · blossom grove', mapId: 'm88n', x: 92, y: 140, timeOfDay: '16:00', shadowProxies: true},
    'paradise-point': {label: 'Paradise Point · eastern shore', mapId: 'm88n', x: 166, y: 268},
    'cobsfarm': {label: 'Cob’s Farm · barn and orchard', mapId: 'cobsfarm', x: 24, y: 484, timeOfDay: '16:00', shadowProxies: true},
    'cobsfarmcity': {label: 'Cob’s Farm City · snowy town hall', mapId: 'cobsfarmcity', x: 77, y: 410, timeOfDay: '16:00', shadowProxies: true},
    'taiko-park': {label: 'Taiko Town · park and streetlights', mapId: 'taikotown', x: 81, y: 156, timeOfDay: '16:00', shadowProxies: true},
    duckville: {label: 'Duckville · dragon shadow', mapId: 'duckville', x: 58, y: 444},
    'duckville-trees': {label: 'Duckville · tree shadows', mapId: 'duckville', x: 67, y: 437, timeOfDay: '16:00'},
    'duckville-cave': {label: 'Duckville cave · firelit tree', mapId: 'duckville', x: 112, y: 428},
    birds: {label: 'Main · bird shadows', x: 42, y: 216},
    town: {label: 'Town · garden breeze', x: 42, y: 216},
    'town-clouds': {label: 'Town · passing clouds', x: 40, y: 212, timeOfDay: '09:00', weather: 'cloudy', shadowProxies: true},
    campfire: {label: 'Town · campfire at night', x: 77, y: 224, timeOfDay: '22:00'},
    glow: {label: 'Town · warm windows and campfire', x: 70, y: 222, timeOfDay: '22:00', weather: 'clear'},
    windows: {label: 'Town · cottage windows', x: 33, y: 222, timeOfDay: '22:00', weather: 'clear'},
    'town-forge': {label: 'Town · forge and lanterns', x: 62, y: 204, timeOfDay: '22:00', weather: 'clear'},
    'town-fire-pit': {label: 'Town · western fire pit', x: 16, y: 236, timeOfDay: '22:00', weather: 'clear'},
    'desert-fire': {label: 'Desert · fire pit', x: 18, y: 95, timeOfDay: '22:00', weather: 'clear'},
    torch: {label: 'Megamag · cave wall torches', x: 155, y: 164, timeOfDay: '22:00', weather: 'clear'},
    beach: {label: 'Beach · clouds', x: 44, y: 272},
    'beach-cliff': {label: 'Beach · western cliffs', x: 4, y: 303, timeOfDay: '12:00', weather: 'clear'},
    forest: {label: 'Forest · layered trees', x: 42, y: 166},
    graveyard: {label: 'Graveyard · mist', x: 44, y: 123},
    desert: {label: 'Desert · drifting sand', x: 44, y: 84},
    lava: {label: 'Lavaland · smoke & embers', x: 44, y: 35},
    'lava-bridge': {label: 'Lavaland · bridge over lava', x: 71, y: 7, timeOfDay: '22:00', weather: 'clear'},
    'party-beach': {label: 'Party beach · sea haze', x: 48, y: 451},
    blacksmith: {label: 'Blacksmith · forge embers', x: 155, y: 440},
    gauntlet: {label: 'Gauntlet · cold haze', x: 33, y: 372},
    dreamland: {label: 'DreamLand · deep sky', mapId: 'm88n', x: 100, y: 164}
};
const sunlit = require('../client/js/burrwood-sunlit-views');
for (const [id, point] of Object.entries(sunlit)) {
    destinations[id] = {...point, mapId: 'burrwood', timeOfDay: '09:30', weather: 'clear'};
}
server.app.get('/sunlit/', (req, res) => res.redirect('/parallax/play/grove'));
server.app.get('/living/', (req, res) => res.redirect('/parallax/play/crystal-beach'));
server.app.get('/parallax/play/:scene', async (req, res) => {
    const destination = destinations[req.params.scene];
    if (!Object.hasOwn(destinations, req.params.scene)) return res.sendStatus(404);
    const mapId = destination.mapId || 'main', world = server.worldsMap[mapId];
    if (!world.map?.isLoaded) return res.status(503).send('Map is still loading. Refresh in a moment.');
    const scene = world.map.scenes.find(scene => destination.x >= scene.x && destination.x < scene.x + scene.w &&
        destination.y >= scene.y && destination.y < scene.y + scene.h);
    // Use the nearest open tile to each viewpoint, including after map edits.
    let spawn;
    for (let radius = 0; radius <= 10 && !spawn; radius++) {
        for (let y = destination.y - radius; y <= destination.y + radius && !spawn; y++) {
            for (let x = destination.x - radius; x <= destination.x + radius; x++) {
                if (scene && (x < scene.x || y < scene.y || x >= scene.x + scene.w || y >= scene.y + scene.h)) continue;
                if (world.isValidPosition(x, y)) {spawn = {x, y}; break;}
            }
        }
    }
    if (!spawn) return res.status(422).send('No walkable spawn near this viewpoint.');
    try {
        const timeOfDay = typeof req.query.time === 'string' ? req.query.time : destination.timeOfDay ?? '12:00';
        const catalog = await (await fetch(process.env.APP_URL + '/local/api/catalog')).json();
        const isSunlit = Object.hasOwn(sunlit, req.params.scene);
        const nell = isSunlit && catalog.avatars.find(avatar => avatar.name.startsWith('Woodland Folk · Nell Quill'));
        const response = await fetch(process.env.APP_URL + '/local/api/session', {
            method: 'POST', headers: {'Content-Type': 'application/json'},
            body: JSON.stringify({...catalog.defaults, nftId: nell?.nftId || catalog.defaults.nftId, mapId, checkpointId: 1, ...spawn,
                title: 'Parallax explorer', level: 50, timeOfDay, localDoorAccess: 'allow-all'})
        });
        const session = await response.json();
        if (!response.ok) throw new Error(session.error || 'Could not start preview');
        const gameUrl = new URL(session.url, process.env.APP_URL);
        gameUrl.searchParams.set('previewClock', '1');
        if (isSunlit) {
            gameUrl.searchParams.set('sunlit', req.params.scene);
            const tint = Number(req.query.waterTint);
            if (Number.isInteger(tint) && tint > 0 && tint <= 100) gameUrl.searchParams.set('waterTint', tint);
            gameUrl.searchParams.set('renderer', 'webgl2');
            gameUrl.searchParams.set('hour', timeOfDay);
        } else if (Object.hasOwn(living, req.params.scene)) {
            if (req.query.explore !== '1') gameUrl.searchParams.set('living', req.params.scene);
            gameUrl.searchParams.set('renderer', 'webgl2');
            gameUrl.searchParams.set('weather', destination.effects.rain ? 'rain' : 'clear');
        }
        if (['webgl2', 'canvas'].includes(req.query.renderer)) gameUrl.searchParams.set('renderer', req.query.renderer);
        const weather = req.query.weather ?? destination.weather;
        if (environment.typesForMap(mapId).includes(weather)) gameUrl.searchParams.set('weather', weather);
        const proxyView = req.query.shadowProxies ?? (destination.shadowProxies ? '0' : undefined);
        if (['0', '1'].includes(proxyView)) gameUrl.searchParams.set('shadowProxies', proxyView);
        if (['0', '1'].includes(req.query.emissiveGlow)) gameUrl.searchParams.set('emissiveGlow', req.query.emissiveGlow);
        res.redirect(gameUrl.pathname + gameUrl.search);
    } catch (error) {res.status(500).send(error.message);}
});
server.app.get('/parallax/', (req, res) => res.type('html').send(`<!doctype html>
<html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>LooperLands · Parallax preview</title>
<style>
body{margin:0;background:#141e1a;color:#e7e6d5;font:17px/1.6 system-ui,sans-serif}main{max-width:780px;margin:10vh auto;padding:24px}h1{font-size:40px;line-height:1.1;letter-spacing:-1px}p{color:#acb9ad}nav{display:flex;gap:16px;flex-wrap:wrap;margin:32px 0}a{color:#e7e6d5}nav a{border:1px solid #57765b;background:#23392b;padding:22px;border-radius:6px;text-decoration:none}nav a:hover{background:#38543e}.label{color:#b6d487;font-size:13px;letter-spacing:2px;text-transform:uppercase}small{color:#acb9ad}
</style><main><div class="label">LooperLands / local preview</div><h1>A little more depth.</h1>
<p>A breeze through town, sand across the desert, smoke above lava, and a deep sky beneath DreamLand. Explore the viewpoints, each with its own gentle movement and depth.</p>
<h2>Living World</h2>
<p><a href="/tour/">Explore all maps</a> · Choose a checkpoint, time, weather and renderer. The effects panel follows your location.</p>
<p><a href="/living/">Start at Crystal Beach</a> · Explore four locations and compare individual effects.</p>
<h2>Outdoor shadow playtest</h2>
<p><a href="/parallax/play/town?time=16:00&amp;shadowProxies=1">Inspect shadow proxies</a> ·
<a href="/parallax/play/town?time=07:00&amp;shadowProxies=0">Morning shadows</a> ·
<a href="/parallax/play/town?time=16:00&amp;shadowProxies=0">Afternoon shadows</a> ·
<a href="/parallax/play/town?time=20:00&amp;shadowProxies=0">Moonlight</a> ·
<a href="/parallax/play/forest?time=07:00&amp;shadowProxies=0">Forest tree shadows</a> ·
<a href="/img/common/height-proxies/main.png">Open the Town proxy atlas</a></p>
<p>Drag <strong>Time of day</strong> to compare the shadows from the same spot. The slider holds the selected minute until you choose <strong>Resume clock</strong>. Use <strong>Weather</strong> beside the slider to watch passing clouds soften the same tree’s shadow. In the proxy view, blue marks low surfaces and magenta marks high ones.</p>
<h2>Warm windows and campfire</h2>
<p><a href="/parallax/play/glow?emissiveGlow=0">Source glow off</a> · <a href="/parallax/play/glow?emissiveGlow=1">Source glow on</a></p>
<p>Both links start beside the same Town cottage at 22:00 with clear weather. Compare the three windows and the campfire to the east. Use <strong>Light-source glow</strong> in the game’s graphics settings to compare from your current position.</p>
<nav>${Object.entries(destinations).map(([id, destination]) => `<a href="/parallax/play/${id}">${destination.label}</a>`).join('')}</nav>
<p>Move with WASD or the arrow keys. Walk in both directions to compare the terrain and overhead layers, or stand still to watch the weather drift. Settings → Reduced motion anchors the layers to the map and pauses the drift.</p>
<p><a href="/parallax/play/forest?time=12:55">Forest rain</a> · <a href="/parallax/play/forest?time=18:00">Forest dusk</a> · <a href="/parallax/play/forest?time=20:55">Forest night rain</a></p>
<p><a href="/parallax/clips/">Watch short gameplay clips</a></p>
<small>Each link starts a fresh local session. Return here to switch scenes. <a href="/local/">Open playtest settings</a></small></main></html>`));
server.app.use('/parallax/clips', require('express').static(path.join(root, 'output/gameplay')));
console.log('PARALLAX PREVIEW: ' + process.env.APP_URL + '/parallax/');
