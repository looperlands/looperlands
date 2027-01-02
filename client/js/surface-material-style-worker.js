// Material-aware snow appearance profile. No alternate artwork: the signed distance
// field comes from the existing material crop, on the world pixel grid.
(function (root) {
    const wood = 4, path = 2, trail = 3;
    const definitions = Object.freeze({wood: Object.freeze({id: wood, snowOpacityScale: .65}),
        path: Object.freeze({id: path}), trail: Object.freeze({id: trail}), swept: Object.freeze({edgeWidth: 8, bankWidth: 7, residualOpacity: .035})});
    const route = packed => {
        const id = packed >>> 4;
        return id === path || id === trail || id === wood;
    };
    function sweepDistances(data, width, height) {
        const max = 24, distance = new Int8Array(data.length).fill(max);
        // Decode the route bit once; the two chamfer passes run when the crop
        // scrolls. A crop boundary itself is not a physical snowbank edge.
        const routes = new Uint8Array(data.length);
        for (let i=0; i<routes.length; i++) routes[i]=route(data[i]) ? 1 : 0;
        for (let y=0; y<height; y++) for (let x=0; x<width; x++) {
            const i=y*width+x, a=routes[i];
            if ((x>0 && a!==routes[i-1]) || (x+1<width && a!==routes[i+1]) ||
                (y>0 && a!==routes[i-width]) || (y+1<height && a!==routes[i+width])) distance[i]=1;
            let v=distance[i];
            if (x>0) v=Math.min(v,distance[i-1]+2);
            if (y>0) {
                v=Math.min(v,distance[i-width]+2);
                if (x>0) v=Math.min(v,distance[i-width-1]+3);
                if (x+1<width) v=Math.min(v,distance[i-width+1]+3);
            }
            distance[i]=v;
        }
        for (let y=height-1; y>=0; y--) for (let x=width-1; x>=0; x--) {
            const i=y*width+x;
            let v=distance[i];
            if (x+1<width) v=Math.min(v,distance[i+1]+2);
            if (y+1<height) {
                v=Math.min(v,distance[i+width]+2);
                if (x>0) v=Math.min(v,distance[i+width-1]+3);
                if (x+1<width) v=Math.min(v,distance[i+width+1]+3);
            }
            distance[i]=v;
        }
        for (let i=0; i<distance.length; i++) if (!routes[i]) distance[i]=-distance[i];
        return distance;
    }
    const clamp = v => Math.max(0,Math.min(1,v));
    const hash = (x,y) => ((Math.imul(x,73856093)^Math.imul(y,19349663))>>>0)%997/997;
    function edgeNoise(x,y,size) {
        const col=Math.floor(x/size), row=Math.floor(y/size);
        const u=(x-col*size)/size, v=(y-row*size)/size;
        return (hash(col,row)*(1-u)+hash(col+1,row)*u)*(1-v)+
            (hash(col,row+1)*(1-u)+hash(col+1,row+1)*u)*v;
    }
    function edgeProfile(x,y,material) {
        const variation=(edgeNoise(x,y,13)-.5)*11 + (edgeNoise(x,y,4)-.5)*3;
        const inner=material===wood
            ? Math.min(7,Math.max(2.2,2.2+5.0*Math.pow(edgeNoise(x,y,22),2.2)+variation*.18))
            : material===trail
                ? Math.min(5.5,Math.max(2.5,3.8+variation*.35))
                : Math.min(10.5,Math.max(3,definitions.swept.edgeWidth+variation));
        const outer=Math.min(10.5,Math.max(2,definitions.swept.bankWidth+variation));
        return {inner,outer};
    }
    function sweptAlpha(alpha, distance, x, y, depth, material) {
        if (!distance || depth <= 0) return alpha;
        const settled=clamp((depth-.30)/.62), d=distance/2;
        if (d>=12) return alpha*definitions.swept.residualOpacity;
        if (d<=-12) return alpha;
        const {inner,outer}=edgeProfile(x,y,material);
        if (d>0) {
            const rim=clamp((inner-d)/1.75);
            const remaining=alpha*(definitions.swept.residualOpacity + .965*rim*rim);
            return Math.max(remaining, 239*settled*rim);
        }
        const bank=clamp(1-((-d)-.5)/outer);
        return Math.max(alpha, 239*settled*Math.pow(bank,1.35));
    }
    // A compact snow berm has a rounded cross-section, a bright crest, a
    // cooler visible slope and a short ambient contact shadow at its foot.
    // These are visual heights on the existing ground; no collision or
    // gameplay elevation and no authored artwork are introduced.
    function bermHeight(distance,x,y,depth,material) {
        if (!distance || Math.abs(distance)>=24) return 0;
        const settled=clamp((depth-.30)/.62);
        if (!settled) return 0;
        const d=distance/2,{inner,outer}=edgeProfile(x,y,material);
        const t=d>0 ? d/inner : -d/outer;
        if(t>=1) return 0;
        const amplitude=(material===wood?2.8:4.7) * (.72+.55*edgeNoise(x,y,19));
        return amplitude*settled*Math.pow(Math.max(0,1-t*t),1.2);
    }
    function bermColor(alpha,distance,x,y,depth,material,sweepAt,materialAt) {
        if (!distance || Math.abs(distance)>=24 || depth<=.30) return undefined;
        const d=distance/2,{inner,outer}=edgeProfile(x,y,material);
        const settled=clamp((depth-.30)/.62);
        const height=bermHeight(distance,x,y,depth,material);
        if (d>0 && d>=inner) {
            // Short contact shadow on the clear side only, not over water.
            const foot=clamp(1-(d-inner)/2.5);
            if(foot>0 && settled>.35) return [65,91,112,Math.max(alpha,88*foot*settled)];
        }
        if (height<.24) return undefined;
        const near=(dx,dy)=>bermHeight(sweepAt(x+dx,y+dy),x+dx,y+dy,depth,materialAt?.(x+dx,y+dy));
        const dx=(near(1,0)-near(-1,0))*.5,dy=(near(0,1)-near(0,-1))*.5;
        const normal=1/Math.sqrt(1+dx*dx+dy*dy);
        // North-west key light, plus a broad cool shaded shoulder on the
        // shovelled side. Quantised clusters preserve native pixel-art.
        const lambert=clamp((.72+.42*dx+.52*dy)*normal);
        const t=d>0?d/inner:-d/outer;
        const crest=clamp(1-t);
        const shade=clamp(.24+.54*lambert+.36*crest - (d>0?.16*t:0));
        const shades=[[117,155,187],[153,187,209],[189,216,232],[223,238,247],[247,253,255]];
        const tier=Math.min(4,Math.floor(shade*5));
        const color=shades[tier];
        const opacity=Math.max(alpha, Math.min(255,244*settled*clamp(height/.65)));
        return [...color,opacity];
    }
    function createProfile(preset) {
        const grainScale=preset==='original'?1:.35;
        const woodScale=preset==='material'?definitions.wood.snowOpacityScale:1;
        return Object.freeze({definitions, preset, grainScale, woodScale, swept:preset==='swept'||preset==='berm', berm:preset==='berm',
            geometry: packed => packed & 15, material: packed => packed >>> 4,
            pack: (geometry, material) => geometry | material << 4,
            opacity: material => material===wood?woodScale:1,
            route, sweepDistances, sweptAlpha, bermHeight, bermColor, createProfile});
    }
    root.SurfaceMaterialStyle=createProfile('berm');
})(typeof self === 'undefined' ? module.exports : self);
