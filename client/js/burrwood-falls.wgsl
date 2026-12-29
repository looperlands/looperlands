// The last row of the painted cascade lands between two banks of stone.
// Extend the bases of the boulders a few pixels below that row, with the
// same dark violet facets and a thin reflecting edge at the waterline.
fn fallsStone(bed:vec3f, p:vec2f, radius:vec2f) -> vec3f {
    let v=abs(p)/radius;
    let edge=max(max(v.x,v.y),dot(v,vec2f(.59,.7)));
    if(edge>1.){
        if(edge<1.17 && p.y>0.){return mix(bed,vec3f(.28,.92,.82),.52);}
        if(edge<1.45){return bed*.74;}
        return bed;
    }
    if(edge>.9){return vec3f(.082,.086,.18);}
    var c=select(vec3f(.161,.149,.278),vec3f(.356,.318,.427),p.x<.11*radius.x && v.y<.65);
    if(p.y+p.x*.18<-.31*radius.y){c=select(vec3f(.55,.463,.482),vec3f(.86,.727,.588),p.x<1.);}
    return c;
}

// Flecks of froth peel off the turbulent edge and travel with the outflow.
// They dissolve into the underlying river, including its fish and waves.
fn falls(w:vec2f, base:vec3f) -> vec3f {
    let p=floor(w)-vec2f(123.,538.)*16.;
    if(p.y<0. || p.y>=60. || p.x<0. || p.x>=304.){return base;}
    let time=select(floor(s.clock.x*12.)/12.,0.,s.flags.y>.5);
    let x=p.x-141.;
    let y=p.y;
    let travel=length(vec2f(x*.31,y+12.))-12.;
    let slip=noise(vec2f(x*.097,y*.39-time*2.7));
    let surge=noise(vec2f(x*.04,y*.21-time*1.6));
    let foam=noise(vec2f(x*.33,y*.71-time*5.2));
    let lateral=abs(x)-60.-y*.41;
    let jet=1.-smoothstep(-2.,3.+y*.67,lateral);
    let depth=travel+7.*(surge-.5)+3.*(slip-.5);
    let strength=(1.-smoothstep(3.,46.,depth))*jet;
    // At night, ease from the retained whitewater into the darker river.
    let tint=mix(vec3f(1.),vec3f(.62,.73,.88),(1.-s.clock.z)*smoothstep(0.,15.,y));
    let colour=mix(vec3f(.036,.55,.63),vec3f(.197,.776,.733),
        floor(5.*clamp(.65*strength+.7*slip-.24,0.,1.))*.2);
    var c=mix(base,colour*tint,strength);
    let crest=fract((travel+slip*2.+surge*2.)/8.-time*.72);
    if(crest<.14 && slip>.37){
        c=mix(c,vec3f(.63,.99,.87)*tint,.62*strength);
    }
    let froth=(surge*.48+foam*.36+slip*.16)-y*.031;
    if(froth>.27 && lateral<slip*4.-2.){
        var ice=vec3f(.298,.846,.771);
        if(froth>.41){ice=vec3f(.657,.968,.851);}
        if(froth>.58){ice=vec3f(.816,1.,.925);}
        if(froth>.72){ice=vec3f(1.,1.,.968);}
        c=ice*tint;
    }

    // The shallow halves of the rock banks flank the plunge pool.
    if(y<19.){
        c=fallsStone(c,p-vec2f(9.,-3.),vec2f(6.,6.));
        c=fallsStone(c,p-vec2f(25.,-2.),vec2f(11.,7.));
        c=fallsStone(c,p-vec2f(43.,-1.),vec2f(9.,9.));
        c=fallsStone(c,p-vec2f(75.,-2.),vec2f(7.,8.));
        c=fallsStone(c,p-vec2f(232.,-2.),vec2f(11.,8.));
        c=fallsStone(c,p-vec2f(271.,-1.),vec2f(11.,7.));
        c=fallsStone(c,p-vec2f(288.,-3.),vec2f(6.,6.));
        c=fallsStone(c,p-vec2f(68.,11.),vec2f(4.,4.));
        c=fallsStone(c,p-vec2f(220.,11.),vec2f(5.,4.));
    }
    return c;
}
