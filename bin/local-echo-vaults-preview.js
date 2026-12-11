#!/usr/bin/env node
const port = Number(process.env.ECHO_VAULTS_PREVIEW_PORT || 18770);
const url = 'http://127.0.0.1:' + port;
const server = require('./local-world-preview').startWorldPreview({
    name:'echo-vaults-preview', port, page:'/echo-vaults/', dataDirectory:process.env.ECHO_VAULTS_PREVIEW_DATA_DIR,
    maps:['main','echovaults']
});
server.app.get('/echo-vaults/play/:from', async (req,res) => {
    const direct = req.params.from === 'vault';
    if (!direct && req.params.from !== 'main') return res.sendStatus(404);
    const mapId = direct ? 'echovaults' : 'main';
    const spawn = direct ? {x:4,y:12} : {x:81,y:208};
    if (!server.worldsMap[mapId].map?.isLoaded) return res.status(503).send('Map is still loading. Refresh in a moment.');
    if (!server.worldsMap[mapId].isValidPosition(spawn.x,spawn.y)) return res.status(422).send('The preview entrance is blocked.');
    const player = req.query.player === '2' ? 2 : 1;
    const timeOfDay = req.query.time === 'night' ? '22:30' : '12:00';
    try {
        const catalog = await (await fetch(url + '/local/api/catalog')).json();
        // Keep both test accounts and avatars distinct when using two browsers.
        const alternate = catalog.avatars.find(avatar => avatar.nftId && avatar.nftId !== catalog.defaults.nftId);
        const fixture = player === 2 ? {nftId:alternate?.nftId || catalog.defaults.nftId,
            walletId:'0x0000000000000000000000000000000000000002'} : {};
        const response = await fetch(url + '/local/api/session', {
            method:'POST', headers:{'Content-Type':'application/json'},
            body:JSON.stringify({...catalog.defaults,...fixture,...spawn,mapId,timeOfDay,
                playerName:'Vault explorer ' + player, title:'Vault explorer', level:1, checkpointId:1})
        });
        const session = await response.json();
        if (!response.ok) return res.status(response.status).send(session.error || 'Could not open playtest.');
        const game = new URL(session.url,url);
        if (req.query.clock !== '1') {            game.searchParams.delete('previewClock');            game.searchParams.delete('shadowProxies');        }
        res.redirect(game.pathname + game.search);
    } catch (error) {
        res.status(500).send(error.message);
    }
});
server.app.get('/echo-vaults/', (_,res) => res.type('html').send(`<!doctype html><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>LooperLands · Echo Vaults</title>
<style>body{background:#1b1725;color:#f8e4ba;font:18px/1.6 system-ui}main{max-width:680px;margin:12vh auto;padding:24px}a{color:#a7eed4}h1{font-size:clamp(35px,8vw,60px);line-height:1;margin:0}li{margin:8px 0}</style>
<main><p>LooperLands / local playtest</p><h1>Echo Vaults</h1>
<p>At the eastern Town terrace, walk one step east and two north into the arch. Inside, follow the glowing marker and the guided steps. Use the second player in a separate browser window or profile.</p>
<ul><li><a href="/echo-vaults/play/main?player=1">Player 1 · Main entrance</a> · <a href="/echo-vaults/play/main?player=1&amp;time=night">night</a></li>
<li><a href="/echo-vaults/play/main?player=2">Player 2 · Main entrance</a></li>
<li><a href="/echo-vaults/play/vault?player=1">Quick link · inside the vault</a></li></ul>
<p>Local accounts only. No rewards or production scores.</p></main>`));
console.log('Echo Vaults preview: ' + url + '/echo-vaults/');
