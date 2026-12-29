// World-anchored slate. The runner between two neighbouring stones is also
// the route a pulse of light can follow, independent of the tile boundaries.
fn myceliumSlate(w: vec2f) -> vec3f {
    let bend = vec2f(noise(w * .034), noise(w * .043 + 7.));
    let uv = (w + 10. * bend + 2. * noise(w * .16)) / vec2f(33., 23.);
    let cell = floor(uv);
    let local = fract(uv);
    var closest = 5.;
    var second = 5.;
    var variation = 0.;
    for (var y = -1; y <= 1; y++) {
        for (var x = -1; x <= 1; x++) {
            let n = vec2f(f32(x), f32(y));
            let jitter = vec2f(hash(cell + n), hash(cell + n + 34.));
            let d = abs(n + .12 + .76 * jitter - local);
            let r = max(max(d.x, d.y), .69 * (d.x + d.y));
            if (r < closest) {
                second = closest;
                closest = r;
                variation = jitter.x;
            } else {
                second = min(second, r);
            }
        }
    }
    return vec3f(second - closest, closest, variation);
}

// Each mushroom is stamped in native pixel rows. Its gills, cap and spores
// stay attached when the player crosses a tile or the camera scrolls.
fn myceliumCaps(w: vec2f, bed: vec3f, t: f32, wake: f32) -> vec3f {
    let size = vec2f(66., 48.);
    let cell = floor(w / size);
    let seed = hash(cell);
    if (seed < .84) {return bed;}
    let center = 14. + floor(vec2f(hash(cell + 19.), hash(cell + 48.)) * (size - 28.));
    let d = w - cell * size - center;
    if (max(abs(d.x), abs(d.y)) > 14.) {return bed;}
    let glow = select(vec3f(.09, .96, .83), vec3f(.69, .31, 1.), seed > .69);
    let beat = .36 + .025 * sin(t * 1.4 + seed * 49.) + wake * .34;
    var c = bed + glow * beat * .028 * floor(5. * exp(-dot(d, d) * .017));
    let count = select(2, 3, hash(cell + 3.) > .4);
    let side = select(-1., 1., hash(cell + 29.) > .5);
    for (var i = 0; i < count; i++) {
        let large = i == 0;
        let bud = select(vec2f(-5. * side, 2.), vec2f(4. * side, 3.), i == 2);
        let pos = select(bud, vec2f(0.), large);
        let p = d - pos;
        let x = abs(p.x);
        let height = select(2., 5., large) + floor(3. * fract(seed * 19. + f32(i) * .32));
        let span = select(1., 2., large);
        if (x > span + 1.) {continue;}
        if (p.y == 1. || p.y == 2.) {c *= .61;}
        if (p.y > -height && p.y <= 0. && x < span) {
            c = select(vec3f(.13, .14, .29), vec3f(.48, .55, .73), p.x == 0.);
        }
        let v = p.y + height;
        if (v == 1. && x <= span) {c = glow * .39;}
        if (v == 0. && x <= span + 1.) {c = glow * beat;}
        if (v == -1. && x <= span) {c = mix(glow, vec3f(1.), .42) * beat;}
        if (v == -2. && x < span) {c = vec3f(.8, 1., 1.) * beat;}
    }
    return c;
}

fn mycelium(w: vec2f, gid: u32) -> vec3f {
    let p = floor(w);
    // The ink behind the authored brick faces is solid rock. Nothing on
    // this side of the wall should light up when someone walks past it.
    if(gid < 64u){
        let rockTone=floor(4.*noise(p/vec2f(18.,12.)));
        return vec3f(.043,.047,.115) + rockTone*vec3f(.008,.009,.017);
    }
    let t = floor(s.clock.x * 12.) / 12.;
    let slate = myceliumSlate(p);
    let seam = slate.x;
    let moss = noise(p * vec2f(.025, .049) + 71.);
    let chips = noise(p * vec2f(.11, .23));
    let rock = floor(3. * slate.z + chips - slate.y + .8);
    var c = vec3f(.086, .172, .25) + vec3f(.008, .012, .014) * rock;
    let tuft = moss * .75 + chips * .25;
    if (tuft > .66) {c = vec3f(.085, .225, .286);}
    if (tuft > .77) {c = vec3f(.090, .267, .311);}
    if (seam < .09) {c *= .94;}
    if (seam < .037) {c *= .91;}

    // Footfalls excite a travelling band in the nearest network of threads.
    let stepRadius = length((p - s.hero.xy) * vec2f(1., 1.34));
    let moving = min(1., length(s.hero.zw) / 34.);
    let wake = (1. - smoothstep(9., 43., stepRadius)) * moving * (1. - s.flags.y) *
        (.61 + .39 * sin(stepRadius * .23 - t * 6.));
    let colony = noise(p * vec2f(.019, .026) + 31.);
    let charge = smoothstep(.42, .78, colony + chips * .13) * .069 + wake * .57;
    let hue = noise(p * .014 + 23.);
    let glow = mix(vec3f(.43, .22, 1.), vec3f(.07, .94, .94), smoothstep(.25, .71, hue));
    let root = select(0., .84, seam < .043);
    let halo = .029 * floor(7. * max(0., 1. - seam * 4.9));
    c += glow * (root + halo) * charge;
    // Contact shadows follow the floor boundary, including the turns.
    let f=fract((p+.5)/16.)*16.-8.;
    let side=select(vec2f(-16.),vec2f(16.),f>=vec2f(0.));
    let edgeX=select(12.,8.-abs(f.x),groundAt(p+vec2f(side.x,0.))<64u);
    let edgeY=select(12.,8.-abs(f.y),groundAt(p+vec2f(0.,side.y))<64u);
    let edge=min(edgeX,edgeY);
    if(edge<1.){return vec3f(.039,.054,.124);}
    if(edge<3.){return vec3f(.053,.102,.164);}
    return myceliumCaps(p, c, t, wake)*select(1.,.84,edge<5.);
}
