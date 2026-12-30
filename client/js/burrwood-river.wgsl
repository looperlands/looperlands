// The river bed, koi and reflected sky all use world pixels. Only wave slopes
// come from the camera-sized simulation. No tilesheet or screen colour is read.
fn swell(w:vec2f) -> f32 {
    let t=s.clock.x*.55;
    return sin(w.x*.06+w.y*.92-t*2.9+1.5*sin(w.y*.12+t*1.1))+
        .8*sin(w.x*.115-w.y*.37+t*1.8+sin(w.x*.047+t))+.48*sin(w.x*.24+w.y*1.36-t*3.1);
}
// A deck supplies its own pixel silhouette and shadow. Its dry collision
// tile must not produce an extra, square bank on the surrounding water.
fn riverBank(w: vec2f) -> bool {
    return !wet(w) && textureLoad(landMap,vec2i(floor(w/16.)),0).g==0u;
}
fn riverShore(w: vec2f) -> f32 {
    // Only the nearest three neighbours can reach the eight-pixel shoal.
    let local = fract((w + .5) / 16.) * 16. - 8.;
    let gap = 8. - abs(local);
    let side = select(vec2f(-16.), vec2f(16.), local >= vec2f(0.));
    var distance = 8.;
    if (riverBank(w + vec2f(side.x, 0.))) {distance = gap.x;}
    if (riverBank(w + vec2f(0., side.y))) {distance = min(distance, gap.y);}
    if (riverBank(w + side)) {distance = min(distance, length(gap));}
    return distance;
}

// A fixed ramp keeps small ripples and the stepped edge of a sandbar legible.
fn riverInk(level: f32) -> vec3f {
    let ramp = array<vec3f, 10>(
        vec3f(.028, .133, .261), vec3f(.032, .203, .350),
        vec3f(.027, .278, .429), vec3f(.023, .352, .495),
        vec3f(.034, .420, .546), vec3f(.047, .493, .586),
        vec3f(.079, .564, .602), vec3f(.148, .637, .615),
        vec3f(.237, .715, .654), vec3f(.364, .791, .719)
    );
    // Warm deep water in direct sun, before adding fish, foam and reflections.
    // The shallow mint edge and the night palette keep their painted hues.
    let base = ramp[u32(clamp(level, 0., 9.))];
    let deep = 1. - smoothstep(.42, .78, base.g);
    return base + vec3f(.043, .029, -.043) * s.directSun * deep;
}

// Draw a broken crest in three short runs of native pixels. Each row has its
// own phase and horizontal offset, so the crests never form a visible grid.
fn riverCrest(w: vec2f, t: f32) -> f32 {
    let row = floor(w.y / 8.);
    let x = w.x + floor(hash(vec2f(row, 81.)) * 18.);
    let cell = vec2f(floor(x / 18.), row);
    let r = hash(cell);
    if (r < .22) {return 0.;}
    let beat = t * (.88 + .44 * r) + tau * hash(cell + 17.);
    let rise = sin(beat);
    if (rise < -.28) {return 0.;}
    let local = vec2f(x, w.y) - cell * vec2f(18., 8.);
    let u = local.x - 9. - round(2. * cos(beat) + 3. * r - 1.5);
    let v = local.y - 4. - round(2. * sin(r * 47.) + .88 * rise);
    let extent = floor(1.7 + 1.7 * rise + r * 1.6);
    let strength = 1. + floor(1.08 * (rise + 1.));
    if (v == 0. && abs(u) < extent) {return strength;}
    if (v == -1. && abs(u - extent) <= 1. && rise > .1) {return strength - 1.;}
    if (v == 1. && abs(u + 1.) <= extent) {return -1.;}
    if (v == 2. && abs(u + extent) < 1.6 && rise > .3) {return 1.;}
    return 0.;
}

// The tip catches the sky. A couple of broken pixels upstream give it a
// direction even at a bend or in the dark. Keep small glints horizontal.
fn driftingFoam(c:vec3f, surface:vec2f, direction:vec2f, shore:f32) -> vec3f {
    let size=vec2f(28.,22.);
    let cell=floor(surface/size);
    let seed=hash(cell+39.);
    if(seed<.34 || shore<2.){return c;}
    let centre=8.+floor(vec2f(hash(cell+1.),hash(cell+18.))*(size-16.));
    let p=surface-cell*size-centre;
    let tail=p+direction*(4.+floor(seed*3.));
    let tip=p.y==0. && abs(p.x)<=1.;
    if(seed>.92){
        if(tip){return vec3f(.76,.77,.45);}
        if(p.y== -1. && (p.x==1. || p.x==0.)){return vec3f(.48,.60,.28);}
    }
    if(tip || all(p==direction*-2.+vec2f(1.,1.))){
        return mix(c,vec3f(.75,.92,.89),select(.36,.66,tip));
    }
    if(tail.y==0. && abs(tail.x)<=1.){return mix(c,vec3f(.48,.90,.85),.32);}
    return c;
}

