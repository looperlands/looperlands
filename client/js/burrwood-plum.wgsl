// The vertex stage moves individual tips and redraws connected limbs between
// their displaced joints. The fragment stage works on an integral art grid.
struct Part {
    base:vec4f, // x, y, radius, kind
    shape:vec4f // wood: end x/y, end radius, grain. Flower: aspect, tilt, light, variation
}
struct Frame {
    clock:f32, gust:f32, scene:f32, wind:f32,
    root:vec2f, artSize:vec2f, anchor:vec2f,
    palette:f32, phase:f32
}
@group(0) @binding(0) var<uniform> frame:Frame;
@group(0) @binding(1) var<storage, read> parts:array<Part>;

// Stump Square bark, plum shadows and moss with a warmer spring ramp.
const bark = array<vec3f,6>(vec3f(34,24,45), vec3f(70,32,56), vec3f(115,48,57),
    vec3f(172,78,44), vec3f(229,132,52), vec3f(255,194,82));
const moss = array<vec3f,6>(vec3f(14,51,56),vec3f(16,83,64),vec3f(27,119,72),
    vec3f(39,152,75),vec3f(108,185,54),vec3f(165,215,54));
// Each ramp runs from the underside of a bough to its sunlit petals.
const petals = array<vec3f,40>(
    // Pink
    vec3f(55,35,81),vec3f(100,40,91),vec3f(158,53,102),vec3f(205,68,109),
    vec3f(236,95,119),vec3f(255,139,145),vec3f(255,178,163),vec3f(255,225,182),
    // Cream and gold
    vec3f(64,34,67),vec3f(108,43,61),vec3f(163,70,51),vec3f(213,112,49),
    vec3f(244,161,65),vec3f(255,203,93),vec3f(255,230,145),vec3f(255,249,210),
    // Lilac
    vec3f(41,32,76),vec3f(69,45,111),vec3f(102,61,146),vec3f(138,84,175),
    vec3f(168,108,205),vec3f(199,143,225),vec3f(232,180,236),vec3f(255,224,230),
    // Deep coral
    vec3f(54,24,61),vec3f(91,26,64),vec3f(137,28,64),vec3f(182,33,60),
    vec3f(218,49,55),vec3f(246,84,64),vec3f(255,131,84),vec3f(255,191,126),
    // Spring greens from the Stump Square oaks, with golden blossom
    vec3f(15,48,48),vec3f(18,76,51),vec3f(28,110,51),vec3f(54,150,46),
    vec3f(105,180,51),vec3f(165,210,56),vec3f(224,233,73),vec3f(255,221,92)
);

fn petal(tone:u32) -> vec3f {
    return petals[u32(frame.palette)*8u + tone];
}

fn sway(p:vec2f) -> vec2f {
    let h = clamp((-p.y-22.)/90.,0.,1.);
    let wave = (frame.clock + frame.phase)*1.35 - p.x*.013 + p.y*.009;
    let breeze = sin(wave) + .36*sin(wave*1.94 + p.x*.027);
    let impulse = max(0.,frame.gust-.34-p.x*.003);
    let push = 9.*sin(impulse*5.2)*exp(-impulse*2.35);
    let offset = h*(2.85*frame.wind*breeze + push);
    return vec2f(offset, offset*p.x*.003);
}

struct Quad {
    @builtin(position) position:vec4f,
    @location(0) @interpolate(flat) base:vec4f,
    @location(1) @interpolate(flat) shape:vec4f
}
@vertex fn growVertex(@builtin(vertex_index) n:u32, @builtin(instance_index) index:u32) -> Quad {
    let part = parts[index];
    var b = part.base;
    var sh = part.shape;
    var a = b.xy + sway(b.xy);
    var end = a;
    if (b.w == 0.) {
        end = sh.xy + sway(sh.xy);
        sh = vec4f(end, sh.zw);
    } else if (b.w == 3. || b.w == 4.) {
        // Phase, fall duration and facing are independent for every petal.
        var age = fract((frame.clock + frame.phase)/sh.y + sh.x);
        var drift = 23.;
        if (b.w == 4.) {
            age = (frame.gust - .21 - fract(sh.x + frame.phase*.24)*.65) / (sh.y*.6);
            if (age < 0. || age >= 1.) { return Quad(vec4f(2,2,0,1),b,sh); }
            drift = 28. + sh.w*18.;
        }
        let turn = sh.w*6.28 + age*16.;
        let fallen = smoothstep(0.,.94,age);
        let dx = min(drift,80.-a.x)*age + frame.wind*(10.*sin(turn) + 3.*cos(turn))*(1.-fallen);
        a = vec2f(a.x+dx, mix(a.y,sh.w*9.-4.,fallen) + (1.-fallen)*2.*sin(turn*2.));
        b.z *= min(1., (1.-age)*12.);
        sh = vec4f(.42 + .48*abs(cos(turn)), .64*sin(turn), sh.z+sin(turn), sh.w);
    }
    if (b.w != 0.) {
        a = round(a);
        end = a;
    }
    let margin = ceil(b.z*1.5 + 2.);
    let corners = array<vec2f,4>(vec2f(0,0),vec2f(1,0),vec2f(0,1),vec2f(1,1));
    let local = mix(floor(min(a,end))-margin,ceil(max(a,end))+margin,corners[n]);
    let clip = (local + frame.root)/frame.artSize * vec2f(2,-2) + vec2f(-1,1);
    return Quad(vec4f(clip,0,1),vec4f(a,b.zw),sh);
}

