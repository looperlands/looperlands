// Burrwood's native-pixel floor. Tile IDs describe materials and connectivity.
// All surface details are generated in world coordinates, independent of the camera.
fn meadowRoad(gid:u32) -> bool {return gid >= 22u && gid <= 35u;}
fn meadowGrass(gid:u32) -> bool {
    return (gid >= 1u && gid <= 21u) || (gid >= 113u && gid <= 119u);
}
fn meadowCoverage(gid:u32, here:f32) -> f32 {
    // At a bridge, house or shoreline the existing material continues to the cut.
    if (meadowRoad(gid)) {return 1.;}
    if (meadowGrass(gid)) {return 0.;}
    return here;
}

// Small, broken strokes catch the light on a patch of grass or sand.
// Stagger the pairs and keep each stroke a single shade across its width.
fn meadowMarks(w:vec2f) -> f32 {
    let size = vec2f(12.,9.);
    let q = w + vec2f(5.*floor(w.y/size.y),0.);
    let cell = floor(q/size);
    let seed = hash(cell+67.);
    if (seed>.55) {return 0.;}
    let centre = floor(vec2f(3.,2.) + vec2f(hash(cell+4.),hash(cell-2.))*vec2f(5.,4.));
    let p = q - cell*size - centre;
    let stroke = p.y==0. && abs(p.x)<=1.+step(.21,seed);
    let pair = p.y==2. && p.x>=2. && p.x<=3. && seed<.37;
    if (stroke || pair) {return select(.060,-.048,hash(cell+7.)>.58);}
    return 0.;
}

struct Paver {
    side:vec2f,
    gap:f32,
    seed:f32,
    paved:bool,
}

// The difference between the two nearest stone distances measures the joint.
// An octagonal distance keeps flat facets on the paving, even around a bend.
fn paverAt(w:vec2f) -> Paver {
    let grid = w / vec2f(14.,10.);
    let baseCell = floor(grid);
    var first = 5.;
    var second = 5.;
    var seed = 0.;
    var side = vec2f(0.);
    for (var y = -1; y <= 1; y++) {
        for (var x = -1; x <= 1; x++) {
            let cell = baseCell + vec2f(f32(x), f32(y));
            let jitter = vec2f(hash(cell),hash(cell+13.4));
            let delta = grid - cell - .16 - jitter*.68;
            let d = abs(delta);
            let r = max(max(d.x,d.y), (d.x+d.y)*.71);
            if (r < first) {
                second = first;
                first = r;
                side = delta;
                seed = jitter.y;
            } else {
                second = min(second,r);
            }
        }
    }
    // At the two ends of the street and on side roads, decide whether to
    // keep the entire stone at its centre. No cut faces or translucent gaps.
    let centre = w - side * vec2f(14.,10.);
    return Paver(side,second-first,seed,villageEdge(centre)<=(seed-.5)*2.1);
}

// The comparison's material map starts with the authored tiles. Update
// only paved dirt pixels using the same stone boundaries as the street.
@fragment fn roadMaterials(@builtin(position) pixel:vec4f) -> @location(0) vec4f {
    let m = textureLoad(art,vec2i(pixel.xy),0);
    let w = floor(pixel.xy)+s.viewport.zw;
    if (round(m.r*255.)==2. && villageEdge(w)<4. && paverAt(w).paved) {
        return vec4f(3./255.,m.g,0.,1.);
    }
    return m;
}

fn meadowPavers(w:vec2f, verge:f32, coarse:f32) -> vec3f {
    let stone = paverAt(w);
    if (!stone.paved) {return meadowTrail(w,verge,coarse);}
    let side = stone.side;
    let seed = stone.seed;
    let gap = stone.gap;
    // Keep every joint intact through the street. Only the grass verge can
    // cover a stone, with small chips following the native pixel grid.
    var rock = vec3f(.85,.662,.462) + (floor(seed*5.)-2.)*vec3f(.019,.02,.021);
    if (gap < .2) {
        let bevel = select(.074,-.068,side.y + side.x*.43 > 0.);
        rock += vec3f(bevel);
        if (gap < .094) {
            rock = vec3f(.643,.452,.305);
            if (verge + coarse*.6 > .89) {rock = vec3f(.427,.468,.206);}
        }
    }
    if (verge > .58 + (seed-.5)*.24 + .12*dither(w)) {
        rock = mix(vec3f(.765,.535,.319),vec3f(.94,.737,.454),floor(coarse*5.+.26*dither(w))*.2);
    }
    var c = rock + vec3f(.55*meadowMarks(w));
    if (verge > .74) {c *= vec3f(.82,.795,.83);}
    return c;
}

