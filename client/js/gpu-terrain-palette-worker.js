// The garden supplies placements, tile masks and authored colour ramps.
// Keep pixel sampling, palette interpolation and lamp falloff on the device.
(function (root) {
    'use strict';
    const lampShader = `
        struct Lamp { center: vec2f, radius: f32, power: f32, color: vec4f }
        @group(0) @binding(0) var<storage, read> lamps: array<Lamp>;
        struct Out {
            @builtin(position) pos: vec4f, @location(0) offset: vec2f, @location(1) color: vec3f
        }
        @vertex fn vertex(@builtin(vertex_index) v: u32, @builtin(instance_index) index: u32) -> Out {
            let item = lamps[index];
            let corner = vec2f(f32(v & 1u),f32(v >> 1u)) * 2.0 - 1.0;
            let position = (item.center + corner * item.radius) * lamps[0].center;
            return Out(vec4f(position * vec2f(2,-2) - vec2f(1,-1),0,1), corner, item.color.rgb * item.power);
        }
        @fragment fn fragment(p: Out) -> @location(0) vec4f {
            let d = min(1.0, dot(p.offset,p.offset));
            return vec4f(p.color * pow(1.0 - d, 2.4) / (1.0 + 2.6*d),1);
        }`;

    // Landscape reads the retained night artwork's half-resolution field
    // as packed RGB. Convert it once per new garden, without GPU readback.
    const packLights = `
        @group(0) @binding(0) var field: texture_2d<f32>;
        @group(0) @binding(1) var<storage, read_write> rgb: array<f32>;
        @compute @workgroup_size(8,8)
        fn pack(@builtin(global_invocation_id) id: vec3u) {
            let size = textureDimensions(field);
            if (any(id.xy >= size)) { return; }
            let color = textureLoad(field,id.xy,0);
            let start = (id.y * size.x + id.x) * 3u;
            rgb[start] = color.r;
            rgb[start + 1u] = color.g;
            rgb[start + 2u] = color.b;
        }`;

    const shader = `
        @group(0) @binding(0) var sheet: texture_2d<f32>;
        @group(0) @binding(1) var overlay: texture_2d<f32>;
        @group(0) @binding(2) var field: texture_2d<f32>;
        @group(0) @binding(3) var<storage, read> cells: array<u32>;
        @group(0) @binding(4) var<storage, read> palette: array<vec2u>;

        @vertex fn vertex(@builtin(vertex_index) v: u32) -> @builtin(position) vec4f {
            return vec4f(f32(v & 1u) * 4.0 - 1.0,f32(v >> 1u) * 4.0 - 1.0,0,1);
        }
        fn swatch(key: u32) -> u32 {
            var i = (key * 2654435761u) >> 23u;
            for (var n = 0u; n < 512u; n++) {
                let item = palette[i];
                if (item.x == key) { return item.y; }
                if (item.x == 0u) { break; }
                i = (i + 1u) & 511u;
            }
            return 0u;
        }
        // Match BurrwoodPalette.shade with the original 8-bit channel values.
        fn night(c: vec3f, key: u32, world: vec2f, tag: u32, light: vec3f) -> vec3f {
            let brightness = max(max(c.x,c.y),c.z);
            let ramp = swatch(key);
            let kind = ramp >> 24u;
            var shade: vec3f;
            var factor = 0.82;
            if (cells[6] == 2u) {
                if (tag == 7u) {
                    shade = c * vec3f(.89,.84,.95);
                    factor = .55;
                } else if ((c.r > 135 && c.r > 1.5*c.g && c.b < 95) || (c.r > 210 && c.g > 140)) {
                    return c;
                } else {
                    shade = c * vec3f(.6,.52,.8) + vec3f(6,5,11);
                    factor = .87;
                }
            } else if (cells[6] == 0u) {
                shade = c * vec3f(.49,.47,.69) + vec3f(c.b*.035,c.b*.048,brightness*.12) + vec3f(6,6,10);
            } else if (tag == 2u && c.b > 105 && c.g > c.r * .87 && c.g > 96 && kind != 1u) {
                shade = c * vec3f(.83,.99,1.1);
                factor = .18;
            } else if (ramp != 0u) {
                let wave = sin(dot(world,vec2f(.021,.01))) + sin(dot(world,vec2f(-.011,.037))) * .45;
                let grove = kind == 5u && world.x < 1376 && world.y < 1280;
                var k = 1.0;
                switch kind {
                    case 1u: { k = .93 + wave * .13; factor = .73; }
                    case 2u: { k = select(.96,1.25,world.y > 1728 && world.y < 2112) + wave * .065; factor = .83; }
                    case 3u: { k = 1.04 + wave * .18; factor = .53; }
                    case 4u, 5u: { k = (.86 + wave * .2) * select(1.0,.64,grove); }
                    default: {}
                }
                shade = vec3f(f32((ramp >> 16u) & 255u),f32((ramp >> 8u) & 255u),f32(ramp & 255u)) * k;
                if (grove) { shade.b += 8; }
            } else {
                let k = brightness / 255.0;
                let flare = max(0.0,k - .69);
                shade = vec3f(4,4,7) + c * vec3f(.29+k*.26+flare*.61,.28+k*.22+flare*.54,.46);
                shade.b += brightness * .055;
                if (tag == 3u && c.g > 130 && c.r > 200) { shade = c * vec3f(.95,.83,.82); }
                if (tag == 1u && c.b > 205 && c.g > 175 && c.r < 140) { shade = vec3f(3,12,31); }
            }
            return shade + (c * vec3f(.81,.83,.67) + vec3f(31,34,44)) * light * factor;
        }
        @fragment fn fragment(@builtin(position) pos: vec4f) -> @location(0) vec4f {
            let uv = vec2i(pos.xy);
            let color = textureLoad(sheet,uv,0);
            if (color.a == 0) { return color; }
            let pixel = uv + vec2i(i32(cells[2]),i32(cells[3]));
            let cell = cells[8u + u32(pixel.y / 16)*cells[4] + u32(pixel.x / 16)];
            let c = round(color.rgb * 255.0 / color.a);
            let key = (u32(c.r) << 16u) | (u32(c.g) << 8u) | u32(c.b);
            let start = cell >> 8u;
            if (start > 0u) {
                for (var i = 1u; i <= cells[start]; i++) {
                    if (cells[start + i] == key) { return vec4f(0); }
                }
            }
            if (cells[5] == 0u) { return color; }
            let world = vec2f(uv + vec2i(i32(cells[0]),i32(cells[1])));
            let light = textureLoad(field,pixel/2,0).rgb;
            var dark = min(vec3f(1),night(c,key,world,cell & 255u,light) / 255.0);
            if (cells[7] == 1u) {
                // Source-atop preserves the original canopy silhouette.
                let top = textureLoad(overlay,pixel,0);
                dark = dark * (1.0 - top.a) + top.rgb;
            }
            return vec4f(mix(color.rgb,dark * color.a,f32(cells[5]) / 256.0),color.a);
        }`;

    // Sample only the eight authored molten inks. The original deck, basalt
    // and cliff pixels remain stationary even when a wave crosses the bank.
    function lavaShader() {
        const inks = [...root.BurrwoodMagma].map(ink => ink + 'u').join(',');
        return `
            @group(0) @binding(0) var gorge: texture_2d<f32>;
            @group(0) @binding(1) var boil: texture_2d<f32>;
            @group(0) @binding(2) var<storage, read> state: vec4f;
            @vertex fn vertex(@builtin(vertex_index) v: u32) -> @builtin(position) vec4f {
                return vec4f(f32(v & 1u) * 4.0 - 1.0, f32(v >> 1u) * 4.0 - 1.0,0,1);
            }
            fn molten(c: vec4f) -> bool {
                let rgb = vec3u(round(c.rgb * 255));
                switch ((rgb.r << 16u) | (rgb.g << 8u) | rgb.b) {
                    case ${inks}: { return true; }
                    default: { return false; }
                }
            }
            fn hash(n: u32) -> f32 { return f32((n ^ 0xbe41u) * 2654435761u) / 4294967296.0; }
            @fragment fn fragment(@builtin(position) pos: vec4f) -> @location(0) vec4f {
                let p = vec2i(pos.xy + state.xy);
                let art = textureLoad(gorge,p,0);
                if (!molten(art)) { return art; }
                let x = f32(p.x);
                let y = f32(p.y);
                let t = state.z;
                let dx = 2.7*sin(y*.11-t*1.89) + 1.4*sin(y*.21+t*.9) + 1.4*sin(x*.085-t*1.35);
                let dy = 1.6*sin(y*.112-t*1.5) + 1.8*sin(x*.1-t*1.72) + 1.2*sin(x*.17+t*.86);
                let uv = p + vec2i(round(vec2f(dx,dy)));
                let shifted = textureLoad(gorge,uv,0);
                let river = select(art, shifted, molten(shifted));
                let cell = p / vec2i(35,29) * vec2i(35,29);
                let id = u32(cell.x) + u32(cell.y)*textureDimensions(gorge).x;
                let large = hash(id*43u) < .4;
                let period = 2500 + hash(id*31u)*2900;
                let index = i32(((state.w + period*hash(id*71u))%period) / select(84.,104.,large));
                if (index >= 10) { return river; }
                let center = cell + vec2i(6,5) + vec2i(vec2f(hash(id)*23,hash(id*17u)*19));
                let local = p-center+vec2i(10,12);
                if (any(local < vec2i(0)) || any(local >= vec2i(20)) ||
                    !molten(textureLoad(gorge,center,0))) { return river; }
                let bubble = textureLoad(boil,local + vec2i(index*20,select(20,0,large)),0);
                return bubble + river * (1.0-bubble.a);
            }`;
    }

    function ramps(swatches) {
        const entries = new Uint32Array(2 * 512);
        const kinds = {grass: 1, road: 2, pond: 3, leaves: 4, autumn: 5};
        for (const [key, [r, g, b, material]] of swatches) {
            let i = Math.imul(key, 2654435761) >>> 23;
            while (entries[i * 2]) i = (i + 1) & 511;
            entries[i * 2] = key;
            entries[i * 2 + 1] = ((kinds[material] || 6) << 24) | (r << 16) | (g << 8) | b;
        }
        return entries;
    }

    function contains(rect, x, y) {
        return x >= rect.x && y >= rect.y && x < rect.x + rect.w && y < rect.y + rect.h;
    }

    function materialGrid(patch, x, y, opacity, high, cutouts) {
        const {mask, stride, ox, oy} = patch;
        // The header stores world origin, offset into the retained tile grid
        // and shading parameters. Each cell has a tag and optional cutout list.
        const cells = [x, y, x-ox, y-oy, stride, Math.round(opacity * 256), patch.hot ? 2 : +patch.outdoor, +high, ...mask];
        if (cutouts.length) {
            const lists = new Map();
            for (let i = 0; i < mask.length; i++) {
                const px = ox + i % stride * 16, py = oy + Math.floor(i / stride) * 16;
                const keys = cutouts.filter(area => contains(area, px, py) && !area.exclude?.some(h => contains(h, px, py)))
                    .flatMap(a => a.colors.map(([r,g,b]) => r * 65536 + g * 256 + b));
                if (!keys.length) continue;
                const id = keys.join(',');
                if (!lists.has(id)) {
                    lists.set(id, cells.length);
                    cells.push(keys.length, ...keys);
                }
                cells[8 + i] |= lists.get(id) << 8;
            }
        }
        return Uint32Array.from(cells);
    }

    class GpuTerrainPalette {
        constructor(gpu) {
            this.gpu = gpu;
            this.buffers = new Map();
            this.cache = new Map();
            this.pipeline = (label, code, blend, topology = 'triangle-list') => {
                const module = gpu.device.createShaderModule({label, code});
                return gpu.device.createRenderPipeline({layout:'auto', vertex:{module, entryPoint:'vertex'},
                    fragment:{module, entryPoint:'fragment', targets:[{format:'rgba8unorm', blend}]}, primitive:{topology}});
            };
            this.shade = this.pipeline('Burrwood original palette', shader);
            const add = {srcFactor:'one',dstFactor:'one'};
            this.lamps = this.pipeline('Burrwood garden lamps', lampShader, {color:add, alpha:add}, 'triangle-strip');
        }

        reset() {
            for (const {field, overlay} of this.cache.values()) {
                field?.destroy();
                overlay?.destroy();
            }
            this.cache.clear();
            this.packed?.field.buffer.destroy();
            this.packed = undefined;
        }

        upload(name, values) {
            let buffer = this.buffers.get(name);
            if (!buffer || buffer.size < values.byteLength) {
                buffer?.destroy();
                buffer = this.gpu.device.createBuffer({label:name, size:values.byteLength * 2,
                    usage:GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST});
                this.buffers.set(name, buffer);
            }
            this.gpu.device.queue.writeBuffer(buffer, 0, values);
            return {buffer};
        }

        render(target, pipeline, resources, count) {
            const {gpu} = this;
            const group = gpu.device.createBindGroup({layout:pipeline.getBindGroupLayout(0),
                entries:resources.map((resource, binding) => ({resource,binding}))});
            const pass = gpu.encoder.beginRenderPass({label:target.label, colorAttachments:[{
                view:target.createView(), loadOp:'clear',clearValue:[0,0,0,0],storeOp:'store'}]});
            pass.setPipeline(pipeline);
            pass.setBindGroup(0,group);
            if (count === undefined) pass.draw(3);
            else pass.draw(4,count,0,1);
            pass.end();
            gpu.draws++;
        }

        irradiance(patch) {
            const name = patch.layer + 'Illumination';
            const {lights, W, H} = patch;
            const width = Math.ceil(W / 2), height = Math.ceil(H / 2);
            const values = new Float32Array(8 * (1 + lights.length));
            values.set([1 / (width * 2), 1 / (height * 2)]);
            lights.forEach(({x, y, r, power, c}, i) =>
                values.set([x+1, y+1, r, power, c[0]/255, c[1]/255, c[2]/255, 0], (i+1)*8));
            const prior = this.cache.get(patch.layer)?.field;
            const sameSize = prior?.width === width && prior.height === height;
            if (!sameSize) prior?.destroy();
            const field = sameSize ? prior : this.gpu.allocate(name,width,height);
            this.render(field,this.lamps,[this.upload(name,values)],lights.length);
            return field;
        }

        apply(frame, input, id, art) {
            const {gpu} = this;
            const {x, y, texture, entries} = art;
            const high = id === 'high', cutouts = high ? [] : input.cutouts || [];
            const garden = root.BurrwoodGarden;
            const active = id !== 'animation' && frame.extensions?.['burrwood-night'] && garden?.ready && frame.scene;
            const light = root.BurrwoodLight;
            const opacity = active ?
                light.nightOpacity(light.daylightAt(frame.scene,frame.clock,frame.atmosphere?.daylight)) : 0;
            if (id !== 'animation') {
                frame.nightOpacity = opacity;
                frame.prelit = opacity ? light.prelitWeight(opacity, frame.view.snowDepth) : 0;
            }
            if (!opacity && !cutouts.length) return texture;
            const {width, height} = gpu;
            const key = JSON.stringify([frame.scene?.id, !!opacity, cutouts, frame.lightOptions?.emissiveGlow]);
            const prior = this.cache.get(id);
            const same = prior && prior.key === key && prior.lights === input.lights && prior.art.replaces === art.replaces;
            if (same && prior.art === art && prior.opacity === opacity) return prior.texture;

            // Reuse pinned garden artwork, the material grid and light texture
            // while scrolling. Only camera and blend parameters change per step.
            const previous = prior?.patch;
            const reuse = same && prior.art.entries === entries && prior.art.emitters === input.lightEmittingTiles &&
                prior.art.texture === texture && x >= previous.ox && y >= previous.oy &&
                x + width <= previous.ox + previous.W && y + height <= previous.oy + previous.H;
            let patch;
            if (reuse) {
                patch = previous;
                patch.grid.set([x,y,x-patch.ox,y-patch.oy]);
                patch.grid[5] = Math.round(opacity*256);
            } else {
                const ox = Math.floor(x/16)*16 - 32, oy = Math.floor(y/16)*16 - 32;
                const canvas = {width:width + 80, height:height + 80};
                const stride = Math.ceil(canvas.width / 16);
                patch = opacity ? garden.layout({layer:id, canvas, x:ox, y:oy, scene:frame.scene, tiles:entries,
                    lights:input.lights || [], tileLights:art.lights, emissiveGlow:frame.lightOptions?.emissiveGlow !== false})
                    : {ox, oy, stride, W:canvas.width, H:canvas.height, mask:new Uint8Array(stride * Math.ceil(canvas.height / 16))};
                if (opacity) {
                    const name = id + 'Garden';
                    const batch = new root.GpuActorBatch(gpu,name);
                    batch.scale(width/patch.W,height/patch.H);
                    garden.paintGarden(batch,patch);
                    const overlay = prior?.overlay;
                    const correctSize = overlay?.width === patch.W && overlay.height === patch.H;
                    if (!correctSize) overlay?.destroy();
                    patch.overlay = gpu.flush(name,correctSize ? overlay : gpu.allocate(name,patch.W,patch.H));
                    if (!high) garden.projectReflections(patch);
                    patch.field = this.irradiance(patch);
                }
                patch.grid = materialGrid(patch,x,y,opacity,high,cutouts);
            }
            if (!this.ramps || (!this.hasRamps && root.BurrwoodPalette)) {
                this.hasRamps = !!root.BurrwoodPalette;
                this.ramps = this.upload('Palette ramps',ramps(root.BurrwoodPalette?.swatches || []));
            }
            const grid = this.upload(id + 'Grid', reuse ? patch.grid.subarray(0,8) : patch.grid);
            const result = gpu.texture(id + 'Shaded');
            this.render(result,this.shade,[texture.createView(),(patch.overlay || gpu.white).createView(),
                (patch.field || gpu.white).createView(),grid,this.ramps]);
            this.cache.set(id,{key, art, patch, opacity, texture:result, lights:input.lights,
                field:patch.field ?? prior?.field, overlay:patch.overlay ?? prior?.overlay});
            return result;
        }

        lightLandscape(landscape, opacity) {
            const patch = this.cache.get('background')?.patch;
            if (!patch?.field) return;
            if (this.packed?.patch !== patch) {
                const {gpu} = this, {device} = gpu;
                this.pack ||= device.createComputePipeline({layout:'auto',compute:{entryPoint:'pack',
                    module:device.createShaderModule({label:'Landscape night lighting',code:packLights})}});
                const {width, height} = patch.field;
                const size = width * height * 3 * Float32Array.BYTES_PER_ELEMENT;
                const previous = this.packed?.field.buffer;
                if (previous?.size !== size) previous?.destroy();
                const buffer = previous?.size === size ? previous :
                    device.createBuffer({label:'Landscape light samples', size, usage:GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC});
                const group = device.createBindGroup({layout:this.pack.getBindGroupLayout(0), entries:[
                    {binding:0,resource:patch.field.createView()}, {binding:1,resource:{buffer}}
                ]});
                const pass = gpu.encoder.beginComputePass();
                pass.setPipeline(this.pack);
                pass.setBindGroup(0,group);
                pass.dispatchWorkgroups(Math.ceil(width/8),Math.ceil(height/8));
                pass.end();
                this.packed = {patch, field:{buffer, ox:patch.ox, oy:patch.oy, pitch:width}};
            }
            landscape.setNightLighting(this.packed.field, opacity, patch.paintTrees);
        }

        garden(frame, x, y) {
            const data = frame.extensions?.['burrwood-night'], garden = root.BurrwoodGarden;
            if (!data || !garden?.ready) return;
            const view = {...frame.view, cameraX:x, cameraY:y};
            const animate = !view.reducedMotion && view.ambienceEnabled !== false;
            const batch = new root.GpuActorBatch(this.gpu,'ground');
            if (view.sceneId === garden.orchard && garden.gorge) {
                const top = y - garden.orchardY*16;
                if (animate && garden.boil) {
                    const {gpu} = this;
                    this.lava ||= this.pipeline('Burrwood lava', lavaShader());
                    const t = view.parallaxTime;
                    const params = this.upload('Lava', new Float32Array([x,top,Math.floor(t/50)/20,t]));
                    const river = gpu.texture('Lava');
                    this.render(river,this.lava,[gpu.image(garden.gorge).createView(),gpu.image(garden.boil).createView(),params]);
                    batch.drawImage(river,0,0);
                } else batch.drawImage(garden.gorge,-x,-top);
                garden.drawBotanicals(batch,view,animate);
            }
            if ((view.sceneId === 407 || view.sceneId === garden.orchard) && frame.nightOpacity !== 1) garden.drawLandings(batch,view);
            const patch = this.cache.get('background')?.patch;
            if (frame.nightOpacity && patch?.overlay) {
                frame.nightGarden = {overlay:patch.overlay, ox:patch.ox, oy:patch.oy};
                batch.save();
                batch.globalAlpha = frame.nightOpacity;
                batch.drawImage(patch.overlay,patch.ox-x,patch.oy-y);
                batch.translate(patch.ox-x,patch.oy-y);
                if (animate) garden.effects(batch,patch,view,frame.nightOpacity);
                batch.restore();
            }
            garden.drawCrystalGlints(batch,data.crystals,view,animate);
        }
    }
    root.GpuTerrainPalette = GpuTerrainPalette;
})(self);
