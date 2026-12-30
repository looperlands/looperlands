// Day visitors use the regular lit WebGPU sprite batch. Their routes are
// authored in Burrwood tiles and never become NPCs or photo quest subjects.
(function (root) {
    'use strict';
    const copper = 0, blue = 1, honeybee = 2, frog = 3, squirrel = 4;
    // A route joins two painted blooms. The last two numbers in a flower
    // are its pixel offset when the blossom is outside the tile centre.
    const flowers = [
        [copper,[90,123,5,19],[93,120,11,17]], // Stump Square
        [honeybee,[98,121,7,2],[101,122,7,2]],
        [blue,[101,122,24,1],[110,121]],
        [honeybee,[110,122],[111,123,11,8]],
        [blue,[87,96,11,8],[89,100,7,2]],     // Stump Woods
        [honeybee,[89,100,24,1],[85,102]],
        [copper,[122,120,24,1],[122,122]],
        [honeybee,[130,133],[128,135]],
        [blue,[131,132],[136,134,11,19]],
        [copper,[89,7,5,19],[90,5]],
        [honeybee,[145,11,11,8],[148,11]],   // Heron Steps
        [blue,[144,21,5,19],[143,24,7,2]],
        [copper,[131,28],[131,25,11,17]],
        [honeybee,[125,36,11,8],[123,37,5,19]],
        [blue,[146,59],[145,57]],
        [honeybee,[138,59,7,15],[138,61]],
        [honeybee,[121,60,7,2],[121,63]],
        [copper,[123,65],[124,67,7,15]],
        [copper,[38,123],[40,124]],          // Pike's Dam
        [honeybee,[25,122,11,8],[24,125,7,15]],
        [blue,[85,185,5,19],[86,183,7,15]],
        [honeybee,[79,186,11,8],[77,185,5,19]],
        [honeybee,[20,191],[19,192]],       // The Rookery
        [copper,[154,184],[154,181]],       // Crown Post
        [blue,[23,535],[27,533]],           // Flying Yard
        [blue,[133,389],[135,392,11,19]],
        [honeybee,[139,389],[142,393,11,19]],
        [honeybee,[77,516],[79,515]],        // Sundew Mere
        [copper,[75,514,7,15],[77,512,11,17]],
        [blue,[73,527,5,19],[75,532,11,15]],
        [honeybee,[127,552],[130,554,11,8]],
        [copper,[140,546,11,15],[142,539,7,2]]
    ];
    // Each refuge is a clear water cell or the base of a real tree.
    const banks = [
        [97,124,97,127], [117,123,117,126], [124,135,124,138],
        [91,8,88,8], [148,20,148,22], [84,515,84,518], [131,545,131,548],
        [90,540,90,537], [32,125,29,125], [137,393,140,393], [75,126,75,123]
    ];
    const groves = [
        [88,99,87,95], [123,134,125,131], [97,18,99,15], [148,15,150,10],
        [75,184,73,181], [78,516,79,511], [138,31,140,28], [49,124,51,121],
        [126,389,126,385], [124,68,126,65],
        [33,191,36,196], [156,186,157,181], // The Rookery and Crown Post
        [22,532,24,529], [73,598,71,594]    // Flying Yard and Upside Down
    ];

    const wings = [
        ['.kk.....kk.','kwhk.k.khwk','kdahkkkhadk','.kbhbkbhbk.','..kbbkbbk..','.khakkahk..','.kdbkkkbdk.','..kk...kk..'],
        ['..kk...kk..','..khk.khk..','..kbhkhbk..','..kabkbak..','...kbkbk...','..khbkbhk..','...kk.kk...'],
        ['....k.k....','...kh.hk...','...kbkbk...','....kak....','....kbk....','.....k.....']
    ];
    const bee = [
        ['..ww.ww..','..iwiwi..','.kkihkkk.','kykbkyyhk','kokbkykkk','.kkbkkkhk','..k.k.kk.'],
        ['.........','..kkkkkk.','.kiwwiwhk','kykiiykkk','kokbkykhk','.kkkkkkk.','..k.k....']
    ];
    const marshFrog = [
        ['..kk...kk..','.kwgk.kgwk.','.kkglglgkk.','kggllhlgggk','kdbgggggbdk','.kdwwwwwdk.','klgkdddkglk','.kk.....kk.'],
        ['.....kk..kk.','....klgkkwgk','..kkglhlgkkk','.klggglggggk','kgdbddwwwkk.','kk.k..kkk...','..k...k.....'],
        ['..kk...kk..','.kwgk.kgwk.','.kkglglgkk.','ii.....iiii']
    ];
    const redSquirrel = [
        [
            '..kkkk.........','.khoobk........','khyoobk..k..k..','khoobk..kykkok.',
            'koobk..koyyyok.','kobk...koyykwkk','kbbk..kboooykwk','.kookkoyyywwhk.',
            '..kbooboywhwk..','...kbbboyybk...','...kboobwhk....','....kbbbkbbk...','.....kkk.kkk...'
        ], [
            '.kkkkk.........','kooyyok........','kkkhyobk.......','...koobk.......',
            '...koobkkk.....','..kobbboookk.k.','..kbbooyyyokokk','...koboyyoyyyok',
            '...kbbbooyykwhk','..kookkbbbyykwk','..kkk..kkk.kkk.'
        ], [
            '.kkkk..........','khyyok.........','kkyoobk..k..k..','..kboobkkykkok.',
            '...kbbooyyykwkk','..kboooooyyykwk','.kboyyyoywwhhk.','kkbbkkwwhhkkk..',
            'kbbk..kkk.kbbk.','kk..........kk.'
        ]
    ];
    const tile = 16, shadow = 5;
    const acorn = ['..k..','kbbbk','khyok','.kbk.'];
    const leaf = ['.hy','ok.'];
    function atlas(device) {
        const width = tile*3, height = tile*shadow+4;
        const palette = {}, colors = {k:'261a31', b:'80392d', o:'d86229', y:'ffb53b', w:'fff9c9',
            h:'ffdc81', g:'70b744', l:'c8ea51', d:'216444', i:'a5eafa', a:'ef7242'};
        for (const [key,hex] of Object.entries(colors)) {
            palette[key] = root.GpuActorBatch.rgba('#'+hex).map(v=>Math.round(v*255));
        }
        const pixels = new Uint8Array(width*height*4);
        const row = (index, poses, ink) => poses.forEach((rows,p)=>rows.forEach((line,j)=>{
            const y = (index+1)*tile - rows.length + j;
            const x = p*tile + Math.floor((tile-line.length)/2);
            for (let i=0; i<line.length; i++) {
                if (line[i]!=='.') pixels.set(ink[line[i]],(y*width+x+i)*4);
            }
        }));
        row(copper,wings,{...palette,d:palette.o,b:palette.y});
        row(blue,wings,{...palette,d:[43,83,168,255],b:[26,158,218,255],a:palette.i,h:palette.i});
        row(honeybee,bee,palette);
        row(frog,marshFrog,{...palette,b:palette.d});
        row(squirrel,redSquirrel,palette);
        for (const [offset,shape] of [[10,acorn],[15,leaf]]) {
            shape.forEach((line,j)=>line.split('').forEach((key,i)=>{
                if (key!=='.') pixels.set(palette[key],((shadow*tile+j)*width+offset+i)*4);
            }));
        }
        // A premultiplied contact shadow in the same batch, not a hard rectangle.
        for (let j=0; j<3; j++) for (let i=0; i<10; i++) {
            const r = ((i-4.5)/5)**2+((j-1)/2)**2;
            if (r<1) pixels.set(r<.54 ? [8,6,14,79] : [4,3,7,40], ((shadow*tile+j)*width+i)*4);
        }
        return root.GpuActorBatch.texture(device,'Burrwood daylight visitors',width,height,pixels);
    }

    function distance(view,x,y) {
        let near = Infinity;
        const foot = view.player;
        if (foot) near = Math.hypot(x-foot.x-8,y-foot.y-15);
        for (const p of view.players || []) near = Math.min(near,Math.hypot(x-p.x-8,y-p.y-15));
        return near;
    }

    function route(kind,[x,y,u=7,v=6],[a,b,s=7,t=6]) {
        return {kind,x:x*tile+u,y:y*tile+v,dx:(a-x)*tile+s-u,dy:(b-y)*tile+t-v,phase:(17*x+37*y)%83/11};
    }

    function pollinate(p,view,breeze,time) {
        const bee = p.kind === honeybee;
        const t = time+p.phase;
        // Hold both feet on the flower between flights. A startled visitor
        // hovers above it until the path clears. Bees fly short, direct legs.
        const leg = bee ? 2.45 : 3.8;
        const u = view.reducedMotion ? 0 : Math.min(1,(t%leg)/(bee ? 1.12 : 2.32));
        const forward = Math.floor(t/leg)%2===0;
        const travel = forward ? u : 1-u;
        const a = travel*travel*(3-2*travel);
        const x = p.x+p.dx*a, y = p.y+p.dy*a;
        const alarm = view.reducedMotion ? 0 : Math.max(0,1-distance(view,x,y)/36);
        const flight = Math.max(4*u*(1-u),alarm);
        const gust = flight && breeze ? breeze.sample(x,y)*(bee ? 2 : 4) : 0;
        const sway = flight*Math.sin(6*t)*(bee ? 2 : 6);
        const rise = flight*((bee ? 9 : 15)+Math.sin(9*t)*3)+alarm*13;
        const pose = !flight ? 1 : bee ? Math.floor(t*23)%2 : Math.round(1+Math.sin(t*15));
        return {x:x+sway+gust*(breeze?.x||0),y:y-rise+gust*(breeze?.y||0),pose,right:forward===(p.dx>=0)};
    }

    // Visit an adjacent patch of grass, nose through its litter and carry
    // the find home. A startled animal runs from its current paw position.
    function gather(p,view,time) {
        const t = view.reducedMotion ? 0 : (time - p.rested + p.phase*.4)%13;
        const direction = p.dx > 0 ? 1 : -1;
        const outward = t < 6, moving = outward ? t>=3.5 && t<4.2 : t<6.7;
        const progress = Math.max(0,Math.min(1,(outward ? t-3.5 : 6.7-t)/.7));
        const x = p.x + direction*tile*progress, y = p.y - tile*progress;
        const hop = moving ? Math.abs(Math.sin(progress*Math.PI*2))*4 : 0;
        const sniff = t>=4.2 && t<5.4;
        return {x,y:y-hop,ground:y,right:outward===(direction>0),pose:moving ? 2 : sniff ? 1 : 0,
            nut:t>=5.4 && t<8.4, rustle:sniff ? (t-4.2)/1.2 : undefined};
    }

    function forage(p,frame,time,sheltering) {
        const {view} = frame;
        const aquatic = p.kind === frog;
        const duration = aquatic ? .47 : .74;
        const animal = !aquatic && !p.away && time-p.start>=duration && gather(p,view,time);
        const dist = distance(view,animal ? animal.x : p.x,animal ? animal.y : p.y);
        // Finish a committed dash even if the player immediately turns back.
        if (!view.reducedMotion && time-p.start>=duration) {
            if (!p.away && (dist<34 || sheltering)) {
                p.away = true;
                p.start = time;
                p.diving = aquatic;
                p.departure = animal;
            } else if (p.away && time-p.start>4.5 && dist>58 && (frame.wildlifeActivity ?? 1)>.85) {
                p.away = false;
                p.start = time;
                p.rested = time+duration;
                p.departure = null;
            }
        }
        const u = Math.min(1,(time-p.start)/duration);
        const travel = p.away ? u : 1-u;
        const x = p.x+p.dx*travel+(p.departure ? (p.departure.x-p.x)*(1-u) : 0);
        const y = p.y+p.dy*travel+(p.departure ? (p.departure.ground-p.y)*(1-u) : 0);
        const right = p.away===(p.dx>=0);
        if (u<1) {
            const hop = aquatic ? 4*u*(1-u)*16 : Math.abs(Math.sin(u*Math.PI*3))*4;
            return {x,y:y-hop,right,pose:aquatic ? 1 : 2,ground:y,rustle:!aquatic && p.away ? u : undefined};
        }
        if (p.away) {
            if (!aquatic) return; // Hidden behind the trunk.
            if (p.diving) {
                p.diving = false;
                (frame.faunaSplashes ??= []).push([x,y,.9,2.4]);
            }
            if (time-p.start<1.6) return;
            return {x,y,right,pose:2};
        }
        return animal || {x,y,right,pose:0,ground:y};
    }

    class BurrwoodFauna {
        static distance = distance;

        constructor(gpu) {
            this.gpu = gpu;
            this.paths = flowers.map(f=>route(...f));
            for (const [kind,sites] of [[frog,banks],[squirrel,groves]]) {
                for (const [x,y,a,b] of sites) {
                    const path = route(kind,[x,y,8,12],[a,b,8,9]);
                    path.start = -Infinity;
                    this.paths.push(path);
                }
            }
        }

        draw(frame) {
            frame.faunaSplashes = undefined;
            const {view,weather,lightOptions,scene,mapId,breeze} = frame;
            const activity = frame.wildlifeActivity;
            const sheltering = activity<.85 && activity<this.activity;
            this.activity = activity;
            if (mapId !== 'burrwood' || scene?.weatherExposure !== 'outdoor' || view.ambienceEnabled === false ||
                lightOptions?.ambience === false || view.daylight < .5 || activity === 0 ||
                (activity == null && (view.storm > .05 || view.rain > .5 || weather?.snow > .02 || view.snowDepth > .1))) return;
            const {gpu} = this;
            const ox = Math.round(-view.cameraX), oy = Math.round(-view.cameraY);
            const time = view.reducedMotion ? 0 : view.parallaxTime/1000;
            const reset = view.reducedMotion || this.scene!==view.sceneId || !(time>=this.time && time-this.time<.5);
            this.scene = view.sceneId;
            this.time = time;
            for (const path of this.paths) {
                const insect = path.kind<frog;
                const x = path.x+ox, y = path.y+oy;
                const hidden = Math.max(x,x+path.dx) < -16 || Math.max(y,y+path.dy) < -16 ||
                    Math.min(x,x+path.dx) > gpu.width+16 || Math.min(y,y+path.dy) > gpu.height+48 ||
                    (activity == null && view.rain > .05 && path.kind !== frog);
                if (!insect && (reset || hidden)) {
                    path.start = -Infinity;
                    path.rested = 0;
                    path.departure = null;
                    path.diving = path.away = false;
                }
                if (hidden) continue;
                const alpha = activity == null ? 1 : Math.min(1,(activity-path.phase*.044)*2);
                if (alpha<=0) continue;
                const sprite = insect ? pollinate(path,view,breeze,time) : forage(path,frame,time,sheltering);
                if (!sprite) continue;
                this.sheet ??= atlas(gpu.device);
                const cx = Math.round(sprite.x)+ox, cy = Math.round(sprite.y)+oy;
                if (sprite.ground != null) {
                    gpu.draw('actors',this.sheet,0,shadow*tile,10,3,cx-5,Math.round(sprite.ground)+oy-2,
                        10,3,{alpha:alpha*(1-(sprite.ground-sprite.y)/24)});
                }
                gpu.draw('actors',this.sheet,sprite.pose*tile,path.kind*tile,tile,tile,
                    cx+(sprite.right ? -8 : 8),cy-tile,sprite.right ? tile : -tile,tile,{alpha});
                if (sprite.nut) gpu.draw('actors',this.sheet,10,shadow*tile,5,4,cx+(sprite.right ? 2 : -7),cy-5,5,4,{alpha});
                if (sprite.rustle != null) {
                    for (const side of [-1,1]) {
                        const t = sprite.rustle;
                        const dx = Math.round(side*(3+8*t)), dy = Math.round(Math.sin(Math.PI*t)*(6+side));
                        gpu.draw('actors',this.sheet,15,shadow*tile,3,2,cx+dx,cy-dy-2,3*side,2,{alpha:alpha*(1-t*t)});
                    }
                }
            }
        }

        destroy() {
            this.sheet?.destroy();
            this.sheet = null;
        }
    }

    root.BurrwoodFauna = BurrwoodFauna;
})(self);
