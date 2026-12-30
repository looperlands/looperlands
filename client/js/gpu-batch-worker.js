// Native pixel batches. Each instance describes one atlas crop and its transform.
// Keep painter order across texture changes, including translucent sprite parts.
(function (root) {
    const floats = 20;
    const shader = `
        @group(0) @binding(0) var art: texture_2d<f32>;
        @group(0) @binding(1) var eraseMask: texture_2d<f32>;

        struct Vertex {
            @builtin(position) position: vec4f,
            @location(0) uv: vec2f,
            @location(1) ink: vec4f,
            @location(2) shift: vec3f,
            @location(3) @interpolate(flat) maskScale: f32
        }

        @vertex fn vertex(@builtin(vertex_index) id: u32,
            @location(0) dest: vec4f, @location(1) crop: vec4f,
            @location(2) ink: vec4f, @location(3) effect: vec4f, @location(4) dimensions: vec4f) -> Vertex {
            let corner = vec2f(f32(id & 1u), f32(id >> 1u));
            let offset = (corner - 0.5) * dest.zw + vec2f((corner.y - 0.5) * dimensions.z, 0);
            let c = cos(effect.w);
            let s = sin(effect.w);
            let pos = dest.xy + (mat2x2f(c,s,-s,c) * offset) / dimensions.xy;
            return Vertex(vec4f(pos * vec2f(2,-2) - vec2f(1,-1), 0, 1),
                crop.xy + corner * crop.zw, ink, effect.xyz, dimensions.w);
        }

        @fragment fn fragment(v: Vertex) -> @location(0) vec4f {
            var texel = textureLoad(art, vec2i(floor(v.uv)), 0);
            if (v.maskScale > 0.) {
                let at = vec2i(floor(v.uv * v.maskScale));
                if (all(at >= vec2i(0)) && all(at < vec2i(textureDimensions(eraseMask)))) {
                    texel *= 1. - textureLoad(eraseMask, at, 0).a;
                }
            }
            let rgb = select(texel.rgb, vec3f(texel.a), v.ink.a < 0);
            let color = clamp(rgb * v.ink.rgb + v.shift * texel.a, vec3f(0), vec3f(texel.a));
            return vec4f(color, texel.a) * abs(v.ink.a);
        }
    `;

    class Layer {
        constructor() {
            this.instances = new Float32Array(floats * 256);
            this.runs = [];
            this.reset();
        }

        reset() {
            this.count = 0;
            this.runs.length = 0;
        }

        append(texture, mask) {
            const last = this.runs.at(-1);
            if (last?.texture !== texture || last.mask !== mask) this.runs.push({texture, mask, start: this.count});
            if (this.count * floats === this.instances.length) {
                const next = new Float32Array(this.instances.length * 2);
                next.set(this.instances);
                this.instances = next;
            }
            return this.count++ * floats;
        }

        upload(device) {
            const size = this.instances.byteLength;
            if (!this.buffer || this.buffer.size < size) {
                this.buffer?.destroy();
                this.buffer = device.createBuffer({size, usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST});
            }
            device.queue.writeBuffer(this.buffer, 0, this.instances, 0, this.count * floats);
        }
    }

    class GpuBatch {
        constructor(device, canvas) {
            this.device = device;
            this.canvas = canvas;
            this.format = navigator.gpu.getPreferredCanvasFormat();
            this.context = this.configure(canvas);
            this.images = new WeakMap();
            this.groups = new WeakMap();
            this.targets = new Map();
            this.layers = new Map();
            this.layout = device.createBindGroupLayout({entries: [
                {binding: 0, visibility: GPUShaderStage.FRAGMENT, texture: {}},
                {binding: 1, visibility: GPUShaderStage.FRAGMENT, texture: {}}
            ]});
            const module = device.createShaderModule({label: 'Pixel atlas', code: shader});
            const pipeline = (format, screen = false) => device.createRenderPipeline({
                layout: device.createPipelineLayout({bindGroupLayouts: [this.layout]}),
                vertex: {module, entryPoint: 'vertex', buffers: [{
                    arrayStride: floats * 4, stepMode: 'instance',
                    attributes: [0,1,2,3,4].map(i => ({shaderLocation: i, format: 'float32x4', offset: i * 16}))
                }]},
                fragment: {module, entryPoint: 'fragment', targets: [{format, blend: {
                    color: {srcFactor: 'one', dstFactor: screen ? 'one-minus-src' : 'one-minus-src-alpha'},
                    alpha: {srcFactor: 'one', dstFactor: 'one-minus-src-alpha'}
                }}]},
                primitive: {topology: 'triangle-strip'}
            });
            this.artPipeline = pipeline('rgba8unorm');
            this.screenPipeline = pipeline('rgba8unorm', true);
            this.outputPipeline = this.format === 'rgba8unorm' ? this.artPipeline : pipeline(this.format);
            this.white = this.allocate('Solid pixel', 1, 1);
            device.queue.writeTexture({texture: this.white}, new Uint8Array([255,255,255,255]), {}, [1,1]);
        }

        configure(canvas) {
            const context = canvas.getContext('webgpu');
            if (!context) throw new Error('WebGPU canvas unavailable');
            context.configure({device: this.device, format: this.format, alphaMode: 'opaque'});
            return context;
        }

        begin(width, height, scale) {
            this.outputWidth = width;
            this.outputHeight = height;
            this.width = Math.ceil(width / scale);
            this.height = Math.ceil(height / scale);
            this.encoder = this.device.createCommandEncoder();
            this.draws = this.quads = this.uploads = 0;
            for (const layer of this.layers.values()) layer.reset();
        }

        allocate(label, width, height) {
            return this.device.createTexture({label, size: [width, height], format: 'rgba8unorm',
                usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING |
                    GPUTextureUsage.COPY_DST | GPUTextureUsage.COPY_SRC});
        }

        texture(name, width = this.width, height = this.height) {
            const prior = this.targets.get(name);
            if (prior?.width === width && prior.height === height) return prior;
            prior?.destroy();
            const texture = this.allocate(name, width, height);
            this.targets.set(name, texture);
            return texture;
        }

        swapTargets(a, b) {
            const first = this.targets.get(a);
            this.targets.set(a, this.targets.get(b));
            this.targets.set(b, first);
        }

        releaseLayer(name) {
            this.targets.get(name)?.destroy();
            this.targets.delete(name);
            this.layers.get(name)?.buffer?.destroy();
            this.layers.delete(name);
        }

        image(source) {
            if (source instanceof GPUTexture) return source;
            let texture = this.images.get(source);
            if (!texture) {
                texture = this.allocate('Sprite sheet', source.width, source.height);
                this.device.queue.copyExternalImageToTexture({source}, {texture, premultipliedAlpha: true},
                    [source.width, source.height]);
                this.images.set(source, texture);
                this.uploads++;
            }
            return texture;
        }

        releaseImage(source) {
            this.images.get(source)?.destroy();
            this.images.delete(source);
        }

        rect(name, x, y, w, h, color) {
            this.draw(name, this.white, 0, 0, 1, 1, x, y, w, h, {tint: color, alpha: color[3]});
        }

        draw(name, source, sx, sy, sw, sh, dx, dy, dw, dh, options) {
            if (!source || !dw || !dh || !sw || !sh || options?.alpha <= 0) return;
            let layer = this.layers.get(name);
            if (!layer) this.layers.set(name, layer = new Layer());
            const fullSize = name.startsWith('ui') || name === 'screen' || name === 'photo' || name === 'exposure';
            const width = fullSize ? this.outputWidth : this.width;
            const height = fullSize ? this.outputHeight : this.height;
            const mask = options?.eraseMask ? this.image(options.eraseMask) : undefined;
            const i = layer.append(this.image(source), mask), a = layer.instances;
            a[i] = (dx + dw / 2) / width;
            a[i + 1] = (dy + dh / 2) / height;
            a[i + 2] = dw;
            a[i + 3] = dh;
            a[i + 4] = sx; a[i + 5] = sy; a[i + 6] = sw; a[i + 7] = sh;
            const tint = options?.tint, shift = options?.shift;
            a[i + 8] = tint?.[0] ?? 1; a[i + 9] = tint?.[1] ?? 1; a[i + 10] = tint?.[2] ?? 1;
            a[i + 11] = (options?.silhouette ? -1 : 1) * (options?.alpha ?? 1);
            a[i + 12] = (shift?.[0] || 0) / 255;
            a[i + 13] = (shift?.[1] || 0) / 255;
            a[i + 14] = (shift?.[2] || 0) / 255;
            a[i + 15] = options?.angle || 0;
            a[i + 16] = width; a[i + 17] = height;
            a[i + 18] = options?.shear || 0;
            a[i + 19] = mask ? mask.width / source.width : 0;
        }

        group(texture, mask = this.white) {
            let groups = this.groups.get(mask);
            if (!groups) this.groups.set(mask, groups = new WeakMap());
            let group = groups.get(texture);
            if (!group) {
                group = this.device.createBindGroup({layout: this.layout,
                    entries: [{binding: 0, resource: texture.createView()}, {binding: 1, resource: mask.createView()}]});
                groups.set(texture, group);
            }
            return group;
        }

        // Every layer owns its instance buffer. Queue writes precede the frame
        // submission, so sharing a buffer between passes would overwrite earlier draws.
        flush(name, target = this.texture(name), load = false, pipeline) {
            const layer = this.layers.get(name);
            // Refraction may read the same layer it draws into. Snapshot only
            // when a visible effect samples it, once for all strips in this pass.
            let snapshot;
            if (load && layer?.runs.some(run => run.texture === target)) {
                const {width, height} = target;
                snapshot = this.texture('snapshot', width, height);
                this.encoder.copyTextureToTexture({texture: target}, {texture: snapshot}, [width, height]);
            }
            const pass = this.encoder.beginRenderPass({label: name, colorAttachments: [{
                view: target.createView(), loadOp: load ? 'load' : 'clear',
                clearValue: [0,0,0,0], storeOp: 'store'
            }]});
            if (layer?.count) {
                layer.upload(this.device);
                pass.setPipeline(pipeline ?? (target.format === 'rgba8unorm' ? this.artPipeline : this.outputPipeline));
                pass.setVertexBuffer(0, layer.buffer);
                const runs = layer.runs;
                for (let i = 0; i < runs.length; i++) {
                    const {texture, mask, start} = runs[i];
                    pass.setBindGroup(0, this.group(texture === target ? snapshot : texture, mask));
                    pass.draw(4, (runs[i + 1]?.start ?? layer.count) - start, 0, start);
                }
                this.draws += runs.length;
                this.quads += layer.count;
                layer.reset();
            }
            pass.end();
            return target;
        }

        shimmer(frame, source, target) {
            const {outputWidth: w, outputHeight: h} = this;
            const {view, scale, animationClock: time} = frame;
            const strength = Math.min(1, view.shimmerMs / 1000);
            // Match the consumable's bands in drawVisionShimmer. Shift from a
            // single immutable scene so one band cannot leak into the next.
            if (!view.reducedMotion) {
                this.draw('uiShimmer', source, 0, 0, w, h, 0, 0, w, h);
                const band = Math.max(2 * scale, Math.ceil(h / 180));
                for (let y = 0; y < h; y += band) {
                    const row = y / scale, height = Math.min(band, h - y);
                    const wave = 2.4 * Math.sin(row / 12 + time / 320) + 1.2 * Math.sin(row / 4 - time / 180);
                    const dx = Math.round(wave * strength) * scale;
                    if (dx) this.draw('uiShimmer', source, 0, y, w, height, dx, y, w, height);
                }
            }
            this.rect('uiShimmer', 0, 0, w, h, [1, 125/255, 35/255, strength * (view.reducedMotion ? .13 : .06)]);
            this.flush('uiShimmer', target, view.reducedMotion);
        }

        present(frame, shake) {
            const {outputWidth: w, outputHeight: h, canvas} = this;
            if (canvas.width !== w) canvas.width = w;
            if (canvas.height !== h) canvas.height = h;
            const display = this.context.getCurrentTexture();
            const shimmer = frame.view.shimmerMs > 0;
            const target = shimmer && !frame.view.reducedMotion ? this.texture('shimmer', w, h) : display;
            const x = (shake?.x || 0) * frame.scale, y = (shake?.y || 0) * frame.scale;
            this.draw('screen', this.texture('lit'), 0, 0, this.width, this.height,
                x, y, this.width * frame.scale, this.height * frame.scale);
            this.flush('screen', target);
            if (this.layers.get('ui')?.count) this.flush('ui', target, true);
            if (shimmer) this.shimmer(frame, target, display);
            if (this.layers.get('uiHud')?.count) this.flush('uiHud', display, true);
        }
    }
    root.GpuBatch = GpuBatch;
})(self);
