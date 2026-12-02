const {startWorldPreview} = require('./local-world-preview');
const {marshal} = require('../server/world-definitions/beach-waves');
const page = '/beach-waves';
const server = startWorldPreview({name:'beach-waves', maps:['main'], page,
    port:Number(process.env.BEACH_WAVES_PORT || 18087), dataDirectory:process.env.LOOPERLANDS_LOCAL_DATA_DIR});
server.app.get(page, (_req,res) => res.type('html').send(`<!doctype html><meta name="viewport" content="width=device-width"><title>Beach survival</title>
    <main><h1>Beach survival</h1><p>Each link launches a different local player beside the beach marshal.
    For co-op, open another player in a second window, choose Join crew on both, then start from the first.</p>
    ${[1,2,3,4].map(i=>'<p><a href="/beach-waves/play/'+i+'">Launch player '+i+'</a></p>').join('')}</main>`));
server.app.get(page+'/play/:slot', async (req,res) => {
    const slot=Number(req.params.slot);
    if (![1,2,3,4].includes(slot)) return res.sendStatus(404);
    try {
        const base = process.env.APP_URL;
        const catalog = await (await fetch(base+'/local/api/catalog')).json();
        const response = await fetch(base+'/local/api/session',{method:'POST',headers:{'Content-Type':'application/json'},
            body:JSON.stringify({...catalog.defaults, mapId:'main', timeOfDay:'12:00', x:marshal.x+(slot===2?1:slot===3?-1:0), y:marshal.y+(slot===4?-1:1),
                nftId:slot===1?catalog.defaults.nftId:catalog.avatars.filter(a=>a.nftId!==catalog.defaults.nftId)[slot-2].nftId,
                walletId:'0x'+String(slot).padStart(40,'0'), title:'Beach crew '+slot})});
        const session=await response.json();
        if (!response.ok) return res.status(response.status).send(session.error);
        // The regular game entry keeps the Mapmaker clock and shadow editor out of the battle HUD.
        res.set('Cache-Control','no-store').redirect(303,'/?sessionId='+encodeURIComponent(session.sessionId));
    } catch(error) {res.status(503).send(error.message);}
});
