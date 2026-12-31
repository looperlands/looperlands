// World surface pass. All inputs are native-resolution textures
// from this frame, before weather, labels, UI and camera shake.
(function (root) {
    'use strict';
    importScripts('gpu-tracks-worker.js');
    if (!root.BurrwoodWind) importScripts('burrwood-wind-worker.js');
    const shader = `
${root.BurrwoodWind.wgsl}
struct Scene {
    size: vec2f, camera: vec2f,
    time: f32, day: f32, wet: f32, snow: f32,
    inspect: f32, motion: f32, gust: f32, count: f32,
    touches: array<vec4f, 16>,
    waves: array<vec4f, 6>,
    sky: vec4f,
    reflectWater: f32,
    localWeather: f32, rain: f32, detail: f32,
    breeze: vec4f,
    branches: array<vec4f,4>,
}
@group(0) @binding(0) var<uniform> scene: Scene;
@group(0) @binding(1) var paint: texture_2d<f32>;
@group(0) @binding(2) var ground: texture_2d<f32>;
@group(0) @binding(3) var crown: texture_2d<f32>;
@group(0) @binding(4) var bodies: texture_2d<f32>;
@group(0) @binding(5) var above: texture_2d<f32>;
@group(0) @binding(6) var canopy: texture_2d<f32>;
@group(0) @binding(7) var lamps: texture_2d<f32>;
@group(0) @binding(8) var mirror: texture_2d<f32>;
@group(0) @binding(9) var tracks: texture_2d<f32>;
@group(0) @binding(10) var normals: texture_2d<f32>;
@group(0) @binding(11) var terrain: texture_2d<f32>;
@group(0) @binding(12) var drifts: texture_2d<f32>;
@group(0) @binding(13) var moisture: texture_2d<f32>;

@vertex fn vertex(@builtin(vertex_index) id: u32) -> @builtin(position) vec4f {
    let v = vec2f(f32((id << 1u) & 2u), f32(id & 2u));
    return vec4f(v * 2. - 1., 0., 1.);
}
fn inside(p: vec2i) -> vec2i {
    return clamp(p, vec2i(0), vec2i(scene.size)-1);
}
fn material(p: vec2i) -> vec4f {
    if (textureLoad(canopy, p, 0).a > .48) { return textureLoad(crown, p, 0); }
    return textureLoad(ground, p, 0);
}
fn actor(p: vec2i) -> f32 {
    let visible = textureLoad(bodies,p,0).a * (1.-textureLoad(canopy,p,0).a);
    return max(visible,textureLoad(above,p,0).a);
}
fn swatch(id: i32) -> vec3f {
    let colors = array<vec3f, 13>(vec3f(64,58,77), vec3f(128,189,88), vec3f(202,138,83),
        vec3f(150,159,188), vec3f(173,95,51), vec3f(33,132,97), vec3f(159,232,93),
        vec3f(181,233,242), vec3f(255,226,129), vec3f(217,104,154), vec3f(40,154,223),
        vec3f(105,62,49), vec3f(255,102,56));
    return colors[clamp(id,0,12)] / 255.;
}
fn hash(p: vec2f) -> f32 {
    let q = fract(vec3f(p.xyx) * vec3f(.1031, .1030, .0973));
    let s = q + dot(q, q.yzx + 33.33);
    return fract((s.x + s.y) * s.z);
}
fn noise(w: vec2f) -> f32 {
    let a = floor(w);
    let b = smoothstep(vec2f(0), vec2f(1), fract(w));
    return mix(mix(hash(a), hash(a+vec2f(1,0)), b.x),
               mix(hash(a+vec2f(0,1)), hash(a+vec2f(1)), b.x), b.y);
}
// The open-water highlights share the simulation's two-by-one art pixels.
// Keep puddle refraction continuous as a foot crosses a reflection.
fn ripple(w: vec2f) -> f32 {
    var ring = 0.;
    for (var i = 0; i < 6; i++) {
        let wave = scene.waves[i];
        if (wave.w <= 0.) { break; }
        let d = length((w - wave.xy) * vec2f(1., 1.9)) - wave.z;
        ring += wave.w * (1.-smoothstep(.15,1.8,abs(d))) * select(-.5,1.,d>-.55);
    }
    return clamp(ring,-1.,1.);
}

fn pool(w: vec2f, base: vec3f) -> f32 {
    let edge = noise(w * vec2f(.16,.29)) - .5;
    let low = noise(w * vec2f(.026,.062)) + .22 * edge;
    let collected = smoothstep(.69,.78,low)*.79;
    if (scene.sky.w == 0.) { return collected; }
    // Rain collects along the low side of the village steps. Join the
    // existing blue puddles so their original animated rims remain readable.
    let apron = length((w - vec2f(86.5,117.98)*16.) / vec2f(61,17));
    let inn = length((w - vec2f(74.4,117.45)*16.) / vec2f(39,12));
    let shop = length((w - vec2f(97.65,117.94)*16.) / vec2f(36,12));
    let post = length((w - vec2f(103.55,116.25)*16.) / vec2f(23,9));
    let basin = min(min(apron,inn),min(shop,post));
    let dip = 1. - smoothstep(.69, .93, basin+edge*.35);
    let water = smoothstep(.035,.13,base.b-base.r);
    return max(max(dip, water),collected);
}

// For worlds without a hand-authored facade map, trace toward the nearest
// raised pixel. Mirrors have half the height of the object above its base.
fn reflectedArt(p: vec2i) -> vec4f {
    let near = textureLoad(mirror,p,0);
    if (scene.sky.w > 0. || near.a > .98) { return near; }
    for (var d = 1; d <= 24 && d < p.y; d += 2) {
        let edge = p - vec2i(0,d);
        let rise = i32(round(textureLoad(ground,edge,0).a*255.));
        if (rise < 1) { continue; }
        let distance = max(1, d - rise);
        let q = p - vec2i(0,3*distance);
        if (q.y < 0 || textureLoad(ground,q,0).a == 0.) { continue; }
        let strength = (1.-near.a)*(1.-f32(distance)/32.);
        return near + textureLoad(paint,q,0)*strength;
    }
    return near;
}

// The field is sampled on a four-pixel world grid. Interpolate between
// cell centres before clipping individual puddles to native-pixel edges.
fn dampness(w: vec2f) -> vec4f {
    if (scene.localWeather == 0.) { return vec4f(scene.wet,1.,0.,0.); }
    let c = (w-1.5)*.25 - floor(scene.camera*.25);
    let p = vec2i(floor(c));
    let last = vec2i(textureDimensions(moisture)) - 1;
    let lo = clamp(p,vec2i(0),last);
    let hi = clamp(p+1,vec2i(0),last);
    let f = fract(c);
    return mix(mix(textureLoad(moisture,lo,0),textureLoad(moisture,vec2i(hi.x,lo.y),0),f.x),
        mix(textureLoad(moisture,vec2i(lo.x,hi.y),0),textureLoad(moisture,hi,0),f.x),f.y);
}
fn runoff(w: vec2f, drip: f32) -> f32 {
    if (drip<.04 || scene.rain==0. || scene.motion==0.) { return 0.; }
    let spot = floor(w / vec2f(13,8));
    let seed = hash(spot);
    let t = fract(scene.time*(.41+seed*.49) + seed*7.);
    let d = w - spot*vec2f(13,8) - vec2f(4.+round(seed*5.),4.);
    let ring = length(d*vec2f(1.,1.95));
    var shine = 0.;
    if (t<.22 && d.x==0. && abs(d.y - floor(t*20.-4.)) <= 1.) { shine=.68; }
    if (t>=.22 && t<.69 && abs(ring-(t-.22)*10.) < .75) { shine=1.-t; }
    return shine*drip*scene.rain;
}
fn reflection(p: vec2i, w: vec2f, base: vec3f, light: vec3f, damp: vec4f) -> vec3f {
    var depth = pool(w,base);
    if (scene.localWeather>0.) {
        // Fill low hollows first, then spread over the cobbled apron.
        let low = noise(w*vec2f(.042,.11)) + .21*noise(w*vec2f(.15,.24));
        depth = max(depth*smoothstep(.04,.65,damp.y),smoothstep(1.02,1.12,low + .29*damp.y)*damp.y*.88);
    }
    let ring = ripple(w);
    let phase = w.y*.72 + w.x*.05 + scene.time*2.;
    let dx = round(1.35*sin(phase) + .61*sin(phase*2.71) + 2.6*ring);
    let m = reflectedArt(inside(p + vec2i(i32(dx),i32(round(ring*2.)))));
    let sky = vec3f(.10,.19,.32) * (.67 + .49*scene.day) + light*.09;
    let reflected = m.rgb * vec3f(.86,.95,1.08) + sky * (1.-m.a*.68);
    let soak = base * vec3f(.90,.95,1.);
    let surface = mix(soak, reflected, depth*.54 + .06);
    let rim = (1.-smoothstep(.04,.31,abs(depth-.40))) * .092;
    let glint = smoothstep(.94,1.,sin(phase)) * noise(w*.094) * depth * .11;
    let soaked = mix(base, surface + vec3f(.67,.87,1.) * (rim + glint + ring*.16*(depth+.25)), max(damp.x,damp.y*scene.localWeather));
    if (scene.localWeather == 0.) { return soaked; }
    let shine = light*.13 + vec3f(.036,.064,.115)*(.31 + scene.day*.69);
    let film = damp.x * (.48+.52*noise(w/vec2f(14.,6.)));
    return soaked*(1.-film*.15) + shine*film + vec3f(.52,.77,.94)*runoff(w,damp.z)*.65;
}

fn foliage(p: vec2i, w: vec2f, mat: vec4f, base: vec3f, light: vec3f) -> vec3f {
    var wind = sin(w.x*.031+w.y*.012-scene.time*1.6) + .34*sin(w.y*.08-scene.time*2.2);
    let tree = round(mat.r*255.)==5.;
    if (scene.breeze.z>=0.) {wind = scene.breeze.x*gustAt(w,scene.breeze);}
    var bend = 0.;
    var brush = 0.;
    for (var i = 0; i < i32(scene.count); i++) {
        let touch = scene.touches[i];
        let d = w - touch.xy + vec2f(0,9);
        let influence = 1. - smoothstep(3.,21.,length(d*vec2f(1.,.84)));
        bend += influence * clamp(d.x*.19,-1.,1.)*3.;
        brush = max(brush, influence);
    }
    var lean = mat.b * (wind*scene.gust + clamp(bend,-4.,4.)) * scene.motion;
    if (scene.breeze.z>=0.) {
        lean = mat.b*(wind+clamp(bend,-4.,4.));
        if (tree) {
            // Generated crowns already bend at the branch joints. Atlas
            // crowns use the same impulse, tapering to zero at their roots.
            lean = 0.;
            if (scene.sky.z==0.) {
                lean = mat.b*wind;
                for (var i=0;i<4;i++) {
                    let branch = scene.branches[i];
                    if (branch.y==0.) {break;}
                    let range = length((w-branch.xy+vec2f(0,51))*vec2f(1,.79));
                    lean += branch.z*mat.b*(1.-smoothstep(24.,45.,range));
                }
            }
        }
    }
    let q = inside(p - vec2i(i32(round(lean)),i32(round(brush*mat.b*scene.motion*2.))));
    var leaf = base;
    if (material(q).r == mat.r && actor(q) < .1) { leaf = textureLoad(paint, q, 0).rgb; }
    let fleck = smoothstep(.16,.58,mat.g);
    let backlit = light * vec3f(.87,1.,.49) + vec3f(.34,.52,.19) * scene.day;
    return leaf + fleck * backlit * (.074 + .042*wind*scene.motion + .17*brush);
}

// Tangent space points right, up and out of the screen. Derive relief from
// the illustrated swatch and its current terrain (pavers, leaves or waves).
// Using the layers before actors and lighting keeps shadows out of the relief.
fn heightAt(p: vec2i, center: vec4f, outside: f32) -> f32 {
    let front = textureLoad(canopy,p,0);
    let over = front.a > .48;
    let m = select(textureLoad(ground,p,0),textureLoad(crown,p,0),over);
    let art = select(textureLoad(terrain,p,0),front,over);
    let luma = dot(art.rgb,vec3f(.21,.72,.07));
    let generated = scene.sky.z > 0. && (round(m.r*255.)==10. || (m.b==0. && m.r<=4./255.));
    let reliefHeight = select(mix(m.g,luma,.68),luma,generated);
    return select(outside,reliefHeight,m.r==center.r);
}
@fragment fn relief(@builtin(position) pos: vec4f) -> @location(0) vec4f {
    let p = vec2i(pos.xy);
    let mat = material(p);
    let id = i32(round(mat.r*255.));
    let flat = vec4f(.5,.5,1.,0.);
    if (id == 0 || id >= 12) { return flat; }
    let dx = heightAt(inside(p - vec2i(1,0)),mat,0.) - heightAt(inside(p + vec2i(1,0)),mat,0.);
    let dy = heightAt(inside(p + vec2i(0,1)),mat,0.) - heightAt(inside(p - vec2i(0,1)),mat,0.);
    var slope = vec2f(dx,dy);
    if (scene.detail>0. && (id==3 || id==4 || id==5 || id==6 || id==11)) {
        // A second relief scale catches broad stone bevels and leaf clusters.
        // Replicate the centre height across a material seam, avoiding a shiny
        // line around an entire building. Retain the fine grain across boards.
        let centre = heightAt(p,mat,0.);
        var broad = vec2f(0.);
        let axis = array<vec2i,2>(vec2i(2,0),vec2i(0,-2));
        for (var k=0;k<2;k++) {
            let a = inside(p-axis[k]);
            let b = inside(p+axis[k]);
            broad[k] = heightAt(a,mat,centre)-heightAt(b,mat,centre);
        }
        let weight = select(vec2f(.43),vec2f(.55,.21),id==4);
        slope = mix(slope,broad,weight)*1.23;
    }
    var gloss = .08;
    if (id == 10) {
        // The live river already contains the current and refracted ripples.
        // Keep the extra wind chop local so no crest spans the whole viewport.
        let w = floor(pos.xy) + scene.camera;
        let swell = noise(w/vec2f(21.,8.) + vec2f(.28,-.43)*scene.time) - .5;
        let chop = noise(w/vec2f(11.,3.7) + vec2f(-.19,.71)*scene.time + swell) - .5;
        slope = slope*1.35 + vec2f(.16*swell,.34*chop);
        if (scene.breeze.z>0.) {
            let gust = gustAt(w,scene.breeze);
            slope += vec2f(scene.breeze.x,-scene.breeze.y)*gust*(.045+.15*chop);
        }
        gloss = .70;
    } else if (id == 3) {
        slope *= 2.45;
        gloss = .19 + scene.wet*.45;
    } else if (id == 4 || id == 11) {
        slope *= select(vec2f(1.42,2.1),vec2f(2.28,1.36),id==11 && scene.detail>0.);
        gloss = .14 + scene.wet*.26;
    } else if (id == 5 || id == 6) {
        slope *= 1.65;
        gloss = .09 + scene.wet*.17;
    } else if (id == 7 || id == 8) {
        gloss = .68;
    }
    let n = normalize(vec3f(clamp(slope,vec2f(-1.35),vec2f(1.35)),1.));
    return vec4f(n*.5+.5,gloss);
}
fn intensity(p: vec2i) -> f32 {
    return dot(textureLoad(lamps,inside(p),0).rgb,vec3f(.30,.59,.11));
}
// Follow the local gradient of the existing shadowed light field so moving
// lanterns, fire and daylight can illuminate opposite sides of the same ridge.
fn relight(p: vec2i, packed: vec4f, light: vec3f, color: vec3f, id: i32) -> vec3f {
    let n = normalize(packed.rgb*2.-1.);
    let dx = intensity(p+vec2i(5,0)) - intensity(p-vec2i(5,0));
    let dy = intensity(p-vec2i(0,5)) - intensity(p+vec2i(0,5));
    let local = normalize(vec3f(dx*5.,dy*5.,.66));
    let sky = normalize(vec3f(scene.sky.xy,.78));
    let daylight = vec3f(.98,.91,.76)*scene.day*.54 + vec3f(.08,.14,.23)*(1.-scene.day);
    let tint = select(vec3f(.84,.93,1.),vec3f(1.,.68,.37),id==4 || id==11);
    // The paint is already lit. Apply the difference relative to a flat
    // receiver, keeping black outlines and bright window centres intact.
    let diffuse = daylight*(dot(n,sky)-sky.z) + light*(dot(n,local)-local.z);
    let halfLocal = normalize(local + vec3f(0,0,1));
    let halfSky = normalize(sky + vec3f(0,0,1));
    let gloss = packed.a;
    let power = 9.+gloss*26.;
    let shine = light*pow(max(0.,dot(n,halfLocal)),power) +
        daylight*pow(max(0.,dot(n,halfSky)),power);
    let ink = smoothstep(.065,.34,max(color.r,max(color.g,color.b)));
    let bounce = (.41*diffuse*color + .29*gloss*shine)*tint;
    return color + bounce*ink*(1.-color)*mix(1.,.32,scene.snow);
}

@fragment fn fragment(@builtin(position) pos: vec4f) -> @location(0) vec4f {
    let p = vec2i(pos.xy);
    let w = floor(pos.xy) + scene.camera;
    let src = textureLoad(paint,p,0);
    let cover = actor(p);
    if (cover >= .97 || src.a < .5) { return src; }
    let mat = material(p);
    let id = i32(round(mat.r*255.));
    let packed = textureLoad(normals,p,0);
    if (scene.inspect == 3.) { return vec4f(mix(packed.rgb,src.rgb,cover),src.a); }
    if (scene.inspect == 2.) {
        let debug = swatch(id) * (.59+.78*mat.g);
        return vec4f(mix(src.rgb,debug,.87*(1.-cover)),src.a);
    }
    if (id == 0 || id == 12) { return src; }
    let light = textureLoad(lamps,p,0).rgb;
    var color = src.rgb;
    if (id == 5 || id == 6 || (id == 9 && mat.b > 0.)) {
        color = foliage(p,w,mat,color,light);
    } else if (id == 10) {
        let cell = vec2f(2.*floor(w.x*.5)+.5,w.y);
        let ring = round(ripple(cell)*3.)/3.;
        // Use the same normal for the reflected light and the glint.
        let wave = clamp((packed.g-.5)*6.,-1.,1.);
        let q = inside(p+vec2i(i32(round(2.4*ring)),i32(round(ring))));
        if (material(q).r == mat.r && actor(q) < .1) { color = textureLoad(paint,q,0).rgb; }
        if (scene.reflectWater > 0.) {
            let reflected = reflectedArt(inside(q + vec2i(i32(round(wave)),0)));
            color += .21*(reflected.rgb*vec3f(.78,.93,1.) - color*reflected.a);
        }
        color += vec3f(.54,.87,1.)*(ring*.24 + smoothstep(.72,1.,wave)*.024)
            + light * (.13 + .065*wave);
    }
    color = relight(p,packed,light,color,id);
    let floorTile = id == 2 || ((id == 3 || id == 4) && mat.b == 0.);
    if (floorTile || id == 1) {
        let damp = dampness(w);
        if (floorTile && max(damp.x,damp.y*scene.localWeather) > .01) {
            color = reflection(p,w,color,light,damp);
        }
        if (id == 1 && scene.localWeather > 0.) {
            color = color * (1.-vec3f(.23,.13,.04)*damp.x) + vec3f(.36,.64,.76)*runoff(w,damp.z);
        }
        let step = textureLoad(tracks,p,0).rgb;
        if (scene.snow > .01) {
            // The same per-pixel drift mask used by the lighting pass keeps
            // bare patches clear, even under blue moonlight.
            let snow = textureLoad(drifts,p,0).a;
            color += snow * color * (vec3f(.22,.23,.24)*step.g - vec3f(.52,.42,.29)*step.r);
        } else if (id == 1) {
            color += damp.x * (vec3f(.058,.093,.028)*step.b + .038*step.g - color*.36*step.r);
        } else if (id == 2) {
            color += damp.x * (vec3f(.071,.052,.03)*step.g - color*.44*step.r);
        }
    }
    return vec4f(mix(color,src.rgb,cover),src.a);
}
`;

    const contacts = 16, ripples = 6;
    class GpuSurfaces {
        constructor(gpu, mapId) {
            this.gpu = gpu;
            this.mapId = mapId;
            if (mapId === 'burrwood') {
                if (!root.BurrwoodSurfaceMap) importScripts('burrwood-surface-map.js');
                if (!root.BurrwoodWildlife) importScripts('burrwood-wildlife-worker.js');
                this.map = new root.BurrwoodSurfaceMap(gpu);
                this.wildlife = new root.BurrwoodWildlife(gpu);
            }
            this.tracks = new root.GpuTracks(gpu);
            this.waves = [];
            this.values = new Float32Array(40 + 4*(contacts + ripples));
            const module = gpu.device.createShaderModule({label: 'World surfaces', code: shader});
            const pipeline = entryPoint => gpu.device.createRenderPipeline({label: 'Surface ' + entryPoint, layout: 'auto',
                vertex: {module, entryPoint: 'vertex'},
                fragment: {module, entryPoint, targets: [{format:'rgba8unorm'}]}});
            this.relief = pipeline('relief');
            this.pipeline = pipeline('fragment');
            this.uniform = gpu.device.createBuffer({label: 'Surface weather and contacts', size: this.values.byteLength,
                usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST});
        }

        destroy() {
            this.map?.destroy();
            this.uniform.destroy();
            this.wildlife?.destroy();
            for (const name of ['surfaceVisible', 'surfaceGround', 'surfaceRoads', 'surfaceHigh', 'surfaceSource', 'surfaceMirror', 'surfaceTracks', 'surfaceNormals']) {
                this.gpu.releaseLayer(name);
            }
        }

        // All crops reference this frame's render targets. Scale each 16px
        // row to exactly eight reflected rows to avoid seams between tiles.
        mirrors(frame, source, landscape, left, top) {
            const gpu = this.gpu;
            for (const {dx, dy, rise} of frame.surfaceFacades || []) {
                const end = dy + rise * 1.5;
                if (end <= 0 || end - 8 >= gpu.height || dy < -15) continue;
                gpu.draw('surfaceMirror', source, dx, dy, 16, 16, dx, end, 16, -8,
                    {alpha: Math.max(.18,1-rise/210)});
            }
            // Sample the swinging glass at its live position, with the pivot
            // of the reflection fixed at the foot of the post.
            for (const lamp of landscape?.lights || []) {
                const x = Math.round(lamp.x)-left, y = Math.round(lamp.y)-top;
                if (x < -10 || x > gpu.width+10 || y < 0 || y+26 >= gpu.height) continue;
                gpu.draw('surfaceMirror', source,x-9,y-10,18,23,x-9,y+55,18,-15);
            }
        }

        wave(x, y, now) {
            this.waves.unshift({x,y,now});
            if (this.waves.length > ripples) this.waves.pop();
        }

        disturbances(view, pointer, left, top) {
            const now = view.parallaxTime;
            const foot = view.player;
            if (this.scene !== view.sceneId || this.time == null || view.reducedMotion || now < this.time || now - this.time > 500) {
                this.waves.length = 0;
                this.pointer = this.foot = null;
                this.lastPointer = -Infinity;
            }
            this.scene = view.sceneId;
            this.time = now;
            if (view.reducedMotion) return;
            if (foot && (!this.foot || Math.hypot(foot.x-this.foot.x,foot.y-this.foot.y) >= 10)) {
                if (this.foot && Math.hypot(foot.x-this.foot.x,foot.y-this.foot.y) < 30) this.wave(foot.x+8,foot.y+14,now);
                this.foot = {x:foot.x,y:foot.y};
            }
            if (pointer && this.pointer && now - this.lastPointer > 90 &&
                Math.hypot(pointer[0]-this.pointer[0],pointer[1]-this.pointer[1]) > 1) {
                this.wave(pointer[0]+left,pointer[1]+top,now);
                this.lastPointer = now;
            }
            this.pointer = pointer;
            for (let i = 0; i < this.waves.length; i++) {
                const wave = this.waves[i], age = (now - wave.now)/870;
                if (age >= 1) break;
                this.values.set([wave.x, wave.y, 1 + age*24, 1-age], 12 + 4*(contacts + i));
            }
        }

        bodies(view, left, top, wet) {
            const gpu = this.gpu;
            let count = 0;
            if (view.player && !view.reducedMotion) {
                this.values.set([view.player.x+8, view.player.y+15, 0, 0],12);
                count++;
            }
            for (const actor of view.entityData) {
                if (actor.groundEffect || actor.globalAlpha === 0 || actor.dissolve || actor.immersion) continue;
                const body = actor.drawData?.find(part => part.shadowBody);
                if (!body) continue;
                const x = actor.waterX ?? actor.photoActor?.x ??
                    (actor.translateX + (actor.scaleX === -1 ? -1 : 1)*(body.dx+body.dW/2))/view.scale;
                const y = actor.depthY;
                if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
                if (!view.reducedMotion && count < contacts && !actor.localPlayer) this.values.set([x,y,0,0],12 + count++*4);
                if (!wet) continue;
                const dx = Math.round(x)-left-13, dy = Math.round(y)-top;
                gpu.draw('surfaceMirror',gpu.texture('actors'),dx,dy-32,26,32,dx,dy+22,26,-22);
            }
            this.values[11] = count;
        }

        draw(frame, packet, {landscape}) {
            const {gpu, values} = this;
            const {view} = frame;
            const left = -Math.round(-view.cameraX), top = -Math.round(-view.cameraY);
            const inspect = packet.surfaceMode !== 1;
            const snow = view.snowDepth || 0;
            const wet = Math.min(1,Math.max(view.groundWeather?.wet || 0,(view.rain || 0)*1.6))*(1-snow);
            const motion = !view.reducedMotion;
            values.fill(0);
            values.set([gpu.width,gpu.height,left,top,
                motion ? Math.floor(view.parallaxTime/90)*.09 : 0, view.daylight ?? 1, wet, snow,
                packet.surfaceMode, +motion, .94 + (view.storm || 0)*.62]);
            const reflectWater = view.waterEffects?.reflections !== false && !!(frame.waterMask || landscape?.ocean);
            const sky = 12 + 4*(contacts + ripples);
            const detail = frame.sunlit || (this.map && packet.surfaceMode===3);
            values.set([frame.sky?.x ?? -.54, -(frame.sky?.y ?? -.67), +!!landscape, +!!this.map,
                +reflectWater, +!!frame.localWeather, view.rain || 0, detail ? 1 : 0],sky);
            values[sky+10] = -1;
            frame.wind?.write(values,sky+8);
            if (frame.branches) values.set(frame.branches,sky+12);
            const source = gpu.texture('surfaceSource');
            if (!inspect) {
                const reflective = wet > .01 || reflectWater || !!frame.localWeather;
                if (reflective) this.mirrors(frame, source, landscape, left, top);
                this.bodies(view,left,top,reflective);
                this.disturbances(view,packet.surfacePointer,left,top);
            }
            // Preserve any scenery already projected by this frame's landscape.
            const mirror = inspect ? gpu.white : gpu.flush('surfaceMirror', frame.surfaceMirror, !!frame.surfaceMirror);
            const tracks = inspect ? gpu.white : this.tracks.draw(frame);
            gpu.device.queue.writeBuffer(this.uniform,0,values);
            const layers = {2:frame.surfaceGround, 3:frame.surfaceHigh ?? gpu.white, 6:gpu.texture('high')};
            const normals = gpu.texture('surfaceNormals');
            if (packet.surfaceMode !== 2) this.render(this.relief,normals,{...layers,11:gpu.texture('ground')});
            this.render(this.pipeline,gpu.texture('lit'),{...layers,1:source,4:gpu.texture('actors'),
                5:gpu.texture('above'),7:gpu.texture('illumination'),8:mirror,9:tracks,10:normals,
                12:gpu.texture('snow'),13:frame.localWeather || gpu.white});
        }

        render(pipeline, target, textures) {
            const gpu = this.gpu;
            const group = gpu.device.createBindGroup({layout: pipeline.getBindGroupLayout(0), entries: [
                {binding:0,resource:{buffer:this.uniform}},
                ...Object.entries(textures).map(([binding,texture]) => ({binding:Number(binding),resource:texture.createView()}))
            ]});
            const pass = gpu.encoder.beginRenderPass({label:target.label, colorAttachments:[{
                view:target.createView(), loadOp:'clear',clearValue:[0,0,0,0],storeOp:'store'
            }]});
            pass.setPipeline(pipeline);
            pass.setBindGroup(0,group);
            pass.draw(3);
            pass.end();
            gpu.draws++;
        }
    }
    root.GpuSurfaces = GpuSurfaces;
})(self);
