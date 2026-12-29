// A 4 x 4 art-pixel catchment retains its own moisture across camera moves.
// Only visible cells run. Rain and drying totals let a patch catch up after
// an excursion without simulating the entire map every frame.
(function (root) {
    'use strict';
    const shader = `
struct Climate {
    camera: vec2i, first: vec2i,
    origin: vec2i, extent: vec2i,
    rain: f32, drying: f32, soak: f32, wind: f32, rainStart: f32
}
@group(0) @binding(0) var<uniform> s: Climate;
@group(0) @binding(1) var ground: texture_2d<f32>;
@group(0) @binding(2) var upper: texture_2d<f32>;
@group(0) @binding(3) var<storage, read_write> history: array<vec4f>;
@group(0) @binding(4) var field: texture_storage_2d<rgba8unorm,write>;

fn surface(p: vec2i) -> vec4f {
    let c = clamp(p,vec2i(0),vec2i(textureDimensions(ground))-1);
    let front = textureLoad(upper,c,0);
    return select(textureLoad(ground,c,0),front,front.a>.5);
}
fn shelter(p: vec2i) -> f32 {
    let m = surface(p);
    let id = i32(round(m.r*255.));
    if (id==5 || id==11) { return .82; }
    if (((id==3 || id==4) && m.b>.5) || id==8 || id==9) { return 1.; }
    return 0.;
}

@compute @workgroup_size(8,8)
fn settle(@builtin(global_invocation_id) id: vec3u) {
    let q = vec2i(id.xy);
    if (any(q>=vec2i(textureDimensions(field)))) { return; }
    let cell = s.first + q;
    let local = cell - s.origin;
    if (any(local<vec2i(0)) || any(local>=s.extent)) {
        textureStore(field,q,vec4f(0.));
        return;
    }
    let p = cell*4 + 2 - s.camera;
    let material = i32(round(surface(p).r*255.));
    let upwind = vec2i(i32(round(4.*s.wind)),0);
    let near = shelter(p - vec2i(0,5));
    let mid = shelter(p - upwind - vec2i(0,12));
    let high = shelter(p - 2*upwind - vec2i(0,23));
    let shade = max(near, max(mid*.82, high*.37));
    // Runoff collects along the drip line just outside a roof or crown.
    let drip = high * (1.-near) * (1.-mid*.68);
    let exposure = clamp(1. - shade*1.12 + drip*.65,0.,1.4);
    let soil = material == 1 || material == 2;
    let stone = material == 3;
    let permeability = select(select(1.12,.84,stone),1.52,soil);
    let drain = max(.16,1.-shade*.86-drip*.35)*permeability;
    let k = local.y*s.extent.x+local.x;
    let prev = history[k];
    let newCell = prev.z == 0.;
    // At a viewport edge the roof may be offscreen. Do not overwrite
    // known shelter with a clamped texel from a different part of the map.
    let bounds = vec2i(textureDimensions(ground));
    let complete = p.y>=23 && p.y<bounds.y && p.x>=8 && p.x<bounds.x-8;
    if (!complete && !newCell) {
        textureStore(field,q,vec4f(prev.xy,0.,0.));
        return;
    }
    let past = select(prev.zw,vec2f(1.),newCell);
    // On revisiting a patch, cap the previous storm at capacity before
    // subtracting evaporation. Surplus rain has already drained away.
    let earlier = max(0.,s.rainStart-past.x);
    let rain = max(0.,s.rain-max(past.x,s.rainStart));
    let sun = max(0.,s.drying-past.y);
    // Film responds immediately. The deeper reservoir fills and dries more slowly.
    let start = select(prev.xy,vec2f(.98, .93)*s.soak*exposure,newCell);
    let capacity = min(vec2f(1.),vec2f(1.26,1.)*exposure);
    let rate = vec2f(.38,.096/permeability)*exposure;
    let previous = min(capacity,start + earlier*rate);
    let remaining = max(vec2f(0.), previous - sun*drain*vec2f(.081,.038));
    let current = min(capacity,remaining + rain*rate);
    if (complete) { history[k] = vec4f(current,s.rain,s.drying); }
    textureStore(field,q,vec4f(current,drip,shade));
}
`;
    class BurrwoodWeather {
        constructor(gpu) {
            this.gpu = gpu;
            const {device} = gpu;
            const module = device.createShaderModule({label:'Burrwood ground moisture',code:shader});
            this.pipeline = device.createComputePipeline({label:'Local precipitation',layout:'auto',
                compute:{module,entryPoint:'settle'}});
            this.params = device.createBuffer({label:'Burrwood climate',size:64,usage:GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST});
            this.cells = new Int32Array(16);
            this.levels = new Float32Array(this.cells.buffer,32);
        }

        update({scene,view,surfaceGround,surfaceHigh,lightOptions,weather},{simulation}) {
            const {gpu,cells} = this, {device} = gpu;
            if (view.ambienceEnabled === false || lightOptions?.ambience === false || view.snowDepth>0) {
                this.reset();
                return;
            }
            const rain = Math.min(1,(view.rain || 0)*1.5);
            const now = view.parallaxTime / 1000;
            const clearing = simulation.clearing;
            if (this.scene !== scene.id || now < this.time || (clearing && !this.clearing && !this.raining)) {
                this.reset();
                this.scene = scene.id;
                this.rainStart = this.rain = this.drying = this.dryStart = 1;
                this.soak = clearing ? 1 : 0;
                this.time = now;
            }
            this.clearing = clearing;
            this.raining = rain > 0;
            const dt = this.history ? Math.min(60,now-this.time) : 0;
            this.time = now;
            if (rain) {
                // Start a newly selected shower partway through its first puddles.
                this.rain += (this.history ? dt : 3.2)*rain;
                this.dryStart = this.drying;
            } else {
                // The world clock can arrive after the first dry frame. Seed
                // from recent rain only until local shelter and drainage take over.
                if (!this.history && !this.soak) {
                    this.soak = Math.min(1, Math.max(0, view.groundWeather?.wet || 0));
                    if (!this.soak) return;
                }
                this.rainStart = this.rain;
                this.drying += dt*(.45+.91*(view.daylight ?? 1));
                if (this.drying - this.dryStart > 100) {
                    this.history.destroy();
                    this.history = undefined;
                    this.soak = 0;
                    this.rainStart = this.drying = this.rain = 1;
                    return;
                }
            }
            const x = -Math.round(-view.cameraX), y = -Math.round(-view.cameraY);
            cells.set([x,y,Math.floor(x/4),Math.floor(y/4),scene.x*4,scene.y*4,scene.width*4,scene.height*4]);
            this.levels.set([this.rain,this.drying,this.soak,weather?.wind || 0,this.rainStart]);
            this.history ??= device.createBuffer({label:'Burrwood soil and basins',size:cells[6]*cells[7]*16,usage:GPUBufferUsage.STORAGE});
            const width = Math.ceil(gpu.width/4)+1, height = Math.ceil(gpu.height/4)+1;
            if (this.field?.width !== width || this.field.height !== height) {
                this.field?.destroy();
                this.field = device.createTexture({label:'Local wetness',size:[width,height],format:'rgba8unorm',
                    usage:GPUTextureUsage.STORAGE_BINDING|GPUTextureUsage.TEXTURE_BINDING|GPUTextureUsage.COPY_SRC});
            }
            device.queue.writeBuffer(this.params,0,cells);
            const group = device.createBindGroup({layout:this.pipeline.getBindGroupLayout(0),entries:[
                {binding:0,resource:{buffer:this.params}}, {binding:1,resource:surfaceGround.createView()},
                {binding:2,resource:(surfaceHigh || gpu.white).createView()}, {binding:3,resource:{buffer:this.history}},
                {binding:4,resource:this.field.createView()}
            ]});
            const pass = gpu.encoder.beginComputePass({label:'Rain, shelter and evaporation'});
            pass.setPipeline(this.pipeline);
            pass.setBindGroup(0,group);
            pass.dispatchWorkgroups(Math.ceil(width/8),Math.ceil(height/8));
            pass.end();
            return this.field;
        }
        reset() {
            this.history?.destroy();
            this.scene = this.history = undefined;
        }
        destroy() {
            this.reset();
            this.params.destroy();
            this.field?.destroy();
        }
    }
    root.BurrwoodWeather = BurrwoodWeather;
})(self);
