// World-space coordinates use native 16 px tiles. Only the console and floor markings
// live below the player. Cargo and patrol units join the normal actor depth sort.
(function () {
    if (!self.RelayPlates) importScripts('relay-plates-worker.js');
    const plates = self.RelayPlates;
    if (!self.RelayGuide) importScripts('relay-guide-worker.js');
    if (!self.createRelayLoadMotion) importScripts('relay-load-worker.js');
    const px = n => n*16+8;
    const dark = '#09061e', steel = '#544871', white = '#edffff', cyan = '#5cf4ff';
    const mint = '#5bffab', amber = '#ffbf54', alert = '#ff5980';
    const matches = (a,b) => a[0]===b[0] && a[1]===b[1];
    const stamp = view => performance.timeOrigin+view.parallaxTime;
    const slides = new Map();

    function cargoPosition(room,index,view,now) {
        const key=room.id+'-'+index;
        if (!slides.has(key)) slides.set(key,self.createRelayLoadMotion({ice:true}));
        return slides.get(key)(room.crates[index],room.resets,view,now);
    }

    function block(ctx,x,y,w,h,color) {
        ctx.fillStyle = color;
        ctx.fillRect(x,y,w,h);
    }

    function cargo(ctx,lit) {
        const trim = lit ? mint : amber;
        block(ctx,-7,4,16,6,'#09051c91');
        block(ctx,-8,-10,16,17,dark);
        block(ctx,-7,-11,14,19,dark);
        block(ctx,-7,-9,14,15,lit ? '#145453' : '#804237');
        block(ctx,-7,-10,14,5,lit ? '#328079' : '#cb7847');
        block(ctx,-5,-9,10,3,'#472d41');
        block(ctx,-6,-5,12,10,dark);
        block(ctx,-5,-4,10,8,'#503a51');
        for (const x of [-7,5]) {
            block(ctx,x,-10,2,6,trim);
            block(ctx,x,0,2,4,trim);
            block(ctx,x,-10,2,1,white);
        }
        for (let i=0;i<4;i++) {
            block(ctx,-4+i,-4+i,2,1,trim);
            block(ctx,2-i,-4+i,2,1,trim);
            block(ctx,-4+i,3-i,2,1,trim);
            block(ctx,2-i,3-i,2,1,trim);
        }
        block(ctx,-3,-9,6,1,lit ? mint : white);
        block(ctx,-4,5,8,1,trim);
    }

    function entries(s,view) {
        const now = stamp(view);
        const actors = [];
        function actor([x,y],paint) {
            const u=px(x)-view.cameraX, v=px(y)-view.cameraY;
            if (u < -26 || v < -24 || u>view.viewportWidth+26 || v>view.viewportHeight+32) return;
            actors.push({y:y*16+16,draw(ctx) {
                ctx.scale(view.scale,view.scale);
                ctx.translate(Math.round(u),Math.round(v));
                paint(ctx);
            }});
        }

        for (const room of s.locks) room.crates.forEach((crate,i) => {
            const p = cargoPosition(room,i,view,now);
            actor(p,ctx => cargo(ctx,room.goals.some(goal => matches(p,goal))));
        });
        return actors;
    }

    function consolePad(ctx,[i,j],label,color,lamps) {
        const u=px(i), v=px(j);
        block(ctx,u-21,v-18,42,13,dark);
        block(ctx,u-19,v-17,38,1,color);
        ctx.fillStyle=white;
        ctx.font='bold 8px monospace';
        ctx.textAlign='center';
        ctx.fillText(label,u,v-8,37);
        block(ctx,u-9,v-7,18,16,dark);
        block(ctx,u-7,v-5,14,12,steel);
        block(ctx,u-6,v-4,12,9,color);
        block(ctx,u-4,v-3,8,7,dark);
        block(ctx,u-2,v-2,4,5,color);
        lamps.forEach((on,k) => block(ctx,u-4*lamps.length+k*8+1,v+10,6,3,on?mint:steel));
    }

    function drawLocks(ctx,s,view) {
        const open = s.secure && s.locks.every(b => b.solved);
        consolePad(ctx,s.archive,open ? 'PLAY' : 'SEALED',open?mint:amber,s.locks.map(b => b.solved));
        for (const b of s.locks) {
            const [x,y]=b.entry.map(px);
            const pressed=b.specials.some(tile => tile[2]==='=' && b.crates.some(p => matches(p,tile)));
            if (plates.underfoot(view,...b.reset)) plates.light(ctx,view,...b.reset,alert);
            for (const [i,j] of b.goals) {
                if (plates.underfoot(view,i,j)) plates.light(ctx,view,i,j,amber);
            }
            for (const [i,j,kind] of b.specials) {
                if (kind!=='+' && kind!=='=') continue;
                const color=pressed ? mint : '#ef91ff';
                if (kind==='=' && (pressed || plates.occupied(view,s.contacts,i,j))) {
                    plates.light(ctx,view,i,j,pressed ? mint : amber);
                }
                if (kind==='+') {
                    for (let a=-5;a<=5;a+=2) block(ctx,px(i)+(pressed ? 5 : 0),px(j)+a,2,2,color);
                }
                for (const d of [-1,1]) block(ctx,px(i)+d*6-1,px(j)-1,3,3,color);
            }
            const lights=b.goals.map(goal => b.crates.some(crate => matches(crate,goal)));
            lights.forEach((lit,i) => {
                const u=x-lights.length*4+i*8;
                block(ctx,u,y+8,8,5,dark);
                block(ctx,u+1,y+9,6,2,lit ? mint : '#a1815b');
            });
            if (b.solved) for (const d of [-1,1]) block(ctx,x+d*6-1,y-6,3,12,mint);
        }
    }

    let state, arrival;
    function ground(ctx,s,view) {
        const now = stamp(view), t = view.reducedMotion ? 0 : view.parallaxTime;
        if (!state && Math.abs(view.player.x/16-42)<3 && Math.abs(view.player.y/16-47)<2) arrival=now;
        state=s;
        ctx.scale(view.scale,view.scale);
        ctx.translate(-view.cameraX,-view.cameraY);
        drawLabs(ctx,s,t,now);
        const units=s.units.map(u=>u.stopped);
        consolePad(ctx,s.consoleTile,s.secure?'SEALED':'ISOLATE',units.every(Boolean)?mint:alert,units);
        if (s.secure) consolePad(ctx,s.restartTile,'RESTART',amber,[]);
        drawLocks(ctx,s,view);
        self.RelayGuide.ground(ctx,s,view);
        for (const [i,room] of s.rooms.entries()) {
            for (const [k,pad] of room.pads.entries()) {
                if (!plates.underfoot(view,...pad)) continue;
                const accepted=s.units[i].stopped || (i===0 && (s.pressure & (1<<k))) ||
                    (i===2 && s.order.slice(0,s.code).includes(k));
                plates.light(ctx,view,...pad,accepted ? mint : alert);
            }
        }
        for (const pad of [s.consoleTile,s.archive,s.secure && s.restartTile]) {
            if (pad && plates.underfoot(view,...pad)) plates.light(ctx,view,...pad,cyan);
        }
    }

    function status(ctx,data,view) {
        if (!state) return;
        const x=view.player.x/16, y=view.player.y/16;
        const w=ctx.canvas.width/view.scale, h=ctx.canvas.height/view.scale;
        ctx.scale(view.scale,view.scale);
        if (state.dungeon) {
            const {room,cleared}=state.dungeon;
            const score=room ? room.total-room.targets.length : cleared.filter(Boolean).length;
            const total=room ? room.total : cleared.length;
            const label=room ? 'BOTS' : 'HALLS';
            self.RelayGuide.panel(ctx,state,view,{
                text:score===total ? 'CLEAR' : label+' '+score+'/'+total,
                color:score===total ? mint : amber,keep:true
            });
            return;
        }
        const offline=state.units.filter(u=>u.stopped).length;
        const cleared=state.locks.filter(r=>r.solved).length;
        const room=state.locks.find(b=>Math.abs(x-b.entry[0])<8 && y<=b.entry[1]+2 && y>b.entry[1]-12);
        const needsCrate=room && (room.specials.some(([i,j,kind])=>kind==='=' && plates.underfoot(view,i,j)) ||
            room.goals.some(point=>plates.underfoot(view,...point)));
        const online=room ? room.solved : state.secure;
        const locked=room && Number(room.id)>state.unlocked;
        const requirement=state.unlocked ? state.locks[state.unlocked-1].id+' FIRST' : 'ISOLATE';
        const suffix=needsCrate ? '  /  CRATE ONLY' : locked ? '  /  '+requirement : online ? '   /   ONLINE' : '';
        const tag=room ? 'BAY '+room.id+suffix : 'LABS   /   '+offline+' of 3 offline';
        const color=needsCrate ? amber : locked ? alert : online ? mint : cyan;
        self.RelayGuide.panel(ctx,state,view,{
            text:room && !suffix ? '' : tag,
            color, keep:needsCrate || locked
        });
        if (Math.abs(x-42)+Math.abs(y-47)>1) arrival=0;
        const archive=state.archiveRead && cleared===state.locks.length && Math.abs(x-state.archive[0])+Math.abs(y-state.archive[1])<1.6;
        if (!archive && !(stamp(view)-arrival<7200)) return;
        const u=Math.round(w/2), v=h-49;
        block(ctx,u-133,v,266,38,'#0b061ef7');
        block(ctx,u-133,v,2,38,amber);
        ctx.fillStyle=amber;
        ctx.fillText(archive ? '07   /   THE LAST TRANSMISSION' : 'RESEARCH   /   CONTAINMENT BREACH',u-123,v+11);
        ctx.fillStyle=white;
        ctx.font='9px sans-serif';
        ctx.fillText(archive ? '“We didn’t lose control. We gave them the keys.”' :
            'Three Wardens cut the power. Patrols keep respawning.',u-123,v+23,247);
        ctx.fillText(archive ? 'The voice on the recording is yours.' :
            'Fight for XP. Stop each Warden by combat or console.',u-123,v+33,247);
    }

    function drawLabs(ctx, s, t, now) {
        const black = '#09061b', joint = '#27213e', iron = '#544d71', silver = '#a59ac7';
        const white = '#fffaff', ready = '#6effbd', hues = ['#52efff','#ffb43c','#ed83ff'];
        const transform = ctx.getTransform?.();
        function rect(x,y,w,h,color) {
            ctx.fillStyle = color;
            ctx.fillRect(Math.round(x),Math.round(y),w,h);
        }
        function glow(x,y,r,color) {
            if (!ctx.createRadialGradient) return;
            const g = ctx.createRadialGradient(x,y,0,x,y,r);
            g.addColorStop(0,color+'65');
            g.addColorStop(1,color+'00');
            rect(x-r,y-r,2*r,2*r,g);
        }
        function cut(x,y,w,h,color) {
            rect(x+2,y,w-4,h,color);
            rect(x+1,y+1,w-2,h-2,color);
            rect(x,y+2,w,h-4,color);
        }
        function housing(x,y,r,h) {
            cut(x-r+1,y-h+3,r*2+1,h*2+2,'#09051b77');
            cut(x-r,y-h,r*2+1,h*2+3,black);
            cut(x-r+1,y-h+1,r*2-1,h*2,iron);
            cut(x-r+1,y-h+1,r*2-1,h*2-3,silver);
            cut(x-r+1,y-h+2,r*2-1,h*2-3,joint);
            cut(x-r+3,y-h+3,r*2-5,h*2-5,black);
        }
        // The pad and the receiver use identical engraved stencil lettering.
        const type = [
            ['.#####.','##...##','##...##','#######','##...##','##...##','##...##'],
            ['######.','##...##','##...##','######.','##...##','##...##','######.'],
            ['.#####.','##...##','##.....','##.....','##.....','##...##','.#####.']
        ];
        function letter(x,y,key,color) {
            type[key].forEach((row,j) => {
                for (let i=0;i<row.length;i++) if (row[i]==='#') rect(x+i-3,y+j-3,1,1,color);
            });
        }
        function pad(x,y,color) {
            glow(x,y,21,color);
            housing(x,y,11,10);
            cut(x-8,y-8,17,17,color);
            cut(x-7,y-7,15,15,black);
            cut(x-6,y-6,13,13,color+'38');
            rect(x-4,y-8,9,1,white);
            for (const side of [-1,1]) {
                rect(x+side*10,y-3,1,7,color);
                rect(x+side*9,y-7,1,1,silver);
                rect(x+side*9,y+6,1,1,silver);
            }
        }
        // Small enamel badges under the existing room stencils. The numbers
        // are patrol tiers, not the live level rolls above individual enemies.
        function tier(x,y,level,color) {
            const u=px(x), v=px(y);
            cut(u-16,v-5,33,12,black);
            rect(u-14,v-5,29,1,iron);
            rect(u-14,v-2,2,6,color);
            rect(u+13,v-2,2,6,color);
            ctx.fillStyle=color;
            ctx.font='8px GraphicPixel, monospace';
            ctx.textAlign='center';
            ctx.fillText('LV '+String(level).padStart(2,'0'),u,v+3,23);
        }
        if (s.levels?.length) {
            tier(34,31,s.levels[0],hues[0]);
            tier(42,29,s.levels[1],hues[1]);
            tier(50,31,s.levels[2],hues[2]);
            for (const [i,room] of s.rooms.entries()) {
                tier(room.center[0],room.center[1]+7,s.levels[i],hues[i]);
            }
        }
        function wall(i,x,y,color) {
            if (!t) return;
            if (i===0) {
                for (const [offset,travel] of [[-83,29],[-37,22],[0,43],[37,22],[83,29]]) {
                    for (let j=0;j<3;j++) {
                        const f = (t/2300+j/3+(offset+83)*.17)%1;
                        const u = x+offset+(j%2 ? -7 : 6)+2*Math.sin(f*7+j);
                        const v = y+72-f*travel;
                        rect(u,v,2,2,color+'99');
                        rect(u,v-1,1,1,white);
                    }
                }
            } else {
                // Pick up the rotating flange and the two satellite lenses.
                const cy = y+(i===1 ? 50 : 49);
                const radius = i===1 ? 35 : 28;
                for (let j=0;j<4;j++) {
                    const a = t/(i===1 ? 560 : -1280)+j*Math.PI/2;
                    const u = x+radius*Math.cos(a), v = cy+radius*Math.sin(a);
                    glow(u,v,8,color);
                    rect(u-1,v-1,3,2,white);
                }
                glow(x,cy,16+Math.round(4*Math.sin(t/370)),color);
                if (i===2) for (const side of [-1,1]) {
                    rect(x+side*69-2+Math.sin(t/530)*4,y+49,4,2,white);
                }
            }
        }
        function patrol(route,color) {
            // Inlaid fasteners delineate the flight path without covering the deck.
            route.forEach(([x,y],j) => {
                const [u,v] = route[(j+1)%route.length];
                const n = Math.round(Math.hypot(u-x,v-y)*2);
                for (let k=0;k<n;k++) {
                    const a = px(x+(u-x)*k/n), b = px(y+(v-y)*k/n);
                    rect(a-2,b-2,4,4,'#0c061e7a');
                    rect(a-1,b-1,2,2,color+'87');
                }
            });
        }
        function coolant(x,y,room,color,done) {
            const remaining = Math.max(0,Math.ceil((s.expires-now)/1000));
            for (const [key,[a,b]] of room.pads.entries()) {
                const u = px(a), v = px(b), charged = done || Boolean(s.pressure & (1<<key));
                const light = charged ? ready : color;
                const start = Math.min(x,u);
                rect(start,v-3,Math.abs(x-u),7,black);
                rect(start,v-2,Math.abs(x-u),4,iron);
                rect(start,v-1,Math.abs(x-u),2,charged ? ready : '#235877');
                for (let k=1;k<=5;k++) {
                    const p = start+k*18;
                    rect(p,v-3,4,7,joint);
                    rect(p,v-2,3,2,silver);
                }
                pad(u,v,light);
                // Opposed valve grips, horizontal once the port is pressurized.
                cut(u-4,v-4,9,9,light);
                cut(u-3,v-3,7,7,black);
                if (charged) rect(u-5,v-1,11,3,white);
                else rect(u-1,v-5,3,11,white);
                rect(u-1,v-1,3,3,iron);
            }
            housing(x,y,29,8);
            for (let j=0;j<10;j++) {
                const u = x-19+j*4;
                rect(u,y-3,3,7,joint);
                if (done || j<remaining) {
                    rect(u,y-3,3,7,done ? ready : remaining<=3 ? '#ff655b' : color);
                    rect(u,y-3,3,1,white);
                }
            }
            for (const side of [-1,1]) {
                const lit = done || (s.pressure & (side===-1 ? 1 : 2));
                rect(x+side*24-1,y-3,3,7,lit ? ready : color);
            }
        }
        function clamp(x,y,room,color,done) {
            const [u,v] = room.pads[0].map(px);
            const left = px(room.route[0][0]), span = px(room.route[1][0])-left;
            const age = now-s.pulse;
            const fired = s.pulse && age>=0 && age<420;
            const light = done ? ready : fired ? '#ff5361' : s.clampReady ? ready : color;
            rect(u-3,y,7,v-y,black);
            rect(u-2,y,4,v-y,iron);
            rect(u-1,y,2,v-y,light);
            rect(left-5,y-7,span+11,16,black);
            rect(left-4,y-6,span+9,13,joint);
            for (let j=0;j<=span;j+=8) {
                rect(left+j-2,y-6,5,13,iron);
                rect(left+j-2,y-5,2,11,joint);
            }
            const stroke = done ? 7 : t && fired ? Math.round(8*Math.sin(age*Math.PI/420)) : 0;
            for (const side of [-1,1]) {
                const railY = y+side*6;
                rect(left-4,railY-1,span+9,2,silver);
                rect(x-24,railY-1,49,2,light);
                cut(x-23,y+side*19-5,47,11,black);
                rect(x-20,y+side*19-3,41,7,iron);
                for (let k=-2;k<=2;k++) {
                    rect(x+k*8-2,y+side*(14-stroke)-4,5,9,joint);
                    rect(x+k*8-1,y+side*(14-stroke)-4,2,8,silver);
                }
                const jaw = y+side*(11-stroke);
                rect(x-24,jaw-2,49,5,black);
                rect(x-22,jaw-1,45,2,light);
                glow(x,jaw,15,light);
            }
            pad(u,v,light);
            for (const side of [-1,1]) {
                rect(u-5,v+side*4-1,11,3,white);
                rect(u-3,v+side*2,7,1,light);
            }
        }
        function optics(x,y,room,color) {
            const panelY = y+32;
            housing(x,panelY,28,10);
            s.order.forEach((key,j) => {
                const [u,v] = room.pads[key].map(px);
                const light = j<s.code ? ready : color;
                pad(u,v,light);
                letter(u,v,key,white);
                const slot = x+(j-1)*15;
                cut(slot-6,panelY-6,13,13,light+'31');
                letter(slot,panelY,key,j<s.code ? ready : white);
                rect(slot-4,panelY+5,9,1,light);
            });
            for (const side of [-1,1]) rect(x+side*24-1,panelY-3,2,7,iron);
        }
        const controls = [coolant,clamp,optics];
        s.rooms.forEach((room,i) => {
            const [x,y] = room.center.map(px);
            if (transform && ctx.canvas) {
                const {a,d,e,f} = transform;
                if ((x+150)*a+e<0 || (x-150)*a+e>ctx.canvas.width ||
                    (y+90)*d+f<0 || (y-225)*d+f>ctx.canvas.height) return;
            }
            const done = s.units[i].stopped, color = done ? ready : hues[i];
            if (!done) wall(i,x,(room.center[1]-7)*16-100,color);
            if (i!==1) patrol(room.route,done ? iron : color);
            controls[i](x,y,room,color,done);
        });
    }

    self.RendererExtensions.register('relay-labs',{layer:'ground',draw:ground,entries});
    self.RendererExtensions.register('relay-labs-status',{layer:'foreground',draw:status});
})();
