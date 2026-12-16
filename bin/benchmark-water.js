// Optional offline benchmark. Install Playwright outside the client build.
// npm install --prefix /tmp/ll-bench playwright
// /tmp/ll-bench/node_modules/.bin/playwright install chromium
// NODE_PATH=/tmp/ll-bench/node_modules BASE_REF=origin/main node bin/benchmark-water.js --software
// Add --low for the fallback or --webgl for a separate compositor run.
// Omit --software to measure the local backend. CHROME_PATH can select a browser.
const fs = require('node:fs');
const {execFileSync} = require('node:child_process');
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
    const target = new OffscreenCanvas(width, height), output = target.getContext('2d');
    const empty = new OffscreenCanvas(width, height);
    const layers = {combined:target, entities:canvas, highEntities:empty, lighting:empty, text:empty};
    const compositor = webgl && WorldCompositor.create(width, height);
    if (webgl && !compositor?.begin(width, height)) throw Error('WebGL2 unavailable');
    const gl = compositor?.gl;
    const timer = gl?.getExtension('EXT_disjoint_timer_query_webgl2');
    if (webgl && !timer) throw Error('WebGL2 elapsed timer queries unavailable');
    const info = gl?.getExtension('WEBGL_debug_renderer_info');
    const renderer = info && gl.getParameter(info.UNMASKED_RENDERER_WEBGL);
    const stats = values => {
        if (!values.length) return null;
        values.sort((a,b) => a-b);
        const percentile = p => values[Math.floor(values.length * p)];
        return {p50:percentile(.5), p95:percentile(.95), n:values.length};
    };
    const results = [];
    for (const [x,y] of points) {
        const painter = new WaterPainter(packet);
        // Prime the real hysteresis with two slow seconds. Keep the same
        // timestamps for measured frames, well below the recovery interval.
        if (low) for (let t=-2040; t<0; t+=40) painter.sampleOcean(t, 3);
        const view = {scale:1, entityData:[]};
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
                const query = gl.createQuery();
                gl.beginQuery(timer.TIME_ELAPSED_EXT, query);
                if (!compositor.draw(output, layers, null, .1, .3)) throw Error('World pass failed');
                gl.endQuery(timer.TIME_ELAPSED_EXT);
                target.transferToImageBitmap().close();
                // Wait outside the measured section. Never block the game worker.
                while (!gl.getQueryParameter(query, gl.QUERY_RESULT_AVAILABLE)) {
                    if (gl.isContextLost() || performance.now()-start > 5000) throw Error('GL timer stalled');
                    await new Promise(resolve => setTimeout(resolve, 1));
                }
                if (!gl.getParameter(timer.GPU_DISJOINT_EXT) && frame >= 20) {
                    gpu.push(gl.getQueryParameter(query, gl.QUERY_RESULT) / 1e6);
                }
                gl.deleteQuery(query);
            } else {
                canvas.transferToImageBitmap().close();
                if (frame >= 20) handoff.push(performance.now()-start);
                if (frame % 10 === 0) await new Promise(resolve => setTimeout(resolve, 1));
            }
        }
        results.push({x,y, draw:stats(draw), handoff:stats(handoff), worldGL:stats(gpu), renderer});
    }
    sheet.close();
    return results;
}

function source(ref) {
    const modules = ['watersurfaces','ocean-worker','water-renderer-worker','webgl-device-worker','world-compositor-worker'];
    return modules.map(name => {
        const file = 'client/js/' + name + '.js';
        return ref ? execFileSync('git', ['show', ref + ':' + file], {encoding:'utf8'}) : fs.readFileSync(file, 'utf8');
    }).join('\n') + '\nonmessage = e => (' + measure + ')(e.data).then(postMessage.bind(self), e => postMessage({error:e.stack}));';
}

async function main() {
    process.chdir(__dirname + '/..');
    const webgl = process.argv.includes('--webgl');
    const software = process.argv.includes('--software');
    const args = software ? ['--disable-accelerated-2d-canvas','--use-angle=swiftshader','--enable-unsafe-swiftshader'] : [];
    const browser = await chromium.launch({executablePath:process.env.CHROME_PATH, args});
    try {
        const page = await browser.newPage({offline:true});
        const variants = [['full',source()]];
        if (process.env.BASE_REF) variants.unshift(['base',source(process.env.BASE_REF)]);
        if (process.argv.includes('--low')) variants.push(['low',source()]);
        console.error('Chromium', browser.version(), {software, webgl, base:process.env.BASE_REF});
        for (const [id,points] of Object.entries(scenes)) {
            const map = require('../client/maps/world_client_' + id + '.json');
            const field = new Field(require('../tools/worlds/' + id + '.json').waterSurfaces, map);
            const packet = {wet:field.wet, dry:field.dry, sources:new Reflections(map,field).sources, columns:map.tilesetColumns};
            const atlas = fs.readFileSync('client/img/1/tilesheet_' + id + '.png', 'base64');
            for (const [variant,code] of variants) {
                const options = {packet, atlas, points, mapWidth:map.width, width:1280, height:720,
                    frames:webgl ? 60 : 120, webgl, low:variant==='low'};
                const results = await page.evaluate(({code,options}) => new Promise((resolve,reject) => {
                    const url = URL.createObjectURL(new Blob([code], {type:'text/javascript'}));
                    const worker = new Worker(url);
                    worker.onerror = e => reject(Error(e.message));
                    worker.onmessage = ({data}) => {
                        worker.terminate();
                        URL.revokeObjectURL(url);
                        if (data.error) reject(Error(data.error));
                        else resolve(data);
                    };
                    worker.postMessage(options);
                }), {code,options});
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
