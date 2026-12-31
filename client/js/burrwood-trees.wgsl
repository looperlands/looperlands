// Burrwood crowns: geometry in native pixels with the root line at y=0.
// The two passes share the same world anchor and never sample a tree sprite.
fn oakLimb(p:vec2f, a:vec2f, b:vec2f, r:vec2f) -> vec2f {
    let edge=b-a;
    let u=clamp(dot(p-a,edge)/dot(edge,edge),0.,1.);
    let delta=p-(a+edge*u);
    return vec2f(length(delta)-mix(r.x,r.y,u),dot(delta,normalize(vec2f(.65,.85))));
}
fn oakClosest(a:vec2f,b:vec2f)->vec2f {
    return select(a,b,a.x>b.x);
}
fn oakWood(p:vec2f,seed:f32) -> vec4f {
    if(p.y< -58.) {return vec4f(0.);}
    let shadow=length((p-vec2f(1.,-9.))/vec2f(30.,10.));
    let base=vec4f(.039,.032,.12,.43*(1.-smoothstep(.65,1.1,shadow)));
    if(abs(p.x)>27. || p.y>2.) {return base;}
    let tilt=(seed-.5)*8.;
    let warp=p.x+2.1*sin(.18*p.y+seed*6.);
    let pivot=vec2f(tilt,-26.);
    var d=oakLimb(vec2f(warp,p.y),vec2f(0.,-13.),vec2f(tilt,-47.),vec2f(11.,5.));
    for(var i=0;i<2;i++){
        let side=select(-1.,1.,i==1);
        let elbow=vec2f(side*(15.+seed*4.),-27.+side*2.);
        let fork=vec2f(side*26.,-44.);
        d=oakClosest(d,oakLimb(p,pivot,elbow,vec2f(5.5,3.5)));
        d=oakClosest(d,oakLimb(p,elbow,fork,vec2f(3.5,1.)));
        let hip=vec2f(side*12.,-12.+side);
        d=oakClosest(d,oakLimb(p,vec2f(1.,-19.),hip,vec2f(6.6,4.)));
        d=oakClosest(d,oakLimb(p,hip,vec2f(side*(25.-seed*3.),-9.-side*4.),vec2f(4.,.9)));
        d=oakClosest(d,oakLimb(p,vec2f(side*5.,-14.),vec2f(side*17.,-3.),vec2f(6.,1.4)));
    }
    d=oakClosest(d,oakLimb(p,vec2f(1.,-14.),vec2f(tilt*.3,-3.),vec2f(5.,1.4)));
    if(d.x>.78) {return base;}
    if(d.x>0.) {return vec4f(.215,.083,.167,1.);}
    let knot=p-vec2f(-4.+seed*6.,-17.+2.*seed);
    let wave=warp*(1.-.023*max(p.y+22.,0.))+.67*sin(p.y*.38+seed*3.);
    let grain=step(.24,cos(wave*.68));
    let hard=select(sin(wave*.84),sin((abs(p.x)-p.y*.65)*.78),p.y> -14.);
    var c=vec3f(.29,.103,.155);
    if(grain>0. || d.y< -1.5) {c=vec3f(.487,.178,.14);}
    if(hard< -.57 || d.y>1.3) {c=vec3f(.212,.073,.181);}
    if(hard>.28 && d.y< -2.) {c=vec3f(.843,.364,.13);}
    if(d.x> -.65 && d.y>0.) {c=vec3f(.19,.084,.162);}
    // The branch scar and the ridges of the roots break up the bark.
    let ring=length(knot*vec2f(1.26,1.10));
    if(p.y> -14. && abs(p.x)<9.) {
        let rib=abs(p.x)-.74*(p.y+13.);
        c=vec3f(.19,.084,.162);
        if(rib> -4. && rib<1.) { c=vec3f(.418,.144,.125); }
        if(rib> -.8 && rib<.6 && p.y< -6.) { c=vec3f(.86,.361,.129); }
        if(abs(p.x)<2. && p.y< -5.) { c=vec3f(.47,.175,.132); }
        if(abs(p.x)>2. && rib< -2. && p.y> -9.) {c=vec3f(.173,.084,.144);}
    }
    if(ring<5.55) {
        c=vec3f(.172,.08,.17);
        if(ring<4.1 && ring>2.68) {c=select(vec3f(.59,.216,.128),vec3f(.798,.385,.17),knot.y>0.);}
        if(ring<2.2 && knot.x<.4 && knot.y<1.) {c=vec3f(.424,.18,.16);}
    }
    let moss=abs(p.x)+p.y*1.47;
    if(abs(p.x)>10. && p.y< -8. && abs(moss+1.4)<2.7 && d.y<.2) {
        c=select(vec3f(.25,.43,.12),vec3f(.54,.70,.19),moss< -1.8);
    }
    return vec4f(c,1.);
}

