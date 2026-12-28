// Offline compositor benchmark. Use the same external Playwright install as benchmark-water.js.
// NODE_PATH=/tmp/ll-bench/node_modules BASE_REF=origin/main node bin/benchmark-radiance.js
// CHROME_PATH selects an installed Chrome. Omit BASE_REF for just current off/on.
// Each size uses 2x output. FRAMES defaults to 60 after 20 warmup frames per case.
// wall measures submission in ms, gpu measures the GL timer interval independently.
const {source,runWorker} = require('./benchmark-worker');
const {chromium} = require('playwright');

async function measure({width, height, frames, base, cascades}) {
    const canvas = (w = width, h = height) => new OffscreenCanvas(w, h);
    const target = canvas(width * 2, height * 2);
    const layers = {combined:target, entities:canvas(), highEntities:canvas(), lighting:canvas()};
    const timer = compositorTimer(target);

    // Compare the actual display-resolution sprite passes with the former
    // full-canvas uploads. Keep the readbacks out of the measured context.
    if (!base && self.WebGLDevice?.spritePass) {
        const w = 48, h = 28, device = WorldCompositor.create(w,h);
        if (!device?.begin(w,h)) throw Error('Sprite compositor unavailable');
        const output = canvas(w,h).getContext('2d',{willReadFrequently:true});
        output.globalCompositeOperation = 'copy';
        const text = canvas(w,h).getContext('2d'), roof = canvas(w/2,h/2).getContext('2d');
        const planes = {combined:output.canvas, entities:canvas(w/2,h/2), highEntities:roof.canvas,
            lighting:canvas(w/2,h/2), text:text.canvas};
        roof.fillStyle = '#00ff00';
        roof.fillRect(4,3,2,1);
        const ink = canvas(8,4).getContext('2d');
        ink.fillStyle = '#ff0000';
        ink.fillRect(0,0,4,4);
        ink.fillStyle = '#0000ff';
        ink.fillRect(4,0,4,4);
        let version = 0;
        function compose(x, direct) {
            const image = ink.canvas;
            const first = {image, x, y:6, width:8, height:4, opacity:1};
            const sprites = [first, {...first, x:x+2, y:8, opacity:.5, flipX:true, smooth:true}];
            if (!direct) {
                text.clearRect(0,0,w,h);
                text.drawImage(image,x,6);
                text.save();
                text.translate(x+10,8);
                text.scale(-1,1);
                text.globalAlpha = .5;
                text.drawImage(image,0,0);
                text.restore();
            }
            if (!device.draw(output,planes,++version,0,0,direct ? {labelSprites:sprites} : {})) throw Error('Label pass failed');
            const labels = output.getImageData(0,0,w,h).data;
            const placed = direct ? device.shadeForegroundSprites(sprites) : device.shadeForeground(text.canvas);
            if (!placed) throw Error('Placed sprite pass failed');
            output.drawImage(placed,0,0);
            return {labels, foreground:output.getImageData(0,0,w,h).data};
        }
        // Move the same cached raster before a reference upload can clear it.
        const positions = [4,26], actual = positions.map(x => compose(x,true));
        const pixel = (x,y) => 4 * (y*w+x);
        if (actual[0].labels[pixel(5,7)] !== 255 || actual[0].labels[pixel(9,7)+1] === 0) throw Error('Label/roof order changed');
        for (const [index,x] of positions.entries()) {
            const reference = compose(x,false);
            for (const layer of ['labels','foreground']) {
                // Allow small differences in premultiplied alpha rounding.
                const mismatch = actual[index][layer].findIndex((v,i) => Math.abs(v-reference[layer][i]) > 3);
                if (mismatch >= 0) throw Error(layer + ' differs from Canvas at x=' + x + ', byte ' + mismatch);
            }
        }
    }

    // Padded, persistent terrain. Paint the same walls, openings and lamp cores
    // into the visible artwork and the ground field consumed by the real pass.
    function scene(count) {
        const w = width + 160, h = height + 160;
        const field = {x:480, y:240, width:w, height:h, ground:new Uint8Array(w*h)};
        const world = canvas(w,h).getContext('2d'), light = canvas(w,h).getContext('2d');
        function paint(x,y,sx,sy,color,rise) {
            world.fillStyle = color;
            world.fillRect(x,y,sx,sy);
            for (let row=y; row<y+sy; row++) field.ground.fill(rise, row*w+x, row*w+x+sx);
        }
        paint(0,0,w,h,'#677085',0);
        for (let y=8; y<h-64; y+=72) for (let x=12; x<w-96; x+=112) {
            const offset = (x+y) % 17;
            paint(x,y+offset,72,8,'#875c48',23);
            paint(x+64,y+offset,8,42,'#966556',16);
            paint(x+18,y+28,12,10,'#4c6352',6);
        }
        light.fillStyle = '#36324b';
        light.fillRect(0,0,w,h);
        const columns = count === 6 ? 3 : 4;
        const sources = Array.from({length:count}, (_,i) => {
            const x = 80 + Math.floor(width * (i % columns + .5) / columns);
            const y = 80 + Math.floor(height * (Math.floor(i / columns) + .5) / (count / columns));
            const [r,g,b] = [[255,142,54],[76,252,174],[159,110,255]][i % 3];
            // The reflective aperture covers the painted core, while the
            // conventional light also illuminates the floor around the lamp.
            const radius = [6,9,19,21][i % 4], reach = 48 + i % 4 * 8;
            paint(x-4,y-4,9,9,'rgb(' + [r,g,b] + ')',0);
            paint(x-1,y-1,3,3,'#fffacd',0);
            const glow = light.createRadialGradient(x,y,5,x,y,reach);
            glow.addColorStop(0,'#fff5ee');
            glow.addColorStop(1,'#36324b00');
            light.fillStyle = glow;
            light.fillRect(x-reach,y-reach,reach*2,reach*2);
            return {x:x+field.x, y:y+field.y, radius, color:{r,g,b}, strength:.85};
        });
        return {field, sources, world:world.canvas, light:light.canvas};
    }

    // Exercise the real GPU outside the timed interval. The same painted lamp
    // must illuminate nearby pixels, unless a wall blocks the path.
    if (cascades) {
        const ctx = layers.entities.getContext('2d');
        ctx.fillStyle = '#555555';
        ctx.fillRect(0,0,width,height);
        ctx.fillStyle = '#ffb665';
        ctx.fillRect(16,16,12,12);
        const sources = [{x:22, y:22, radius:8, color:{r:255,g:132,b:44}, strength:1}];
        const field = {x:0, y:0, width, height, ground:new Uint8Array(width*height)};
        for (let y=0; y<height; y++) field.ground.fill(45, y*width+30, y*width+35);
        const check = canvas(target.width,target.height).getContext('2d',{willReadFrequently:true});
        function sample(radiance) {
            timer.draw(check,layers,.72,0,{radiance});
            return check.getImageData(72,40,1,1).data[0];
        }
        const unlit = sample(null);
        if (sample({sources}) < unlit+5) throw Error('Missing warm radiance');
        if (sample({sources,field}) > unlit+3) throw Error('Radiance leaked through a wall');
        if (sample({sources,bounds:{x:0,y:0,width:32,height}}) !== unlit) throw Error('Light crossed a scene boundary');
        const cover = layers.highEntities.getContext('2d');
        cover.fillStyle = '#555555';
        cover.fillRect(16,16,12,12);
        if (sample({sources}) !== unlit) throw Error('Light escaped an opaque roof');
        cover.clearRect(0,0,width,height);

        // Isolate surface colour from moving patches of light and emitters.
        const lighting = layers.lighting.getContext('2d');
        function swatch(paint, ambient, night, sun) {
            ctx.fillStyle = paint;
            ctx.fillRect(0,0,width,height);
            lighting.fillStyle = ambient;
            lighting.fillRect(0,0,width,height);
            timer.draw(check,layers,night,sun,{skyX:.7,atmosphere:false});
            return check.getImageData(72,40,1,1).data;
        }
        const wood = swatch('#846044','#505050',.8,0);
        if (wood[0] <= wood[2]) throw Error('Moonlight turned warm wood blue');
        const path = swatch('#cfb474','#ffffff',0,1);
        if (path[0] >= 0xcf || path[1] >= 0xb4) throw Error('Missing highlight compression on pale ground');
    }

    const rows = [];
    for (const count of [0,6,16]) {
        const {field,sources,world,light} = scene(count);
        for (const on of cascades ? [false,true] : [false]) {
            const env = {skyX:.7, atmosphere:true, bloom:true, radiance:on && count ? {field,sources} : null};
            const wall = [], gpu = [];
            for (let frame=0; frame<frames+20; frame++) {
                const x = 64 + Math.abs(32 - frame % 64), y = 72 + Math.floor((x-64)/2);
                env.cameraX = field.x + x;
                env.cameraY = field.y + y;
                layers.entities.getContext('2d').drawImage(world,-x,-y);
                layers.lighting.getContext('2d').drawImage(light,-x,-y);
                const sample = await timer.sample(layers, .78, 0, env);
                if (frame >= 20) {
                    wall.push(sample.wall);
                    if (sample.gpu !== null) gpu.push(sample.gpu);
                }
            }
            // Compare one unmeasured frame to catch a silent shader fallback.
            if (on) {
                const check = canvas(target.width,target.height).getContext('2d', {willReadFrequently:true});
                function pixels(environment) {
                    timer.draw(check,layers,.78,0,environment);
                    return check.getImageData(0,0,target.width,target.height).data;
                }
                const actual = pixels(env), control = pixels({...env,radiance:null});
                const changed = actual.some((value,i) => value !== control[i]);
                if (changed !== Boolean(count)) throw Error('Unexpected radiance output with ' + count + ' sources');
            }
            rows.push({width,height,count,variant:base ? 'base' : on ? 'on' : 'off',
                wall:stats(wall),gpu:stats(gpu),renderer:timer.renderer});
        }
    }
    return rows;
}

async function main() {
    process.chdir(__dirname + '/..');
    const frames = Number(process.env.FRAMES || 60);
    if (!Number.isSafeInteger(frames) || frames < 1) throw Error('FRAMES must be a positive integer');
    const browser = await chromium.launch({executablePath:process.env.CHROME_PATH});
    try {
        const page = await browser.newPage({offline:true});
        console.error('Chromium', browser.version(), {frames, base:process.env.BASE_REF});
        for (const ref of process.env.BASE_REF ? [process.env.BASE_REF,null] : [null]) {
            const code = source(ref,measure);
            const usesCascades = code.includes('radiance-cascades-worker.js');
            for (const [width,height] of [[480,205],[960,540]]) {
                const options = {width,height,frames,base:!!ref,cascades:!ref && usesCascades};
                const results = await runWorker(page,code,options);
                for (const row of results) console.log(JSON.stringify(row, (_,v) => typeof v === 'number' ? +v.toFixed(3) : v));
            }
        }
    } finally { await browser.close(); }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