// Integrate verge coverage over a two-tile radius. Contours of this field
// follow the road through bends and fade into open clearings at junctions.
fn meadowShoulder(pos:vec2f) -> f32 {
    let nearest = floor(pos/16.-.5)+.5;
    var coverage = 0.;
    for (var y=-1; y<=2; y++) {
        for (var x=-1; x<=2; x++) {
            let centre = nearest + vec2f(f32(x), f32(y));
            let d = centre - pos/16.;
            let weight = max(0.,1.-.25*dot(d,d));
            if (meadowGrass(groundAt(centre*16.))) {coverage += weight*weight;}
        }
    }
    return coverage*.24;
}

fn meadowTrail(w:vec2f, verge:f32, coarse:f32) -> vec3f {
    let edge = meadowShoulder(w+.5);
    let dust = noise(w*.041+11.);
    let wear = .51*coarse+.3*dust+.19-.72*edge-.25*verge;
    var c = mix(vec3f(.759,.51,.305),vec3f(.997,.815,.51),round(clamp(wear,0.,1.)*5.+.31*dither(w))*.2);
    c += vec3f(1.,.86,.55)*meadowMarks(w);
    if (verge > .72) {c *= vec3f(.79,.775,.82);}

    // Small groups of stones are pushed towards the margins.
    let size = vec2f(18.,13.);
    let q = w + vec2f(7.*floor(w.y/size.y),0.);
    let cell = floor(q/size);
    let seed = hash(cell+21.4);
    if (seed < .079 + min(edge,.275)) {
        var p = q - cell*size - floor(vec2f(6.,4.)+vec2f(hash(cell),hash(cell+5.9))*vec2f(7.,6.));
        p.x *= select(1.,-1.,seed>.106);
        let d = abs(p.x)*.71 + abs(p.y);
        let small = abs(p.x-4.)+abs(p.y+select(-1.,2.,seed>.054));
        if (d < 1.85 || small <= 1.) {
            let shade = select(p.y, p.y+select(-1.,2.,seed>.054), small <= 1.);
            c = select(vec3f(.76,.567,.414),vec3f(.68,.507,.388),seed < .15);
            if (shade < 0.) {c += vec3f(.195,.20,.153);}
            if (shade > 0.) {c *= .7;}
        }
        if (p.y==2. && abs(p.x+3.) <= 1.) {c *= .77;}
    }
    return c;
}

// Clover, curled fern fronds and wildflowers share roots in sheltered patches.
fn meadowSprigs(w:vec2f, turf:vec3f, margin:f32, autumn:bool) -> vec3f {
    let size = vec2f(15.,13.);
    let q = w + vec2f(floor(hash(vec2f(floor(w.y/13.),17.))*15.),0.);
    let cell = floor(q/size);
    let seed = hash(cell+2.7);
    let colony = noise(cell*.49);
    if (seed > .023 + .42*smoothstep(.51,.82,colony)+margin*.26) {return turf;}
    let variation = hash(cell+17.9);
    let root = floor(vec2f(5.,8.) + vec2f(5.*hash(cell+43.),4.*hash(cell)));
    let local = q-cell*size-root;
    let anchor = w-local;
    let h = -local.y;
    let lean = sin(anchor.x*.043+anchor.y*.025-s.clock.x*2.35);
    let x = local.x - round(lean*h*.124);
    let r = abs(x);
    var c = turf;
    let dark = select(vec3f(.114,.334,.236),vec3f(.48,.262,.134),autumn);
    let green = select(vec3f(.34,.675,.23),vec3f(.83,.50,.182),autumn);
    let bright = select(vec3f(.71,.889,.323),vec3f(1.,.817,.292),autumn);
    if (h <= 0. && r - 1.5*h < 5.) {c *= .8;}
    if (h < 0.) {return c;}
    if (variation < .37) {
        // The side leaflets shorten and bend down at the ends of the stem.
        let bend = select(-1.,1.,variation<.19);
        let arc = abs(x-bend*floor(.05*h*h));
        let row = h-floor(arc*.79);
        if (arc==0. && h<=6.) {c=mix(dark,bright,h/6.);}
        if (arc>0. && row>=0. && row<=4. && arc<=4.-floor(row*.51)) {
            c = select(dark,green,row%2.==0.);
            if (arc>=3.-floor(row*.5) && row%2.==0.) {c=bright;}
        }
    } else {
        let petals = abs(r-2.) + abs(h-2.);
        if (petals<=2. || r+abs(h-4.)<=2.) {
            c = select(dark,green,petals<=1. || r+abs(h-4.)<=1.);
            if (petals==1. && h>2.) {c=bright;}
        }
        if (variation > .59) {
            let level = select(5.,6.,variation>.72);
            if (r==0. && h<=level) {c=bright;}
            let ring = r+abs(h-level);
            if (ring<=2. && r<=1.) {
                c = select(vec3f(1.,.419,.387),vec3f(.738,.625,1.),colony>.47);
                if (variation>.89) {c=vec3f(1.,.864,.48);}
                if (h>level) {c=mix(c,vec3f(1.),.66);}
                if (ring==0.) {c=vec3f(1.,.87,.266);}
            }
        }
    }
    return c;
}

