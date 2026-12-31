// Red stores the actual ground GID. Green identifies the timber crossing over it.
@group(0) @binding(9) var landMap: texture_2d<u32>;
@group(0) @binding(10) var<storage,read> woodland: array<vec4f>;
@group(0) @binding(11) var deckMask: texture_2d<f32>;
@group(0) @binding(14) var<storage,read> irradiance: array<f32>;
@group(0) @binding(15) var nightGarden: texture_2d<f32>;

// Sample the same world-space light bake as the retained night artwork.
// The original material colour drives the reflected light, even in deep shade.
fn nightArt(w:vec2f, art:vec3f, shade:vec3f, reflectance:f32) -> vec3f {
    let dusk=art*mix(vec3f(.57,.61,.77),vec3f(1.),s.clock.z);
    if(s.night.w<=0.){return dusk;}
    // A reflected treetop can be above the cached light field.
    var light=vec3f(0.);
    if(w.y>=s.night.y){
        let q=floor((w-s.night.xy)*.5);
        let i=u32(q.x+q.y*s.night.z)*3u;
        light=min(vec3f(irradiance[i],irradiance[i+1u],irradiance[i+2u]),vec3f(1.05,1.02,1.));
    }
    let bounce=art*vec3f(.81,.83,.67)+vec3f(31.,34.,44.)/255.;
    return mix(dusk,art*shade+bounce*light*reflectance,s.night.w);
}

fn groundAt(w:vec2f) -> u32 {
    return textureLoad(landMap,vec2i(floor(w/16.)),0).r;
}

fn villageEdge(w:vec2f) -> f32 {
    // Called only for road pixels. Follow the bend from Pike's workshop
    // past Stump Square, ending just beyond the eastern post at (121,118).
    let p=(floor(w)+.5)/16.;
    if (p.y<s.village.y-8. || p.y>s.village.w+8. || p.x<18. || p.x>130.) {return 10.;}
    let square=smoothstep(56.,s.village.x,p.x)*(1.-smoothstep(s.village.z,120.,p.x));
    let mill=1.-smoothstep(39.,47.,p.x);
    let bend=smoothstep(36.,49.,p.x)*(1.-smoothstep(50.,62.,p.x));
    let centre=(s.village.y+s.village.w)*.5-1.5*(1.-square)-1.4*bend;
    let halfWidth=mix(3.75,(s.village.w-s.village.y)*.5,square)+1.85*mill;
    let across=abs(p.y-centre);
    let end=max(23.5-p.x,p.x-124.)+.09*across*across;
    return max(across-halfWidth,end);
}

// Wide weathered oak boards. Vary the cut lengths and let the grain run
// around the occasional eye in the wood. Each detail is a whole art pixel.
fn timber(uv:vec2f, copper:bool, exposed:bool) -> vec3f {
    let course=floor(uv.y/8.);
    let row=hash(vec2f(course,41.));
    let span=64.+16.*floor(row*3.);
    let offset=uv.x+floor(hash(vec2f(course,12.))*span);
    let st=floor(fract(vec2f(offset/span,uv.y/8.))*vec2f(span,8.)+.01);
    let board=vec2f(floor(offset/span),course);
    let r=hash(board);
    let curl=hash(board+55.);
    let k=vec2f(st.x-floor(12.+curl*(span-24.)),st.y-floor(3.+r*2.));
    let eye=length(k*vec2f(.44,1.));
    let grain=st.y+round(.69*sin(st.x*.059+row*32.)+sign(k.y)*max(0.,2.-eye*.36)*step(.81,r));
    let streak=hash(vec2f(floor(st.x/14.+grain*3.23),grain+course*24.));
    let wear=noise(uv/vec2f(32.,13.));
    var c=mix(vec3f(.475,.261,.195),vec3f(.729,.461,.258),.12+.55*r+.33*wear);
    if(copper){c=mix(vec3f(.477,.229,.148),vec3f(.831,.451,.202),.35+.53*r);}
    if(streak>.89){c+=vec3f(.044,.033,.014);}
    if(streak<.09){c-=vec3f(.053,.036,.012);}
    if(r>.81 && eye<2. && st.y>1. && st.y<7.){
        c*=select(1.09,.73,eye<1. || eye>=1.8);
    }
    // Sun-bleached fibres follow the grain of exposed decking. A split
    // starts at the end of an occasional board, fading into the next knot.
    if(exposed && st.y>1. && st.y<7.){
        let silver=smoothstep(.35,.8,wear)*select(.18,.48,streak>.74);
        c=mix(c,vec3f(.82,.66,.47),silver);
        let split=select(st.x,span-st.x,r<.41);
        if(curl>.55 && split<6.+curl*17.){
            let taper=floor(split/10.)*select(1.,-1.,r>.45);
            if(grain==3.+taper){c*=.68;}
            if(grain==4.+taper && split<15.){c+=vec3f(.12,.08,.04);}
        }
    }
    let lip=hash(floor(uv/vec2f(5.,1.)));
    if(st.y==0.){c=mix(vec3f(.292,.146,.148),c,.16+lip*.22);}
    if(st.y==1. && lip>.22){c+=vec3f(.117,.084,.041);}
    if(st.y==7.){c*=.91;}
    if(st.x==0.){c*=.71;}
    let edge=min(st.x,span-st.x);
    if(edge==3. && st.y==4.){c=vec3f(.253,.139,.148);}
    if(edge==3. && st.y==5.){c+=vec3f(.148,.094,.035);}
    return c;
}

