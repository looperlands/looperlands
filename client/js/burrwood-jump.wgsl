// Waterline endpoints in map tiles. Keep the six authored trout beats near
// their piers, then stagger a second run and two leaps at the plunge pool.
const troutRuns=array<vec4f,9>(
    vec4f(79.4,124.,81.56,123.8),    // Stump Square, west of the bridge
    vec4f(93.7,127.6,90.7,127.4),    // Stump Square, east
    vec4f(135.5,86.8,139.4,85.9),    // Kingfisher Reach
    vec4f(17.8,123.25,14.1,122.4),   // Toothmark Dam
    vec4f(131.5,396.,134.1,394.5),   // Trout Run, west fork
    vec4f(48.6,390.,45.6,390.44),    // The Siphon
    vec4f(140.45,393.45,143.5,391.), // Trout Run, east fork
    vec4f(128.9,540.8,135.2,540.6),  // Seven Falls, above the boardwalk
    vec4f(131.7,549.1,127.1,548.7)   // Seven Falls, below the boardwalk
);
// Height, flight duration, interval and first launch. The two forks alternate.
const troutTiming=array<vec4f,9>(
    vec4f(21.,.79,4.2,.35),vec4f(25.,.85,4.2,2.4),
    vec4f(30.,.89,3.8,.4),vec4f(27.,.87,4.,.7),
    vec4f(29.,.93,3.9,.26),vec4f(22.,.79,4.1,.38),
    vec4f(26.,.94,3.9,2.15),vec4f(38.,1.05,3.8,.29),
    vec4f(29.,.94,3.8,2.22)
);

// Local coordinates follow the spine, nose to the right. Arch the back in
// flight and beat the forked tail more strongly as the fish breaks the surface.
fn troutScales(q:vec2f, u:f32) -> vec4f {
    let tail=clamp(-q.x/13.,0.,1.);
    let bow=sin(u*3.14159)*.024*q.x*q.x;
    let kick=sin(u*19.+q.x*.21)*(3.-1.6*sin(u*3.14159));
    let x=round(q.x);
    let y=round(q.y-bow-tail*tail*kick);
    let a=abs(y);
    if(x< -13. || x>10. || a>6.){return vec4f(0.);}
    let ink=vec3f(.061,.084,.173);
    let cobalt=vec3f(.095,.29,.51);
    let green=vec3f(.077,.61,.618);
    let silver=vec3f(.72,.963,1.);
    let cream=vec3f(1.,.945,.764);
    let rose=vec3f(1.,.379,.374);
    let amber=vec3f(.993,.626,.213);
    if(x< -7.){
        let spread=(-x-6.)*.71;
        if(a>ceil(spread) || -x>10.+a){return vec4f(0.);}
        let fin=select(rose,amber,a<spread-.6);
        return vec4f(select(fin,ink,a==ceil(spread) || -x==10.+a),1.);
    }
    let profile=array<f32,18>(1.,2.,2.,3.,3.,3.,4.,4.,4.,4.,4.,4.,4.,4.,3.,3.,2.,1.);
    let rim=profile[u32(x+7.)];
    if(a>rim){
        let dorsal=x>= -5. && x<=0. && y<0. && a<=6.-floor((x+5.)*.46);
        let ventral=x>= -4. && x<= -2. && y>0. && a<=5.;
        if(!dorsal && !ventral){return vec4f(0.);}
        return vec4f(select(rose,ink,a>=6. || x== -5.),1.);
    }
    var c=select(green,cobalt,y< -1.);
    if(y>=0.){c=select(silver,cream,y>1.);}
    if(x<=4. && y==0.){c=rose;}
    if(x<5. && y<0. && (x+2.*y+15.)%4.==0.){c=ink;}
    if(x==4. && y> -2. && y<=2.){c=select(cobalt,rose,y>0.);}
    if(x>=5.){c=select(silver,green,y< -1.);}
    if(length(vec2f(x-7.,y+1.))<=1.1){c=ink;}
    if(x==6. && y== -1.){c=cream;}
    if(x>=8. && y==1.){c=cobalt;}
    if(y>=1. && x>=0. && abs(x+y-4.)<=1.){c=select(amber,rose,x+y==3.);}
    let gleam=abs(x+10.-u*22.-y*.6);
    if(y<0. && x<5. && gleam<1.6){c=vec3f(1.);}
    if(a==rim){c=ink;}
    return vec4f(c,1.);
}

