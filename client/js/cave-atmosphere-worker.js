// Dynamic native-resolution tiles for Burrwood's parallax painter. Drift and
// camera projection belong to the painter. Only motion inside a tile lives here.
(function (root) {
    // Corresponding GLSL and WGSL kernels. Each mist cell has transparent edges;
    // spores sample wrapped neighbours so their halos cross repeat boundaries.
    const glsl = `#version 300 es
precision highp float;
uniform vec4 params;
uniform float top, brightness;
out vec4 frag;

float hash(vec2 p) {
    vec3 q = fract(p.xyx * vec3(.1031, .1030, .0973));
    q += dot(q, q.yzx + 33.33);
    return fract((q.x + q.y) * q.z);
}
float noise2d(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f*f*(3.-2.*f);
    return mix(mix(hash(i), hash(i+vec2(1,0)), f.x), mix(hash(i+vec2(0,1)), hash(i+1.), f.x), f.y);
}
vec2 eddy(vec2 p, vec2 c, float r, float angle) {
    vec2 d = p-c;
    float a = angle * exp(-dot(d,d)/(r*r));
    return c + mat2(cos(a),sin(a),-sin(a),cos(a))*d;
}
float vapor(vec2 p, float t) {
    vec2 size = params.xy*.5;
    vec2 cell = floor(p/size);
    t += dot(cell, vec2(5.3, 11.7));
    vec2 q = mod(p, size) - size*.5;
    float fade = 1.-smoothstep(68.,126.,abs(q.x));
    q.y += 7.*sin(q.x*.032-t*.51) + 4.*sin(q.x*.077+t*.44);
    q += 13.*(vec2(noise2d(q*.027+t*.22),noise2d(q*.031-t*.18))-.5);
    q = eddy(q,vec2(9.+9.*sin(t*.4),-12.+7.*cos(.55*t)),32.,-3.8-1.6*sin(.62*t));
    q = eddy(q,vec2(62.-9.*sin(.59*t),23.),34.,3.7+1.65*sin(.49*t));
    q = eddy(q,vec2(-52.,12.),22.,2.8+1.4*cos(.67*t));
    float d = q.y-9.*cos(q.x*.044+.58*t)-4.*sin(q.x*.095-.23*t);
    float n = noise2d(q*.044+vec2(-t*.25,.23*t))*.72+noise2d(q*.1+t*.26)*.28;
    float body = 1.-smoothstep(0.,10.+17.*n,abs(d));
    float tendril = 1.-smoothstep(0.,2.+4.*n,abs(d-13.-4.*sin(.07*q.x+t*.7)));
    float curl = 1.-smoothstep(0.,1.5+3.*n,abs(d+15.+4.*cos(.09*q.x-.76*t)));
    float v = (body*(.28+1.02*n)+tendril*.44*n+curl*.62*n)*fade;
    return floor(clamp(v,0.,1.)*10.+.5)/10.;
}
float spores(vec2 p, float t) {
    vec2 grid = vec2(8,5), size = params.xy/grid;
    vec2 id = floor(p/size);
    float a = 0.;
    for(int i=-1;i<=1;i++) for(int j=-1;j<=1;j++) {
        vec2 k = id+vec2(i,j), key = mod(k,grid);
        float h = hash(key), r = hash(key+13.), f = h*6.283;
        vec2 c = (k+.1+.8*vec2(h,r))*size;
        c += vec2(8.*sin(t*(.45+r*.32)+f)+3.*cos(t*.95+key.y),
                  6.*cos(t*(.53+h*.3)+r*7.)+4.*sin(key.x+t*.61));
        vec2 delta = p-floor(c);
        float d = dot(delta,delta);
        float lum = .78+.22*sin(t*(1.+r*.85)+f);
        a = max(a,lum*(d<.1 ? 1. : .34*exp(-d*.215)));
    }
    return a;
}
void main() {
    vec2 p = floor(vec2(gl_FragCoord.x, top-gl_FragCoord.y));
    bool mist = params.w > 0.;
    float a = mist ? vapor(p,params.z) : spores(p,params.z);
    vec3 color = mist ? vec3(.73,.80,.93) : vec3(.44,1.,.89);
    frag = vec4(color*brightness*a,a);
}`;

    const wgsl = `
@group(0) @binding(0) var<uniform> params: vec4f;

@vertex fn vertex(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f {
    return vec4f(f32((i<<1u)&2u)*2.-1., f32(i&2u)*2.-1., 0, 1);
}
fn hash(p: vec2f) -> f32 {
    var q = fract(p.xyx * vec3f(.1031, .1030, .0973));
    q += vec3f(dot(q, q.yzx + 33.33));
    return fract((q.x + q.y) * q.z);
}
fn noise2d(p: vec2f) -> f32 {
    let i = floor(p);
    var f = fract(p);
    f = f*f*(3.-2.*f);
    return mix(mix(hash(i), hash(i+vec2f(1,0)), f.x), mix(hash(i+vec2f(0,1)), hash(i+1.), f.x), f.y);
}
fn eddy(p: vec2f, c: vec2f, r: f32, angle: f32) -> vec2f {
    let d = p-c;
    let a = angle * exp(-dot(d,d)/(r*r));
    return c + mat2x2f(cos(a),sin(a),-sin(a),cos(a))*d;
}
fn vapor(p: vec2f, time: f32) -> f32 {
    let size = params.xy*.5;
    let cell = floor(p/size);
    let t = time + dot(cell, vec2f(5.3, 11.7));
    var q = p - cell*size - size*.5;
    let fade = 1.-smoothstep(68.,126.,abs(q.x));
    q.y += 7.*sin(q.x*.032-t*.51) + 4.*sin(q.x*.077+t*.44);
    q += 13.*(vec2f(noise2d(q*.027+t*.22),noise2d(q*.031-t*.18))-.5);
    q = eddy(q,vec2f(9.+9.*sin(t*.4),-12.+7.*cos(.55*t)),32.,-3.8-1.6*sin(.62*t));
    q = eddy(q,vec2f(62.-9.*sin(.59*t),23.),34.,3.7+1.65*sin(.49*t));
    q = eddy(q,vec2f(-52.,12.),22.,2.8+1.4*cos(.67*t));
    let d = q.y-9.*cos(q.x*.044+.58*t)-4.*sin(q.x*.095-.23*t);
    let n = noise2d(q*.044+vec2f(-t*.25,.23*t))*.72+noise2d(q*.1+t*.26)*.28;
    let body = 1.-smoothstep(0.,10.+17.*n,abs(d));
    let tendril = 1.-smoothstep(0.,2.+4.*n,abs(d-13.-4.*sin(.07*q.x+t*.7)));
    let curl = 1.-smoothstep(0.,1.5+3.*n,abs(d+15.+4.*cos(.09*q.x-.76*t)));
    let v = (body*(.28+1.02*n)+tendril*.44*n+curl*.62*n)*fade;
    return floor(clamp(v,0.,1.)*10.+.5)/10.;
}
fn spores(p: vec2f, t: f32) -> f32 {
    let grid = vec2f(8,5);
    let size = params.xy/grid;
    let id = floor(p/size);
    var a = 0.;
    for(var i=-1;i<=1;i++) { for(var j=-1;j<=1;j++) {
        let k = id+vec2f(f32(i),f32(j));
        let key = k-floor(k/grid)*grid;
        let h = hash(key);
        let r = hash(key+13.);
        let f = h*6.283;
        var c = (k+.1+.8*vec2f(h,r))*size;
        c += vec2f(8.*sin(t*(.45+r*.32)+f)+3.*cos(t*.95+key.y),
                   6.*cos(t*(.53+h*.3)+r*7.)+4.*sin(key.x+t*.61));
        let delta = p-floor(c);
        let d = dot(delta,delta);
        let lum = .78+.22*sin(t*(1.+r*.85)+f);
        a = max(a,lum*select(.34*exp(-d*.215),1.,d<.1));
    }}
    return a;
}
@fragment fn fragment(@builtin(position) pos: vec4f) -> @location(0) vec4f {
    let p = floor(pos.xy);
    if (params.w > 0.) {
        let a = vapor(p,params.z);
        return vec4f(vec3f(.73,.80,.93)*a,a);
    }
    let a = spores(p,params.z);
    return vec4f(vec3f(.44,1.,.89)*a,a);
}`;

    // The WebGL world composites parallax through a 2D context. Reuse a single
    // drawing buffer and consume its top-left crop before drawing another tile.
    function webgl() {
        const canvas = new OffscreenCanvas(548, 384);
        const gl = canvas.getContext('webgl2', {antialias:false, depth:false, premultipliedAlpha:true});
        if (!gl) return null;
        const pass = new root.WebGLDevice.Pass(gl, glsl, {}, ['params','top','brightness']);
        return ({width, height, mist}, seconds, brightness) => {
            if (gl.isContextLost()) return null;
            const uniforms = pass.begin(width, height);
            gl.uniform1f(uniforms.brightness, brightness);
            gl.uniform1f(uniforms.top, canvas.height);
            gl.viewport(0, canvas.height - height, width, height);
            gl.uniform4f(uniforms.params, width, height, seconds, mist);
            pass.draw();
            return canvas;
        };
    }

    // One target per layout: the sprite batch may still reference every tile
    // when the next layer is queued. No CPU readback or per-frame allocation.
    function webgpu(gpu) {
        const {device} = gpu;
        const tiles = new Map();
        let pipeline;
        device.pushErrorScope('validation');
        const module = device.createShaderModule({label:'Cave atmosphere', code:wgsl});
        const pending = device.createRenderPipelineAsync({layout:'auto',
            vertex:{module, entryPoint:'vertex'},
            fragment:{module, entryPoint:'fragment', targets:[{format:'rgba8unorm'}]}});
        device.popErrorScope().then(error => {if (error) console.warn(error.message);});
        pending.then(value => {pipeline = value;}, error => console.warn('Cave atmosphere unavailable', error));
        return (layout, seconds) => {
            if (!pipeline) return null;
            let tile = tiles.get(layout);
            if (!tile) {
                const {width, height, mist} = layout;
                const texture = gpu.allocate('Cave atmosphere', width, height);
                const buffer = device.createBuffer({size:16, usage:GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST});
                const group = device.createBindGroup({layout:pipeline.getBindGroupLayout(0), entries:[{binding:0, resource:{buffer}}]});
                tile = {texture, buffer, group, view:texture.createView(), params:new Float32Array([width,height,0,mist])};
                tiles.set(layout, tile);
            }
            if (tile.time !== seconds) {
                tile.time = seconds;
                tile.params[2] = seconds;
                device.queue.writeBuffer(tile.buffer, 0, tile.params);
                const pass = gpu.encoder.beginRenderPass({colorAttachments:[{view:tile.view,
                    loadOp:'clear', clearValue:[0,0,0,0], storeOp:'store'}]});
                pass.setPipeline(pipeline);
                pass.setBindGroup(0, tile.group);
                pass.draw(3);
                pass.end();
            }
            return tile.texture;
        };
    }

    const devices = new WeakMap();
    root.caveAtmosphere = (gpu, layout, seconds, brightness) => {
        const key = gpu || root;
        if (!devices.has(key)) devices.set(key, gpu ? webgpu(gpu) : webgl());
        return devices.get(key)?.(layout, seconds, brightness);
    };
})(self);