// Keep the posts, ropes and raised edges from the bridge frame. Transparent
// shade and blue water baked into a corner are different from solid decking.
fn frameAt(q:vec2i) -> vec4f {
    return textureLoad(deckMask, q, 0);
}
fn solidDeck(q:vec2i) -> bool {
    return frameAt(q).a>.96;
}

// The cut sheets include several distinct spans and ramp directions. Grain
// follows the width of the crossing, turning at the joints of the doglegs.
fn boardPlane(q:vec2i, w:vec2f) -> vec2f {
    let northWest = (q.x<235 && q.y<304 && (q.x<147 || q.x+q.y<377))
        || (q.x>=800 && q.y>=160 && q.y<336 && q.x-q.y<700)
        || (q.x>=944 && q.y<64);
    if(northWest){return floor(vec2f(w.x-w.y,w.x+w.y)*.7071068);}
    if((q.x>=496 && q.x<624 && q.y>=336) || (q.x>=352 && q.x<576 && q.y<128)){
        return floor(vec2f(w.x+2.*w.y,2.*w.x-w.y)*.4472136);
    }
    if(q.x>=816 && q.y>=352){
        return w.yx;
    }
    return w;
}

struct DeckPixel {
    colour:vec3f,
    water:bool,
}
fn bridge(w:vec2f, p:vec2i, gid:u32, base:vec3f) -> DeckPixel {
    let tile=gid-11137u;
    var q=vec2i(i32(tile%64u)*16,i32(tile/64u)*16)+vec2i(fract(w/16.)*16.);
    // Continue the southwest edge into its separate shadow cells. Use
    // the same diagonal across all rows so it never steps at tile seams.
    let lip=gid==12946u;
    if(lip){q=vec2i(w)-vec2i(25,516)*16;}
    if(lip || (q.x>=800 && q.y>=176 && q.y<304)){
        let reach=f32(640-q.x+q.y);
        let taper=smoothstep(179.,194.,f32(q.y))*(1.-smoothstep(281.,303.,f32(q.y)));
        let inset=i32(round(clamp(reach*.36,0.,10.)*taper));
        if(lip && reach>19.+10.*taper){return DeckPixel(base*select(1.,.72,reach<25.+10.*taper),true);}
        q.x+=inset;
    }
    let frame=frameAt(q);
    if(frame.a==0.){
        if(frame.b==0.){return DeckPixel(base,wet(w));}
        // The blue ramp in the original cutout follows the angled hull.
        // Preserve its shadow on the same water as the adjacent tiles.
        let shade=mix(.36,1.,smoothstep(.21,.60,frame.b));
        return DeckPixel(river(w,p)*shade,true);
    }
    if(frame.a<.96){return DeckPixel(mix(base,frame.rgb,frame.a),wet(w));}
    let rim=!solidDeck(q-vec2i(0,6)) || !solidDeck(q+vec2i(0,6))
        || !solidDeck(q-vec2i(6,0)) || !solidDeck(q+vec2i(6,0));
    if(rim || frame.g>frame.r || (frame.r>.85 && frame.g>.61)){
        return DeckPixel(frame.rgb,false);
    }
    let plane=boardPlane(q,w);
    var plank=timber(plane,false,true);
    // Keep the bevel visible where diagonal edge pixels form a staircase.
    if(all(plane!=w) && all(plane!=w.yx)){
        let row=i32(plane.y)&7;
        if(row==0){plank*=.77;}
        if(row==1){plank+=vec3f(.047,.031,.018);}
    }
    return DeckPixel(plank,false);
}

