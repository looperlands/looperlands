// Optional native materials share a fullscreen pass and the extension scratch
// target. Compile once per device, without waiting for compilation in draw().
(function (root) {
    const devices = new WeakMap();
    const shader = effect => `
        @group(0) @binding(0) var world: texture_2d<f32>;
        @group(0) @binding(1) var overhead: texture_2d<f32>;
        @group(0) @binding(2) var<uniform> data: vec4f;
        struct WorldEffect { pixel: vec2i, emission: vec3f }
        ${effect}

        @vertex fn vertex(@builtin(vertex_index) id: u32) -> @builtin(position) vec4f {
            let corner = vec2f(f32((id << 1u) & 2u), f32(id & 2u));
            return vec4f(corner * 2. - 1., 0., 1.);
        }

        @fragment fn fragment(@builtin(position) position: vec4f) -> @location(0) vec4f {
            let p = vec2i(position.xy);
            let result = worldEffect(p, data);
            let q = clamp(result.pixel, vec2i(0), vec2i(textureDimensions(world)) - 1);
            let base = textureLoad(world, q, 0);
            let light = clamp(result.emission, vec3f(0), vec3f(1));
            let color = vec4f(base.rgb + light * (base.a - base.rgb), base.a);
            // The input is already lit. Leave roofs intact and avoid pulling
            // their pixels across the edge when a material refracts the scene.
            let cover = max(textureLoad(overhead, p, 0).a, textureLoad(overhead, q, 0).a);
            return mix(color, textureLoad(world, p, 0), cover);
        }`;

    function compile(device, label, effect) {
        if (!devices.has(device)) devices.set(device, new Map());
        const cache = devices.get(device);
        if (!cache.has(effect)) {
            const result = {};
            // Catch invalid optional shaders locally. An uncaptured validation
            // error would otherwise disable the entire WebGPU renderer.
            device.pushErrorScope('validation');
            const module = device.createShaderModule({label, code: shader(effect)});
            const validation = device.popErrorScope();
            const pipeline = device.createRenderPipelineAsync({label, layout: 'auto',
                vertex: {module, entryPoint: 'vertex'},
                fragment: {module, entryPoint: 'fragment', targets: [{format: 'rgba8unorm'}]}});
            Promise.all([validation, pipeline]).then(([error, program]) => {
                if (error) result.error = error;
                else result.pipeline = program;
            }).catch(error => {result.error = error;});
            cache.set(effect, result);
        }
        return cache.get(effect);
    }

    root.GpuMaterial = class {
        constructor(gpu, id, effect) {
            this.gpu = gpu;
            this.label = 'Material ' + id;
            this.program = compile(gpu.device, this.label, effect);
            this.uniform = gpu.device.createBuffer({label: this.label, size: 16,
                usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST});
        }

        draw(values, source, target) {
            const {pipeline, error} = this.program;
            if (error) throw error;
            if (!pipeline) return false;
            const {gpu, uniform, label} = this;
            gpu.device.queue.writeBuffer(uniform, 0, new Float32Array(values));
            const group = gpu.device.createBindGroup({layout: pipeline.getBindGroupLayout(0), entries: [
                {binding: 0, resource: source.createView()},
                {binding: 1, resource: gpu.texture('high').createView()},
                {binding: 2, resource: {buffer: uniform}}
            ]});
            const pass = gpu.encoder.beginRenderPass({label, colorAttachments: [
                {view: target.createView(), loadOp: 'clear', storeOp: 'store'}
            ]});
            pass.setPipeline(pipeline);
            pass.setBindGroup(0, group);
            pass.draw(3);
            pass.end();
            return true;
        }

        destroy() {this.uniform.destroy();}
    };
})(self);