// A few crests catch the sky for a frame, opening into a four-point glint.
fn riverGlint(w: vec2f, t: f32) -> f32 {
    let size = vec2f(72., 48.);
    let cell = floor(w / size);
    let r = hash(cell);
    let pulse = sin(t * (1.29 + r * .62) + tau * hash(cell + 37.));
    if (pulse < .71) {return 0.;}
    let center = 6. + floor(vec2f(r, hash(cell + 11.)) * (size - 12.));
    let d = abs(w - cell * size - center);
    if (d.y == 0. && d.x < floor((pulse - .56) * 11.)) {return 1.;}
    if (d.x == 0. && d.y < floor((pulse - .86) * 26.)) {return 1.;}
    return 0.;
}

fn riverAvoid(pos: vec2f, obstacle: vec2f) -> vec2f {
    let d = pos - obstacle;
    let r = length(d);
    return d * ((1. - smoothstep(5., 43., r)) / max(r, 2.));
}

const riverKoi = 0u;
const riverTrout = 1u;
const riverPerch = 2u;
const riverMinnow = 3u;

// Each school follows one current. Fast trout trace long runs, perch pause
// between bursts, and the minnows make tighter turns in a loose formation.
fn riverFish(bed: vec3f, w: vec2f, t: f32) -> vec3f {
    // Stagger the schools. The largest orbit plus the full tail sweep fits
    // inside one cell, so no pixel needs to search adjacent schools.
    let size = vec2f(124., 98.);
    let stagger = vec2f(71. * hash(vec2f(floor(w.y / size.y), 13.)), 0.);
    let cell = floor((w + stagger) / size);
    let seed = hash(cell);
    let species = (u32(cell.x) + 2u * u32(cell.y)) % 4u;
    let trout = species == riverTrout;
    let perch = species == riverPerch;
    let minnows = species == riverMinnow;
    let speed = (.24 + .21 * hash(cell + 17.)) * select(1., 1.48, trout || minnows);
    let turn = select(1., -1., seed > .5);
    let phase = t * speed;
    let angle = seed * tau + (phase + select(0., .29 * sin(phase * 3.), perch)) * turn;
    let orbit = select(vec2f(31., 20.), vec2f(36., 14.), trout) + vec2f(5., 4.) * sin(seed * 31. + t * .31);
    let home = (cell + .5) * size - stagger;
    let center = home + vec2f(5., 4.) * sin(vec2f(seed * 16., seed * 27.));
    let mouse = s.aim.z > .5 && wet(s.aim.xy);
    var c = bed;
    let count = select(1, 3, minnows) + select(0, 1, seed > .43);
    for (var i = 0; i < count; i++) {
        let k = f32(i);
        let hue = fract(seed * 6. + k * .41);
        let adult = .78 * (1.16 + seed * .3);
        let young = select(.55 + hue * .28, .78 * (.55 + hue * .28), species == riverKoi);
        let bodyScale = select(select(young, adult, i == 0), .39 + hue * .19, minnows);
        let phi = angle - turn * (select(.55, .28, minnows) * k + .09 * sin(t * 1.8 + k));
        let spacing = select(0., select(-7., 6., i % 2 == 0), i > 0);
        let radius = orbit + spacing;
        let unit = polar(phi);
        var pos = center + unit * radius;
        if (any(abs(w - pos) > vec2f(36.))) {continue;}
        var direction = normalize(radius * vec2f(-unit.y, unit.x)) * turn;
        var alert = 0.;
        if (s.flags.y < .5) {
            var escape = riverAvoid(pos, s.hero.xy);
            if (mouse) {escape += riverAvoid(pos, s.aim.xy);}
            if (s.dive.z > 0.) {escape += 1.8 * s.dive.z * riverAvoid(pos, s.dive.xy);}
            alert = min(1., length(escape));
            if (alert > .001) {
                escape /= max(1., length(escape));
                // Leave room for a full tail sweep on either side of the turn.
                let room = .5 * size - 15. * bodyScale - sign(escape) * (pos - home);
                let dart = escape * clamp(room, vec2f(0.), vec2f(15. + 2. * hue));
                pos += dart * select(.35, 1., wet(pos + dart));
                direction = normalize(direction + 1.8 * escape + vec2f(.0001));
            }
        }
        let delta = (w - pos) / bodyScale;
        if (dot(delta, delta) > 15. * 15.) {continue;}
        let across = vec2f(-direction.y, direction.x);
        // Dive as a bank gets close, even if a narrow spit separates two pools.
        let visibility = smoothstep(.4, 7.8, riverShore(pos));
        if (!wet(pos) || visibility < .01) {continue;}
        let x = dot(delta, direction);
        let beat = t * (select(8., 13., minnows) + hue * 2.) + seed * 47. - k;
        let flex = sin(beat + x * .38) * pow(clamp((5. - x) / 16., 0., 1.), 2.);
        let y = dot(delta, across) - (2.8 + alert * 1.7) * flex;
        let a = abs(y);
        let width = select(select(1., 1.23, perch), .70, trout || minnows);
        let span = select(select(6.7, 5.7, perch), 7.7, trout);
        let shell = length(vec2f((x - .7) / span, y / (width * clamp(2.94 + x * .19, 1.5, 3.6))));
        let shadow = delta - vec2f(2., 4.);
        c *= 1. - visibility * .39 * disc(vec2f(dot(shadow, direction) * .52, dot(shadow, across)), 3.2);
        let tail = x < -4. && x > select(-10. - a, -8. - 1.5 * a, trout || minnows) && a < (-x - 3.) * .45;
        let fins = !minnows && abs(x - 2.6 + a * .72) < 1.65 && a < width * 5.2 + sin(beat) * .55;
        if (shell > 1.18 && !tail && !fins) {continue;}
        let cream = vec3f(1., .94, .72);
        let scales = select(vec3f(1., .32, .073), vec3f(1., .68, .055), hue > .63);
        var ink = mix(scales, cream, .68);
        var opacity = .67;
        if (trout) {ink = vec3f(.28, .66, 1.);}
        if (perch) {ink = vec3f(1., .45, .05);}
        if (minnows) {ink = vec3f(.03, .14, .26);}
        if (shell <= 1.18) {
            if (trout) {
                ink = select(vec3f(.21, .53, .86), vec3f(.76, .94, 1.), a > .72);
                if (y < -.82 && x < 3.) {ink = vec3f(.42, .79, 1.);}
                if (a <= .6 && sin(x * 2.3) > .3) {ink = vec3f(.07, .16, .37);}
                if (x > 3.) {ink = vec3f(.86, .96, 1.);}
            } else if (perch) {
                ink = select(vec3f(.72, .87, .21), vec3f(1., .72, .09), a > 2. || x > 3.);
                if (x < 3. && cos(2.1 * x + a * .57) > .33) {ink = vec3f(.053, .25, .17);}
            } else if (minnows) {
                ink = select(vec3f(.022, .11, .23), vec3f(.52, 1., .96), x > 1. && a < .86);
            } else {
                let spot = sin(x * .97 + hue * 32.) + .42 * cos(y * 1.6 + x * .4);
                ink = select(cream, scales, spot > -.14 || x > 3.8);
                if (hue < .28 && x < -.7 && spot < -.63) {ink = vec3f(.14, .16, .29);}
                if (a < .67 && x > -3. && x < 3.) {ink = mix(ink, cream, .54);}
            }
            if (shell > .83) {ink *= .74;}
            if (shell > 1. || (abs(x - 4.5) < .66 && a > 1.25)) {ink = vec3f(.055, .105, .17);}
            opacity = select(.86, .97, i == 0);
        }
        c = mix(c, ink, opacity * visibility);
    }
    return c;
}

