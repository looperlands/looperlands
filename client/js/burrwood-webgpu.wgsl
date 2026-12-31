// Burrwood · Starfall. Coordinates are native art pixels, positive Y down.
struct TroutLeap {
    path: vec4f, // waterline endpoints in world pixels
    height: f32, duration: f32, launch: f32, padding: f32,
}
struct Scene {
    viewport: vec4f, // extent, camera
    hero: vec4f,     // feet, velocity
    clock: vec4f,    // elapsed, delta, daylight, storm
    spell: vec4f,     // target, age, first impact
    aim: vec4f,      // pointer, active, colour
    shift: vec4f,    // camera delta, discontinuity, orchard
    flags: vec4f,    // particle count, reduced motion, falls, cast id
    village: vec4f,  // limits of paved ground in Stump Square, in map tiles
    steps: array<vec4f,8>, // planted foot, stride progress, ground GID
    night: vec4f,    // world origin, sample pitch, night palette opacity
    breeze: vec4f,   // direction, strength (-1 for baseline), time
    branches: array<vec4f,4>, // roots, spring displacement, rebound
    directSun: f32, // native canopy pass supplies daylight shafts
    shelter: f32, // birds retreat during bad weather
    trout: array<TroutLeap,9>,
    koi: array<vec4f,3>, // world position, heading and visibility
    dive: vec4f, // kingfisher contact point and influence
    bounds: vec4f, // scene edges in map tiles
}
struct Particle {
    pos: vec2f,
    velocity: vec2f,
    age: f32,
    life: f32,
    seed: f32,
    kind: f32,
}
@group(0) @binding(0) var<uniform> s: Scene;
@group(0) @binding(1) var art: texture_2d<f32>;
@group(0) @binding(2) var water: texture_2d<i32>; // wet, velocity x/y in native pixels per second
@group(0) @binding(3) var<storage, read> current: array<vec2f>;
@group(0) @binding(4) var<storage, read_write> next: array<vec2f>;
@group(0) @binding(5) var<storage, read_write> alive: array<Particle>;
@group(0) @binding(6) var<storage, read> particles: array<Particle>;
@group(0) @binding(7) var radiance: texture_2d<f32>;
@group(0) @binding(8) var blurMap: texture_2d<f32>;
const tau = 6.28318530718;
// Offset a palette threshold by a fraction of a shade. The 4×4 pattern
// stays fixed to the material and leaves the middle of each band solid.
fn dither(p:vec2f) -> f32 {
    let bayer=array<f32,16>(0.,8.,2.,10.,12.,4.,14.,6.,3.,11.,1.,9.,15.,7.,13.,5.);
    let cell=vec2u(vec2i(floor(p)) & vec2i(3));
    return (bayer[cell.x+4u*cell.y]-7.5)/16.;
}
const impactTime = .72;
const gold = vec3f(1., .49, .086);
const mint = vec3f(.09, 1., .74);
const violet = vec3f(.47, .12, 1.);
const hotPink = vec3f(1., .16, .51);
fn primary() -> vec3f {
    if (s.aim.w == 1.) {return vec3f(1.,.28,.032);}
    if (s.aim.w == 2.) {return vec3f(.86,.24,1.);}
    return vec3f(.035,.76,1.);
}
fn secondary() -> vec3f {
    if (s.aim.w == 1.) {return vec3f(1.,.8,.14);}
    if (s.aim.w == 2.) {return vec3f(1.,.18,.38);}
    return vec3f(.17,1.,.68);
}
fn accent() -> vec3f {
    if (s.aim.w == 1.) {return vec3f(.95,.06,.12);}
    if (s.aim.w == 2.) {return vec3f(.24,.23,1.);}
    return violet;
}
fn hash(p:vec2f) -> f32 {
    var p3 = fract(p.xyx * vec3f(.1031,.103,.0973));
    p3 += dot(p3, p3.yzx+33.33);
    return fract((p3.x+p3.y)*p3.z);
}
fn noise(p:vec2f) -> f32 {
    let a = floor(p);
    let b = fract(p);
    let k = b*b*(3.-2.*b);
    return mix(mix(hash(a),hash(a+vec2f(1,0)),k.x),mix(hash(a+vec2f(0,1)),hash(a+vec2f(1)),k.x),k.y);
}
fn polar(r:f32) -> vec2f {return vec2f(cos(r),sin(r));}
fn disc(d:vec2f, radius:f32) -> f32 {return exp(-dot(d,d)/(radius*radius));}
fn line(v:f32, w:f32) -> f32 {return 1.-smoothstep(w*.27,w,abs(v));}
fn wet(p:vec2f) -> bool {
    return textureLoad(water, vec2i(floor(p/16.)),0).r == 1;
}
fn indexOf(p:vec2i) -> u32 {return u32(p.y)*u32(s.viewport.x)+u32(p.x);}
fn sampleArt(p:vec2i) -> vec3f {return textureLoad(art,clamp(p,vec2i(0),vec2i(s.viewport.xy)-1),0).rgb;}
fn heightAt(p:vec2i) -> vec2f {
    if (any(p<vec2i(0)) || any(p>=vec2i(s.viewport.xy))) {return vec2f(0.);}
    return current[indexOf(p)];
}
// Ping-pong a damped wave equation. Sample the old buffer in its original
// camera coordinates. Newly visible water starts at rest, never at the opposite edge.
@compute @workgroup_size(8,8)
fn waves(@builtin(global_invocation_id) id:vec3u) {
    let p = vec2i(id.xy);
    if(any(p >= vec2i(s.viewport.xy))) {return;}
    let w = vec2f(p)+s.viewport.zw;
    let i = indexOf(p);
    if(!wet(w) || s.flags.y>0.) {next[i]=vec2f(0.);return;}
    var h = 0.;
    var v = 0.;
    if(s.shift.z<.5) {
        let q = p+vec2i(s.shift.xy);
        let last = heightAt(q);
        h = last.x;
        let laplacian = heightAt(q+vec2i(1,0)).x+heightAt(q-vec2i(1,0)).x+
            heightAt(q+vec2i(0,1)).x+heightAt(q-vec2i(0,1)).x-4.*h;
        v = (last.y+.41*laplacian-.001*h)*.983;
    }
    let time = s.clock.x;
    let hero = w-s.hero.xy;
    v += .11*min(1.,length(s.hero.zw)/32.)*disc(hero,3.8);
    if (s.aim.z>.5) {v+=.068*sin(time*13.)*disc(w-s.aim.xy,2.4);}
    if (s.spell.w>.5) {v+=1.2*disc(w-s.spell.xy,7.);}
    if (s.flags.z>0. && w.y>8598. && w.y<8610. && abs(w.x-2112.)<65.) {
        v+=.31*(hash(w+floor(time*22.))-.5);
    }
    let rain=hash(w+vec2f(floor(time*39.),floor(time*39.)*6.));
    if(rain>.99995-.00072*s.clock.w) {v+=.63;}
    next[i] = vec2f(clamp(h+v,-5.,5.),v);
}
fn slope(p:vec2i) -> vec2f {
    return vec2f(heightAt(p+vec2i(1,0)).x-heightAt(p-vec2i(1,0)).x,
                 heightAt(p+vec2i(0,1)).x-heightAt(p-vec2i(0,1)).x);
}
fn surfaceInk(c:vec3f) -> bool {return c.b>c.r*1.13 && c.g>c.r*1.16 && c.g>c.b*.62;}
fn spellRadius(age:f32) -> f32 {return 10.+170.*(1.-exp(-1.76*max(0.,age-impactTime)));}
@vertex fn full(@builtin(vertex_index) n:u32) -> @builtin(position) vec4f {
    let c=vec2f(f32((n<<1u)&2u),f32(n&2u));
    return vec4f(c*2.-1.,0.,1.);
}