fn woodInk(p:vec2f, base:vec4f, shape:vec4f) -> vec3f {
    let axis = shape.xy-base.xy;
    let v = p-base.xy;
    let t = clamp(dot(v,axis)/max(.001,dot(axis,axis)),0.,1.);
    let radius = mix(base.z,shape.z,t);
    let d = v-t*axis;
    let distance = length(d);
    if (distance > max(.61,radius)) { discard; }
    let lit = (-d.x-.87*d.y)/radius;
    let ridges = cos(p.x*1.14 + .75*sin(p.y*.32) + .24*p.y + 2.4*shape.w);
    var tone = 2.03 + lit*1.96 + .77*ridges;
    if (p.y < -34.) { tone -= .56; }
    if (radius < 1.65) { tone = .65 + .7*lit; }
    if (distance > radius-1.1 && ((t>0. && t<1.) || radius<3.)) { tone = .32; }
    return bark[u32(clamp(tone+.47,0.,5.))];
}

// A pair of eyes in a dark knot blinks and ducks inside when the plum shakes.
fn hollow(d:vec2f, variation:f32) -> vec3f {
    let edge = length(vec2f(d.x-.14*d.y,d.y*.87));
    if (edge>8.6) { discard; }
    if (edge>7.5) { return bark[1]; }
    if (edge>6.2) { return select(bark[2],bark[4],d.y< -d.x); }
    if (edge>5.3) { return bark[2]; }
    // Some trunks have a healed scar instead of an inhabited hollow.
    if (variation > .43) {
        let scar = length(vec2f(d.x*1.27+.6,d.y-.6));
        return select(bark[1],bark[2],abs(scar-3.)<.75 && d.x+d.y<1.6);
    }
    let time = frame.clock + frame.phase;
    let blink = fract(time*.24 + variation);
    let hide = frame.gust>.34 && frame.gust<1.58;
    let look = round(sin(time*.83 + variation*4.));
    let eye = vec2f(abs(d.x-look)-2.,d.y);
    if (!hide && blink>.045 && eye.x==0. && abs(eye.y)<=1.) {
        return select(bark[5],vec3f(255,240,172),d.y<0.);
    }
    return bark[0];
}

fn fanInk(d:vec2f, base:vec4f, shape:vec4f) -> vec3f {
    let v = vec2f(d.x,(d.y-d.x*shape.y)/shape.x)/max(.01,base.z);
    let edge = length(v);
    let light = -.47*v.x - v.y;
    if (base.w==6.) {
        if (edge < .34) { return bark[5]; }
        if (edge > .86 + .21*cos(5.*atan2(v.y,v.x)+shape.w*6.28)) { discard; }
        return petal(select(5u,7u,light> -.21));
    }
    if (base.w!=1. && base.w!=5.) {
        if (base.z<.2 || edge>1.) { discard; }
        return petal(u32(clamp(shape.z+light,1.,7.)));
    }
    let angle = atan2(v.y,v.x+.001);
    let scallop = .12*sin(angle*5.+shape.w*8.) + .085*cos(angle*8.);
    let outline = edge - scallop;
    if (outline > 1.) { discard; }
    let fold = cos(1.93*d.x+1.15*d.y+shape.w*14.);
    var tone = shape.z + 1.46*light + .42*fold - 1.2*scallop;
    if (outline > .77 && v.y>0.) { tone -= 1.1; }
    if (base.w==5.) { return moss[u32(clamp(tone,0.,5.))]; }
    return petal(u32(clamp(tone+.5,0.,7.)));
}

@fragment fn paint(input:Quad) -> @location(0) vec4f {
    let p = floor(input.position.xy) % frame.artSize - frame.root;
    let b = input.base;
    if (b.w == 0.) { return vec4f(woodInk(p,b,input.shape)/255.,1.); }
    if (b.w == 7.) { return vec4f(hollow(round((p-b.xy)*9./b.z),input.shape.w)/255.,1.); }
    return vec4f(fanInk(p-b.xy,b,input.shape)/255.,1.);
}
