// Fixed 60 Hz simulation. One cell spans two art pixels horizontally and
// one vertically, so circular waves project to the same ellipses as splashes.
(function (root) {
    'use strict';
    const stepMs = 1000 / 60, maxSteps = 4, maxHits = 12;
    const fallsX = 123*16, fallsY = 527*16;
    const flowOffset = 12 + 4*maxHits;
    const shader = `
struct Step {
    origin: vec2i, // world origin of cell zero in native pixels
    shift: vec2i,  // previous field offset in cells
    inset: vec2i,  // camera relative to the field
    count: i32,
    reset: i32,
    rain: f32, tick: f32, troutTime: f32, troutDelta: f32,
    hits: array<vec4f, ${maxHits}>,
    falls: vec4f, // seconds, crosswind, flow (zero outside Seven Falls), daylight
    slides: array<vec4u,4>, // one packed row per sixteen art pixels
}
@group(0) @binding(0) var<uniform> s: Step;
@group(0) @binding(1) var<storage, read> field: array<vec2f>;
@group(0) @binding(2) var material: texture_2d<f32>;
@group(0) @binding(3) var wet: texture_2d<f32>;
@group(0) @binding(4) var<storage, read_write> next: array<vec2f>;
@group(0) @binding(5) var source: texture_2d<f32>;
@group(0) @binding(6) var actors: texture_2d<f32>;
@group(0) @binding(7) var canopy: texture_2d<f32>;
@group(0) @binding(8) var above: texture_2d<f32>;
@group(0) @binding(9) var stamp: texture_2d<f32>;

const cell = vec2i(2,1);
const cascade = vec2i(${fallsX},${fallsY});
fn size() -> vec2i { return vec2i(textureDimensions(material))/cell + 1; }
fn index(p: vec2i) -> i32 { return p.y*size().x+p.x; }
fn prior(q: vec2i) -> vec2f {
    if (s.reset != 0 || any(q < vec2i(0)) || any(q >= size())) { return vec2f(0.); }
    return field[index(q)];
}
// The artwork carries the real silhouette of the pier, including its
// diagonal tips. Plants on wet cells move with the surrounding liquid.
fn kind(p: vec2i) -> i32 {
    if (any(p < vec2i(0)) || any(p >= vec2i(textureDimensions(material)))) { return 0; }
    // The falling water is on the animation layer, absent from the static
    // ground map. Sample the companion atlas at the frame actually on screen,
    // preserving the rainbow, plants and rocks embedded in that same stamp.
    if (s.falls.z>0.) {
        let a = p + s.origin + s.inset - cascade;
        if (all(a >= vec2i(48,16)) && all(a < vec2i(256,224))) {
            let tile = vec2u(a/16);
            let row = s.slides[tile.y/4u][tile.y%4u];
            let slide = (row >> (tile.x*2u)) & 3u;
            let uv = a + vec2i(i32(slide)*256,66*16);
            let pixel = textureLoad(stamp,uv,0);
            if (pixel.a>.5) {return select(0,1,round(pixel.r*255.)==10.);}
        }
    }
    let id = i32(round(textureLoad(material,p,0).r*255.));
    if (id == 10) { return 1; }
    if (id != 6) { return 0; }
    let tile = (p + s.origin + s.inset) / 16;
    if (all(tile >= vec2i(0)) && all(tile < vec2i(textureDimensions(wet))) && textureLoad(wet,tile,0).a > .5) {return 2;}
    return 0;
}
fn neighbor(q: vec2i, h: f32) -> f32 {
    let pixel = q*cell - s.inset;
    if (any(pixel < vec2i(0)) || any(pixel >= vec2i(textureDimensions(material)))) { return 0.; }
    // A solid wall reflects the wave at zero normal gradient.
    if (kind(pixel)==0) {return h;}
    return prior(q + s.shift).x;
}
fn impact(offset: vec2f, radius: f32) -> f32 {
    let d = offset * vec2f(.5,1.) / radius;
    let f = dot(d,d);
    return max(0.,1.-f)*(1.-f*2.);
}
// Both lips spill unevenly. Short alternating impulses leave no sustained
// pressure in the basin and propagate through the same field as footsteps.
fn plunge(p:vec2f) -> f32 {
    let upper=p.y<90.;
    let d=p.y-select(174.,82.,upper);
    let span=select(61.,33.,upper);
    if(abs(d)>3. || abs(p.x-147.)>span){return 0.;}
    let crest=sin(p.x*.31+s.tick*.19)+sin(p.x*.13-s.tick*.28);
    let pulse=sin(p.x*.53-s.tick*.53)*(.6+.2*crest);
    return pulse*.092*s.falls.z*max(0.,1.-abs(d-crest)*.45);
}
@compute @workgroup_size(8,8)
fn propagate(@builtin(global_invocation_id) id: vec3u) {
    let q=vec2i(id.xy);
    if(any(q >= size())) {return;}
    let i=index(q);
    let p=q*cell-s.inset;
    if(kind(p)==0){next[i]=vec2f(0.);return;}
    let old=prior(q+s.shift);
    let h=old.x;
    let lap=neighbor(q+vec2i(1,0),h)+neighbor(q-vec2i(1,0),h)+
        neighbor(q+vec2i(0,1),h)+neighbor(q-vec2i(0,1),h)-4.*h;
    let world=vec2f(s.origin+q*cell);
    var force=troutStrike(world,s.troutTime,s.troutDelta);
    if(s.falls.z>0.){force+=plunge(world-vec2f(cascade));}
    for(var n=0;n<s.count;n++){
        let hit=s.hits[n];
        force+=hit.z*impact(world-hit.xy,hit.w);
    }
    if(s.rain>0.){
        let key=vec2u(world)+vec2u(11u,23u)*u32(s.tick);
        var hash=(key.x*1597334677u) ^ (key.y*3812015801u);
        hash=(hash^(hash>>16u))*2246822519u;
        if(f32(hash & 65535u)<s.rain*3.){force+=.25;}
    }
    let speed=(old.y+.36*lap-.0015*h)*.967+force;
    next[i]=vec2f(clamp(h+speed,-4.,4.),speed);
}

@vertex fn vertex(@builtin(vertex_index) n:u32) -> @builtin(position) vec4f {
    return vec4f(f32(n&1u)*4.-1.,f32(n>>1u)*4.-1.,0.,1.);
}
fn height(q:vec2i) -> f32 {
    return field[index(clamp(q,vec2i(0),size()-1))].x;
}
// Pick one row at each local crest. The asymmetric tie break keeps flat
// tops a single pixel high. Broad, sideways slopes leave gaps in the arcs.
fn crestInk(north:f32, center:f32, south:f32) -> f32 {
    if(center<=north || center<south){return 0.;}
    let ridge=min(center*.55,2.*center-north-south);
    if(ridge<.021){return 0.;}
    if(ridge<.052){return .17;}
    return select(.30,.45,ridge>.135);
}
fn blocked(p:vec2i) -> bool {
    return max(textureLoad(actors,p,0).a,max(textureLoad(canopy,p,0).a,textureLoad(above,p,0).a)) > .08;
}
// Trace droplets backwards to a small neighborhood along the plunge line.
// Acceleration is downward, with crosswind strongest at the top of the arc.
fn droplets(x:f32,y:f32,t:f32) -> f32 {
    if(y < -21. || y > 0.){return 0.;}
    for(var k=-1;k<=1;k++){
        let lane=floor(x/9.)+f32(k);
        let seed=fract(sin(lane*13.23+19.2)*831.1);
        let u=fract(t*(1.21+seed*.74)+seed*9.);
        let arc=u*(1.-u)*4.;
        let height=arc*(5.+13.*seed)*min(1.15,s.falls.z);
        let dx=(seed-.5)*8.*u + s.falls.y*arc*3.;
        let position=round(vec2f(lane*9.+4.+dx,-height));
        if(position.x==x && abs(position.y-y)<select(.5,1.5,u<.28)){return .72-.38*u;}
    }
    return 0.;
}
fn cascadeArt(p:vec2f,base:vec3f,slope:vec2f) -> vec3f {
    if(any(p<vec2f(48.,27.)) || any(p>=vec2f(256.,224.))){return base;}
    let upper=p.y<91.;
    let t=s.falls.x;
    let x=p.x-147.;
    let y=p.y-select(166.,73.,upper);
    let spread=select(64.,36.,upper);
    let spray=vec3f(.86,1.,.96)*mix(vec3f(.48,.69,.8),vec3f(1.),s.falls.w);
    var color=base;
    if(y<0. && abs(x)<spread) {
        // Vary the ribbons independently along the original pixel clusters.
        // The stretched vertical spacing accelerates toward the plunge.
        let strand=floor((p.x+sin(p.x*.62)*2.)/3.);
        let seed=fract(sin(strand*5.7)*873.6);
        let fall=fract(sqrt(max(0.,p.y-select(91.,26.,upper)))*.43-t*(1.8+seed)+seed*8.);
        if(fall<.18 && seed>.25){color=mix(color,spray,.24*s.falls.z);}
        else if(fall>.64 && seed<.62){color*=.88;}
        color=mix(color,spray,droplets(p.x,y,t));
    }
    if(y<3. || abs(x)>spread+y*.7){return color;}
    // Trace foam along diverging streamlines. Advect fast at the lip and
    // slow as the outflow spreads, breaking crests on incoming waves.
    let depth=y-5.;
    let lateral=x/(1.+max(0.,depth)*.012);
    let fade=(1.-smoothstep(spread-12.,spread,abs(lateral)))*
        (1.-smoothstep(4.,select(51.,13.,upper),depth));
    let lane=floor(lateral*.24);
    let seed=fract(sin(lane*2.7)*791.6);
    let travel=depth*(.085+.0014*depth)+sin(lateral*.2)*.14;
    let phase=fract(travel-t*(.82+seed*.29)+seed+.45*slope.y);
    let edge=sin(lateral*.4+depth*.3-t*4.)+.7*sin(lateral*.93-depth*.8+t*2.);
    if(phase<.11 && edge>-.21){
        color=mix(color,spray,fade*.56*s.falls.z);
    }else if(depth<7.+edge*2.+slope.x*4.){
        color=mix(color,base*vec3f(.62,.95,1.),fade*.58);
    }
    return color;
}
@fragment fn refractWater(@builtin(position) coord:vec4f) -> @location(0) vec4f {
    let p=vec2i(coord.xy);
    let base=textureLoad(source,p,0);
    let layer=kind(p);
    if(layer==0 || blocked(p)){return base;}
    let q=(p+s.inset)/cell;
    let dx=height(q+vec2i(1,0))-height(q-vec2i(1,0));
    let north=height(q-vec2i(0,1));
    let south=height(q+vec2i(0,1));
    let dy=south-north;
    let load=vec2f(dx,dy);
    let shift=vec2i(round(clamp(load*vec2f(6.,4.),vec2f(-2.,-1.),vec2f(2.,1.))));
    let point=p+shift;
    // Shift floating pads as whole pixel clusters. Never displace a bank,
    // a player, or an overhanging branch into the water.
    let world=s.origin+s.inset+p;
    let middle=(world/16*16+8-s.origin)/cell;
    let bob=i32(round(clamp(height(middle)*5.,-1.,1.)));
    let pad=p+vec2i(0,bob);
    if(bob!=0 && kind(pad)==2 && !blocked(pad)){return textureLoad(source,pad,0);}
    if(layer==2){
        if(bob!=0 && kind(pad)==1 && !blocked(pad)){return textureLoad(source,pad,0);}
        return base;
    }
    var color=base.rgb;
    if(any(shift!=vec2i(0)) && kind(point)==1 && !blocked(point)){
        color=textureLoad(source,point,0).rgb;
    }
    // Keep continuous refraction underneath. Ink the 2x1 world cells in
    // three tones, with a darker pixel under only the stronger highlights.
    let center=height(q);
    let ink=crestInk(north,center,south);
    if(ink>0.){
        let strength=.26+.43*smoothstep(.04,.62,base.b);
        color+=ink*vec3f(.55,.9,.91)*strength;
    }else if(north>center && crestInk(height(q-vec2i(0,2)),north,center)>.17){
        color*=vec3f(.78,.82,.89);
    }
    if(s.falls.z>0.){color=cascadeArt(vec2f(world-cascade),color,load);}
    return vec4f(color,base.a);
}
`;
    const strike = `
fn troutStrike(w:vec2f,t:f32,dt:f32) -> f32 {
    let site=troutSite(w);
    if(site>=9u || dt<=0.){return 0.;}
    let path=round(troutRuns[site]*16.);
    let timing=troutTiming[site];
    let events=timing.w+vec2f(0.,timing.y);
    let at=floor((t-events)/timing.z);
    let before=floor((t-dt-events)/timing.z);
    if(at.x>before.x){return .84*impact(w-path.xy,3.);}
    if(at.y>before.y){return 1.12*impact(w-path.zw,3.7);}
    return 0.;
}
`;
    class BurrwoodWaves {
        constructor(gpu) {
            this.gpu = gpu;
            this.tick = 0;
            this.swimmers = new Map();
            this.pending = [];
            this.values = new Float32Array(flowOffset+4+16);
            this.geometry = new Int32Array(this.values.buffer,0,8);
            this.slides = new Uint32Array(this.values.buffer,(flowOffset+4)*4,16);
        }

        prepare(trout) {
            if (this.propagate && this.trout === trout) return;
            this.trout = trout;
            const {device} = this.gpu;
            // Original-art mode has no procedural trout. The landscape mode
            // shares both its actual flight schedule and its animation clock.
            const code = trout ? trout+strike : 'fn troutStrike(w:vec2f,t:f32,dt:f32) -> f32 {return 0.;}';
            const module = device.createShaderModule({label:'Burrwood wave field',code:shader+code});
            this.propagate = device.createComputePipeline({layout:'auto',compute:{module,entryPoint:'propagate'}});
            this.refract = device.createRenderPipeline({layout:'auto',vertex:{module,entryPoint:'vertex'},
                fragment:{module,entryPoint:'refractWater',targets:[{format:'rgba8unorm'}]}});
            // Queue updates precede submission. Each substep must retain its
            // own camera offset and only the first receives queued impacts.
            this.uniforms ??= Array.from({length:maxSteps+1},()=>device.createBuffer({
                label:'Wave step',size:this.values.byteLength,usage:GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST
            }));
        }

        destroy() {
            for (const buffer of this.fields || []) buffer.destroy();
            for (const buffer of this.uniforms || []) buffer.destroy();
        }

        collect(view, packet, x, y, now) {
            const click = packet.surfaceClick;
            if (click && click[2] !== this.click) {
                this.click = click[2];
                this.pending.unshift([click[0],click[1],1.32,3.8]);
            }
            const pointer = packet.surfacePointer;
            if (!pointer) this.pointer = null;
            else if (!this.pointer || now-this.pointer.time > 90 &&
                Math.hypot(pointer[0]-this.pointer.x, pointer[1]-this.pointer.y) >= 3) {
                this.pointer = {x:pointer[0],y:pointer[1],time:now};
                this.pending.push([x+pointer[0],y+pointer[1],.52,2.4]);
            }
            const swimmers = new Map();
            for (const actor of view.entityData || []) {
                if (actor.waterArea == null || actor.waterActor == null || actor.globalAlpha === 0) continue;
                const {waterX:wx,waterY:wy,waterActor:id} = actor;
                if (!Number.isFinite(wx) || !Number.isFinite(wy)) continue;
                const last = this.swimmers.get(id);
                if (!last || Math.hypot(wx-last.x,wy-last.y) >= 5) {
                    if (this.pending.length < maxHits) this.pending.push([wx,wy,last ? .66 : .94,2.8]);
                    swimmers.set(id,{x:wx,y:wy});
                } else swimmers.set(id,last);
            }
            this.swimmers = swimmers;
        }

        bind(pipeline, entries) {
            return this.gpu.device.createBindGroup({layout:pipeline.getBindGroupLayout(0),
                entries:entries.map((item,binding)=>item && {binding,resource:item.createView ? item.createView() : {buffer:item}}).filter(Boolean)});
        }

        cascade({view,scene,breeze}, inputs, x, y) {
            this.values[flowOffset+2] = 0;
            if (scene?.id !== 206 || x+this.gpu.width <= fallsX+48 || x >= fallsX+256 ||
                y+this.gpu.height <= fallsY+16 || y >= fallsY+224 || !inputs.surfaceMap) return;
            // Animated tiles use four versions of the same stamp, spaced
            // 256px apart. Two bits per column retain the exact sprite frame,
            // even when newly visible tiles enter halfway through the loop.
            const tiles = inputs.terrainDefinitions.get('background')?.animation;
            if (this.animation !== tiles) {
                this.animation = tiles;
                this.slides.fill(0);
                for (const tile of tiles || []) {
                    const row = (tile.tileid >> 6) - 66, col = tile.tileid % 64;
                    if (row >= 0 && row < 14 && col < 16) {
                        this.slides[row] |= (tile.slideOffsetX >> 8) << (col * 2);
                    }
                }
            }
            const crosswind = breeze ? breeze.x*breeze.sample(fallsX+147,fallsY+166) : 0;
            this.values.set([Math.floor(view.parallaxTime*.016)/16,crosswind,
                1+.35*Math.min(1,view.rain || 0),view.daylight ?? 1],flowOffset);
            return inputs.surfaceMap.atlas(inputs.tileset);
        }

        draw(frame,packet,inputs,source,target) {
            const {gpu,geometry,values} = this;
            const {device,width,height,encoder} = gpu;
            const {view,surfaceGround} = frame;
            const x = -Math.round(-view.cameraX), y = -Math.round(-view.cameraY);
            const enabled = surfaceGround && !view.reducedMotion && view.waterEffects?.wakes !== false;
            const stamp = enabled && this.cascade(frame,inputs,x,y);
            // The upper tier is entirely painted. There may be no regular
            // channel visible yet, so use an empty one-tile mask in that case.
            const waterMask = frame.waterMask || (stamp && gpu.white);
            if (!enabled || !waterMask) {
                this.time = undefined;
                return false;
            }
            const trout = inputs.landscape?.trout;
            this.prepare(trout?.code);
            const columns = Math.floor(width/2)+1, rows = height+1;
            const now = view.parallaxTime;
            const resized = this.width !== width || this.height !== height;
            if (resized) {
                for (const buffer of this.fields || []) buffer.destroy();
                this.width = width;
                this.height = height;
                this.fields = [0,1].map(()=>device.createBuffer({label:'Wave height and velocity',
                    size:columns*rows*8,usage:GPUBufferUsage.STORAGE}));
                this.phase = 0;
            }
            const elapsed = now-this.time;
            const reset = resized || this.time == null || elapsed < 0 || elapsed > 350 || this.scene !== view.sceneId ||
                Math.abs(x-this.left) >= width || Math.abs(y-this.top) >= height;
            if (reset) {
                this.left = x & ~1;
                this.top = y;
                this.troutTime = trout?.time;
                this.swimmers.clear();
                this.pending.length = 0;
                this.pointer = null;
            }
            this.scene = view.sceneId;
            this.time = now;
            this.collect(view,packet,x,y,now);
            for (const hit of frame.faunaSplashes || []) {
                if (this.pending.length < maxHits) this.pending.push(hit);
            }
            this.remaining = reset ? stepMs : Math.min(maxSteps*stepMs,this.remaining+elapsed);
            const steps = Math.floor(this.remaining/stepMs);
            this.remaining -= steps*stepMs;
            const field = this.fields;
            const troutTime = trout?.time ?? 0;
            const dt = Math.min(.25, Math.max(0, troutTime-(this.troutTime ?? troutTime)));
            for (let n=0;n<steps;n++) {
                const left = x & ~1;
                const count = Math.min(maxHits,this.pending.length);
                geometry.set([left,y,(left-this.left)/2,y-this.top,x-left,0,count,+(reset && !n)]);
                values.set([view.rain || 0,this.tick++,troutTime,n ? 0 : dt],8);
                for (let j=0;j<count;j++) values.set(this.pending[j],12+j*4);
                this.pending.length = 0;
                const params = this.uniforms[n];
                device.queue.writeBuffer(params,0,values);
                const pass = encoder.beginComputePass({label:'Propagate Burrwood waves'});
                pass.setPipeline(this.propagate);
                pass.setBindGroup(0,this.bind(this.propagate,[params,field[this.phase],surfaceGround,waterMask,field[1-this.phase],
                    null,null,null,null,stamp || surfaceGround]));
                pass.dispatchWorkgroups(Math.ceil(columns/8),Math.ceil(rows/8));
                pass.end();
                this.phase = 1-this.phase;
                this.left = left;
                this.top = y;
                this.troutTime = troutTime;
            }
            // On displays faster than the simulation, render the last field
            // in the new camera coordinates without advancing physics.
            const params = this.uniforms[maxSteps];
            geometry.set([this.left,this.top,0,0,x-this.left,y-this.top,0,0]);
            device.queue.writeBuffer(params,0,values);
            const pass = encoder.beginRenderPass({label:'Refract Burrwood waves',colorAttachments:[{
                view:target.createView(),loadOp:'clear',storeOp:'store',clearValue:[0,0,0,0]
            }]});
            pass.setPipeline(this.refract);
            pass.setBindGroup(0,this.bind(this.refract,[params,field[this.phase],surfaceGround,waterMask,null,source,
                gpu.texture('actors'),gpu.texture('high'),gpu.texture('above'),stamp || surfaceGround]));
            pass.draw(3);
            pass.end();
            gpu.draws++;
            return true;
        }
    }
    root.BurrwoodWaves = BurrwoodWaves;
})(self);
