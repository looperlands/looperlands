// Both offline benchmarks run the actual compositor in a dedicated blob worker.
const fs = require('node:fs');
const {execFileSync} = require('node:child_process');

function stats(values) {
    if (!values.length) return null;
    values.sort((a,b) => a-b);
    const percentile = p => values[Math.floor(values.length * p)];
    return {p50:percentile(.5), p95:percentile(.95), n:values.length};
}

function compositorTimer(target) {
    const {width,height} = target, output = target.getContext('2d');
    const compositor = WorldCompositor.create(width, height);
    if (!compositor?.begin(width, height)) throw Error('WebGL2 unavailable');
    const gl = compositor.gl, timer = gl.getExtension('EXT_disjoint_timer_query_webgl2');
    if (!timer) throw Error('WebGL2 elapsed timer queries unavailable');
    const info = gl.getExtension('WEBGL_debug_renderer_info');
    const renderer = info && gl.getParameter(info.UNMASKED_RENDERER_WEBGL);
    const draw = (ctx, layers, night, sun, env) => {
        if (!compositor.draw(ctx, layers, null, night, sun, env)) throw Error('World pass failed');
    };
    async function sample(layers, night, sun, env) {
        const query = gl.createQuery();
        gl.beginQuery(timer.TIME_ELAPSED_EXT, query);
        const start = performance.now();
        draw(output, layers, night, sun, env);
        const wall = performance.now() - start;
        gl.endQuery(timer.TIME_ELAPSED_EXT);
        target.transferToImageBitmap().close();
        // Drain the queue outside both measurements, never in the game worker.
        while (!gl.getQueryParameter(query, gl.QUERY_RESULT_AVAILABLE)) {
            if (gl.isContextLost() || performance.now()-start > 5000) throw Error('GL timer stalled');
            await new Promise(resolve => setTimeout(resolve, 1));
        }
        const gpu = gl.getParameter(timer.GPU_DISJOINT_EXT) ? null : gl.getQueryParameter(query, gl.QUERY_RESULT) / 1e6;
        gl.deleteQuery(query);
        return {wall,gpu};
    }
    return {renderer, sample, draw};
}

function source(ref, measure, modules = []) {
    const read = name => {
        const file = 'client/js/' + name + '.js';
        return ref ? execFileSync('git', ['show', ref + ':' + file], {encoding:'utf8'}) : fs.readFileSync(file, 'utf8');
    };
    // Blob workers cannot resolve relative importScripts URLs. Older revisions
    // have no radiance pass and need only the device and compositor.
    const code = [...modules, 'webgl-device-worker'].map(read);
    const world = read('world-compositor-worker');
    if (world.includes('radiance-cascades-worker.js')) code.push(read('radiance-cascades-worker'));
    return [...code, world, stats, compositorTimer,
        'onmessage = e => (' + measure + ')(e.data).then(postMessage.bind(self), e => postMessage({error:e.stack}));'].join('\n');
}

function runWorker(page, code, options) {
    return page.evaluate(({code,options}) => new Promise((resolve,reject) => {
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
}

module.exports = {source, runWorker};
