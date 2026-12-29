// Match the original splash arcs. The ripple stays within the pool, but
// these drops can rise above the rim and land on the adjoining stones.
fn bootSplash(base:vec3f, d:vec2f, age:f32) -> vec3f {
    for(var i=0;i<3;i++){
        let n=f32(i);
        let u=age*(1.3+n*.35);
        if(u>=1.){break;}
        let dx=round(3.+u*(12.-2.*n));
        let dy=round((7.-2.*n)*4.*u*(1.-u));
        let q=vec2f(abs(d.x)-dx,d.y+dy-n+1.);
        if(q.x>=0. && q.x<=min(n,1.) && q.y>=0. && q.y<=select(0.,1.,u<.35)){
            let drop=select(vec3f(.87,.96,1.),vec3f(.51,.78,.99),i==1);
            return mix(base,drop,rainLevel());
        }
    }
    return base;
}

// Draw into the ground before any actor or canopy. Each contact comes
// from the game stride, so there is no ambient emission when standing still.
fn groundSteps(w:vec2f, base:vec3f) -> vec3f {
    if(s.flags.y>.5 || s.steps[0].w==0.){return base;}
    var c=base;
    for(var i=0;i<8;i++){
        let mark=s.steps[i];
        if(mark.w==0.){break;}
        let d=w-round(mark.xy);
        if(abs(d.x)>15. || abs(d.y)>10.){continue;}
        let gid=u32(mark.w);
        if(meadowRoad(gid) && inRainPool(mark.xy)){
            c=bootSplash(c,d,mark.z);
            continue;
        }
        let grass=meadowGrass(gid);
        let soil=meadowRoad(gid) && (villageEdge(mark.xy)>=4. || !paverAt(round(mark.xy)).paved);
        let wood=(gid>=92u && gid<=98u) || (gid>=13045u && gid<=13048u);
        let t=floor(mark.z*9.)/9.;
        let fade=1.-mark.z;
        let seed=hash(mark.xy);
        let tint=mix(vec3f(.55,.62,.75),vec3f(1.),s.clock.z);
        // A soft heel mark fades first. Decks only kick up two tiny motes.
        if(abs(d.y)<1. && abs(d.x)<3.){c*=1.-.19*fade*fade;}
        if(wood && mark.z>.52){continue;}
        let dust=select(vec3f(.68,.72,.74),vec3f(.95,.691,.412),wood);
        for(var j=0;j<select(2,4,grass||soil);j++){
            let n=f32(j);
            let dir=select(1.,-1.,j%2==0);
            let r=fract(seed*17.+n*.63);
            let drift=dir*(1.5+t*(3.+r*5.));
            let lift=select(4.*t*(1.-t),t,soil);
            let q=d-round(vec2f(drift,1.-lift*(2.+r*4.)));
            if(soil){
                let radius=select(1.,2.,r>.45 && mark.z<.64);
                if(abs(q.x)+abs(q.y)<=radius){
                    c=mix(c,vec3f(.99,.835,.576)*tint,.50*fade);
                }
            }else if(grass){
                if(all(q==vec2f(0.)) || (q.x==dir && q.y== -1. && t<.67)){
                    c=mix(c,select(vec3f(.36,.61,.201),vec3f(.79,.847,.326),r>.44)*tint,.82*fade);
                }
            }else if(all(q==vec2f(0.))){
                c=mix(c,dust*tint,select(.54,.38,wood)*fade);
            }
        }
    }
    return c;
}