// Each species carries its own hue from the darkest recess to the leaf tips.
fn oakInk(spread:f32, light:f32, seed:f32) -> vec3f {
    var dark=vec3f(.064,.205,.152);
    var mid=vec3f(.203,.62,.18);
    var lightTip=vec3f(.87,.982,.28);
    if(spread>=78. && spread<80.) {
        dark=vec3f(.352,.066,.15);
        mid=vec3f(.865,.174,.073);
        lightTip=vec3f(1.,.876,.21);
    }else if(spread>=80. && spread<82.) {
        dark=vec3f(.377,.136,.11);
        mid=vec3f(.954,.438,.066);
        lightTip=vec3f(1.,.985,.49);
    }else if(spread>=82. && spread<84.) {
        dark=vec3f(.039,.186,.192);
        mid=vec3f(.024,.51,.342);
        lightTip=vec3f(.42,.979,.60);
    }else if(spread>=84. && spread<86.) {
        dark=vec3f(.264,.122,.32);
        mid=vec3f(.575,.288,.627);
        lightTip=vec3f(1.,.827,.80);
    }else if(spread>=86.) {
        dark=vec3f(.069,.193,.33);
        mid=vec3f(.15,.55,.708);
        lightTip=vec3f(.824,1.,1.);
    }
    let tone=floor(clamp(light+.012+seed*.038,0.,1.)*6.)/6.;
    return mix(mix(dark,mid,min(tone*2.,1.)),lightTip,max(0.,2.*tone-1.));
}

// Placement of branch tips from the low, shaded skirt to the upper spray.
// The fourth component selects how much sunlight reaches a group of leaves.
const oakCrownTips=array<vec4f,23>(
    vec4f(-21.,-35.,11.,.19),vec4f(-11.,-41.,12.,.21),
    vec4f(14.,-38.,11.,.18),vec4f(25.,-37.,10.,.15),
    vec4f(-29.,-46.,10.,.28),vec4f(28.,-51.,12.,.19),
    vec4f(-23.,-57.,13.,.34),vec4f(24.,-64.,12.,.32),
    vec4f(-3.,-47.,15.,.26),vec4f(13.,-53.,14.,.28),
    vec4f(-17.,-48.,11.,.36),vec4f(-2.,-61.,14.,.40),
    vec4f(11.,-68.,13.,.42),vec4f(-12.,-70.,13.,.48),
    vec4f(28.,-52.,8.,.30),vec4f(-24.,-66.,10.,.68),
    vec4f(13.,-78.,10.,.57),vec4f(-12.,-80.,10.,.74),
    vec4f(0.,-82.,12.,.68),vec4f(-15.,-60.,11.,.73),
    vec4f(11.,-55.,10.,.47),vec4f(-5.,-49.,12.,.62),
    vec4f(2.,-69.,11.,.65)
);

