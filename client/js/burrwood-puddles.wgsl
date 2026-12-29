// Low spots on open stretches of Burrwood road. Centres are in map tiles,
// radii in art pixels. Keep placement independent of the screen and camera.
fn rainHollow(w:vec2f) -> vec4f {
    let hollows=array<vec4f,11>(
        vec4f(128.42,31.86,17.,8.), vec4f(129.28,35.55,10.,5.),
        vec4f(44.51,115.68,19.,8.), vec4f(50.34,114.43,11.,5.),
        vec4f(84.56,117.52,12.,5.), vec4f(93.63,118.72,19.,8.),
        vec4f(102.96,118.83,11.,6.), vec4f(112.39,117.72,16.,6.),
        vec4f(65.54,143.64,14.,6.), vec4f(86.51,140.48,18.,7.),
        vec4f(134.55,383.59,16.,7.)
    );
    for(var i=0u;i<11u;i++){
        let site=hollows[i];
        let centre=round(site.xy*16.);
        if(all(abs(w-centre)<site.zw*1.5+2.)){return vec4f(centre,site.zw);}
    }
    return vec4f(0.);
}

fn rainLevel() -> f32 {
    return max(1.-smoothstep(.10,.54,s.clock.z),s.clock.w);
}

// Two joined lobes and a shallower rim where the wet cobbles still show.
fn rainDepth(w:vec2f, site:vec4f) -> f32 {
    let q=(w-site.xy)/site.zw;
    let flip=select(1.,-1.,hash(site.xy)>.5);
    let a=length(q*vec2f(1.11,1.04)+vec2f(.28,-.08));
    let b=length((q-vec2f(.61,.19*flip))*vec2f(1.44,1.56));
    return 1.-min(a,b)+(noise(w*vec2f(.139,.26))-.5)*.51;
}

// Contact includes the toe of the boot. A narrow pool can sit between
// two walking lanes even though the sprite's feet visibly touch its rim.
fn touchesPool(foot:vec2f, site:vec4f) -> bool {
    let toe=foot+clamp(site.xy-foot,vec2f(-2.),vec2f(2.));
    return rainDepth(foot,site)>0. || rainDepth(toe,site)>0.;
}

fn inRainPool(p:vec2f) -> bool {
    if(rainLevel()<=.05){return false;}
    let site=rainHollow(round(p));
    return site.z>0. && touchesPool(round(p),site);
}

fn rainPool(w:vec2f, base:vec3f) -> vec3f {
    let fill=rainLevel();
    if(fill<=.05){return base;}
    let site=rainHollow(w);
    if(site.z==0.){return base;}
    let depth=rainDepth(w,site);
    if(depth<-.14){return base;}
    if(depth<=0.){return base*(1.-.19*fill);}
    let p=w-site.xy;
    let seed=hash(site.xy);
    let t=select(floor(s.clock.x*8.)*.125,0.,s.flags.y>.5);
    var ring=0.;
    if(s.flags.y<.5){
        for(var i=0;i<8;i++){
            let mark=s.steps[i];
            if(mark.w==0.){break;}
            let foot=round(mark.xy);
            if(!meadowRoad(u32(mark.w)) || any(abs(foot-site.xy)>=site.zw*1.5+2.)){continue;}
            if(!touchesPool(foot,site)){continue;}
            let r=length((w-foot)*vec2f(1.,1.86));
            let wave=abs(r-(1.+mark.z*16.));
            ring=max(ring,(1.-smoothstep(.45,1.36,wave))*(1.-mark.z));
        }
        let age=fract(t*.77+seed);
        let drop=p-vec2f(round((seed-.5)*site.z),1.);
        let r=length(drop*vec2f(1.,2.));
        if(abs(r-1.-age*10.)<.85){ring=max(ring,s.clock.w*.56*(1.-age));}
    }
    let shimmer=sin(p.y*1.45+t*1.31+seed*19.);
    let offset=round(1.45*shimmer+ring*3.);
    let x=p.x+offset;
    let shade=noise(vec2f(w.x+offset,w.y)*vec2f(.13,.21));
    var mirror=select(vec3f(.113,.145,.257),vec3f(.171,.242,.391),shade>.38);
    if(shade>.71){mirror=vec3f(.226,.312,.481);}
    let lunar=abs(x+round(site.z*.28));
    let silver=vec3f(.69,.814,.967);
    if(lunar<3. && abs(p.y)<site.w*.82){mirror=mix(mirror,silver,.24);}
    if(lunar<=2.+round(1.55*shimmer) && (p.y== -2. || p.y==0. || p.y==3.)){
        mirror=mix(mirror,silver,.84-.53*s.clock.w);
    }
    if(abs(x-round(site.z*.53))<2. && abs(p.y)<4. && shimmer>-.12){
        mirror=mix(mirror,vec3f(.804,.49,.263),.56);
    }
    if(depth<.18 && p.y>0. && shade>.38){mirror=vec3f(.372,.51,.661);}
    mirror=mix(mirror,silver,ring*.92);
    return mix(base,mirror,fill*(.56+.31*smoothstep(0.,.51,depth)));
}
