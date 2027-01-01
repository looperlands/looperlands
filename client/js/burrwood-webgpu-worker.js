// Generate the landscape in the renderer worker before any retained props or actors.
// Both backends keep their own game entities, lighting and presentation passes.
(() => {
    importScripts('burrwood-trees.js', 'burrwood-landscape.js');
    if (!self.BurrwoodWind) importScripts('burrwood-wind-worker.js');
    if (!self.WaterSurfaces) importScripts('watersurfaces.js');
    if (!self.BurrwoodLight) importScripts('burrwood-light-worker.js');
    const count = 16384;
    let engine, visit, mask;
    const report = state => self.postMessage({type: 'burrwoodGPU', ...state});
    function release() {
        const device = visit?.device;
        visit = null;
        engine?.clear();
        engine = mask = null;
        device?.destroy();
    }
    function stop(error) {
        if (!visit) return;
        release();
        console.warn('Burrwood WebGPU', error);
        report({phase: 'failed', reason: error?.message?.slice(0, 115) || 'WebGPU unavailable'});
    }
    self.addEventListener('message', ({data}) => {
        if (data.type === 'burrwoodGPURelease') return release();
        if (data.type !== 'burrwoodGPULandscape') return;
        // A map change can race device creation and compilation.
        const current = visit = {};
        const fail = error => {if (visit === current) stop(error);};
        prepare(current, data, fail).catch(fail);
    });

    // Keep the structural trim. Mark blue corners as river, distinct from
    // transparent land and the translucent shade cast along the sides.
    function bridgeMask(tileset) {
        if (mask.deck) return mask.deck;
        const width = 64 * 16, height = 28 * 16, scale = tileset.width / width;
        const canvas = new OffscreenCanvas(width, height);
        const ctx = canvas.getContext('2d', {willReadFrequently: true});
        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(tileset, 0, 174 * 16 * scale, tileset.width, height * scale, 0, 0, width, height);
        const pixels = ctx.getImageData(0, 0, width, height).data;
        for (let i = 0; i < pixels.length; i += 4) {
            const water = pixels[i + 2] > pixels[i] && pixels[i + 1] > pixels[i];
            if (water) pixels[i + 3] = 0;
        }
        mask.deck = {width, height, coverage: pixels};
        return mask.deck;
    }

    // At Seven Falls the original pads are painted into the opaque pool.
    // Reuse the game's transparent pad tiles at the two banks of the new pool.
    const fallsPads = [
        [1899, 14, 17], [1901, 30, 11], [1900, 43, 21], [1902, 55, 13], [1899, 73, 26],
        [1902, 232, 24], [1900, 246, 14], [1901, 255, 7], [1899, 273, 17]
    ];
    function drawFallsPads(ctx, sheet, view) {
        const size = sheet.width / 64;
        const left = 123 * 16 + Math.round(-view.cameraX), top = 538 * 16 + Math.round(-view.cameraY);
        for (const [gid, x, y] of fallsPads) {
            const column = (gid - 1) % 64, row = Math.floor((gid - 1) / 64);
            ctx.drawImage(sheet, column * size, row * size, size, size, left + x - 8, top + y - 8, 16, 16);
        }
    }

    async function prepare(current, data, fail) {
        const shared = self.GpuWorld?.deviceReady;
        const adapter = shared ? null : await navigator.gpu?.requestAdapter();
        if (visit !== current) return;
        if (!shared && (!adapter || adapter.info?.isFallbackAdapter)) throw new Error('WebGPU hardware acceleration unavailable');
        const device = await (shared || adapter.requestDevice());
        if (!device) throw new Error('WebGPU device unavailable');
        if (visit !== current) {if (!shared) device.destroy(); return;}
        if (!shared) {
            current.device = device;
            device.addEventListener('uncapturederror', event => fail(event.error));
            device.lost.then(info => fail(new Error('GPU lost: ' + info.message)));
        }
        // Literal worker-relative URLs let the production build validate the full shader set.
        const shaderFiles = [
            'burrwood-webgpu.wgsl', 'burrwood-meadow.wgsl', 'burrwood-river.wgsl', 'burrwood-trees.wgsl',
            'burrwood-botany.wgsl', 'burrwood-mycelium.wgsl', 'burrwood-falls.wgsl', 'burrwood-jump.wgsl',
            'burrwood-birds.wgsl', 'burrwood-steps.wgsl', 'burrwood-puddles.wgsl', 'burrwood-landscape.wgsl'
        ];
        const shaders = await Promise.all(shaderFiles.map(async file => {
            const response = await fetch(file);
            if (!response.ok) throw new Error('Could not load shader ' + file);
            return response.text();
        }));
        if (visit !== current) return;
        const module = device.createShaderModule({label: 'Burrwood | Landscape',
            code: [self.BurrwoodWind.wgsl, ...shaders].join('\n')});
        const info = await module.getCompilationInfo();
        if (visit !== current) return;
        const errors = info.messages.filter(m => m.type === 'error');
        if (errors.length) throw new Error(errors.map(e => e.lineNum + ': ' + e.message).join(' / '));
        const format = navigator.gpu.getPreferredCanvasFormat();
        const compute = entryPoint => device.createComputePipelineAsync({
            label: entryPoint, layout: 'auto', compute: {module, entryPoint}
        });
        const additive = {operation: 'add', srcFactor: 'one', dstFactor: 'one'};
        const draw = (entryPoint, output = format, vertex = 'full', blend) => device.createRenderPipelineAsync({
            label: entryPoint, layout: 'auto', vertex: {module, entryPoint: vertex},
            fragment: {module, entryPoint, targets: [{format: output, blend}]}
        });
        const hdr = 'rgba16float';
        const over = {color: {srcFactor: 'src-alpha', dstFactor: 'one-minus-src-alpha'},
            alpha: {srcFactor: 'one', dstFactor: 'one-minus-src-alpha'}};
        const [waves, swarm, terrain, light, sparks, blur, finish, landscape, trunks, crowns, reflections, forage, birds] = await Promise.all([
            compute('waves'), compute('swarm'), draw('terrain'), draw('light', hdr),
            draw('spark', hdr, 'point', {color: additive, alpha: additive}), draw('blur', hdr), draw('finish'),
            draw('landscape'), draw('trunks', format, 'woodlandVertex', over), draw('crowns', format, 'woodlandVertex', over),
            draw('reflectedCrowns', 'rgba8unorm', 'reflectedTreeVertex', over),
            compute('forage'), draw('songbird', format, 'birdVertex', over)
        ]);
        if (visit !== current) return;
        const plan = self.BurrwoodLandscape.plan(data);
        if (plan.treeCount) {
            const {preparePlums} = await import('./burrwood-plum-atlas.mjs');
            if (visit !== current) return;
            plan.plums = await preparePlums(device, plan.models, plan.treeCount, data.plumForest);
            if (visit !== current) return;
        }
        mask = plan;
        const infoDevice = adapter?.info ?? device.adapterInfo;
        const name = [infoDevice?.vendor, infoDevice?.architecture].filter(Boolean).join(' ') || 'WebGPU';
        engine = new Garden(device, format, {module, waves, swarm, terrain, light, sparks, blur, finish, landscape, trunks, crowns, reflections, forage, birds}, name);
    }

    function surface(device, format, width, height, alphaMode = 'opaque', gpu) {
        if (gpu) {
            const texture = device.createTexture({label: 'Burrwood landscape', format, size: [width, height],
                usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING});
            return {texture, view: () => texture.createView(), release: () => texture.destroy()};
        }
        const canvas = new OffscreenCanvas(width, height);
        const context = canvas.getContext('webgpu');
        if (!context) throw new Error('WebGPU canvas unavailable in the game worker');
        context.configure({device, format, alphaMode});
        return {canvas, view: () => context.getCurrentTexture().createView(), release: () => context.unconfigure()};
    }

    function bind(device, pipeline, inputs) {
        return device.createBindGroup({
            layout: pipeline.getBindGroupLayout(0),
            entries: Object.entries(inputs).map(([binding, resource]) => ({binding: Number(binding), resource}))
        });
    }

    function render(encoder, view, pipeline, group, extra, instances, firstInstance = 0) {
        const pass = encoder.beginRenderPass({colorAttachments: [
            {view, loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 0]}
        ]});
        pass.setPipeline(pipeline);
        pass.setBindGroup(0, group);
        if (instances === undefined) pass.draw(3);
        else pass.draw(6, instances, 0, firstInstance);
        if (extra) {
            pass.setPipeline(extra.pipeline);
            pass.setBindGroup(0, extra.group);
            pass.draw(6, extra.instances);
        }
        pass.end();
    }

    class Garden {
        constructor(device, format, pipelines, name) {
            this.device = device;
            this.format = format;
            this.p = pipelines;
            this.name = name;
            this.time = 0;
            this.age = 100;
            this.resources = [];
            // Scene.trout starts on the next vec4 boundary after directSun at index 88.
            const troutOffset = 92;
            const koiOffset = troutOffset + 9 * 8;
            const diveOffset = koiOffset + 3 * 4;
            const boundsOffset = diveOffset + 4;
            this.uniforms = new Float32Array(boundsOffset + 4);
            this.footprints = this.uniforms.subarray(32, 64);
            this.night = this.uniforms.subarray(64, 68);
            this.flights = this.uniforms.subarray(troutOffset,koiOffset);
            this.koi = this.uniforms.subarray(koiOffset,diveOffset);
            this.strike = this.uniforms.subarray(diveOffset,boundsOffset);
            this.bounds = this.uniforms.subarray(boundsOffset);
        }

        clear() {
            for (const resource of this.resources) resource.destroy();
            this.resources.length = 0;
            for (const target of [this.base, this.halo, this.land, this.plants, this.trunks, this.crowns]) target?.release();
        }

        resize(width, height, tileset, padding, gpu) {
            this.clear();
            this.gpu = gpu;
            const {device, format, p} = this;
            this.width = width;
            this.height = height;
            this.mask = mask;
            this.tileset = tileset;
            this.last = null;
            this.phase = 0;
            const make = mode => surface(device, format, width, height, mode, gpu);
            this.base = make();
            this.halo = make();
            this.land = make('premultiplied');
            this.plants = make('premultiplied');
            this.trunks = make('premultiplied');
            this.crowns = make('premultiplied');
            const image = target => target.texture || target.canvas;
            this.layers = {ground: image(this.land), plants: image(this.plants), trunks: image(this.trunks), canopy: image(this.crowns),
                ...(gpu && {resolve: view => this.resolveGround(view), halo: this.halo.texture,
                    roadMaterials: source => this.roadMaterials(source)}),
                troutHits: [], koi: this.koi,
                treeSites: mask.models.subarray(0, mask.treeCount * 4),
                branches: this.uniforms.subarray(72,88),
                ocean: true, puddles: true, lights: [], handledSteps: new Set(), replaces: mask.replaces,
                setNightLighting: (field, opacity, paintTrees) => {
                    try {this.setNightLighting(field, opacity, paintTrees);} catch (error) {stop(error);}
                },
                render: mirror => {try {engine?.renderLandscape(mirror);} catch (error) {stop(error);}},
                replacesEffect: id => /^trout[0-5]$/.test(id)};
            const buffer = (size, usage = GPUBufferUsage.STORAGE) => {
                const b = device.createBuffer({size, usage});
                this.resources.push(b);
                return {buffer: b};
            };
            const texture = (w, h, kind, usage) => {
                const t = device.createTexture({size: [w, h], format: kind, usage: usage | GPUTextureUsage.TEXTURE_BINDING});
                this.resources.push(t);
                return t;
            };
            const target = GPUTextureUsage.RENDER_ATTACHMENT;
            this.source = texture(width, height, 'rgba8unorm', target | GPUTextureUsage.COPY_DST);
            const map = texture(mask.width, mask.height, 'rgba8sint', GPUTextureUsage.COPY_DST);
            device.queue.writeTexture({texture: map}, mask.surface, {bytesPerRow: mask.width * 4}, [mask.width, mask.height]);
            this.radiance = texture(width, height, 'rgba16float', target).createView();
            this.diffuse = texture(Math.ceil(width / 2), Math.ceil(height / 2), 'rgba16float', target).createView();
            const params = buffer(this.uniforms.byteLength, GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST);
            this.params = params.buffer;
            const particles = buffer(count * 32);
            const land = texture(mask.width, mask.height, 'rg16uint', GPUTextureUsage.COPY_DST);
            device.queue.writeTexture({texture: land}, mask.terrain, {bytesPerRow: mask.width * 4}, [mask.width, mask.height]);
            const deck = bridgeMask(tileset);
            const bridges = texture(deck.width, deck.height, 'rgba8unorm', GPUTextureUsage.COPY_DST);
            device.queue.writeTexture({texture: bridges}, deck.coverage, {bytesPerRow: deck.width * 4}, [deck.width, deck.height]);
            this.treeCount = mask.treeCount;
            this.uniforms.set(mask.village, 28);
            const models = buffer(Math.max(16, mask.models.byteLength), GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST);
            if (mask.models.length) device.queue.writeBuffer(models.buffer, 0, mask.plums?.drawModels ?? mask.models);
            this.modelBuffer = models.buffer;
            // The night palette bakes one RGB light sample per 2×2 art pixels.
            const samples = Math.ceil((width + padding) / 2) * Math.ceil((height + padding) / 2);
            const lights = buffer(samples * 3 * Float32Array.BYTES_PER_ELEMENT, GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST);
            this.lightField = lights.buffer;
            this.lastField = null;
            this.treeCanvas = null;
            this.garden = texture(width + padding, height + padding, 'rgba8unorm', target | GPUTextureUsage.COPY_DST);
            this.plums = mask.plums?.create(buffer, texture);
            const blooms = this.plums?.view ?? texture(1, 1, 'rgba8unorm', target).createView();
            const treeInputs = {0: params, 10: models, 14: lights, 15: this.garden.createView(), 17: blooms};
            // Read the six original flowers straight from this map's tilesheet.
            const {first, columns, rows} = mask.ferns;
            const size = tileset.width / 64;
            const crop = [(first - 1) % 64 * size, Math.floor((first - 1) / 64) * size];
            const ferns = texture(columns * 16, rows * 16, 'rgba8unorm', target | GPUTextureUsage.COPY_DST);
            if (size === 16) {
                device.queue.copyExternalImageToTexture({source: tileset, origin: crop}, {texture: ferns}, [columns * 16, rows * 16]);
            } else {
                const strip = new OffscreenCanvas(columns * 16, rows * 16);
                const ctx = strip.getContext('2d');
                ctx.imageSmoothingEnabled = false;
                ctx.drawImage(tileset, ...crop, columns * size, rows * size, 0, 0, strip.width, strip.height);
                device.queue.copyExternalImageToTexture({source: strip}, {texture: ferns}, [strip.width, strip.height]);
            }
            this.woods = bind(device, p.trunks, {...treeInputs, 16: ferns.createView()});
            this.leaves = bind(device, p.crowns, treeInputs);
            this.reflections = bind(device, p.reflections, treeInputs);
            const fields = [buffer(width * height * 8), buffer(width * height * 8)];
            const ground = this.source.createView(), water = map.createView();
            this.groups = fields.map((previous, i) => {
                const next = fields[1 - i];
                return {
                    waves: bind(device, p.waves, {0: params, 2: water, 3: previous, 4: next}),
                    landscape: bind(device, p.landscape, {0: params, 2: water, 3: next, 9: land.createView(), 11: bridges.createView(), 14: lights})
                };
            });
            this.terrain = bind(device, p.terrain, {0: params, 1: ground});
            this.light = bind(device, p.light, {0: params, 1: ground});
            this.swarm = bind(device, p.swarm, {0: params, 5: particles});
            this.sparks = {pipeline: p.sparks, group: bind(device, p.sparks, {0: params, 6: particles}), instances: count};
            const flock = buffer(mask.birds.byteLength, GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST);
            device.queue.writeBuffer(flock.buffer, 0, mask.birds);
            this.forage = bind(device, p.forage, {0: params, 12: flock});
            this.birds = {pipeline: p.birds, group: bind(device, p.birds, {0: params, 13: flock, 14: lights}), instances: mask.birds.length / 8};
            this.blur = bind(device, p.blur, {7: this.radiance});
            this.finish = bind(device, p.finish, {0: params, 7: this.radiance, 8: this.diffuse});
        }

        roadMaterials(source) {
            const {gpu, device, p} = this;
            p.roadMaterials ??= device.createRenderPipeline({layout:'auto',
                vertex:{module:p.module, entryPoint:'full'},
                fragment:{module:p.module, entryPoint:'roadMaterials', targets:[{format:'rgba8unorm'}]}});
            const target = gpu.texture('surfaceRoads');
            const group = bind(device,p.roadMaterials,{0:{buffer:this.params},1:source.createView()});
            render(gpu.encoder,target.createView(),p.roadMaterials,group);
            gpu.draws++;
            return target;
        }

        setNightLighting(field, opacity, paintTrees) {
            const {width, height} = this.garden;
            if (field !== this.lastField && this.gpu) {
                // Both palette producers and consumers belong to the same frame.
                // Keep ordering in the command encoder, with no CPU readback.
                const gpu = this.gpu;
                gpu.encoder.copyBufferToBuffer(field.buffer, 0, this.lightField, 0, field.pitch * Math.ceil(height / 2) * 12);
                const trees = new self.GpuActorBatch(gpu, 'treeGarden');
                trees.scale(gpu.width / width, gpu.height / height);
                paintTrees(trees);
                gpu.flush('treeGarden', this.garden);
            } else if (field !== this.lastField) {
                const canvas = this.treeCanvas ??= new OffscreenCanvas(width, height);
                const ctx = canvas.getContext('2d');
                ctx.clearRect(0, 0, width, height);
                paintTrees(ctx);
                this.device.queue.writeBuffer(this.lightField, 0, field.irradiance);
                this.device.queue.copyExternalImageToTexture({source: canvas}, {texture: this.garden, premultipliedAlpha: true},
                    [width, height]);
            }
            this.lastField = field;
            this.night[0] = field.ox;
            this.night[1] = field.oy;
            this.night[2] = field.pitch;
            this.night[3] = opacity;
        }

        step(view, data) {
            const {parallaxTime: now, sceneId, player, reducedMotion} = view;
            const x = -Math.round(-view.cameraX), y = -Math.round(-view.cameraY);
            const px = player.x + 8, py = player.y + 12;
            const prev = this.last;
            const reset = !prev || prev.sceneId !== sceneId || now - prev.now > 350 ||
                Math.hypot(px - prev.px, py - prev.py) > 90;
            const dt = reducedMotion ? 0 : reset ? 1 / 60 : Math.max(.001, Math.min(.05, (now - prev.now) / 1000));
            const dx = reset ? 0 : x - prev.x, dy = reset ? 0 : y - prev.y;
            const vx = reset || !dt ? 0 : (px - prev.px) / dt;
            const vy = reset || !dt ? 0 : (py - prev.py) / dt;
            self.BurrwoodLandscape.packTrout(mask.trout, this.time, this.time + dt, this.flights, this.layers.troutHits);
            this.time += dt;
            // Only a completed night palette for this frame may turn the field on.
            this.night[3] = 0;
            if (reset || reducedMotion) this.age = 100;
            const newCast = data.cast && data.cast !== this.cast && !reducedMotion;
            this.cast = data.cast;
            const before = this.age;
            this.age = newCast ? 0 : this.age + dt;
            const impact = before < .72 && this.age >= .72;
            const point = data.target, aim = data.aim;
            const u = this.uniforms;
            u.set([this.width, this.height, x, y, px, py, vx, vy,
                this.time, dt, view.daylight ?? self.BurrwoodLight.daylightAt(view.scene, view.worldTime), view.storm || 0,
                point?.x ?? px, point?.y ?? py, this.age, Number(impact),
                aim ? x + aim.x * this.width : px, aim ? y + aim.y * this.height : py, Number(!!aim), data.elements,
                dx, dy, Number(reset), Number(sceneId === 975),
                count, Number(reducedMotion), Number(sceneId === 206), data.cast]);
            this.last = {x, y, px, py, now, sceneId};
        }

        landscape(data, view) {
            this.ready = false;
            if (!data.enabled || !mask || view.mapId !== 'burrwood' || !view.player) return;
            // Temporary scenery (e.g. Tumble's cleared pitch) takes precedence over generated tiles.
            if (view.tileAppearance.some(({x, y, from}) => mask.replaces({tileid: from - 1, cellid: y * mask.width + x}))) return;
            const {viewportWidth: width, viewportHeight: height} = view;
            if (!width || !height) return;
            // The atlas clips small, centred rooms so neighbouring interiors stay hidden.
            if (width > view.scene.width * 16 || height > view.scene.height * 16) return;
            if (width !== this.width || height !== this.height || mask !== this.mask || view.gpu !== this.gpu) {
                this.resize(width, height, view.tileset, view.terrainPadding, view.gpu);
            }
            this.step(view, data);
            self.BurrwoodLandscape.packSteps(mask, view.footsteps, this.footprints, this.layers.handledSteps);
            const suspended = view.simulation?.focus === 'all' || view.simulation?.focus === 'lanterns';
            const outside = view.simulation && view.scene.weatherExposure === 'outdoor';
            this.motes = view.scene.gpuEffects?.fireflies !== false;
            const breeze = this.layers.breeze = outside && view.scene.gpuEffects?.wind !== false ? new self.BurrwoodWind(view,view.weather) : undefined;
            this.layers.branches.fill(0);
            this.layers.directSun = 0;
            const scene = view.scene;
            this.bounds.set([scene.x,scene.y,scene.x+scene.width,scene.y+scene.height]);
            this.koi.fill(0);
            this.layers.dive = undefined;
            this.layers.shelter = 0;
            this.uniforms[70] = -1;
            if (suspended || view.simulation?.focus === 'foliage') breeze?.write(this.uniforms,68);
            self.BurrwoodLandscape.swingLamps(mask, this.uniforms, view.lightEmittingTiles?.[9344], this.layers.lights, suspended,
                suspended ? breeze : undefined);
            this.layers.casterOffsets = suspended ? mask.casterOffsets : undefined;
            if (mask.pendulums.length) {
                this.device.queue.writeBuffer(this.modelBuffer, mask.pendulums.byteOffset, mask.pendulums);
            }
            return this.layers;
        }

        renderLandscape(mirror) {
            const {p, device, groups, phase, width, height} = this;
            this.uniforms[88] = this.layers.directSun;
            this.uniforms[89] = this.layers.shelter;
            const dive = this.layers.dive;
            this.strike.fill(0);
            if (dive) {
                const force = Math.max(0, Math.min(1, (dive.t+.15)/.17, (.85-dive.t)/.64));
                this.strike.set([dive.x,dive.y,force]);
            }
            device.queue.writeBuffer(this.params, 0, this.uniforms);
            const commands = this.gpu?.encoder ?? device.createCommandEncoder();
            const pass = commands.beginComputePass();
            pass.setPipeline(p.waves);
            pass.setBindGroup(0, groups[phase].waves);
            pass.dispatchWorkgroups(Math.ceil(width / 8), Math.ceil(height / 8));
            // The local Starfall demo uses particles beyond the 48 ambient motes.
            this.sparks.instances = this.age <= 7 ? count : this.motes ? 48 : 0;
            if (this.sparks.instances) {
                pass.setPipeline(p.swarm);
                pass.setBindGroup(0, this.swarm);
                pass.dispatchWorkgroups(Math.ceil(this.sparks.instances / 128));
            }
            pass.setPipeline(p.forage);
            pass.setBindGroup(0, this.forage);
            pass.dispatchWorkgroups(Math.ceil(this.birds.instances / 32));
            pass.end();
            render(commands, this.land.view(), p.landscape, groups[phase].landscape);
            this.plums?.render(commands, this.uniforms, !!mirror);
            const firstPlant = this.treeCount + mask.posts.length;
            render(commands, this.plants.view(), p.trunks, this.woods, null,
                mask.models.length / 4 - firstPlant, firstPlant);
            render(commands, this.trunks.view(), p.trunks, this.woods, null, this.treeCount);
            render(commands, this.crowns.view(), p.crowns, this.leaves, null, firstPlant);
            if (mirror) render(commands, mirror.createView(), p.reflections, this.reflections, null, this.treeCount);
            if (!this.gpu) device.queue.submit([commands.finish()]);
            this.phase = 1 - phase;
            this.ready = true;
        }

        update(ctx, view) {
            if (!this.ready) return;
            if (view.sceneId === 206) drawFallsPads(ctx, this.tileset, view);
            const {device, width, height, p} = this;
            device.queue.copyExternalImageToTexture({source: ctx.canvas}, {texture: this.source}, [width, height]);
            const commands = device.createCommandEncoder();
            this.finishGround(commands);
            device.queue.submit([commands.finish()]);
            ctx.drawImage(this.base.canvas, 0, 0);
            this.announce();
        }

        resolveGround(view) {
            if (!this.ready) return;
            const {gpu, width, height} = this;
            if (view.sceneId === 206) {
                drawFallsPads(new self.GpuActorBatch(gpu, 'pads'), this.tileset, view);
                gpu.flush('pads', gpu.texture('ground'), true);
            }
            gpu.encoder.copyTextureToTexture({texture: gpu.texture('ground')}, {texture: this.source}, [width, height]);
            this.finishGround(gpu.encoder);
            gpu.draw('resolved', this.base.texture, 0, 0, width, height, 0, 0, width, height);
            gpu.flush('resolved', gpu.texture('ground'));
            this.announce();
        }

        finishGround(commands) {
            const {p} = this;
            render(commands, this.base.view(), p.terrain, this.terrain, this.birds);
            render(commands, this.radiance, p.light, this.light, this.sparks);
            render(commands, this.diffuse, p.blur, this.blur);
            render(commands, this.halo.view(), p.finish, this.finish);
        }

        announce() {
            if (!this.announced) {
                this.announced = true;
                this.device.queue.onSubmittedWorkDone().then(() => {
                    if (engine === this) report({phase: 'active', adapter: this.name, trees: this.treeCount});
                }).catch(error => {if (engine === this) stop(error);});
            }
        }

        shine(ctx, data, view) {
            if (!this.ready || !data.enabled || view.mapId !== 'burrwood') return;
            ctx.globalCompositeOperation = 'screen';
            ctx.imageSmoothingEnabled = false;
            ctx.drawImage(this.halo.canvas, 0, 0, this.width * view.scale, this.height * view.scale);
        }
    }

    self.RendererExtensions.register('burrwood-webgpu', {
        layer: 'foreground',
        terrainLayers(data, view) {
            try {return engine?.landscape(data, view);} catch (error) {stop(error);}
        },
        drawGround(ctx, data, view) {
            try {engine?.update(ctx, view);} catch (error) {stop(error);}
        },
        draw(ctx, data, view) {
            try {engine?.shine(ctx, data, view);} catch (error) {stop(error);}
        }
    });
})();
