// The Long Table's panes are keyed out of the tilesheet for parallax.
// Project that exact aperture, including the arched tracery, onto the timber.
(function (root) {
    'use strict';
    if (!root.BurrwoodLight) importScripts('burrwood-light-worker.js');

    const shader = `
struct Sun {
    camera: vec2f, slope: f32, lengthScale: f32,
    day: f32, playerShadow: f32, foot: vec2f,
}
@group(0) @binding(0) var<uniform> sun: Sun;
@group(0) @binding(1) var room: texture_2d<f32>;
@group(0) @binding(2) var tiles: texture_2d<f32>;
@group(0) @binding(3) var floorArt: texture_2d<f32>;
@group(0) @binding(4) var actors: texture_2d<f32>;
@group(0) @binding(5) var high: texture_2d<f32>;
@group(0) @binding(6) var above: texture_2d<f32>;
@group(0) @binding(7) var lamps: texture_2d<f32>;

@vertex fn vertex(@builtin(vertex_index) id: u32) -> @builtin(position) vec4f {
    let v = vec2f(f32((id << 1u) & 2u), f32(id & 2u));
    return vec4f(v * 2. - 1., 0., 1.);
}

fn glass(q: vec2i) -> f32 {
    let pixel = vec4i(round(textureLoad(tiles,q,0) * 255.));
    return select(0.,1.,all(pixel == vec4i(118,200,235,255)));
}

// Read the original stamp even when the camera has scrolled past the wall.
// A one-pixel penumbra retains the narrow dark wooden dividers.
fn aperture(q: vec2i) -> f32 {
    let x = vec2i(1,0);
    let y = vec2i(0,1);
    let edges = glass(q-x) + glass(q+x) + glass(q-y) + glass(q+y);
    return .60 * glass(q) + .1 * edges;
}

fn projection(world: vec2f) -> f32 {
    // Dining hall arches (six by five tiles, first GID 2107).
    let height = (world.y - 753.*16. - 6.) / sun.lengthScale;
    let x = world.x - sun.slope * (height + 9.);
    if (height >= -1. && height <= 63.) {
        let local = x - select(34.,53.,x > 43.5 * 16.) * 16.;
        if (abs(local) <= 38.) {
            let q = vec2i(58,32)*16 + vec2i(floor(vec2f(48. + local, 70. - height)));
            return aperture(q) * (1. - .27 * smoothstep(25.,63.,height));
        }
    }
    // Smaller eastern casements (GID 1158) behind the built-in cupboards.
    let rise = (world.y - 753.*16.) / sun.lengthScale;
    let east = world.x - sun.slope * (rise + 65.) - 60.*16.;
    if (rise < 0. || rise >= 38. || east < 16. || east >= 224. || (east >= 80. && east < 160.)) { return 0.; }
    let pane = vec2i(5,18)*16 + vec2i(i32(east)%80,i32(42.-rise));
    return .61 * aperture(pane);
}

fn playerShade(world: vec2f) -> f32 {
    let d = world - sun.foot;
    if (sun.playerShadow == 0. || d.y < 0. || d.y > 30.) { return 0.; }
    let height = d.y / sun.lengthScale;
    let x = d.x - height * sun.slope;
    if (abs(x) > 11. || height > 24.) { return 0.; }
    let q = vec2i(floor(sun.foot + vec2f(x,-height) - sun.camera));
    if (any(q < vec2i(0)) || any(q >= vec2i(textureDimensions(actors)))) { return 0.; }
    return textureLoad(actors,q,0).a * (1. - smoothstep(18.,24.,height));
}

@fragment fn fragment(@builtin(position) pixel: vec4f) -> @location(0) vec4f {
    let p = vec2i(pixel.xy);
    let base = textureLoad(room,p,0);
    let mat = textureLoad(floorArt,p,0);
    if (round(mat.r*255.) != 4. || mat.b != 0.) { return base; }
    let visible = (1.-textureLoad(actors,p,0).a) * (1.-textureLoad(high,p,0).a) * (1.-textureLoad(above,p,0).a);
    if (visible < .01) { return base; }
    let w = pixel.xy + sun.camera;
    let direct = projection(w);
    let grazing = smoothstep(.18,.75,abs(sun.slope));
    let warm = mix(vec3f(1.,.76,.39),vec3f(1.,.48,.16),grazing);
    let tint = mix(vec3f(.30,.58,.98)*.33, warm*.56, sun.day);
    let ink = smoothstep(.045,.30,max(base.r,base.b));
    let ray = tint * direct * (1.-.94*playerShade(w));

    // The existing fire and candle light field already contains their flicker
    // and occlusion. Let the floor pick up warm reflected light after sunset.
    let light = textureLoad(lamps,p,0).rgb;
    let fire = vec3f(1.,.48,.16)*max(0.,light.r-light.b)*.54*(1.-sun.day);
    let gain = (ray + fire) * ink * visible;
    return vec4f(base.rgb + gain * (1.-base.rgb), base.a);
}
`;

    class BurrwoodWindowLight {
        constructor(gpu) {
            this.gpu = gpu;
            this.values = new Float32Array(8);
        }

        prepare() {
            const {device} = this.gpu;
            const module = device.createShaderModule({label:'Long Table window light', code:shader});
            this.pipeline = device.createRenderPipeline({layout:'auto',
                vertex:{module, entryPoint:'vertex'},
                fragment:{module, entryPoint:'fragment', targets:[{format:'rgba8unorm'}]}});
            this.sun = device.createBuffer({label:'Long Table sun', size:this.values.byteLength,
                usage:GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST});
        }

        draw(frame, packet, inputs, source, target) {
            const {mapId, scene, view, clock, surfaceGround, lightOptions} = frame;
            if (mapId !== 'burrwood' || scene?.id !== 599 || !surfaceGround ||
                view.ambienceEnabled === false || lightOptions?.ambience === false) return false;
            const {gpu, values} = this;
            const x = -Math.round(-view.cameraX), y = -Math.round(-view.cameraY);
            if (x + gpu.width <= 27*16 || x >= 78*16 || y + gpu.height <= 753*16 || y >= 769*16) return false;
            if (!this.pipeline) this.prepare();
            const day = root.BurrwoodLight.daylightAt(scene, clock);
            const angle = clock / root.WorldTime.duration * 2 * Math.PI;
            const slope = -.71 * Math.sin(angle + .25);
            const shadow = view.player && lightOptions?.playerShadow !== false;
            values.set([x,y,slope,.95 + .49*Math.abs(slope), day, +!!shadow,
                shadow ? view.player.x+8 : 0, shadow ? view.player.y+15 : 0]);
            const {device} = gpu;
            device.queue.writeBuffer(this.sun,0,values);
            const layers = [source, gpu.image(inputs.tileset), surfaceGround, gpu.texture('actors'),
                gpu.texture('high'), gpu.texture('above'), gpu.texture('illumination')];
            const group = device.createBindGroup({layout:this.pipeline.getBindGroupLayout(0), entries:[
                {binding:0,resource:{buffer:this.sun}},
                ...layers.map((layer,i)=>({binding:i+1,resource:layer.createView()}))
            ]});
            const pass = gpu.encoder.beginRenderPass({label:'Long Table window light',colorAttachments:[{
                view:target.createView(),loadOp:'clear',clearValue:[0,0,0,0],storeOp:'store'
            }]});
            pass.setPipeline(this.pipeline);
            pass.setBindGroup(0,group);
            pass.draw(3);
            pass.end();
            gpu.draws++;
            return true;
        }

        destroy() {
            this.sun?.destroy();
            this.sun = this.pipeline = undefined;
        }
    }

    root.BurrwoodWindowLight = BurrwoodWindowLight;
})(self);