// An ivory longfin with a red crown. The caudal fin trails the spine as
// the fish turns. It sinks into the blue when a visitor comes too close.
fn longfin(bed:vec3f, w:vec2f, fish:vec4f, pattern:u32) -> vec3f {
    let d = w-fish.xy;
    if (fish.w==0. || dot(d,d)>30.*30.) {return bed;}
    let heading = polar(fish.z);
    let x = dot(d,heading);
    let flick = sin(s.clock.x*4.+x*.17);
    let y = dot(d,vec2f(-heading.y,heading.x))-flick*pow(max(0.,(10.-x)*.055),2.);
    let side = abs(y);
    let body = length(vec2f((x-2.)*.074,y*.16));
    let tail = x < -7. && x > -20.-side*.6 && abs(side+.24*x+1.) < .14*(-x);
    let fins = abs(x+.9*side-10.)<3. && side<10.+flick;
    let depth = fish.w;
    var c = bed*(1.-.32*depth*(1.-smoothstep(.76,1.1,length(vec2f((x-2.)*.07,(y-6.)*.14)))));
    if (body>1. && !tail && !fins) {return c;}
    var ink = vec3f(1.,.96,.79);
    if (body>1.) {
        ink = mix(vec3f(1.,.59,.18),ink,.5+.5*cos(side*2.7+x*.5));
    } else {
        if (length(vec2f(x-8.,y))<3.8 || (x<2. && sin(x*.58)+.7*cos(y*.85)>.36)) {
            ink = select(vec3f(1.,.29,.07),vec3f(1.,.72,.09),pattern==1u);
            if (pattern==2u && x<2.) {ink=vec3f(.17,.13,.29);}
        }
        if (x<4. && side<1.) {ink=mix(ink,vec3f(1.,1.,.81),.69);}
        if (body>.84){ink*=.68;}
        if (abs(x-10.)<1. && abs(side-3.)<1.) {ink=vec3f(.09,.08,.19);}
    }
    return mix(c,ink,depth*select(.97,.72,body>1.));
}