@fragment fn terrain(@builtin(position) pixel:vec4f) -> @location(0) vec4f {
    let p=vec2i(pixel.xy);
    let w=floor(pixel.xy)+s.viewport.zw;
    var c=sampleArt(p);
    c=groundSteps(w,c);
    c=troutJump(w,c);
    let age=s.spell.z;
    if(age<2.8 && age>impactTime){
        let dir=(w-s.spell.xy)*vec2f(1.,1.34);
        let r=length(dir);
        let force=line(r-spellRadius(age),12.)*exp(-1.8*(age-impactTime));
        let offset=round(4.*force*dir/max(1.,r));
        if(force>.02) {c=mix(c,sampleArt(p+vec2i(offset)),.77);}
    }
    return vec4f(c,1.);
}

fn comet(age:f32) -> vec2f {
    let progress=max(0.,1.-age/impactTime);
    return s.spell.xy+vec2f(72.*progress,-164.*progress*(1.55-.55*progress));
}
// Fold the two pairs of wings around the thorax in 3D. Leading edges,
// veins and eyespots get their own particles so they remain sharp in flight.
fn luna(id:u32,seed:vec4f,age:f32) -> vec4f {
    let side=select(-1.,1.,id%2u==0u);
    let lower=seed.z>.61;
    let u=sqrt(seed.x);
    let v=seed.y;
    let stage=age-2.36;
    let flap=.53+.42*sin(stage*5.7-u*.73)+.14*sin(stage*11.4-u*.81);
    var xy=vec2f(0.);
    var shade=0.;
    var intensity=.43;
    if(seed.w<.04) {
        xy=vec2f(2.6*sin(v*3.14)*u,-11.+29.*v);
        shade=3.;intensity=.73;
    }else if(seed.w<.064) {
        xy=vec2f(3.+16.*v*v,-10.-17.*v+3.*sin(v*tau));
        shade=3.;intensity=.87;
    }else if(seed.w<.15) {
        let eye=select(vec2f(49.,-20.),vec2f(32.,22.),lower);
        let size=select(6.7,4.2,lower);
        xy=eye+polar(v*tau)*size*select(1.,.51,seed.x>.66);
        shade=select(3.,1.,seed.x>.66);
        intensity=.78;
    }else{
        let outline=seed.w>.78;
        let vein=seed.w>.63 && !outline;
        let lane=select(v,round(v*6.)/6.,vein);
        let r=select(u,1.-.015*seed.x,outline);
        // The narrow hindwing ends in a long, curved swallowtail.
        if(lower) {
            let curl=pow(lane,6.);
            let end=vec2f(54.-43.*lane+17.*curl,5.+34.*sin(1.48*lane)+20.*curl);
            xy=mix(vec2f(1.,4.),end,r);
            xy.x-=sin(r*3.14159)*10.*lane;
            xy.y+=4.*sin(3.14*r);
        }else{
            let end=vec2f(10.+78.*sin(2.58*lane),-12.-42.*sin(3.41*lane)+6.*lane);
            xy=mix(vec2f(1.,-4.),end,r);
            xy.y+=sin(r*3.14159)*5.*sin(lane*tau);
        }
        shade=select(select(0.,2.,lower),1.,outline);
        if(vein){shade=0.;}
        intensity=select(.16+.27*r,.64,vein);
        if(outline){intensity=1.1;}
        if(abs(r-.85)<.024){shade=3.;intensity=.74;}
    }
    let z=xy.x*sin(flap);
    let roll=.13*sin(stage*2.);
    let p=vec2f(xy.x*side*cos(flap),xy.y-.21*z);
    let tilted=vec2f(p.x*cos(roll)-p.y*sin(roll),p.y*cos(roll)+p.x*sin(roll));
    let drift=vec2f(13.*sin(stage*1.73),-21.-stage*5.+4.*cos(stage*4.4));
    return vec4f(tilted*(370./(370.-z))+drift,shade,intensity);
}