fn oakCrown(p:vec2f, model:vec4f, seed:f32, brush:vec2f) -> vec4f {
    if(p.y> -16.) {return vec4f(0.);}
    let phase=s.clock.x*.69+model.x*.014+model.y*.011;
    let wind=sin(phase)+.19*sin(phase*1.66+seed*6.);
    var sway=wind*(.52+s.clock.w*.65)*(1.-s.flags.y);
    if(s.breeze.z>=0.) {sway=s.breeze.x*gustAt(model.xy-vec2f(0,50),s.breeze)*.87;}
    let shape=i32(model.z)%3;
    let broad=shape==1;
    let peaked=shape==0;
    let q=vec2f(p.x*80./model.z,p.y);
    let shadow=oakInk(model.z,0.,seed);
    let middle=q+vec2f(0.,57.);
    var ink=shadow;
    var filled=length(middle*vec2f(1.,1.02))<25.;
    for(var i=0;i<23;i++){
        let group=oakCrownTips[i];
        let r=hash(group.xy+model.xy);
        let y=group.y+57.;
        let top=clamp(-y*.045,0.,1.);
        let width=select(1.,1.05,broad)-select(0.,.18+.23*top,peaked);
        let lean=(seed-.5)*8.*top;
        let tier=select(0.,-.23*abs(group.x),broad);
        let tip=vec2f(group.x*width+lean,group.y+y*select(.04,-.106,broad)+tier+select(0.,3.5,broad));
        let jitter=vec2f((r-.5)*7.+sway*(.62+top*.94),fract(r*19.)*5.-2.)
            +brush*vec2f(.47+r*.59,2.*r-1.);
        // Leave room for the entire leaf fan even in a gust at the outer tips.
        let center=round(tip+jitter);
        let v=q-vec2f(clamp(center.x,-33.,33.),center.y);
        let radius=group.z+fract(r*11.)*2.;
        if(any(abs(v)>vec2f(radius+2.))) {continue;}
        // Leaf pairs fan from a twig. A notch between adjoining tips makes
        // their silhouettes legible from a distance, even in deep shadow.
        let curl=fract(r*11.)-.5;
        let h=vec2f(v.x+v.y*curl*.67,v.y);
        let angle=atan2(h.y+.05,h.x+.05)/tau;
        let fan=angle*(6.+floor(2.*r))+r;
        let tooth=fract(floor(fan)*.377+seed);
        let petal=fract(fan);
        let fold=abs(2.*petal-1.);
        let outline=radius*(.63+.156*tooth+.35*(1.-fold*mix(1.,fold,r*.74)));
        let reach=length(v);
        let edge=reach-outline;
        if(edge>.77) {continue;}
        if(edge>0.) {
            // Inside the crown keep the colour of the overlapping leaf below.
            if(filled) {continue;}
            ink=oakInk(model.z,group.w*.58-.06,seed);
        } else {
            // Give each spray a broad light plane, then turn a few outer
            // leaves toward the light. Leave the underside in one shadow.
            let plane=(v.y+.32*v.x)/radius+.39*fold+.105*dither(v);
            var lit=group.w+.085;
            if(plane>.49) {lit-=.21;}
            if(plane< -.17) {lit+=.17;}
            if(plane< -.51 && group.w>.5) {lit+=.09;}
            if(reach>radius*.53 && petal<.43 && tooth>.23) {lit+=.12;}
            // A short second fold on the sun-facing tips, in pairs of pixels.
            if(group.w>.41 && v.y<0. && petal>.60 && petal<.83 && edge> -2. && tooth>.48){lit+=.13;}
            if(reach>radius*.69 && fold>.57 && v.y>0.) {lit-=.11;}
            // A pair of folded leaf tips on each sunlit branch.
            if(group.w>.32){
                let twig=h+vec2f(2.+curl*4.,1.);
                let leaf=abs(twig.x)-.54*(1.-twig.y);
                if(abs(leaf)<1.76 && abs(twig.y+1.)<2.6){
                    lit=group.w+select(.16,.29,twig.x<0.);
                }
            }
            ink=oakInk(model.z,lit,seed);
        }
        filled=true;
    }
    return vec4f(ink,select(0.,1.,filled));
}

