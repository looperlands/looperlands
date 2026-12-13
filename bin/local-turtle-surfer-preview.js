const {startWorldPreview} = require('./local-world-preview');
const page = '/turtle-surfer';
const server = startWorldPreview({name:'turtle-surfer', port:Number(process.env.TURTLE_SURF_PORT || 8097), page, maps:['m88n2']});
server.app.get(page, async (_req, res) => {
    try {
        const base = process.env.APP_URL;
        const catalog = await (await fetch(base + '/local/api/catalog')).json();
        const response = await fetch(base + '/local/api/session', {
            method:'POST', headers:{'Content-Type':'application/json'},
            body:JSON.stringify({...catalog.defaults, mapId:'m88n2', x:39, y:273, title:'Reef rider'})
        });
        const session = await response.json();
        if (!response.ok) return res.status(response.status).send(session.error);
        res.set('Cache-Control','no-store').redirect(303, session.url);
    } catch (error) {
        res.status(503).send(error.message);
    }
});