// A tuft has a dark contact shadow, three fanning leaves and sometimes a bloom.
// Grouping by slightly jittered, staggered roots avoids a lawn of identical dots.
fn meadowTufts(w:vec2f, turf:vec3f, autumn:bool) -> vec3f {
    let q = w + vec2f(floor(hash(vec2f(floor(w.y/8.),37.))*10.),0.);
    let cell = floor(q/vec2f(10.,8.));
    let seed = hash(cell+31.7);
    let patchiness = noise(cell*.23);
    if (seed > .025 + .47*smoothstep(.375,.82,patchiness)) {return turf;}
    let leaf = hash(cell + 12.7);
    let root = vec2f(3.+floor(hash(cell+3.1)*4.),4.+floor(hash(cell+4.4)*3.));
    let local = q - cell*vec2f(10.,8.) - root;
    let foot = w-local-s.hero.xy;
    let pressed = 1.-smoothstep(2.,14.,length(foot*vec2f(1.,1.4)));
    let height = min(root.y,2.+floor(leaf*3. + patchiness*1.9 - pressed*1.5));
    let up = -local.y;
    if (up < -1. || up > height+1.) {return turf;}
    let anchor = w-local;
    var wind = sin(anchor.x*.047+anchor.y*.025-s.clock.x*2.35) + .43*sin(anchor.x*.12+s.clock.x*.89);
    if (s.breeze.z>=0.) { wind=s.breeze.x*gustAt(anchor,s.breeze); }
    let px = local.x - round(up*(wind*.173 + pressed*sign(foot.x)*.59));
    let spread = abs(px);
    var c = turf;
    if (up <= 0. && spread <= 2.-abs(up)) {c *= .85;}
    if (up >= 0. && up < height) {
        let centre = px == 0.;
        let blade = spread == 1.+floor(up*.5) && up < height - select(2.,1.,px > 0.);
        if (centre || blade) {
            let tip = select(vec3f(.66,.886,.294),vec3f(1.,.762,.266),autumn);
            c = mix(turf*.72,tip,(up+1.)/height);
        }
    }
    if (seed < .008 + .157*max(0.,patchiness-.49) && height >= 3.) {
        let petals = abs(up-height+1.)+spread;
        if (petals == 1.) {
            c = select(vec3f(1.,.637,.508), vec3f(.96,.982,.844),leaf > .52);
            if (leaf > .82) {c=vec3f(.759,.653,1.);}
        }
        if (petals == 0.) {c=vec3f(1.,.84,.175);}
    }
    return c;
}

fn meadow(w:vec2f, gid:u32) -> vec3f {
    let pixel = floor(w);
    let pos = pixel + .5;
    let broad = noise(pos * vec2f(.019,.029));
    let contour = noise(pos * vec2f(.073,.106));
    let coarse = .76*broad + .24*contour;
    // Interpolate the four nearest material centres. Warp the contour, not
    // individual tiles, so a curved edge stays continuous across cell borders.
    let offset = fract(pos/16.)-.5;
    let stepTo = sign(offset)*16.;
    let across = groundAt(pos + vec2f(stepTo.x,0.));
    let along = groundAt(pos + vec2f(0.,stepTo.y));
    let diagonal = groundAt(pos + stepTo);
    let t = .5*smoothstep(vec2f(.02),vec2f(.5),abs(offset));
    let here = select(0.,1.,meadowRoad(gid));
    let mask = mix(mix(here,meadowCoverage(across,here),t.x),
                   mix(meadowCoverage(along,here),meadowCoverage(diagonal,here),t.x),t.y);
    let path = mask + (contour-.5)*.24;
    if (path > .5) {
        let verge = 1.-smoothstep(.495,.82,path);
        if (villageEdge(w)<4.) {return meadowPavers(pixel,verge,coarse);}
        return meadowTrail(pixel,verge,coarse);
    }
    var grass = gid;
    if (meadowRoad(grass)) {
        grass = select(diagonal,along,meadowGrass(along));
        if (meadowGrass(across)) {grass = across;}
    }
    let autumn = grass>=15u && grass<=21u;
    // Keep the dominant fills of the four original grass families. Shade
    // whole patches in a few steps and reserve motion for individual leaves.
    var turf = vec3f(.557,.737,.314);
    if (grass>=8u && grass<=14u) {turf=vec3f(.475,.718,.376);}
    if (grass>=113u) {turf=vec3f(.271,.608,.329);}
    if (autumn) {turf=vec3f(.78,.561,.286);}
    turf += round((coarse-.5)*3.+.34*dither(pixel))*vec3f(.036,.038,.017);
    turf += vec3f(1.,.92,.47)*meadowMarks(pixel);
    if (path > .36) {turf *= .89;}
    let margin = smoothstep(.015,.39,mask);
    return meadowSprigs(pixel,meadowTufts(pixel,turf,autumn),margin,autumn);
}