// The splash has a short spray of droplets and a slower, broken double wake.
fn troutSplash(base:vec3f, d:vec2f, age:f32, tint:vec3f) -> vec3f {
    if(age<0. || age>.88 || any(abs(d)>vec2f(23.,21.))){return base;}
    let foam=vec3f(.84,1.,1.)*tint;
    let blue=vec3f(.149,.768,.892)*tint;
    let radius=length(d*vec2f(1.,2.8));
    let gap=radius-21.*sqrt(age);
    let shimmer=sin(d.x*.41+d.y*.92+age*7.);
    let fade=1.-smoothstep(.24,.88,age);
    var c=base;
    if(abs(gap)<1.76 && shimmer> -.68){c=mix(c,foam,fade*.84);}
    if(abs(gap+5.)<1.28 && shimmer>.12){c=mix(c,blue,fade*.8);}
    if(age>.49){return c;}
    let burst=sin(age*6.4);
    if(abs(d.x)<burst*10. && abs(d.y)<1.2+burst*1.5){
        c=mix(c,foam,burst);
    }
    for(var i=0;i<9;i++){
        let r=fract(.382*f32(i)+.08);
        let u=age/(.26+.23*r);
        if(u>=1.){continue;}
        let plume=4.*u*(1.-u);
        let x=(f32(i)-4.)*(.6+u*3.86);
        let y=-(5.+r*14.)*plume;
        let v=abs(d-round(vec2f(x,y)));
        if(v.x+v.y<1.1 && r>.51){c=blue;}
        if(v.x==0. && v.y<=select(0.,1.,u<.34)){c=foam;}
    }
    return c;
}

// Run after the water and its bank art. Only the surface crossing clips a fin.
// An airborne trout is free to pass in front of a pier or the waterfall.
fn troutJump(w:vec2f, base:vec3f) -> vec3f {
    if(s.flags.y>.5){return base;}
    let tile=w/16.;
    var site=0u;
    if(tile.y>535. && tile.y<552.){site=select(7u,8u,tile.y>544.);}
    else if(tile.y>385. && tile.y<398.){site=select(5u,select(4u,6u,tile.x>137.),tile.x>100.);}
    else if(tile.y>118. && tile.y<130.){site=select(3u,select(0u,1u,tile.x>86.),tile.x>60.);}
    else if(tile.y>81. && tile.y<89.){site=2u;}
    else {return base;}
    let path=troutRuns[site]*16.;
    let a=round(path.xy);
    let b=round(path.zw);
    if(w.x<min(a.x,b.x)-25. || w.x>max(a.x,b.x)+25.){return base;}
    let timing=troutTiming[site];
    let age=(s.clock.x+timing.z-timing.w+.22)%timing.z-.22;
    if(age>timing.y+.89){return base;}
    let tint=mix(vec3f(.68,.77,.99),vec3f(1.),s.clock.z);
    let u=age/timing.y;
    var c=base;
    if(u> -.16 && u<1.16){
        let surface=mix(a,b,u);
        let height=4.*timing.x*u*(1.-u);
        let shadow=(w-surface-vec2f(0.,2.))*vec2f(.38,1.);
        c*=1.-.52*disc(shadow,3.2)*(1.-smoothstep(0.,.16,abs(u-.5)-.5));
        let d=w-round(surface-vec2f(0.,height));
        if(dot(d,d)<18.*18. && w.y<=surface.y+2.){
            // Tangent of the parabola keeps the head up at takeoff, down on entry.
            let dir=normalize(vec2f(abs(b.x-a.x),b.y-a.y+4.*timing.x*(2.*u-1.)));
            let v=vec2f(d.x*sign(b.x-a.x),d.y);
            let q=vec2f(dot(v,dir),dot(v,vec2f(-dir.y,dir.x)));
            let fish=troutScales(q,u);
            let depth=clamp((w.y-surface.y+1.)*.25,0.,1.);
            c=mix(c,fish.rgb*tint,fish.a*(1.-depth));
        }
    }
    c=troutSplash(c,w-a,age,tint);
    return troutSplash(c,w-b,age-timing.y,tint);
}