// Each primary feather follows a separate arc. The tips lag behind the shoulder.
fn firebird(id:u32,seed:vec4f,age:f32) -> vec4f {
    let t=age-2.27;
    let side=select(-1.,1.,id%2u==0u);
    let u=seed.x;
    let v=seed.y;
    let beat=sin(4.36*t-u*1.23);
    var xy=vec2f(0.);
    var shade=0.;
    var intensity=.43;
    if(seed.w<.13){
        // Chest, outstretched neck and a swept crest.
        xy=vec2f(side*(7.-5.*u)*v,-28.+44.*u);
        shade=3.;
        if(seed.z<.27){
            xy=vec2f(1.+8.*u-13.*u*u+2.*v,-26.-13.*u+3.*v);
            shade=0.;
        }else if(seed.z<.48){
            xy=vec2f(-2.-10.*u,-24.-4.*u+6.*v*(1.-u));
        }
    }else if(seed.w<.31){
        let strand=floor(seed.z*4.);
        xy=vec2f(side*(4.+u*(strand*9.+5.)+sin(u*7.+t*4.)*6.*u+v*2.),9.+u*(61.-strand*12.));
        shade=select(2.,0.,v>.54);
        intensity=.44-.24*u;
    }else{
        let feather=floor(seed.z*12.)/11.;
        let reach=104.-feather*60.;
        let tip=vec2f(reach,-42.+48.*feather+23.*beat);
        let shoulder=vec2f(27.+feather*4.,-38.+41.*feather+8.*beat);
        let p=mix(mix(vec2f(4.,0.),shoulder,u),mix(shoulder,tip,u),u);
        xy=vec2f(side*(p.x+v*4.*(1.-u)),p.y+10.*sin(u*3.14)*v+8.*sin(u*4.6-.4));
        shade=select(0.,2.,feather>.7);
        if(v<.18||feather<.04){shade=1.;intensity=.93;}
        if(u>.84){shade=3.;}
    }
    let offset=vec2f(5.*sin(3.*t),-23.-6.*sin(t*4.36)-5.*t);
    return vec4f(xy+offset,shade,intensity);
}
fn lotus(id:u32,seed:vec4f,age:f32) -> vec4f {
    let t=age-2.38;
    let tier=floor(seed.z*3.);
    let n=7.+tier*3.;
    let petal=f32(id)%n*tau/n+tier*1.43;
    let phi=petal+t*(.23+tier*.061);
    let openness=.43+.53*smoothstep(-.4,.75,t)+.04*sin(t*4.+petal*2.);
    let r=seed.x;
    let width=select(seed.y*2.-1.,sign(seed.y-.5),seed.w>.68);
    let crossSection=sin(r*3.14159)*width*(10.+3.*tier);
    let radius=(10.+(32.+tier*22.)*r)*openness;
    let x=cos(phi)*radius-sin(phi)*crossSection;
    let y=(sin(phi)*radius+cos(phi)*crossSection)*.49;
    let z=(35.+(2.-tier)*13.)*r*(1.15-.76*openness)+r*r*(33.-14.*tier);
    var xy=vec2f(x,y-z-6.+3.*sin(3.*t));
    var shade=select(tier,3.,seed.w>.95);
    var intensity=select(.32,.92,abs(width)>.96);
    if(seed.w<.095){
        xy=polar(seed.x*tau)*vec2f(1.,.51)*(22.+seed.y*76.)+vec2f(0.,-13.-42.*fract(t*.47+seed.z));
        intensity=.88*pow(sin(fract(t*.47+seed.z)*3.14159),2.);
        shade=3.;
    }
    return vec4f(xy,shade,intensity);
}
fn spirit(id:u32,seed:vec4f,age:f32) -> vec4f {
    if(s.aim.w==1.) {return firebird(id,seed,age);}
    if(s.aim.w==2.) {return lotus(id,seed,age);}
    return luna(id,seed,age);
}
@compute @workgroup_size(128)
fn swarm(@builtin(global_invocation_id) id:vec3u) {
    let i=id.x;
    let n=f32(i);
    let dt=s.clock.y;
    let t=s.clock.x;
    var b=alive[i];
    let rnd=hash(vec2f(n*.2389,1.314));
    let r2=hash(vec2f(34.56,n*.714));
    let r3=hash(vec2f(n+1.,49.64));
    let r4=hash(vec2f(n+4.,3.59));
    let angle=rnd*tau;
    let born=s.shift.z>0.;
    if(s.flags.y>0.) {b.life=0.;alive[i]=b;return;}
    b.age+=dt;
    if (i<48u) {
        // Grounded motes in a toroidal window. Only respawn beyond the view margin.
        let span=s.viewport.xy+vec2f(48.);
        let corner=s.viewport.zw-vec2f(24.);
        if (born || b.life==0.) {b.pos=corner+vec2f(rnd,r2)*span;}
        let flow=vec2f(8.*cos(b.pos.y*.047+t*.8+angle),4.*sin(b.pos.x*.05-t*.71)-2.);
        b.velocity=flow+vec2f(3.,-s.shift.w*20.);
        let delta=b.pos-s.aim.xy;
        let a=disc(delta,42.)*s.aim.z;
        b.velocity+=a*(vec2f(-delta.y,delta.x)-delta*.42)*2.1;
        b.pos=corner+fract((b.pos+b.velocity*dt-corner)/span)*span;
        b.kind=0.; b.life=1.; b.seed=r3; b.age=fract(t*(.14+.26*r4)+r2);
    } else {
        // The impact spawns a corona, petals and a ballistically falling spark shower.
        let age=s.spell.z;
        if(age>7.){if(b.life!=0.){b.life=0.;alive[i]=b;}return;}
        if(age<impactTime){
            let t0=age-r3*.46;
            let turn=angle+age*7.;
            if(i<4096u && t0>0.){
                b.pos=comet(t0)+polar(turn)*(r2*(2.+r3*15.));
                b.age=r3;b.life=1.;b.seed=r4;b.kind=5.;
            }else if(i>=4096u && i<7000u){
                let radius=(1.-age/impactTime)*(25.+r3*118.)+6.;
                b.pos=s.spell.xy+polar(turn+r2*2.)*vec2f(1.,.67)*radius;
                b.life=1.; b.age=.9-.64*age; b.seed=r2; b.kind=6.;
            }else{b.life=0.;}
        }else if(s.spell.w>0.){
            let dir = angle+s.flags.w*1.77;
            let unit=polar(dir);
            let petal=pow(.5+.5*cos(dir*9.+.18),3.);
            let speed=32.+r3*114.+petal*95.;
            b.seed=r2; b.age=0.; b.life=.38+1.65*r4;
            b.kind=select(7.,8.,i%5u==0u);
            b.pos=s.spell.xy+unit*(1.+r3*10.);
            b.velocity=unit*vec2f(1.,.77)*speed;
            if(i%5u==0u) {
                b.velocity=vec2f((rnd-.5)*267.,-r2*162.-16.);
                b.life=.48+1.91*r3;
            }else if(i%4u==0u){b.kind=9.;b.life=1.+1.2*r3;}
        }else if(age>1.47 && r4>.026) {
            let form=spirit(i,vec4f(rnd,r2,r3,r4),age);
            let emerge=smoothstep(1.47,2.52,age-r3*.32);
            let leave=max(0.,age-4.9-r4*.87);
            let dust=polar(angle+age*.72)*vec2f(1.,.64)*(43.+r2*132.);
            let wind=vec2f(22.+67.*r2,-33.-83.*r3)+polar(r4*tau+age)*23.;
            b.pos=s.spell.xy+mix(dust,form.xy,emerge)+wind*leave*leave;
            b.kind=10.+form.z;
            b.life=1.; b.age=0.;
            b.seed=mix(.06,form.w,emerge)*(1.-smoothstep(.0,1.15,leave));
        }else if(b.age<b.life){
            if(b.kind==9.){
                let theta=angle+.35*(age-impactTime)+r2*.037;
                b.pos=s.spell.xy+polar(theta)*vec2f(1.,.745)*(spellRadius(age)-r3*r3*12.);
            }else{
                let drift=vec2f(sin(b.pos.y*.064+t),cos(b.pos.x*.072-t))*19.;
                let gravity=select(7.,137.,b.kind==8.);
                b.velocity=b.velocity*exp(-dt*select(1.75,.95,b.kind==8.))+(drift+vec2f(0.,gravity))*dt;
                b.pos+=b.velocity*dt;
            }
        }
    }
    alive[i]=b;
}

