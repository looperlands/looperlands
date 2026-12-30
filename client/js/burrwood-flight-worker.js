// Native-pixel flight paths in Burrwood. A flock keeps flying when the
// camera stops or changes direction. All coordinates below are map tiles.
(function (root) {
    'use strict';
    // Centre of each flyway, and the eastward drift in pixels per second.
    const flyways = new Map([
        [1, [36, 34, 8]], [2, [132, 26, -11]], [3, [39, 118, 10]],
        [4, [93, 117, 6]], [5, [131, 118, -8]], [6, [29, 190, 11]],
        [7, [82, 184, 12]], [8, [146, 188, -7]], [12, [134, 390, -10]],
        [207, [81, 601, -12]], [204, [36, 542, 8]], [205, [82, 522, -6]], [206, [131, 543, 8]]
    ]);
    // Plunge points on open water, clear of the boardwalks.
    const fishing = new Map([[2, [127.5, 18.5]], [5, [130.5, 123.1]], [12, [132.2,395.7]], [206, [133,540]]]);
    const clamp = x => Math.max(0, Math.min(1, x));
    const swifts = [
        ['.....d......','..ddddddd...','dbbbbbbbbbbd','bbbbdwdbbbbb','....dbd.....','.....d......'],
        ['dbb......bbd','bddb.d..bddb','..bbbbbbbb..','..ddbwdbdd..','....dbd.....','.....d......'],
        ['.....d......','..ddddddd...','.dbbbwbbbbd.','.dbbbbbbbbd.','bb..dbd...bb','.....d......'],
        ['.....d......','...ddddd....','..dbbwbbd...','..dbbbbbbd..','.bb.ddd.bb..','dbb..d...bbd']
    ];
    // Side-on blue back and russet breast, folded for the dive. The rising
    // bird carries a silver minnow crosswise beneath the long bill.
    const fisher = [
        '.........dddd.......',
        '.......dbccccbd.....',
        '......dbbccdbbd.....',
        '.....dbbbwwdwddddddd',
        '...dbcccccowwd......',
        '..dbbbbbbbooad......',
        '.dbbbbbbooaad.......',
        'dbbbddoaaadd........',
        'ddd...dddd..........'
    ];
    const wings = [
        ['dd.......','dbbd.....','.dbcbd...','.dbccbd..','..dbbbbd.','...dbbbbd'],
        ['dddbbbbdd','..dccccbd','...dbbbbd','.....ddd.'],
        ['....dddd.','...dbbbbd','..dbccbbd','.dbccbbd.','dbbbbd...','dd.......']
    ];
    const span = 22, height = 18;
    function art() {
        const palette = {d:0x201e3a,b:0x285684,c:0x16c6db,w:0xfff5d6,o:0xee7431,a:0xffbb4a,s:0xa7e5df};
        const width = 4*span;
        const pixels = new Uint8Array(width*height*3*4);
        function stamp(rows, x, y) {
            rows.forEach((row, j) => {
                for (let i=0; i<row.length; i++) {
                    const rgb = palette[row[i]];
                    if (rgb) pixels.set([rgb>>16,rgb>>8,rgb,255], ((y+j)*width+x+i)*4);
                }
            });
        }
        swifts.forEach((pose,i)=>stamp(pose, i*span, 0));
        for (let i=0; i<3; i++) {
            for (let caught=0; caught<2; caught++) {
                const x = span*i, y = (1+caught)*height;
                stamp(fisher,x,y+5);
                stamp(wings[i],x+1,y+[2,8,9][i]);
                if (caught) stamp(['.dd.','dswd','dsd.','.sd.','d.dd'],x+14,y+9);
            }
        }
        stamp(['.dd..dd...','dbbddbbd..','.dbbbccbd.','..dbbccbd.','..dbbccbad',
            '...dbbooad','...dbwwod.','....dddd..','......d...','......d...','.......d..'],3*span,height);
        return {width,height:height*3,pixels};
    }
    function atlas(device) {
        const sheet = art();
        return root.GpuActorBatch.texture(device,'Burrwood flyways',sheet.width,sheet.height,sheet.pixels);
    }

    function formation(frame, route, time) {
        const [tileX,tileY,drift] = route;
        const cycle = frame.scene.authoringAtmosphere?.dayNight;
        const hour = root.WorldTime.minuteOfDay(frame.clock)/60;
        const dawn = cycle && hour >= cycle.dawn && hour < cycle.dawn+cycle.dawnDuration;
        const dusk = cycle && hour >= cycle.dusk && hour < cycle.dusk+cycle.duskDuration;
        const migrating = dawn || dusk;
        const period = migrating ? 22 : 38;
        const pass = Math.floor((time+period/2-4)/period);
        const t = time - 4 - pass*period;
        // Dawn flights travel south from the woods, and turn north to roost.
        const sign = dawn || (!dusk && pass%2) ? 1 : -1;
        const x = tileX*16 + sign*drift*t + 16*Math.sin(.52*t) + 52*Math.sin(pass*2.4);
        const y = tileY*16 + sign*t*(migrating ? 62 : 48);
        return {x,y,sign,count:migrating ? 5 : 3 + (pass+frame.scene.id)%3};
    }

    class BurrwoodFlight {
        static art = art;

        constructor(gpu,sheet) {
            this.gpu = gpu;
            this.sheet = sheet;
        }

        // The landscape is resolved before the actor batch. Plan the strike
        // once here so the shader, spray and returning bird agree on contact.
        update(frame, landscape) {
            const {view,scene} = frame;
            const route = flyways.get(scene.id);
            const still = view.reducedMotion && view.momentsActive && (scene.id===7 || scene.id===5);
            if (!route || view.reducedMotion && !still || view.daylight < .36 || frame.wildlifeActivity <= 0 ||
                view.ambienceEnabled === false || frame.lightOptions?.ambience === false) {
                this.sceneId = null;
                return;
            }
            const now = view.parallaxTime / 1000;
            if (this.sceneId !== scene.id || now < this.start) {
                this.sceneId = scene.id;
                this.start = now;
                this.lastDive = undefined;
            }
            const time = still ? (scene.id===7 ? 4.65 : 8.65) : now - this.start;
            frame.flyover = formation(frame, route, time);
            const pool = fishing.get(scene.id);
            if (pool) {
                const t = time%31 - 8;
                if (t >= -3 && t < 3) {
                    const x = pool[0]*16, y = pool[1]*16;
                    const hit = !still && t >= 0 && this.lastDive < 0 && t < .3;
                    frame.dive = {x,y,t,hit};
                    if (landscape) landscape.dive = frame.dive;
                }
                this.lastDive = t;
            }
            // The old oak's crown conceals a second group. Stagger the
            // takeoffs and open out the fan as the birds leave the canopy.
            if (scene.id === 4) {
                const age = time%49 - 12;
                if (age >= 0 && age < 5) frame.flushAge = age;
            }
        }

        draw(frame) {
            const {view,flyover,dive,flushAge} = frame;
            if (!flyover) return;
            const {gpu} = this;
            const ox = Math.round(-view.cameraX), oy = Math.round(-view.cameraY);
            const time = view.reducedMotion ? 0 : view.parallaxTime/1000;
            const opacity = frame.wildlifeActivity * clamp((view.daylight-.36)*6);
            const visible = (x,y) => x>-16 && y>-16 && x<gpu.width+16 && y<gpu.height+16;
            const alpha = (x,y) => opacity * (view.player ?
                clamp((Math.hypot(x-view.player.x-8,y-view.player.y)-5)/24) : 1);
            const flock = view.photoSubjects && frame.scene.id===7 && opacity>.6 ? [] : null;
            const swift = (x,y,i,sign,fade) => {
                const px = Math.round(x)+ox, py = Math.round(y)+oy;
                if (!visible(px,py)) return;
                this.sheet ??= atlas(gpu.device);
                const beat = Math.floor(time*15+i*2.7)%20;
                const pose = beat<12 ? [0,1,1,0,2,3][beat%6] : 0;
                const sx = span*pose;
                gpu.draw('groundDetails',this.sheet,sx,0,12,6,px+2,py+34,12,-6*sign,
                    {alpha:.2*opacity*fade,tint:[.1,.07,.2]});
                if (flock && alpha(x,y)>.45) flock.push({x,y});
                gpu.draw('above',this.sheet,sx,0,12,6,px-6,py+3*sign,12,-6*sign,{alpha:alpha(x,y)*fade});
            };
            for (let i=0; i<flyover.count; i++) {
                const rank = Math.ceil(i/2);
                const x = flyover.x + (i%2 ? 17 : -19)*rank + 5*Math.sin(time+i);
                const y = flyover.y - flyover.sign*rank*14 + 3*Math.cos(2*time+i);
                swift(x,y,i,flyover.sign,1);
            }
            if (flock && flock.length===flyover.count) {
                const xs = flock.map(p=>p.x), ys = flock.map(p=>p.y);
                const left = Math.min(...xs), top = Math.min(...ys);
                const width = Math.max(...xs)-left, height = Math.max(...ys)-top;
                view.momentSubject = {id:'swift',x:left+width/2,y:top+height/2,width:width+12,height:height+6};
            }
            if (flushAge != null) {
                for (let i=0; i<5; i++) {
                    const t = flushAge - i*.085;
                    if (t<0) continue;
                    swift(87.5*16 + (i-2)*t*28,95*16-46-t*(58+6*i),i,-1,clamp(t*6));
                }
            }
            if (!dive) return;
            const {x,y,t,hit} = dive;
            if (hit && visible(x+ox,y+oy)) (frame.faunaSplashes ??= []).push([x,y,1.35,3.8]);
            if (t>=0 && t<.5 && visible(x+ox,y+oy)) {
                const u = t*2;
                for (let i=0; i<8; i++) {
                    const px = Math.round(x+ox+(i-3.5)*u*6);
                    const py = Math.round(y+oy-4*u*(1-u)*(4+(i*7)%11));
                    gpu.rect('above',px,py,1,2,[.81,1,.97,opacity*(1-u*u)]);
                }
            }
            if (t>=0 && t<.24) return;
            const caught = t>=.24;
            const seconds = caught ? t-.24 : -t;
            const plunge = !caught && seconds < .47;
            const dx = (caught ? 1 : -1) * (seconds*86 - 18*(1-Math.exp(-seconds*4)));
            const lift = 50*(1-Math.exp(-seconds*4)) + seconds*6;
            const px = Math.round(x+dx)+ox, py = Math.round(y-lift)+oy;
            if (!visible(px,py)) return;
            this.sheet ??= atlas(gpu.device);
            if (view.photoSubjects && caught && frame.scene.id===5 && t<2.5 && alpha(x+dx,y-lift)>.6) {
                view.momentSubject = {id:'dive',x:x+dx,y:y-lift,width:22,height:18};
            }
            const pose = plunge ? 3 : [0,1,2,1][Math.floor(time*18)%4];
            gpu.draw('above',this.sheet,pose*span,(caught?2:1)*height,span,height,
                px-(plunge?5:10),py-(plunge?10:9),span,height,
                {alpha:alpha(x+dx,y-lift)*clamp((3-Math.abs(t))*2)});
        }

        destroy() {
            this.sheet?.destroy();
        }
    }
    root.BurrwoodFlight = BurrwoodFlight;
})(self);
