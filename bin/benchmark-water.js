// Optional offline benchmark. Install Playwright outside the client build.
// npm install --prefix /tmp/ll-bench playwright
// /tmp/ll-bench/node_modules/.bin/playwright install chromium
// NODE_PATH=/tmp/ll-bench/node_modules BASE_REF=origin/main node bin/benchmark-water.js --software
// Add --low for the fallback or --webgl for a separate compositor run.
// Omit --software to measure the local backend. CHROME_PATH can select a browser.
const fs = require('node:fs');
const {source,runWorker} = require('./benchmark-worker');
const {chromium} = require('playwright');
const {Field} = require('../client/js/watersurfaces');
const Reflections = require('../client/js/waterreflections');

const scenes = {
    burrwood: [[87,122], [131,548], [50,389]],
    m88n: [[91,268], [90,156]], // Second view is a dry control.
    m88n2: [[150,415], [100,302]],
};

// Run the game's actual worker code with a moving camera and a fixed animation
// clock. Exclude loading and warmup. Do not mix GL timers with JS wall time.
async function measure({packet, atlas, width, height, mapWidth, points, frames, webgl, low}) {
    const sheet = await createImageBitmap(new Blob([Uint8Array.fromBase64(atlas)], {type:'image/png'}));
    const canvas = new OffscreenCanvas(width, height), ctx = canvas.getContext('2d');
    const target = new OffscreenCanvas(width, height);
    const empty = new OffscreenCanvas(width, height);
    const layers = {combined:target, entities:canvas, highEntities:empty, lighting:empty, text:empty};
    const timer = webgl && compositorTimer(target);
    const results = [];
    for (const [x,y] of points) {
        const painter = new WaterPainter(packet);
        // Prime the real hysteresis with two slow seconds. Keep the same
        // timestamps for measured frames, well below the recovery interval.
        if (low) for (let t=-2040; t<0; t+=40) painter.sampleOcean(t, 3);
        // Include clear-sky glints in the measured water draw.
        const view = {scale:1, entityData:[], daylight:1, sunlight:1, clearSky:1};
        const draw = [], handoff = [], gpu = [];
        for (let frame=0; frame<frames+20; frame++) {
            const offset = Math.abs(60 - frame % 120);
            view.cameraX = Math.max(0, Math.min(mapWidth*16-width-64, x*16-width/2)) + offset;
            view.cameraY = y*16-height/2 + Math.floor(offset/4);
            view.healthTime = view.parallaxTime = frame*1000/60;
            ctx.imageSmoothingEnabled = false;
            ctx.fillStyle = '#286f83';
            ctx.fillRect(0, 0, width, height);
            const start = performance.now();
            painter.ground(ctx, view, sheet, () => {});
            const submitted = performance.now();
            if (frame >= 20) draw.push(submitted - start);
            if (webgl) {
                const light = {cameraX:view.cameraX, cameraY:view.cameraY, skyX:.7, atmosphere:true};
                const sample = await timer.sample(layers, .1, view.sunlight, light);
                if (frame >= 20 && sample.gpu !== null) gpu.push(sample.gpu);
            } else {
                canvas.transferToImageBitmap().close();
                if (frame >= 20) handoff.push(performance.now()-start);
                if (frame % 10 === 0) await new Promise(resolve => setTimeout(resolve, 1));
            }
        }
        results.push({x,y, draw:stats(draw), handoff:stats(handoff), worldGL:stats(gpu), renderer:timer?.renderer});
    }
    sheet.close();
    return results;
}

async function main() {
    process.chdir(__dirname + '/..');
    const webgl = process.argv.includes('--webgl');
    const software = process.argv.includes('--software');
    const args = software ? ['--disable-accelerated-2d-canvas','--use-angle=swiftshader','--enable-unsafe-swiftshader'] : [];
    const browser = await chromium.launch({executablePath:process.env.CHROME_PATH, args});
    try {
        const page = await browser.newPage({offline:true});
        const modules = ['watersurfaces','ocean-worker','water-renderer-worker'];
        const current = source(null,measure,modules);
        const variants = [['full',current]];
        if (process.env.BASE_REF) variants.unshift(['base',source(process.env.BASE_REF,measure,modules)]);
        if (process.argv.includes('--low')) variants.push(['low',current]);
        console.error('Chromium', browser.version(), {software, webgl, base:process.env.BASE_REF});
        for (const [id,points] of Object.entries(scenes)) {
            const map = require('../client/maps/world_client_' + id + '.json');
            const field = new Field(require('../tools/worlds/' + id + '.json').waterSurfaces, map);
            const packet = {wet:field.wet, dry:field.dry, sources:new Reflections(map,field).sources, columns:map.tilesetColumns};
            const atlas = fs.readFileSync('client/img/1/tilesheet_' + id + '.png', 'base64');
            for (const [variant,code] of variants) {
                const options = {packet, atlas, points, mapWidth:map.width, width:1280, height:720,
                    frames:webgl ? 60 : 120, webgl, low:variant==='low'};
                const results = await runWorker(page,code,options);
                for (const row of results) {
                    const round = (_, v) => typeof v === 'number' ? +v.toFixed(3) : v;
                    console.log(JSON.stringify({id,variant,...row}, round));
                }
            }
        }
    } finally {
        await browser.close();
    }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