@fragment fn landscape(@builtin(position) pixel:vec4f) -> @location(0) vec4f {
    let w=floor(pixel.xy)+s.viewport.zw;
    let cell=textureLoad(landMap,vec2i(floor(w/16.)),0);
    let gid=cell.r;
    var c=vec3f(.056,.116,.147);
    var waterPixel=wet(w);
    if(waterPixel){
        c=river(w,vec2i(pixel.xy));
        if(s.flags.z>.5){c=falls(w,c);}
    }else if(meadowGrass(gid)||meadowRoad(gid)){
        c=meadow(w,gid);
    }else if((gid>=50u&&gid<=56u)||(gid>=64u&&gid<=70u)){
        return vec4f(mycelium(w,gid),1.);
    }else if((gid>=92u&&gid<=98u)||(gid>=13045u&&gid<=13048u)){
        let bank=gid<=98u && (wet(w+vec2f(16.,0.)) || wet(w-vec2f(16.,0.))
            || wet(w+vec2f(0.,16.)) || wet(w-vec2f(0.,16.)));
        c=timber(w,gid>98u,bank);
    }else if(cell.g==0u){return vec4f(0.);}
    if(cell.g!=0u){
        let deck=bridge(w,vec2i(pixel.xy),cell.g,c);
        c=deck.colour;
        waterPixel=deck.water;
    }
    if(waterPixel){
        c=nightArt(w,c,vec3f(.52,.61,.76),.53);
    }else if((meadowGrass(gid)||meadowRoad(gid)) && cell.g==0u && c.g>c.r){
        c=nightArt(w,c,vec3f(.22,.29,.45),.73);
    }else{
        c=nightArt(w,c,vec3f(.42,.40,.48),.83);
    }
    if(meadowRoad(gid) && cell.g==0u){c=rainPool(w,c);}
    return vec4f(c,1.);
}

struct TreeVertex {
    @builtin(position) position:vec4f,
    @location(0) @interpolate(flat) model:vec4f
}
fn woodlandQuad(index:u32, n:u32, reflected:bool) -> TreeVertex {
    let model=woodland[index];
    let origin=model.xy-s.viewport.zw;
    let lamp=model.z<=0.;
    // For ferns the last component selects the original sprite in the strip.
    let height=select(model.w,32.,model.z==32.);
    var span=select(vec2f(model.z+24.,height+20.),vec2f(36.,32.),lamp);
    var corner=origin-vec2f(span.x*.5,select(height+12.,1.,lamp));
    // Flowering Crown stamps use the fourth field for a negative atlas index.
    if(!lamp && model.w<0.){
        span=vec2f(plumSize);
        corner=origin-vec2f(plumRoot);
    }
    // Reflect the full model about its root before clipping to the viewport.
    if(reflected){corner.y=2.*origin.y-(corner.y+span.y);}
    if(any(corner>=s.viewport.xy)||any(corner+span<=vec2f(0.))){
        return TreeVertex(vec4f(2,2,0,1),model);
    }
    let coords=array<vec2f,6>(vec2f(0,0),vec2f(1,0),vec2f(1,1),vec2f(0,0),vec2f(1,1),vec2f(0,1));
    let position=(corner+coords[n]*span)/s.viewport.xy;
    return TreeVertex(vec4f(position*vec2f(2,-2)+vec2f(-1,1),0,1),model);
}
@vertex fn woodlandVertex(@builtin(instance_index) index:u32,@builtin(vertex_index) n:u32) -> TreeVertex {
    return woodlandQuad(index,n,false);
}
@vertex fn reflectedTreeVertex(@builtin(instance_index) index:u32,@builtin(vertex_index) n:u32) -> TreeVertex {
    // Adjacent scenes share a map. Only reflect a tree rooted in this scene.
    let model=woodland[index];
    let tile=floor((model.xy-vec2f(0,1))/16.);
    if(any(tile<s.bounds.xy)||any(tile>=s.bounds.zw)){
        return TreeVertex(vec4f(2,2,0,1),model);
    }
    return woodlandQuad(index,n,true);
}