// Two slow, crossing swells continue to refract the bed between impacts.
// The same waves focus light into broken curves, as in the original ocean.
fn riverRefraction(w: vec2f, t: f32, grad: vec2f, shore: f32) -> vec3f {
    let phase = w * vec2f(.117, .235) + vec2f(.62, -1.06) * t
        + 1.27 * sin(w.yx * vec2f(.142, .063) + vec2f(-.51, .42) * t);
    let wave = sin(phase);
    let crossWave = sin(.084 * w.x - .171 * w.y + .69 * t);
    let drift = vec2f(1.38 * wave.y + .63 * crossWave, .84 * wave.x - .31 * crossWave);
    // Bound a splash to a few pixels and taper the bend before the bank.
    let push = grad * (5. / (1. + 2. * length(grad)));
    let bend = (drift + push) * smoothstep(.5, 6., shore) * (1. - s.flags.y);
    let focus = abs(wave.x + wave.y + .61 * crossWave);
    let band = select(0., .045, focus < .215) + select(0., .079, focus < .085);
    let light = band * (.68 + .32 * crossWave) * (1. - .68 * s.clock.w);
    return vec3f(bend, light);
}

fn river(w: vec2f, p: vec2i) -> vec3f {
    let t = floor(s.clock.x * 10.) / 10.;
    // Sample upstream in world space. Only the moving sheet refracts the
    // bed. Sandbars, fish, pools of light and banks keep their map positions.
    let velocity = vec2f(textureLoad(water, vec2i(floor(w/16.)),0).gb);
    let surface = w - round(velocity * s.clock.x);
    let day = s.clock.z;
    let grad = slope(p);
    let shore = riverShore(w);
    let lens = riverRefraction(w - velocity * (.35 * t), t, grad, shore);
    let q = w + round(lens.xy);
    // Break the contours with smaller sandbars and clusters of horizontal
    // ripples. Each patch keeps a single palette colour across its pixels.
    let depth = .54 * noise(q / vec2f(91., 58.)) + .30 * noise(q / vec2f(36., 22.))
        + .16 * noise(q / vec2f(13., 8.));
    let shelf = floor(depth * 9. - .45 + day * .68 + .18 * dither(w));
    // Surface crests stay above the refracted bed. The shallower fish
    // shift less than the sandbars, preserving their one-pixel fins.
    let crest = riverCrest(surface, t);
    let wave = swell(surface);
    let folds = noise(surface / vec2f(12., 3.6) + vec2f(.06 * t, 19.));
    let ripple = step(.753, folds + wave * .057) - step(folds + wave * .057, .239);
    let bank = select(0., -2., shore < 2. + wave * .48);
    let level = shelf + ripple + crest + bank + floor(4. * min(length(grad), 1.));
    var c = riverFish(riverInk(level), w + .42 * lens.xy, s.clock.x);
    let sky = mix(vec3f(.43, .73, .94), vec3f(.72, 1., .94), day);
    for (var i=0u;i<3u;i++) {
        if (s.koi[i].w>0.) {c = longfin(c,w+.42*lens.xy,s.koi[i],i);}
    }
    c = mix(c, sky, lens.z);
    let foam = abs(shore - 2. - round(wave * .64)) <= .55 && wave > .93;
    if (foam || length(grad) > .56) {
        c = mix(c, vec3f(.53, .91, .86), .54);
    }
    if (any(velocity!=vec2f(0.))) {c=driftingFoam(c,surface,sign(velocity),shore);}
    if (riverGlint(surface, t) > 0.) {c = mix(vec3f(.63, .93, 1.), vec3f(1., .96, .72), day);}
    return c;
}
