// Short, site-specific sightings. Their photo bounds follow the visible pose
// in the lit world. They never add colliding entities to the game map.
(function (root) {
    'use strict';
    const body = [
        '................kkk',
        '.kk.....kkkkkkkkhyk',
        'kwhk..kkhyyyyyyoyyk',
        '.kwwkkhyyhyhhyyyoohk',
        '..kkkoyhyyyhyyyyyoohk',
        '...koyyyhyhyyyoooobwk',
        '...koyyyyoooooobbowwk',
        '...kboyyobbbbhhhhwwk',
        '...kboyobhwwwwwbbok',
        '...kbbobkkkkkkkkook',
        '...kobbk.kbk..kkbok',
        '...kbok..kbk..kbkok',
        '....kok..kbk..kbkok',
        '....kbk..kbk..kbkbk',
        '....kkkk.kkk..kkkkkk'
    ];
    const raised = [
        'kk.......kk',
        'kyk.kkk.kyk',
        'kbykhhhkyk',
        '.kkoyyyokk',
        '..koyykwkk',
        '..kboyykhwkk',
        '..kboohwwwwkk',
        '.kboyohwkkkk',
        '.koyyowk',
        'koyyohwk',
        'yyyoohk',
        'yyyoowk',
        'yyohwwk',
        'oohwwk',
        '..wwk'
    ];
    const antlers = [
        '...a.........a',
        '..ha.a.....a.ah',
        '.aah.a..a..a.ha',
        '.ahhaa..a.aaha',
        '..ahha..aaaah',
        'a..ahha.ahaha..a',
        '.aaaaha.ahhaaaa',
        '...aaha.ahaa',
        '.....aa.aa'
    ];
    const reaching = [
        '.....kk',
        '.....kyk',
        'kkk..kbyk',
        '.kykkhyykk',
        '.kboyyyyoook',
        'kyyyoyykkkyokk',
        'yyyoohhwykwwwkk',
        'yyohwwkkhwwwwkk',
        'oohwwk..kkkkk',
        'bhwwk',
        '.kkk'
    ];
    const drinking = [
        '........kk',
        '.kkkkk.kyk',
        '.kyyyykbyk',
        '..koyohyyk',
        '.kkhoyyyyok',
        'yyyooyyykyk',
        'oooohhwykkok',
        'hhwwkkhwyhwk',
        'hwkk..kwwywk',
        'kk....kwwwwkk',
        '.......kkwkkk',
        '.........kkk'
    ];
    const mallard = [
        '........kkk',
        '.......kllgk',
        '.......klwkk',
        '.......kgkgkyy',
        '.kk...kkwwkko',
        '.khkkkhhoook',
        '..kgbyyybbbk',
        '...khhhwwwk',
        '....kkkkkk',
        '.....y..o.'
    ];
    const duckling = [
        '...kkk',
        '..khyyk',
        '..kywkk',
        'kkkoyyko',
        'khyywhk',
        '.khywk',
        '..kkk',
        '..o.y'
    ];
    const iris = [
        ['.kk.........kk','kwhkk.....kkhwk','kihhbk.k.kbhhik','.kliibkkkbiilk.','..kgbigkgibgk..',
            '...kkgbkbgkk...','..kiibgkgbiik..','..khigkkkgihk..','...kkk...kkk...','...k.......k...'],
        ['...kk.....kk...','...khk.k.khk...','...kiikkkiik...','....kibkbik....','....kgikigk....',
            '....kkbkbkk....','....khgkghk....','.....kk.kk.....','.....k...k.....'],
        ['.....k...k.....','.....kh.kh.....','.....kikik.....','.....kbkbk.....',
            '......kgk......','.....kikik.....','.....kk.kk.....']
    ];
    const size = 32;
    function art() {
        const width = 3*size, height = 100;
        const pixels = new Uint8Array(width*height*4);
        const colors = {k:'261931',b:'7e413a',o:'bb5f32',y:'ec9c42',h:'ffd476',w:'fff3c9',
            l:'5be0bf',g:'237988',i:'bb80fc',a:'92502c'};
        function ink(changes) {
            const palette = {};
            for (const [k,v] of Object.entries({...colors,...changes})) {
                const rgb = parseInt(v,16);
                palette[k] = [rgb>>16,(rgb>>8)&255,rgb&255,255];
            }
            return palette;
        }
        const amber = ink(), pearl = ink({k:'3d2c53',b:'8a81b0',o:'bdb0de',y:'f2e7fb',h:'fff1c8',
            w:'fffcff',a:'975024'});
        function paint(x,y,rows,palette) {
            rows.forEach((row,j)=>{
                for (let i=0;i<row.length;i++) if (row[i]!=='.') pixels.set(palette[row[i]],4*((y+j)*width+x+i));
            });
        }
        // Keep the hooves planted through the three neck poses.
        for (const pose of [0,1]) {
            const x = pose*size;
            paint(x,17,body,pearl);
            paint(x+13,8+pose,raised,pearl);
            paint(x+11+pose,1+pose,antlers,pearl);
        }
        for (let i=0;i<3;i++) paint(i*size,49,body,amber);
        paint(13,40,raised,amber);
        paint(size+14,44,reaching,amber);
        paint(2*size+16,52,drinking,amber);
        paint(0,64,mallard,amber);
        paint(16,64,duckling,amber);
        const violet = ink({h:'86ffff',b:'7243bc',g:'4b287f'});
        iris.forEach((pose,i)=>paint(i*16,80,pose,violet));
        for (let y=0;y<4;y++) for (let x=0;x<18;x++) {
            const radius = ((x-8.5)/9)**2 + ((y-1.5)/2.3)**2;
            if (radius<1) pixels.set(radius<.55 ? [8,6,14,79] : [4,3,7,40],4*((96+y)*width+x));
        }
        return {width,height,pixels};
    }

    // At first light the iris feeds at Seven Falls. Its later visits to
    // the Sky Trail follow the open verges from Crown Post to The Rookery.
    const irisGlades = [
        [152,545,6*60+30], [154,184,8*60+30], [78,513,9*60+10],
        [30,32,12*60], [77,186,15*60+30], [20,191,17*60+30]
    ];
    // Left-facing deer, in grass one tile east of the waterline.
    const drinkingBanks = [
        {edge:131,row:19,dusk:false}, // Heron dock
        {edge:142,row:395,dusk:true}  // Trout Run
    ];
    const crossings = new Map([
        [205,{from:69,row:523,water:77,period:45}],   // Sundew Mere
        [206,{from:115,row:551,water:124,period:58}] // Seven Falls
    ]);
    const fade = a => Math.max(0,Math.min(1,a));
    function windowAt(minute,centre,radius) {
        return fade((radius-Math.abs(centre-minute))/2);
    }

    class BurrwoodEncounters {
        static art = art;

        constructor(gpu,sheet) {
            this.gpu = gpu;
            this.sheet = sheet;
        }

        draw(frame) {
            const {mapId,scene,lightOptions,view,weather} = frame;
            if (mapId!=='burrwood' || scene?.weatherExposure!=='outdoor' ||
                view.ambienceEnabled===false || lightOptions?.ambience===false || view.daylight<.42) return;
            const activity = frame.wildlifeActivity ??
                (view.rain>.05 || view.storm>.05 || weather?.snow>.02 || view.snowDepth>.1 ? 0 : 1);
            if (activity<=.35) return;
            const time = view.reducedMotion ? 0 : view.parallaxTime/1000;
            const previous = this.time;
            this.time = time;
            const continuous = time>previous && time-previous<.5 && this.scene===scene.id;
            this.scene = scene.id;
            const minute = root.WorldTime.minuteOfDay(frame.clock);
            const cycle = scene.authoringAtmosphere?.dayNight || root.SceneEnvironment.defaults.dayNight;
            const dawn = 60*(cycle.dawn+cycle.dawnDuration*.75);
            const dusk = 60*(cycle.dusk+cycle.duskDuration*.25);
            const {gpu} = this;
            const ox = Math.round(-view.cameraX), oy = Math.round(-view.cameraY);
            const visibility = fade((activity-.35)/.65);
            const visible = (x,y) => x+ox>=-32 && x+ox<gpu.width+32 && y+oy>=0 && y+oy<gpu.height+32;
            const paint = (u,v,w,h,x,y,alpha,dw=w) => {
                if (alpha<=0) return;
                if (!this.sheet) {
                    const {width,height,pixels} = art();
                    this.sheet = this.texture = root.GpuActorBatch.texture(gpu.device,'Burrwood forest sightings',width,height,pixels);
                }
                gpu.draw('actors',this.sheet,u,v,w,h,Math.round(x)+ox,Math.round(y)+oy,dw,h,
                    {alpha:alpha*visibility});
            };
            const shadow = (x,y,alpha,width=18) => {
                paint(0,96,18,4,x-width/2,y-3,alpha,width);
            };
            // Exclude the atlas padding and the ground shadow. A clipped
            // sprite or a visitor that has faded away cannot fill the frame.
            const subject = (id,left,top,width,height,alpha) => {
                if (!view.photoSubjects || alpha*visibility<.15 || left+ox<0 || top+oy<0 ||
                    left+ox+width>gpu.width || top+oy+height>gpu.height) return;
                view.momentSubject = {id,x:left+width/2,y:top+height/2,width,height};
            };

            // A short window on the shared game clock. Visitors can see the
            // same stag in the opening north of the square and take a photo.
            const stag = Math.max(windowAt(minute,dawn,10),windowAt(minute,dusk,10));
            if (stag && visible(89*16,103*16)) {
                const x = 89*16+8, y = 103*16+8;
                const alpha = stag*fade((root.BurrwoodFauna.distance(view,x,y)-14)/26);
                shadow(x,y,alpha);
                const pose = time%4<1.6 ? 0 : 1;
                paint(pose*size,0,size,size,x-11,y-size,alpha);
                subject('stag',x-11,y-31+pose,27+pose,31-pose,alpha);
            }
            for (const bank of drinkingBanks) {
                const drinking = windowAt(minute,bank.dusk ? dusk : dawn,38);
                const x = bank.edge*16-1, y = bank.row*16+15;
                if (!drinking || !visible(x,y)) continue;
                const distance = root.BurrwoodFauna.distance(view,x,y);
                const alpha = drinking*fade((distance-12)/23);
                const beat = (time+2)%8;
                const pose = distance<37 || beat>5.6 ? 0 : beat<.3 || beat>5.3 ? 1 : 2;
                shadow(x,y,alpha);
                paint(pose*size,size,size,size,x+11,y-size,alpha,-size);
                if (pose===2 && scene.id===12) subject('doe',x-18,y-15,29,15,alpha);
                if (pose===2 && continuous && (previous+2)%8<.3) {
                    (frame.faunaSplashes ??= []).push([x-23,y,.38,1.3]);
                }
            }
            // An iris butterfly visits one glade at a time.
            for (const [x,y,centre] of irisGlades) {
                const flash = windowAt(minute,centre,10);
                if (!flash || !visible(x*16,y*16)) continue;
                const px = x*16+8+23*Math.sin(time*.85);
                const py = y*16-7+9*Math.sin(time*1.7)+3*Math.cos(time*4);
                const pose = Math.round(1+Math.sin(time*13));
                const alpha = flash*fade((root.BurrwoodFauna.distance(view,px,py)-6)/14);
                paint(pose*16,80,15,10,px-7,py-5,alpha);
                if (scene.id===8) {
                    const inset = [0,3,5][pose];
                    subject('iris',Math.round(px)-7+inset,Math.round(py)-5,15-2*inset,[10,9,7][pose],alpha);
                }
            }

            // Youngsters follow the same bends a few steps later.
            if (view.reducedMotion && !(view.momentsActive && scene.id===206)) return;
            const crossing = crossings.get(scene.id);
            if (!crossing) return;
            const {from,row,water,period} = crossing;
            const phase = view.reducedMotion ? 6.5 : time%period;
            const end = water-from+1;
            let count=0, left=Infinity, right=-Infinity, top=Infinity, bottom=-Infinity, opacity=1;
            for (let i=0;i<4;i++) {
                const t = phase-i*.83;
                if (t<=0 || t>=end) continue;
                const x = from*16+8+t*16;
                const y = row*16+10+3*Math.sin(t*.92)+2*Math.sin(i*4);
                if (!visible(x,y)) continue;
                const alpha = fade(Math.min(t,end-t)*1.8)*fade((root.BurrwoodFauna.distance(view,x,y)-6)/13);
                const afloat = x>=water*16+4;
                if (afloat && continuous && alpha>.5 && x-(time-previous)*16<water*16+4) {
                    (frame.faunaSplashes ??= []).push([x,y,i ? .36 : .7,1.6]);
                }
                const bob = afloat ? 0 : Math.round(Math.sin(14*t));
                if (!afloat) shadow(x,y,alpha,i ? 6 : 10);
                const w = i ? 8 : 14, h = (i ? 8 : 10)-(afloat ? 2 : 0);
                const dx = Math.round(x)-w/2, dy = Math.round(y)-h+bob;
                paint(i ? 16 : 0,64,w,h,dx,dy,alpha);
                if (scene.id===206 && view.photoSubjects && alpha>0) {
                    count++;
                    left = Math.min(left,dx);
                    right = Math.max(right,dx+w);
                    top = Math.min(top,dy);
                    bottom = Math.max(bottom,dy+h);
                    opacity = Math.min(opacity,alpha);
                }
            }
            if (count===4) subject('ducks',left,top,right-left,bottom-top,opacity);
        }

        destroy() {
            this.texture?.destroy();
            this.texture = this.sheet = null;
        }
    }

    root.BurrwoodEncounters = BurrwoodEncounters;
})(self);
