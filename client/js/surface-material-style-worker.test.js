const {SurfaceMaterialStyle: style} = require('./surface-material-style-worker');

test('a continuous path and wood crossing share the same cleared interior rather than tile boundaries', () => {
    const w=64,h=48, data=new Uint8Array(w*h).fill(1);
    for(let y=8;y<40;y++) for(let x=0;x<w;x++) data[y*w+x]=style.pack(1,x<32?2:4);
    const d=style.sweepDistances(data,w,h);
    expect(d[24*w+31]).toBe(24);
    expect(d[24*w+32]).toBe(24);
    expect(d[8*w+23]).toBe(1);
    expect(d[7*w+23]).toBe(-1);
    expect(style.sweptAlpha(212,d[24*w+31],31,24,1,2)).toBeLessThan(9);
    expect(style.sweptAlpha(212,d[24*w+32],32,24,1,4)).toBeLessThan(9);
    expect(style.sweptAlpha(100,d[8*w+23],23,8,1,2)).toBeGreaterThan(220);
    expect(style.sweptAlpha(100,d[7*w+23],23,7,1,0)).toBeGreaterThan(220);
    expect(style.sweptAlpha(212,d[24*w+31],31,24,0,2)).toBe(212);
});

test('an entirely clear crop has no false boundary and a crop with no paths gains no banks', () => {
    const w=64,h=48,size=w*h;
    for(const id of [0,2,4]) {
        const d=style.sweepDistances(new Uint8Array(size).fill(style.pack(1,id)),w,h);
        expect(Array.from(d).every(v=>v===(id?24:-24))).toBe(true);
        if (!id) expect(style.sweptAlpha(142,d[0],0,0,1,0)).toBe(142);
    }
});

test('a world-aligned halo gives identical distances and paint across neighboring crops', () => {
    const width=96,height=64,data=new Uint8Array(width*height).fill(1);
    for(let y=10;y<54;y++) for(let x=15;x<80;x++) data[y*width+x]=style.pack(1,x<40?2:4);
    function crop(left,w) {
        const pixels=new Uint8Array(w*height);
        for(let y=0;y<height;y++) pixels.set(data.subarray(y*width+left,y*width+left+w),y*w);
        const d=style.sweepDistances(pixels,w,height);
        return (x,y)=>d[y*w+x-left];
    }
    const a=crop(0,80),b=crop(16,80);
    for(let y=0;y<height;y++) for(let x=32;x<64;x++) {
        expect(a(x,y)).toBe(b(x,y));
        expect(style.sweptAlpha(212,a(x,y),x,y,1,2)).toBe(style.sweptAlpha(212,b(x,y),x,y,1,2));
    }
});

test('raised banks have a bright rounded crest and darker shoulder; no snow height out of season', () => {
    const at=(x,y)=>(x>=0?1+2*x:-1+2*(x+1)); // edge between -1 and 0
    const materialAt=()=>2;
    const crest=style.bermColor(239,at(0,40),0,40,1,2,at,materialAt);
    const mid=style.bermColor(239,at(4,40),4,40,1,2,at,materialAt);
    expect(style.bermHeight(at(0,40),0,40,1,2)).toBeGreaterThan(2);
    expect(style.bermHeight(at(4,40),4,40,1,2)).toBeLessThan(style.bermHeight(at(0,40),0,40,1,2));
    expect(crest[0]).toBeGreaterThan(210);
    expect(mid[0]).toBeLessThan(crest[0]);
    expect(style.bermHeight(at(0,40),0,40,0,2)).toBe(0);
    expect(style.bermColor(0,at(0,40),0,40,0,2,at,materialAt)).toBeUndefined();
    expect(style.bermColor(5,24,12,40,1,2,at,materialAt)).toBeUndefined();
});

test('wood berm leaves a clear center, variable widths and occasional wider snow pockets', () => {
    const widths=[];
    for(let y=0;y<180;y++) {
        let w=0;
        for(let x=0;x<12;x++) if(style.sweptAlpha(212,2*x+1,x,y,1,4)>180) w++;
        widths.push(w);
    }
    expect(new Set(widths).size).toBeGreaterThanOrEqual(3);
    expect(Math.max(...widths)).toBeLessThan(9);
    expect(Math.max(...widths)).toBeGreaterThan(Math.min(...widths)+1);
    expect(style.sweptAlpha(212,24,12,40,1,4)).toBeLessThan(9);
});


test('the optimized two-pass distance matches the exact chamfer distance for irregular mixed-material paths', () => {
    const width=29,height=27;
    const pixels=new Uint8Array(width*height);
    for(let y=0;y<height;y++)for(let x=0;x<width;x++) {
        const path=(x>=4 && x<=11+Math.floor(y/5) && y>3 && y<23) || (x>15 && y>9 && y<15);
        pixels[y*width+x]=style.pack(1,path?(x%2===0?2:4):0);
    }
    const seeds=[];
    for(let y=0;y<height;y++)for(let x=0;x<width;x++) {
        const at=(a,b)=>style.route(pixels[b*width+a]);
        if([[x-1,y],[x+1,y],[x,y-1],[x,y+1]].some(([a,b])=>
            a>=0 && a<width && b>=0 && b<height && at(a,b)!==at(x,y))) seeds.push([x,y]);
    }
    const actual=style.sweepDistances(pixels,width,height);
    for(let y=0;y<height;y++)for(let x=0;x<width;x++) {
        const minimum=Math.min(24,...seeds.map(([sx,sy])=>{
            const dx=Math.abs(x-sx),dy=Math.abs(y-sy);
            return 1+2*Math.max(dx,dy)+Math.min(dx,dy);
        }));
        expect(actual[y*width+x]).toBe(style.route(pixels[y*width+x])?minimum:-minimum);
    }
});

test('narrow Main woodland trails retain more clear center than wide village paths without adding a join between materials', () => {
    const {trail,path}=style.definitions;
    const w=24,h=12,data=new Uint8Array(w*h);
    for(let y=2;y<10;y++)for(let x=0;x<w;x++)data[y*w+x]=style.pack(1,x<12?trail.id:path.id);
    const distances=style.sweepDistances(data,w,h);
    expect(distances[5*w+11]).toBe(distances[5*w+12]);
    expect(style.sweptAlpha(212,9,13,64,1,trail.id)).toBeLessThan(style.sweptAlpha(212,9,13,64,1,path.id));
});