// Two staggered drops per nearby crown. The leaf turns edge-on and settles
// just above the roots. Keep each position integral so the tips stay crisp.
fn oakDrift(p:vec2f, spread:f32, seed:f32, proximity:f32, behind:vec4f) -> vec4f {
    for(var i=0;i<2;i++){
        let offset=f32(i)*.5;
        let r=fract(seed*7.+offset);
        let age=fract(s.clock.x*(.38+.08*seed)+seed+offset);
        let phase=tau*(age*1.43+r);
        let x=(r-.5)*51.+sin(phase)*6.+age*(4.+s.clock.w*5.);
        let y=mix(-46.+r*9.,-3.,age)+sin(phase*2.)*1.15;
        let d=p-round(vec2f(x,y));
        if(abs(d.y)>1. || abs(d.x)>2.) {continue;}
        let turn=sin(phase*1.54);
        let fold=d.x*select(-1.,1.,turn>0.)+d.y;
        if(abs(fold)>select(.5,1.5,abs(turn)>.36)) {continue;}
        let color=oakInk(spread,.78-.21*d.y+.09*fold,seed);
        let alpha=proximity*smoothstep(0.,.09,age)*(1.-smoothstep(.79,1.,age));
        if(behind.a>0.) {return vec4f(mix(behind.rgb,color,alpha),1.);}
        return vec4f(color,alpha);
    }
    return behind;
}

@group(0) @binding(17) var plumAtlas:texture_2d<f32>;

// Draw at one native pixel per texel, with the feet six pixels above the tile edge.
const plumSize = vec2i(192,160);
const plumRoot = vec2i(96,148);

fn plum(p:vec2f, slot:i32, high:bool) -> vec4f {
    let at = vec2i(p) + plumRoot;
    let columns = i32(textureDimensions(plumAtlas).x)/plumSize.x;
    // Match the Crown stamp. Only the bottom tile row is behind actors.
    if (high == (p.y < -16.) && all(at>=vec2i(0)) && all(at<plumSize)) {
        let origin = vec2i(slot%columns, slot/columns)*plumSize;
        let color = textureLoad(plumAtlas,origin+at,0);
        if (color.a>0.) { return color; }
    }
    if (!high) {
        let d = length((p+vec2f(1,6))/vec2f(30,8));
        return vec4f(.09,.04,.18,.4*(1.-smoothstep(.55,1.1,d)));
    }
    return vec4f(0.);
}

fn tree(local:vec2f, model:vec4f, high:bool)->vec4f {
    if (model.w<0.) {return plum(floor(local),i32(-model.w)-1,high);}
    let seed=hash(model.xy);
    let p=floor(local);
    if(!high) {return oakWood(p,seed);}
    let delta=s.hero.xy-model.xy+vec2f(0.,20.);
    let proximity=(1.-s.flags.y)*(1.-smoothstep(17.,46.,length(delta*vec2f(1.,.84))));
    var brush=vec2f(0.);
    if(proximity>0.) {
        let speed=smoothstep(0.,41.,length(s.hero.zw));
        let beat=s.clock.x*7.5+seed*tau;
        let rustle=vec2f(sin(beat),cos(beat*1.41))*(.12+1.35*speed);
        brush=proximity*(rustle-vec2f(delta.x*.045,0.));
    }
    if(s.breeze.z>=0.) {
        brush=vec2f(0.);
        for(var i=0;i<4;i++) {
            let branch=s.branches[i];
            if(all(branch.xy==model.xy)) {brush=branch.zw;break;}
        }
    }
    let crown=oakCrown(p,model,seed,brush);
    if(s.breeze.z<0. && proximity>0. && p.y> -50.) {return oakDrift(p,model.z,seed,proximity*proximity,crown);}
    return crown;
}