struct Billboard {
    @builtin(position) pos:vec4f,
    @location(0) tint:vec3f,
    @location(1) coord:vec2f,
    @location(2) glint:f32
}
@vertex fn point(@builtin(instance_index) i:u32,@builtin(vertex_index) v:u32) -> Billboard {
    let b=particles[i];
    if(b.life<=0.||b.age>=b.life || s.flags.y>0.){return Billboard(vec4f(2,2,0,1),vec3f(0),vec2f(0),0.);}
    let vertices=array<vec2f,6>(vec2f(-1,-1),vec2f(1,-1),vec2f(-1,1),vec2f(-1,1),vec2f(1,-1),vec2f(1,1));
    let corner=vertices[v];
    let k=b.age/b.life;
    let seed=b.seed;
    var tint=mix(primary(),secondary(),seed);
    var radius=.82;
    var intensity=(1.-k)*(1.-k)*.26;
    var glint=0.;
    if(b.kind==0.) {
        let flame=s.shift.w>0. || seed>.56;
        tint=select(mix(primary(),secondary(),seed*2.),mix(gold,vec3f(1.,.91,.37),seed),flame);
        intensity=pow(sin(k*3.14159),4.)*(.21+seed*.36)*(1.-s.clock.z*.73);
        radius=1.+seed*.3;
    } else if(b.kind==5.) {
        tint=mix(primary(),accent(),k);intensity*=1.7;radius=.95;
    } else if(b.kind==6.) {
        tint=mix(gold,secondary(),seed);intensity*=1.08;
    } else if(b.kind==7.) {
        tint=mix(accent(),primary(),seed);intensity*=.68;
    } else if(b.kind==8.) {
        tint=mix(gold,vec3f(1.,.88,.41),seed);
        intensity*=1.29;
        if(seed>.97) {glint=1.;radius=3.3;}
    } else if(b.kind<10.) {
        tint=mix(primary(),secondary(),seed);intensity*=.78;
    } else {
        tint=select(select(primary(),secondary(),b.kind==11.),accent(),b.kind==12.);
        if(b.kind==13.) {tint=vec3f(1.,.63,.19);}
        intensity=seed*.89;
        radius=1.12;
    }
    let pos=floor(b.pos-s.viewport.zw)+.5+corner*radius;
    return Billboard(vec4f(pos/s.viewport.xy*vec2f(2.,-2.)+vec2f(-1.,1.),0.,1.),tint*intensity,corner,glint);
}
@fragment fn spark(v:Billboard) -> @location(0) vec4f {
    let r=abs(v.coord);
    let shine=select(1.-smoothstep(.01,1.,length(r)),line(min(r.x,r.y),.19)*(1.-max(r.x,r.y)),v.glint>.5);
    return vec4f(v.tint*shine,1.);
}
// A six-petal rosette forms under the comet. All of it stays at the cast point.
fn starfall(w:vec2f) -> vec3f {
    let age=s.spell.z;
    if (age>3.4 || s.flags.y>0.) {return vec3f(0.);}
    let offset=w-s.spell.xy;
    let d=offset*vec2f(1.,1.35);
    let r=length(d);
    let a=atan2(d.y,d.x+.0001);
    let run=age-impactTime;
    let fade=smoothstep(0.,.46,age)*(1.-smoothstep(.2,1.52,run));
    let phi=a-age*.52;
    let radius=47.*smoothstep(0.,.46,age)+6.*max(0.,run);
    let petal=radius*(.21+.66*abs(cos(3.*phi)));
    let mark=line(r-petal,1.5)+line(r-radius,1.25)+line(r-radius*.92,.86);
    let beads=line(r-radius*.96,3.)*step(.77,cos(phi*36.));
    let forks=line(r-radius-5.,7.)*line(sin(phi*6.),.099);
    var c=(1.15*primary()*mark+1.21*secondary()*beads+gold*forks)*fade;
    if(run<0.) {
        let q=w-comet(age);
        let trail=q.x+.37*q.y;
        let beam=exp(-abs(trail)*.43-max(0.,-q.y)*.035)*step(q.y,0.);
        c+=primary()*(1.93*disc(q,7.)+beam*1.35)+vec3f(2.)*disc(q,3.);
        c+=accent()*.31*disc(q,22.);
    }else{
        let front=r-spellRadius(age);
        c+=(primary()*(line(front,2.4)+.29*line(front+6.,1.))+.4*secondary()*line(front,11.)+
            .4*accent()*line(front+12.,16.))*exp(-run*1.77);
        let flare=exp(-run*5.2);
        let bolt=exp(-abs(offset.x)*.5)*line(offset.y,130.);
        let cross=exp(-abs(offset.y)*.9)*line(offset.x,86.);
        c+=flare*(3.1*bolt+2.3*cross+1.6*disc(d,19.)+.3*disc(d,72.))*vec3f(.7,.94,1.);
    }
    return c;
}
fn sky(w:vec2f,uv:vec2f) -> vec3f {
    let t=s.clock.x;
    let pos=w.x+w.y*.48+sin(t*.19)*14.;
    let density=noise(vec2f(pos*.023,t*.17))*.67+noise(vec2f(pos*.087,t*.24))*.33;
    let rays=pow(smoothstep(.39,.91,density),2.)*(1.-uv.y);
    let mist=noise(w*.012+vec2f(-t*.088,t*.032));
    let tint=mix(mix(primary(),accent(),.33),vec3f(1.,.79,.36),s.clock.z);
    return tint*(.17*rays+.036*mist*mist)*(1.-s.shift.w)*(1.-s.clock.w*.7);
}
@fragment fn light(@builtin(position) pixel:vec4f) -> @location(0) vec4f {
    let p=vec2i(pixel.xy);
    let w=floor(pixel.xy)+s.viewport.zw;
    let c=sampleArt(p);
    let t=s.clock.x;
    var glow=sky(w,pixel.xy/s.viewport.xy)*.42*(1.-.73*s.directSun);
    let hot=s.shift.w>.5;
    let signal=max(c.g,c.b);
    if(!hot){
        let emissive=smoothstep(.52,.94,max(c.r,signal));
        let bright=emissive*(1.-s.clock.z)*.26;
        glow+=c*c*bright;
    }
    if(s.flags.z>.5 && abs(w.x-2112.)<84. && w.y>8420.&& w.y<8610. && surfaceInk(c)) {
        let filament=sin(w.y*.23-t*11.+hash(vec2f(w.x,0.))*6.);
        glow+=c*vec3f(.26,.64,.59)*(.55+.35*filament)*smoothstep(.18,.79,c.g);
    }
    if(s.flags.y<.5) {
        let aim=w-s.aim.xy;
        let pointer=disc(aim,16.)*.025+disc(aim,2.)*.13;
        glow+=secondary()*s.aim.z*pointer;
        glow+=starfall(w);
    }
    return vec4f(glow,1.);
}
// Separable halo at half scale. Keep the unfiltered centre sample for pixel edges.
fn sourcePixel(p:vec2i) -> vec3f {
    return textureLoad(radiance,clamp(p,vec2i(0),vec2i(textureDimensions(radiance))-1),0).rgb;
}
@fragment fn blur(@builtin(position) pixel:vec4f) -> @location(0) vec4f {
    let center=vec2i(pixel.xy)*2;
    var lightSum=vec3f(0.);
    for(var i=-8;i<=8;i++){
        let delta=vec2i(i,0);
        let weight=exp(-.044*f32(i*i))*.061;
        lightSum+=(sourcePixel(center+delta)+sourcePixel(center+delta+vec2i(0,1)))*weight;
    }
    return vec4f(lightSum,1.);
}
@fragment fn finish(@builtin(position) pixel:vec4f) -> @location(0) vec4f {
    let p=vec2i(pixel.xy);
    var halo=vec3f(0.);
    for(var i=-5;i<=5;i++){
        let q=clamp(p/2+vec2i(0,i),vec2i(0),vec2i(textureDimensions(blurMap))-1);
        halo+=textureLoad(blurMap,q,0).rgb*exp(-.135*f32(i*i))*.208;
    }
    let energy=sourcePixel(p)+halo*.82;
    let uv=(pixel.xy/s.viewport.xy-.5)*2.;
    let falloff=1.-.2*dot(uv,uv);
    let tone=1.-exp(-energy*falloff);
    return vec4f(tone,1.);
}
