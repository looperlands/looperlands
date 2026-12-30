// Two landing sites per bird. Only the compute pass writes flight state.
// Instanced quads use the result to draw in native pixels below the actors.
struct Bird {
    site:vec4f,       // home in tiles, displacement to second perch in pixels
    plumage:f32,
    travel:f32,       // 0 at home, 1 at the second perch
    goal:f32,
    rest:f32
}
@group(0) @binding(12) var<storage,read_write> flock:array<Bird>;
@group(0) @binding(13) var<storage,read> poses:array<Bird>;

@compute @workgroup_size(32) fn forage(@builtin(global_invocation_id) id:vec3u) {
    if(id.x>=arrayLength(&flock)){return;}
    var b=flock[id.x];
    let home=round(b.site.xy*16.);
    let seed=hash(home);
    if(s.flags.y>.5 || s.shift.z>.5){
        b.travel=0.;
        b.goal=0.;
        b.rest=0.;
    }else if(b.travel==b.goal){
        b.rest+=s.clock.y;
        let here=distance(s.hero.xy,home+b.site.zw*b.travel);
        let there=distance(s.hero.xy,home+b.site.zw*(1.-b.travel));
        let startled=here<27.+seed*6. && there>here+5.;
        // Leave the path clear until the player has moved away.
        let safe=there>44. && b.rest>mix(10.+seed*9.,2.8+seed*3.,b.travel);
        if((startled && b.rest>.24) || safe){
            b.goal=1.-b.goal;
            b.rest=0.;
        }
    }
    // A takeoff commits to a complete arc, even if the player stands still.
    let stride=s.clock.y/(.54+seed*.19);
    b.travel=clamp(b.travel+sign(b.goal-b.travel)*stride,0.,1.);
    flock[id.x]=b;
}

struct BirdVertex {
    @builtin(position) position:vec4f,
    @location(0) @interpolate(flat) pose:vec4f, // feet, lift, facing
    @location(1) @interpolate(flat) detail:vec4f // wing, peck, plumage, flight
}
@vertex fn birdVertex(@builtin(instance_index) i:u32,@builtin(vertex_index) n:u32) -> BirdVertex {
    let b=poses[i];
    let home=round(b.site.xy*16.);
    let seed=hash(home);
    let motion=1.-s.flags.y;
    let t=s.clock.x*motion;
    let cycle=(t*(.86+.25*seed)+seed*7.)%7.;
    // Hop, pause, peck, turn and hop back. The two birds at the eastern
    // post have different cadences and separate escape routes.
    let u=clamp(cycle/.30,0.,1.)-clamp((cycle-3.1)/.32,0.,1.);
    let side=select(-1.,1.,cycle<2.8 || cycle>6.5);
    let flutter=4.*b.travel*(1.-b.travel);
    let idle=motion*(1.-flutter);
    let stepX=mix(-4.,4.,u)*idle;
    let feet=round(home+b.site.zw*b.travel+vec2f(stepX,0.))-s.viewport.zw;
    let lift=round(14.*u*(1.-u)*idle+(15.+seed*6.)*flutter);
    let facing=select(side,sign(b.site.z)*(2.*b.goal-1.),flutter>0.);
    let bob=round(idle*max(0.,1.-abs(cycle-1.42)*4.)*4.);
    let beat=round(7.*flutter*sin(26.*t+seed*6.));
    let corners=array<vec2f,6>(vec2f(0,0),vec2f(1,0),vec2f(1,1),vec2f(0,0),vec2f(1,1),vec2f(0,1));
    let pixel=feet+vec2f(-9.,-16.-lift)+corners[n]*vec2f(18.,19.+lift);
    let clip=pixel/s.viewport.xy*vec2f(2,-2)+vec2f(-1,1);
    return BirdVertex(vec4f(clip,0,1),vec4f(feet,lift,facing),vec4f(beat,bob,b.plumage,flutter));
}

@fragment fn songbird(input:BirdVertex) -> @location(0) vec4f {
    if (s.shelter>.5) { discard; }
    let d=floor(input.position.xy)-input.pose.xy;
    let lift=input.pose.z;
    let x=d.x*input.pose.w;
    let y=d.y+lift;
    let beat=input.detail.x;
    let peck=input.detail.y;
    let robin=input.detail.z==0.;
    let tit=input.detail.z==2.;
    let flight=input.detail.w;
    let ink=vec3f(.118,.089,.148);
    var slate=select(vec3f(.44,.253,.163),vec3f(.245,.251,.351),robin);
    var breast=select(vec3f(.732,.472,.241),vec3f(.985,.316,.125),robin);
    if(tit){slate=vec3f(.144,.416,.742);breast=vec3f(.996,.779,.186);}
    let cream=vec3f(1.,.907,.676);
    let head=vec2f(x-3.-round(.25*peck),y+7.-peck);
    var color=vec3f(0.);
    if(lift<2. && abs(x)==1. && y>= -2. && y<=0.){color=ink;}
    if(x<= -3. && x>= -7. && abs(y+5.-round((x+4.)*.5))<=1.){
        color=select(slate,ink,x== -7.);
    }
    let body=length(vec2f(x*.83,y+4.));
    if(body<3.92){
        color=select(cream,breast,y< -3.);
        if(body>3.18){color=ink;}
    }
    if(dot(head,head)<=8.){
        color=select(slate,breast,head.y>0.);
        if(dot(head,head)>=5.){color=ink;}
        if((head.y== -1. && head.x<=1.) || (head.y==0. && head.x>=0.)){color=cream;}
        if(head.x==1. && head.y==0.){color=ink;}
    }
    if(head.x>=3. && head.x<=4. && head.y==0.){color=vec3f(1.,.695,.219);}
    let wingY=y+5.+round(clamp(-x/5.,0.,1.)*beat);
    if(x>= -5.-round(flight) && x<=0. && abs(wingY)<=select(1.,2.,x>= -3. && x<0.)){
        color=select(slate,ink,wingY>=1.);
        if(wingY== -1. && x>= -3. && x<= -1.){color=cream;}
    }
    if(all(color==vec3f(0.))){
        let shadow=dot(d*d,vec2f(.05,.46))<1.;
        return vec4f(.04,.03,.095,select(0.,.39-.23*flight,shadow));
    }
    return vec4f(nightArt(floor(input.position.xy)+s.viewport.zw,color,vec3f(.62,.67,.84),.67),1.);
}