// Match the original source-atop garden pass on both halves of a tree.
// Vines and lights can cover a branch without changing the player's occlusion mask.
fn gardenArt(w:vec2f, art:vec4f, shade:vec3f, reflectance:f32) -> vec4f {
    if(art.a==0.){return vec4f(0.);}
    var colour=nightArt(w,art.rgb,shade,reflectance);
    if(s.night.w>0. && w.y>=s.night.y){
        let overlay=textureLoad(nightGarden,vec2i(w-s.night.xy),0);
        colour=colour*(1.-overlay.a*s.night.w)+overlay.rgb*s.night.w;
    }
    return vec4f(colour,art.a);
}

@fragment fn trunks(input:TreeVertex) -> @location(0) vec4f {
    let local=floor(input.position.xy)+s.viewport.zw-input.model.xy;
    if(input.model.z<=0.){return vec4f(0.);}
    let w=local+input.model.xy;
    if(input.model.z==32.){
        let plant=bankPlant(local,input.model.xy,input.model.w);
        // The ground painter adds the original garden and forage over these.
        return vec4f(nightArt(w,plant.rgb,vec3f(.42,.50,.66),.65),plant.a);
    }
    let wood=tree(local,input.model,false);
    return gardenArt(w,wood,vec3f(.50,.46,.74),.66);
}
// The oak post and bracket stay fixed. Rotate the chain, copper housing
// and glass about the last link, sampling on the game's native pixel grid.
fn roadLantern(local:vec2f, angle:f32) -> vec4f {
    let axis=vec2f(sin(angle),cos(angle));
    let x=round(dot(local,vec2f(axis.y,-axis.x)));
    let y=round(dot(local,axis));
    let u=abs(x);
    let iron=vec3f(.138,.078,.141);
    let rim=vec3f(.352,.168,.146);
    let copper=select(vec3f(.595,.274,.14),vec3f(.967,.587,.225),x< -1.);
    var c=iron;
    if(y<0. || y>23.){return vec4f(0.);}
    if(y<5.){
        if(u>1.){return vec4f(0.);}
        if(x==0. || (x<0. && y%3.==1.)){c=vec3f(.458,.309,.256);}
    }else if(y<=10.){
        if(u>min(y-2.,7.)){return vec4f(0.);}
        if(y>5. && y<=8. && u<y-3.){c=copper;}
        if(y==10. && u<7.){c=select(rim,copper,x<=1.);}
    }else if(y<=20.){
        if(u>6.){return vec4f(0.);}
        if(u==5. && y>=12. && y<=18.){c=select(rim,copper,x<0.);}
        if(u<5. && y>=12. && y<=18.){
            let core=abs(x)+abs(y-15.);
            c=select(vec3f(1.,.592,.106),vec3f(1.,.871,.265),core<5.);
            if(core<3.){c=vec3f(1.,1.,.831);}
            if(x==2. || x== -3.){c=vec3f(.91,.437,.116);}
        }
        if(y==19. && u<=5.){c=select(rim,copper,x<=0.);}
    }else{
        if(u>23.-y){return vec4f(0.);}
        if(u==0. && y==21.){c=rim;}
    }
    return vec4f(c,1.);
}

fn crownArt(local:vec2f, model:vec4f) -> vec4f {
    let foliage=tree(local,model,true);
    let tips=smoothstep(.55,1.,max(foliage.r,foliage.g));
    let shade=mix(vec3f(.38,.45,.58),vec3f(.79,.81,.82),tips);
    return gardenArt(local+model.xy,foliage,shade,.48);
}

@fragment fn reflectedCrowns(input:TreeVertex) -> @location(0) vec4f {
    let local=floor(input.position.xy)+s.viewport.zw-input.model.xy;
    // Pixel centres straddle the root line: row 0 mirrors row -1.
    let art=crownArt(vec2f(local.x,-1.-local.y),input.model);
    return vec4f(art.rgb,art.a*.68);
}

@fragment fn crowns(input:TreeVertex) -> @location(0) vec4f {
    let local=floor(input.position.xy)+s.viewport.zw-input.model.xy;
    // Keep the glass, mullions and copper hood together on the pixel grid.
    // Only the links between the fixed hinge and the hood may flex.
    if(input.model.z<0.){
        let shift=round(input.model.w*smoothstep(0.,5.,local.y));
        return roadLantern(local-vec2f(shift,0.),0.);
    }
    if(input.model.z==0.){return roadLantern(local,input.model.w);}
    return crownArt(local,input.model);
}
