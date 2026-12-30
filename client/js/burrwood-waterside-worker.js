// Small bank details and surface visitors. Sites use the painted map's native
// pixels. Ripples join the existing wave simulation and never affect fishing.
(function (root) {
    'use strict';
    const tile = 16, tau = Math.PI*2;
    // Pool sites are open water cells. A snag's upstream span follows the
    // authored current, leaving a clear lane beside the stone for the eddy.
    // Posts use the painted cap's tile, pixel offset and optional wet piling.
    const shores = {
        1:{posts:[[81,31,4,3],[83,33,3,7]]},
        2:{dragonflies:[[121,21],[149,21],[153,60]]}, // Heron Steps
        3:{
            posts:[[11,119,8,7,true],[13,119,8,7,true],[16,119,8,7,true],[18,119,8,7,true]],
            snags:[
                {x:12,y:112,dx:0,dy:1,span:127},
                {x:18,y:113,dx:0,dy:1,span:134},
                {x:17,y:123,dx:1,dy:0,span:72}
            ]
        },
        4:{posts:[[84,126,5,7],[88,126,10,7],[104,126,5,7],[108,126,10,7]]},
        5:{dragonflies:[[128,137],[136,140],[133,88],[148,85]]}, // Kingfisher Reach
        12:{ // Trout Run. Keep both fishing pegs and the leaping trout clear.
            posts:[[130,392,8,9,true],[138,392,11,8],[136,394,5,7],[138,397,11,7],
                [137,400,8,9,true],[141,400,8,9],[116,400,5,7],[116,405,5,7],[156,382,11,7]],
            snags:[
                {x:134,y:396,dx:1,dy:0,span:48},
                {x:137,y:403,dx:1,dy:0,span:76},
                {x:112,y:402,dx:1,dy:0,span:84}
            ],
            dragonflies:[[131,394],[140,393],[134,400],[139,405],[113,405]]
        },
        // The Flying Yard has separate still ponds with no downstream flow.
        204:{dragonflies:[[22,519],[31,517],[29,513],[21,556],[25,562],[37,568]]},
        205:{
            posts:[[76,518,14,7],[79,517,4,3],[80,518,2,4,true],[81,515,8,12],
                [76,527,12,4],[79,531,14,12,true],[80,530,11,14,true]],
            dragonflies:[[85,520],[90,525],[86,533],[95,535],[72,531]]
        },
        206:{ // Seven Falls outflow below the wooden promenade.
            posts:[[126,542,8,5],[131,542,8,5],[135,542,8,5],[140,542,8,5]],
            snags:[{x:128,y:550,dx:0,dy:1,span:31},{x:144,y:551,dx:0,dy:1,span:39}],
            dragonflies:[[142,540],[126,548],[140,549],[148,550]]
        }
    };

    // Winding rills cut across the grass between a spring and a real water
    // cell. Precompute one centre per pixel for both the bed and its foam.
    function spring(x,y,length,vertical,seed) {
        const path = [];
        for (let i=0;i<length;i++) {
            const v = Math.round(9*Math.sin(i*.065+seed)+3*Math.cos(.17*i+seed)+1.4*Math.sin(i*.27));
            path.push(vertical ? [17+v,i] : [i,49+v-Math.min(33,Math.round(i*.49))]);
        }
        return {x:x*tile,y:y*tile,path};
    }
    const springs = [spring(93,19,164,false,1),spring(109,8,72,true,2)];

    function atlas(device) {
        const size = 256, data = new Uint8Array(size*size*4);
        const palette = {
            k:'231830',s:'3c314e',b:'685261',h:'b79285',f:'eed29e',
            l:'b5da46',g:'6d9d35',d:'2d5836',y:'ffd352',o:'e78124',r:'a63123',
            t:'0c4665',m:'0a7190',a:'25b7b0',i:'91ebd9',w:'edfff4'
        };
        for (const [k,v] of Object.entries(palette)) {
            palette[k] = root.GpuActorBatch.rgba('#'+v).map(c=>Math.round(c*255));
        }
        // Pack native-pixel sprites in rows, uploaded once for this worker.
        let left = 0, top = 0, bottom = 0;
        function sprite(w,h,paint) {
            if (left+w>size) {left=0;top=bottom;}
            const frame = [left,top,w,h];
            paint((x,y,c)=>data.set(palette[c] || c,4*((top+y)*size+left+x)));
            left += w;
            bottom = Math.max(bottom,top+h);
            return frame;
        }
        function stamp(...rows) {
            return sprite(Math.max(...rows.map(r=>r.length)),rows.length,put=>{
                rows.forEach((line,y)=>{
                    for (let i=0;i<line.length;i++) if (line[i]!=='.') put(i,y,line[i]);
                });
            });
        }
        const wings = [
            stamp('...wi...ww...', '....iw.iw..kk','.....iii..kyk','kmaiaiatkkak.',
                '...iii.ww.kk.', '..ww...iw....','........i....'),
            stamp('...........kk','......ii..kyk','kmaiaiatkkak.','....wwii..kk.','......i......'),
            stamp('...........kk','..........kyk','kmaiaiatkkak.','....i.ii..kk.','...wi..wi....',
                '...i....iw...', '.........w...')
        ];
        const stone = stamp('....kkk....','..klggdk...','.kddbhhbk..','kffhhbbssk.',
            'khbbsbssskk','akbssssskka','mikkkkkkaim','..ammaa....');
        const moss = [
            stamp('...l.g....','.glggdlg..','ldggdgddg.','d.gd.dd.gd','..d..g..d.','.....d....'),
            stamp('.l....gg..','gg..dglgg.','.dggdgddgd','..d.dgd..d','....dg....','....dd....','.....g....','.....d....')
        ];
        const pile = stamp('..kbbsskk..','..khbbskk..','..khbbssk..','..kbgbbsk..',
            '..kdgdbsk..','..kdddsdk..','..kssddkk..','aikkskskaim','..iammaam..');
        const leaf = [
            stamp('.....k.', '..yyok.', '.yook..','krrk...', 'a.im...'),
            stamp('.l....', '.glg..', '..ggd.', '...ddk','..im.a')
        ];
        const foam = stamp('.iw..','a..i.');
        const mist = sprite(54,22,put=>{
            for (let x=0;x<54;x++) for (let y=0;y<22;y++) {
                const u = (x-27)/26, v = (y-11+2*Math.sin(x*.31))/9;
                const plume = 1-u*u-v*v+.18*Math.sin(x*.75+y*.35)+.12*Math.cos(x+y*1.3);
                const alpha = Math.min(140,32*Math.floor(plume*4));
                if (alpha>0) put(x,y,[Math.round(.85*alpha),alpha,Math.round(.97*alpha),alpha]);
            }
        });
        const beds = springs.map(({path})=>sprite(176,96,put=>{
            // A rounded source beneath the rocks. Stagger each edge and let
            // the two banks end separately where they join the original shore.
            const center = 14;
            for (let radius=8;radius>=1;radius--) {
                path.forEach(([u,v],n)=>{
                    const mouth = path.length-n;
                    const width = radius + Math.sin(.19*n)+Math.sin(.33*n)*.6+
                        Math.max(0,6-Math.abs(center-n)*.45);
                    if (width<0 || (radius>5 && mouth<22) || mouth<13) return;
                    const shade = Math.sin(n*1.5)>.75;
                    const ink = ['m','m','m',shade?'m':'a','a',shade?'i':'a','t',shade?'h':'b',shade?'g':'d'][radius];
                    const fade = Math.min(1,(mouth-13)/9);
                    const colour = fade===1 ? ink : palette[ink].map(c=>Math.round(c*fade));
                    const r = Math.round(width);
                    for (let j=-r;j<=r;j++) for (let i=-r;i<=r;i++) {
                        if (u+i<0 || v+j<0 || i*i+j*j>r*r) continue;
                        put(u+i,v+j,colour);
                    }
                });
            }
        }));
        return {image:root.GpuActorBatch.texture(device,'Burrwood waterside',size,bottom,data.subarray(0,size*bottom*4)),
            wings,stone,moss,pile,leaf,foam,mist,beds};
    }

    // Mirror the actual swaying crown from this frame. Clip both sides of
    // the reflection together so a camera edge cannot stretch the last row.
    function reflectTrees(gpu,landscape,ox,oy) {
        if (!landscape?.treeSites || !landscape.canopy) return;
        const sites = landscape.treeSites;
        for (let i=0;i<sites.length;i+=4) {
            const base = sites[i+1]+oy;
            const x = sites[i]+ox;
            const half = Math.floor(sites[i+2]/2);
            const left = Math.max(0,x-half), right = Math.min(gpu.width,x+half);
            const h = Math.min(base,gpu.height-base,sites[i+3]);
            if (h<=20 || left>=right) continue;
            gpu.draw('surfaceMirror',landscape.canopy,left,base-h,right-left,h,left,base+h,right-left,-h,{alpha:.68});
        }
    }

    function currents(art,paint,t,snags) {
        snags.forEach(({x,y,dx,dy,span},i)=>{
            const cx = x*tile+8, cy = y*tile+8;
            for (let j=0;j<2;j++) {
                // The crest splits around the rock and breaks into two
                // short ripples downstream. The leaf drifts slower than foam.
                const period = span/16;
                const wave = (t/period+i*.27+j*.5)%1;
                const alongFlow = (span+14)*wave-span;
                const side = (j ? -1 : 1)*(2+6*Math.max(0,1-Math.abs(alongFlow)/17));
                const alpha = .83*Math.sin(Math.PI*wave);
                const xWave = cx+dx*alongFlow-dy*side, yWave = cy+dy*alongFlow+dx*side;
                paint(art.foam,xWave-2,yWave-1,alpha);
                paint(art.foam,xWave-dx*5-2+dy*2,yWave-dy*5-1-dx*2,alpha*.47);
                const age = (t/(period+4.5)+i*.39+j*.5)%1;
                // Slow to a stop just behind the rock, turn and slip free.
                const escape = Math.max(0,(age-.81)/.19);
                const held = Math.max(0,Math.min(1,(age-.57)/.12));
                const along = span*(Math.min(age/.64,1)-1)-5+16*escape**2;
                const across = (1-held)*(1.6*Math.sin(age*17)+j*2)+
                    held*(2*Math.sin(age*39)+Math.min(1,escape*3)*9);
                const px = cx+dx*along-dy*across, py = cy+dy*along+dx*across;
                paint(art.leaf[(j+i)%2],px-3,py-2,Math.min(1,age*15,(1-age)*14));
            }
            paint(art.stone,cx-5,cy-5);
        });
    }

    function tributaries(art,paint,t) {
        springs.forEach(({path,x,y},i)=>{
            paint(art.beds[i],x,y);
            const [sx,sy] = path[0];
            paint(art.stone,x+sx-6,y+sy-6);
            paint(art.stone,x+sx+2,y+sy-2);
            paint(art.moss[i],x+sx-8,y+sy-5);
            const [bx,by] = path[24];
            paint(art.stone,x+bx+(i ? 7 : -1),y+by+(i ? 1 : -11));
            for (let k=0;k<4;k++) {
                const a = (t*.23+.25*k)%1;
                const [u,v] = path[Math.floor(a*path.length)];
                paint(art.foam,x+u-2,y+v-1,.8*Math.sin(a*Math.PI));
            }
        });
    }

    function dragonflies(art,paint,t,dt,frame,sites) {
        const {view} = frame;
        const activity = frame.wildlifeActivity ?? 1;
        if (activity<=0 || view.daylight<.46 || view.rain>.07 || view.storm>.05 ||
            frame.weather?.snow>.02 || view.snowDepth>.05) return;
        sites.forEach(([x,y],i)=>{
            const period = 5.3+.83*i;
            const age = (t+i*2.7)%period, angle = tau*age/period;
            const cx = x*tile+8, cy = y*tile+8;
            const hover = Math.min(1,(1-Math.cos(angle))*3);
            const dx = hover*(18*Math.sin(angle)+4*Math.sin(angle*5));
            const dy = hover*(5*Math.cos(angle*2)-16+Math.sin(7*angle)*2);
            const pose = Math.round(1+Math.sin(48*t+i));
            const visible = paint(art.wings[pose],cx+dx-6,cy+dy-3,activity,'actors');
            if (visible && age<dt && activity>.5) {
                (frame.faunaSplashes ??= []).push([cx,cy,.48,1.8]);
            }
        });
    }

    function spray(art,paint,t,breeze) {
        const x = 123*tile+147;
        for (const [y,span,outflow] of [[527*tile+73,35,0],[527*tile+166,62,42]]) {
            const gust = breeze ? breeze.x*breeze.sample(x,y) : 0;
            for (let i=0;i<7;i++) {
                const a = (t*(.22+i*.009)+i*.381)%1;
                const drift = a*(gust*26+16*Math.sin(i*37));
                // Some of the lower spray follows the outflow over the pool.
                const rise = outflow && i%2 ? -a*outflow : (7+23*a)*Math.sin(a*1.7);
                const px = x+(i/3-1)*span+drift;
                paint(art.mist,px-27,y-rise-7,.82*Math.sin(Math.PI*a),'actors');
            }
        }
    }

    class BurrwoodWaterside {
        constructor(gpu) {this.gpu = gpu;}

        draw(frame,landscape) {
            const {view,scene,lightOptions,breeze} = frame;
            if (frame.mapId!=='burrwood' || scene?.weatherExposure!=='outdoor' ||
                view.ambienceEnabled===false || lightOptions?.ambience===false) return;
            const {gpu} = this;
            const ox = Math.round(-view.cameraX), oy = Math.round(-view.cameraY);
            const t = view.reducedMotion ? 0 : view.parallaxTime/1000;
            const dt = scene.id===this.scene && t>this.time && t-this.time<.5 ? t-this.time : 0;
            this.time = t;
            this.scene = scene.id;
            const shore = shores[scene.id];
            if (!shore) return;
            const art = this.art ??= atlas(gpu.device);
            const paint = (stamp,x,y,alpha=1,layer='groundDetails')=>{
                const [,,w,h] = stamp;
                const dx = Math.round(x)+ox, dy = Math.round(y)+oy;
                if (dx+w<=0 || dx>=gpu.width || dy+h<=0 || dy>=gpu.height || alpha<=0) return false;
                gpu.draw(layer,art.image,...stamp,dx,dy,w,h,{alpha});
                return true;
            };
            for (const [x,y,u,v,pile] of shore.posts || []) {
                const px = x*tile+u-5, py = y*tile+v;
                if (pile) paint(art.pile,px,py+3);
                paint(art.moss[(x+y)%2],px,py);
            }
            if (shore.snags) currents(art,paint,t,shore.snags);
            if (shore.dragonflies) dragonflies(art,paint,t,dt,frame,shore.dragonflies);
            if (scene.id===2) tributaries(art,paint,t);
            if (scene.id===4) reflectTrees(gpu,landscape,ox,oy);
            if (scene.id===206) spray(art,paint,t,view.reducedMotion ? undefined : breeze);
        }

        destroy() {
            this.art?.image.destroy();
            this.art = undefined;
        }
    }

    root.BurrwoodWaterside = BurrwoodWaterside;
})(self);
