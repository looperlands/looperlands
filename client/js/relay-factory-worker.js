// The native ground pass runs before actors. The guide reads the same frame's state
// in the display-resolution foreground pass, above the opaque roof trusses.
(function () {
    if (!self.RelayPlates) importScripts('relay-plates-worker.js');
    const plates = self.RelayPlates;
    if (!self.RelayRail) importScripts('relay-rail-worker.js');
    if (!self.RelayDispatch) importScripts('relay-dispatch-worker.js');
    if (!self.RelayMachinery) importScripts('relay-machinery-worker.js');
    const machinery = self.RelayMachinery;
    if (!self.RelayGuide) importScripts('relay-guide-worker.js');
    if (!self.createRelayLoadMotion) importScripts('relay-load-worker.js');
    const ink = '#0a061c', steel = '#544576', rim = '#b1a3e6', ice = '#faffff';
    const cyan = '#4cffff', pink = '#ff5ee9', gold = '#ffbf40', mint = '#5bffab', red = '#ff527f';
    const parts = ['chip', 'coil', 'crystal'];
    const px = n => n * 16 + 8;
    let state, opened, welcome, lastLog, ending, launchTime, lastLetter, conductor;

    const spanDeck = {left: 49, right: 59, socket: [60,83]};
    const cellDeck = {left: 70, right: 79, socket: [78,83]};
    const same = (a,b) => a[0] === b[0] && a[1] === b[1];

    function loadMotion(deck) {
        return self.createRelayLoadMotion({allow(from,to,floor) {
            if (same(from,deck.socket)) return false;
            const onDeck=to[0]>=deck.left && to[0]<=deck.right && to[1]>=80 && to[1]<=86;
            return same(to,deck.socket) || (onDeck && !floor?.banks.has(to[1]*floor.columns+to[0]));
        }});
    }

    const moveBox = loadMotion(spanDeck), moveCell = loadMotion(cellDeck);

    const frameTime = view => performance.timeOrigin + (view.parallaxTime ?? performance.now());

    function ground(ctx, s, view) {
        const now = frameTime(view);
        const t = view.reducedMotion ? 0 : now;
        if (!state) welcome = {at: now, x: view.player.x, y: view.player.y};
        const crate = moveBox(s.box, s.round, view, now);
        const battery = moveCell(s.cell, s.round, view, now);
        const extended = s.bridge && same(crate, spanDeck.socket);
        if (extended && opened === undefined) opened = state ? now : 0;
        if (!extended) opened = undefined;
        if (s.awake && !state?.awake) ending = now;
        // Time the takeoff from the first observed launch, independent of server clock skew.
        if (s.dispatch?.launchedAt == null) launchTime=undefined;
        else if (state?.dispatch?.launchedAt === null) launchTime=now;
        if (s.rail !== state?.rail) {
            const lines=self.RelayRail.response(state?.rail,s.rail);
            if (lines) conductor={lines,at:now};
            else if (!s.rail) conductor=undefined;
        }
        state = s;
        ctx.scale(view.scale, view.scale);
        // Match the tile cache when the camera is exactly between pixels.
        const cameraX = -Math.round(-view.cameraX), cameraY = -Math.round(-view.cameraY);
        ctx.translate(-cameraX, -cameraY);
        const x = view.player.x / 16, y = view.player.y / 16;
        const bob = Math.round(2 * Math.sin(t / 250));
        const active = s.awake ? mint : cyan;
        function box(u, v, w, h, color) {
            ctx.fillStyle = color;
            ctx.fillRect(Math.round(u), Math.round(v), w, h);
        }
        function glow(u, v, r, color) {
            const a = ctx.createRadialGradient(u, v, 0, u, v, r);
            a.addColorStop(0, color + '91');
            a.addColorStop(1, color + '00');
            box(u-r, v-r, 2*r, 2*r, a);
        }
        function line(u, v, a, b, w, color) {
            ctx.strokeStyle = color;
            ctx.lineWidth = w;
            ctx.beginPath();
            ctx.moveTo(u, v);
            ctx.lineTo(a, b);
            ctx.stroke();
        }
        function label(u, v, text, color) {
            ctx.font = 'bold 8px monospace';
            ctx.textAlign = 'center';
            const w = Math.ceil(ctx.measureText(text).width / 2) + 3;
            box(u-w, v-6, w*2, 11, ink);
            box(u-w, v+5, w*2, 1, color);
            ctx.fillStyle = ice;
            ctx.fillText(text, u, v+2);
        }
        function pad(i, j, color, text, held = plates.underfoot(view,i,j)) {
            const u = px(i), v = px(j);
            glow(u,v,19,color);
            box(u-10,v-7,22,18,'#090523ab');
            for (const [k,c] of [[10,ink],[9,rim],[8,steel],[7,ink]]) {
                box(u-k,v-k+3,2*k+1,2*k-5,c);
                box(u-k+3,v-k,2*k-5,2*k+1,c);
            }
            for (const d of [-1,1]) {
                box(u-4,v+d*8,9,1,color);
                box(u+d*8,v-3,1,7,color);
            }
            if (text) label(u,v,text,color);
            if (held) plates.light(ctx,view,i,j,color);
        }
        function linkedBelts() {
            const {park, lift, crate, cell, previous, delivered} = s.belts;
            const progress = beltProgress(s.belts,view);
            function load(row,slot,name,color,locked,x,from) {
                const tint = locked ? mint : color;
                pad(slot,row,tint,null,false);
                label(px(slot),px(row)-23,locked ? (row===113 ? 'SENT' : 'LOCK') : name,tint);
                cargoBlock([previous ? from+(x-from)*progress : x,row],row===113);
            }
            load(109,park,'PARK',gold,crate===park,crate,previous?.crate);
            load(113,lift,'LIFT',cyan,delivered,cell,previous?.cell);
            const [[left,row],[right]] = s.controls.rocker;
            const u=px((left+right)/2), v=px(row);
            box(px(left),v-4,px(right)-px(left),10,ink);
            box(px(left),v-2,px(right)-px(left),5,steel);
            box(px(left),v-2,px(right)-px(left),1,rim);
            let tilt=0;
            for (const [i,d] of [[left,-1],[right,1]]) {
                const held = !delivered && plates.occupied(view,s.contacts,i,row);
                if (held) tilt+=d;
                pad(i,row,delivered ? steel : cyan,null,held);
                for (let k=-4;k<=4;k++) box(px(i)+d*(2-Math.abs(k))-1,v+k,3,1,delivered ? rim : ice);
            }
            box(u-7,v-4,15,10,ink);
            box(u-5,v-3,11,7,rim);
            line(u,v,u+tilt*7,v-10,5,ink);
            line(u,v,u+tilt*7,v-10,2,ice);
            box(u+tilt*7-5,v-14,11,8,ink);
            box(u+tilt*7-4,v-13,9,6,delivered ? mint : gold);
            box(u+tilt*7-3,v-12,7,1,ice);
        }
        function cargoBlock([i,j], cell) {
            // Snap after camera subtraction, exactly as for the player sprite.
            const u = Math.round(px(i) - view.cameraX) + cameraX;
            const v = Math.round(px(j) - view.cameraY) + cameraY;
            const color = cell ? cyan : gold;
            glow(u,v,24,color);
            box(u-10,v-6,24,17,'#080219ba');
            box(u-10,v-13,21,22,ink);
            box(u-8,v-12,17,19,cell ? '#206d9a' : '#a64720');
            box(u-8,v-12,17,3,color);
            box(u-7,v-11,13,1,ice);
            box(u-8,v-8,17,2,ink);
            if (cell) {
                for (let k=0;k<3;k++) {
                    box(u-5,v-5+k*4,11,3,cyan);
                    box(u-4,v-5+k*4,8,1,ice);
                }
                box(u-4,v-14,9,2,steel);
                box(u-3,v-15,7,2,ice);
            } else {
                for (const d of [-1,1]) line(u-6,v-6*d,u+6,v+6*d,3,color);
                box(u-2,v-2,5,5,ink);
                box(u-1,v-1,3,3,ice);
            }
            for (const d of [-1,1]) {
                box(u+d*8-1,v-7,3,14,ink);
                box(u+d*8,v-6,1,12,rim);
                box(u+d*8-1,v+4,3,3,color);
            }
        }
        function pushArea({left: min, right: max}, color) {
            for (let i=min;i<=max;i++) for (const j of [80,86]) box(i*16+3,j*16+(j===80?0:15),10,1,color);
            for (let j=80;j<=86;j++) for (const i of [min,max]) box(i*16+(i===min?0:15),j*16+3,1,10,color);
            pad(min-1,86,red,'R');
        }
        function span() {
            if (!extended) {
                pushArea(spanDeck,gold);
                pad(...spanDeck.socket,gold,'IN');
                cargoBlock(crate,false);
                return;
            }
            for (let i=60;i<=65;i++) {
                const u = i*16, v = 83*16;
                box(u,v,16,16,ink);
                box(u+1,v+1,14,14,steel);
                for (let k=0;k<3;k++) box(u+2+k*5,v+3,2,10,rim);
                for (const j of [0,14]) {
                    box(u,v+j,16,2,gold);
                    box(u+1,v+j,5,1,ice);
                }
                if (t && opened && now-opened < 1200 && (now-opened)/120 >= i-60) {
                    const surge = Math.max(0,1-(now-opened-(i-60)*120)/480);
                    glow(u+8,v+8,1+22*surge,mint);
                    box(u,v,16,16,'rgba(140,255,255,'+surge+')');
                }
            }
        }
        function circuit() {
            const docked = same(s.cell, cellDeck.socket) && same(battery, cellDeck.socket);
            if (!s.power) pushArea(cellDeck,cyan);
            const v = px(83);
            for (let i=78;i<90;i++) {
                box(px(i),v-2,16,6,ink);
                box(px(i),v,16,2,docked ? mint : steel);
                if (docked) box(px(i)+Math.floor(t/48)%14,v,3,2,ice);
            }
            pad(...cellDeck.socket,docked ? mint : cyan,docked ? 'OK' : 'IN');
            if (!docked) cargoBlock(battery,true);
            for (const [i,n] of [[82,1],[86,2],[90,4]]) {
                const on = (s.volts & n) !== 0;
                pad(i,83,on ? mint : docked ? gold : rim,n+'V');
                box(px(i)-6,v+12,13,4,ink);
                if (on) box(px(i)-5,v+13,11,2,mint);
            }
            label(px(86),px(81),s.power ? 'ONLINE' : s.volts+' / '+s.target+' V',s.power ? mint : cyan);
        }
        function optics() {
            const color = s.light ? mint : pink;
            const v = px(s.round%2 ? 113 : 107);
            box(px(28)-6,v-12,13,25,ink);
            for (let j=-10;j<=8;j+=6) line(px(28)-4,v+j,px(28)+5,v+j+4,3,gold);
            for (let k=1;k<s.beam.length;k++) {
                const [u,v] = s.beam[k-1].map(px), [a,b] = s.beam[k].map(px);
                for (const [w,c] of [[9,color+'36'],[4,color],[1,ice]]) line(u,v,a,b,w,c);
                const f = (t%750)/750;
                glow(u+(a-u)*f,v+(b-v)*f,8,color);
            }
            for (const [k,[i,j]] of s.controls.mirrors.entries()) {
                const u=px(i), v=px(j), d=s.mirrors[k] ? 1 : -1;
                pad(i,j,color);
                line(u-6,v+6*d,u+6,v-6*d,5,steel);
                line(u-6,v+6*d,u+6,v-6*d,3,ice);
            }
            for (const i of [16,35]) {
                const u=px(i), v=px(110);
                pad(i,110,color);
                label(u,v-19,i===35 ? 'TX' : 'RX',color);
                glow(u,v,22,color);
                box(u-4,v-4,9,9,i===16 && !s.light ? ink : ice);
                for (const d of [-1,1]) box(u-5,v+d*10,11,3,color);
            }
        }
        function echoLab() {
            const ready = s.light && s.installed.length===2;
            const color = ready ? active : rim;
            const echo = s.echo;
            const track = echo?.track || [];
            const index = echo?.since == null ? -1 : Math.min(track.length-1,Math.floor((now-echo.since)/180));
            const point = track[index];
            if (!s.awake) {
                pad(32,85,ready ? red : rim,'REC');
                for (let k=0;k<track.length;k++) {
                    const [i,j] = track[k];
                    box(px(i)-2,px(j)-2,4,4,k<=index ? ice : cyan);
                }
                if (point) {
                    const [u,v] = point.map(px);
                    glow(u,v,21,cyan);
                    for (let j=-8;j<=8;j+=2) box(u-8+Math.abs(j),v+j,17-2*Math.abs(j),1,ice);
                }
            } else pad(19,85,gold,'NEW');
            for (const j of [82,88]) {
                const held = plates.occupied(view,s.contacts,20,j) || (point && point[0]===20 && point[1]===j);
                const signal = s.awake ? mint : held ? (ready ? mint : gold) : color;
                pad(20,j,signal,j===82 ? 'A' : 'B',Boolean(held));
            }
            const u=216,v=1340;
            glow(u,v,s.awake ? 47+bob : 19,color);
            for (let i=0;i<6;i++) {
                const a=t/700+i*Math.PI/3;
                box(u+12*Math.cos(a)-1,v+9*Math.sin(a)-1,3,3,color);
            }
            if (s.awake) {
                for (let j=-10;j<=10;j++) box(u-10+Math.abs(j),v+j+bob,21-2*Math.abs(j),1,j<0?ice:mint);
                for (let i=0;i<24;i++) box(u-38+(i*29)%76,v+15-(t/28+i*37)%77,2,3,i%2?mint:ice);
            }
        }
        function lift(i,j,sliding) {
            const u=px(i), v=px(j)-57;
            const gap = Math.min(1,Math.max(0,(6-Math.hypot(i-x,j-y))/3));
            const inset = Math.round(gap*12);
            box(u-13,v,26,36,ink);
            glow(u,v+20,10+gap*15,cyan);
            if (sliding) {
                for (const d of [-1,1]) {
                    const left = d<0 ? u-13 : u+inset;
                    box(left,v,13-inset,36,steel);
                    box(left,v,1,36,rim);
                    box(u+(inset+1)*d,v+3,1,29,cyan);
                    for (let k=0;k<3;k++) box(left,v+9+k*9,13-inset,1,ink);
                }
            } else {
                const h = Math.round((1-gap)*34);
                for (let k=0;k<h;k+=4) {
                    box(u-13,v+k,26,3,steel);
                    box(u-12,v+k,24,1,rim);
                }
                box(u-13,v+h,26,2,gold);
            }
        }
        if (s.dispatch && x>=140) {
            if (y<60) lift(159,45,false);
            if (y>95) lift(159,109,true);
        }
        drawMachinery(ctx,t,s.awake);
        if (y<76) {
            lift(49,9,false);
            lift(56,51,true);
            for (const [i,j,powered] of s.lifts || []) {
                if (powered) {
                    glow(px(i),px(j),21,mint);
                    box(px(i)-6,px(j)+9,13,2,mint);
                }
                if (plates.occupied(view,s.contacts,i,j)) plates.light(ctx,view,i,j,powered ? mint : cyan);
            }
        }
        if (y>=69 && y<=98) {
            if (x<52) echoLab();
            if (x>30 && x<84) span();
            if (x>51) circuit();
        }
        if (y>=94 && y<132) {
            if (x<54) optics();
            if (x>26) {
                ctx.save();
                ctx.translate(cargoX,cargoY);
                cargoPainter(ctx,s,view).floor();
                ctx.restore();
                if (s.belts) linkedBelts();
            }
        }
        if (s.dispatch) {
            const elapsed=launchTime===undefined ? Infinity : now-launchTime;
            self.RelayDispatch.ground({box,glow,pad,label},s.dispatch,y,t,elapsed,view.reducedMotion);
        }
        if (s.rail) self.RelayRail.ground({box,glow,pad,label},s.rail,x,y,t);
        self.RelayGuide.ground(ctx,s,view);
    }

    // The switches and the belt bed sit on the deck. Give each machine its own
    // baseline in the actor pass, with the travelling hoist above the whole aisle.
    const cargoX = px(47), cargoY = px(101);
    const lanes = [{x:112, y:128}, {x:240, y:192}];
    const racks = [528,624,720];

    function cargoEntries(s, view) {
        const left = cargoX + Math.round(-view.cameraX), top = cargoY + Math.round(-view.cameraY);
        if (top > view.viewportHeight + 24 || top < -226 || left > view.viewportWidth + 32 || left < -800) return [];
        const entries = [];
        function at(depth, paint) {
            entries.push({y: cargoY + depth, draw(ctx) {
                ctx.scale(view.scale,view.scale);
                ctx.translate(left,top);
                paint(cargoPainter(ctx,s,view));
            }});
        }
        if (left < view.viewportWidth + 32 && left > -208) {
            lanes.forEach((lane,i) => at(lane.y+12, art => art.sorter(lane,i)));
        }
        if (left+310 < view.viewportWidth) {
            at(96, art => art.racks());
            at(112, art => art.hoist());
        }
        const cargo = s.cargo;
        if (cargo) {
            const load = conveyorPosition(cargo, frameTime(view) - cargo.since);
            if (load) at(load.y+12, art => art.load(load.x,load.y,cargo.item));
        }
        return entries;
    }

    function conveyorPosition(cargo, age) {
        const {phase, lane} = cargo;
        if (phase === 'hoist') return age >= 2750 ? {x:336,y:75} : null;
        if (phase === 'arm') return null;
        if (phase === 'belt') {
            const d = Math.max(0, Math.min(240,age*.06));
            return {x:336-Math.max(0,d-80), y:75+Math.min(80,d)};
        }
        const branch = Math.max(0, Math.min(176,age*.088));
        const d = phase==='return' ? 176-branch : phase==='sort' ? branch : 0;
        return {x:176-Math.max(0,d-32), y:155+(lane?1:-1)*Math.min(32,d)};
    }

    function beltProgress(belts,view) {
        if (!belts.previous || view.reducedMotion) return 1;
        return Math.max(0,Math.min(1,(frameTime(view)-belts.previous.since)/220));
    }

    function cargoPainter(ctx, s, view) {
        ctx.lineCap = 'butt';
        const t = frameTime(view);
        const reduced = view.reducedMotion;
        const craneY = (s.controls.craneRow - 101) * 16;
        const sorterY = (s.controls.sorterRow - 101) * 16;
        const ink = '#080519', dark = '#251c3c', steel = '#544571', rim = '#af94d5', ice = '#fff5ff';
        const rust = '#9b412b', gold = '#ffae36', mint = '#69ffb9', red = '#ff447e', shade = '#0c041d99';
        const colors = ['#38eeff', '#ff9b37', '#ee6cff'], c = s.cargo, phase = c && c.phase;
        const age = c ? Math.max(0, t - c.since) : 0, clock = reduced ? 0 : t;
        const mix = (a,b,f) => Math.round(a + (b-a)*f);
        function ease(start, duration) {
            const f = Math.max(0, Math.min(1, (age-start)/duration));
            return f*f*(3-2*f);
        }
        function box(x,y,w,h,color) {
            ctx.fillStyle = color;
            ctx.fillRect(x,y,w,h);
        }
        function line(x,y,u,v,w,color) {
            ctx.strokeStyle = color;
            ctx.lineWidth = w;
            ctx.beginPath();
            ctx.moveTo(x,y);
            ctx.lineTo(u,v);
            ctx.stroke();
        }
        function plate(x,y,w,h,body,edge) {
            box(x+2,y,w-4,h,ink); box(x,y+2,w,h-4,ink);
            box(x+2,y+2,w-4,h-4,body); box(x+3,y+1,w-6,1,edge);
            box(x+1,y+3,1,h-6,edge); box(x+3,y+h-3,w-6,1,dark);
            box(x+4,y+2,3,1,ice); box(x+w-6,y+h-5,2,2,ink);
        }
        function light(x,y,w,color,r) {
            const glow = ctx.createRadialGradient(x,y,0,x,y,r);
            glow.addColorStop(0,color+'80'); glow.addColorStop(1,color+'00');
            box(x-r,y-r,r*2,r*2,glow);
            box(x-(w>>1),y-1,w,3,color); box(x-(w>>1)+1,y,w-2,1,ice);
        }
        function hazard(x,y,w) {
            box(x,y,w,6,ink);
            for (let i=0;i<w-7;i+=8) for (let j=0;j<4;j++) box(x+i+4-j,y+1+j,4,1,j===0?ice:gold);
        }
        function hub(x,y,r,color) {
            for (const [k,tint] of [[r,ink],[r-2,rim],[r-3,steel],[r-5,ink]]) {
                box(x-k+2,y-k,2*k-3,2*k+1,tint); box(x-k,y-k+2,2*k+1,2*k-3,tint);
            }
            box(x-2,y-2,5,5,color); box(x-1,y-2,3,1,ice); box(x-1,y-1,3,3,dark);
        }
        function symbol(x,y,item) {
            const color = colors[item];
            if (item === 0) {
                for (let i=-4;i<=4;i+=4) { box(x+i-1,y-7,2,15,color); box(x-7,y+i-1,15,2,color); }
                box(x-5,y-5,11,11,ink); box(x-4,y-4,9,9,color); box(x-2,y-2,5,5,steel);
            } else if (item === 1) {
                box(x-8,y-1,17,3,rim);
                for (let i=-5;i<=5;i+=5) { box(x+i-1,y-5,3,11,color); box(x+i-1,y+3,3,2,rust); box(x+i-1,y-4,2,2,ice); }
            } else {
                for (let i=-7;i<=7;i++) {
                    const w = 7-Math.abs(i);
                    box(x-w,y+i,w+1,1,color); box(x+1,y+i,w,1,'#a035ea');
                }
                box(x-3,y-1,3,2,ice);
            }
            box(x-1,y-5,3,1,ice);
        }
        function load(x,y,item) {
            plate(x-13,y-12,27,25,steel,rim); box(x-9,y-9,19,19,ink);
            for (const dx of [-12,10]) light(x+dx+1,y,3,colors[item],9);
            symbol(x,y,item);
        }
        function button(x,y,item,ready,done) {
            const color = done?mint:colors[item];
            box(x-14,y-6,32,23,shade); plate(x-15,y-13,31,27,steel,rim);
            plate(x-11,y-11,23,22,ink,color); symbol(x,y,item);
            light(x,y+11,15,ready||done?color:steel,ready?26:9);
            const i=(cargoX+x-8)/16, j=(cargoY+y-8)/16;
            if (plates.underfoot(view,i,j)) {
                for (const side of [-1,1]) box(x+side*14-1,y-6,3,13,ready || done ? mint : gold);
                box(x-8,y+10,17,3,ready || done ? mint : gold);
            }
        }
        function belt(x,y,u,v,color,reverse=false,offset=(reverse?-1:1)*Math.floor(clock/62)) {
            const dx = Math.sign(u-x), dy = Math.sign(v-y), n = Math.abs(u-x)+Math.abs(v-y);
            line(x+3,y+6,u+3,v+6,25,shade);
            for (const [w,tint] of [[24,ink],[20,steel],[18,rim],[16,ink],[12,dark]]) line(x,y,u,v,w,tint);
            for (let i=0;i<n;i+=8) {
                const a = (i+offset%n+n)%n, p=x+dx*a, q=y+dy*a;
                line(p-6*dy,q-6*dx,p+6*dy,q+6*dx,5,steel);
                line(p-5*dy,q-5*dx,p+5*dy,q+5*dx,1,rim);
            }
            for (let i=15;i<n;i+=32) {
                const p=x+dx*i, q=y+dy*i;
                for (const sign of [-1,1]) {
                    const j=reverse?-4:4;
                    line(p+dy*5*sign,q+dx*5*sign,p+dx*j,q+dy*j,4,ink);
                    line(p+dy*5*sign,q+dx*5*sign,p+dx*j,q+dy*j,2,color);
                    box(p+dy*10*sign-1,q+dx*10*sign-1,3,3,color);
                }
            }
        }
        function arm(y,color,active,done) {
            const f=active?ease(100,950):0, reach=done?19:mix(32,0,f);
            const tip=y-18-(active?Math.round(10*Math.sin(f*Math.PI)):Math.round(2*Math.sin(clock/390+y)));
            // Two equal links fold around the payload, keeping the wrist above its centre.
            const h=Math.sqrt(26*26/(reach*reach+(tip-y)**2)-0.25);
            const a=Math.round(reach/2+(tip-y)*h), b=Math.round((tip+y)/2-reach*h);
            box(-15,y-4,35,22,shade); plate(-17,y-11,35,25,steel,rim); hazard(-12,y+6,26);
            for (const [x,v,u,w] of [[0,y,a,b],[a,b,reach,tip]]) {
                line(x+4,v+9,u+4,w+9,15,shade);
                line(x,v,u,w,15,ink); line(x,v,u,w,11,rust); line(x-1,v-1,u-1,w-1,7,gold);
                const p=mix(x,u,.55), q=mix(v,w,.55);
                line(p,q,u,w,8,ink); line(p,q,u,w,5,rim); line(p-1,q-1,u-1,w-1,2,ice);
            }
            hub(0,y,10,color); hub(a,b,10,gold); hub(reach,tip,7,color);
            if (active) load(reach,tip+13,c.item);
            for (const dx of [-15,10]) plate(reach+dx,tip+2,6,13,rust,gold);
            plate(reach-14,tip-3,29,8,steel,rim); light(reach,tip+1,9,color,11);
        }
        const moving=phase==='hoist', holding=moving&&age>=1000&&age<2750;
        const pickup=moving?528+c.item*96:624;
        const carriageX=moving?mix(mix(624,pickup,ease(0,550)),336,ease(1420,830)):phase==='belt'?mix(336,624,ease(0,900)):624;
        const hookY=moving?24+Math.round(16*(ease(550,450)-ease(1000,420)+ease(2250,500)-ease(2750,250))):24;
        function floor() {
            box(carriageX-21,71,43,15,shade);
            belt(336,80,336,160,ice); belt(336,160,176,160,ice);
            hub(336,160,12,gold); hub(336,80,12,gold);
            lanes.forEach(({x,y},i) => {
                if (s.belts) {
                    const {cell,crate,park,lift,previous} = s.belts;
                    const delta = previous ? previous.cell-cell : 0;
                    const offset = Math.round(delta*16*beltProgress(s.belts,view));
                    const locked = i ? cell===lift : crate===park;
                    belt(176,y,32,y,locked?mint:i?colors[0]:gold,delta ? delta<0 : park>lift,offset);
                    return;
                }
                const item=s.order[i], done=s.installed.includes(item);
                const reverse=c?.lane===i && phase==='return';
                const color=reverse?red:done?mint:colors[item];
                belt(176,160,176,y,color,reverse);
                belt(176,y,32,y,color,reverse);
                hub(176,y,12,color);
                laneLabel(x-26,sorterY,i,color);
                button(x,sorterY,item,phase==='wait'&&!done,done);
            });
            plate(163,147,27,27,dark,phase==='wait'?mint:rim);
            racks.forEach((x,i) => {
                const done=s.installed.includes(i);
                const ready=s.bridge&&s.power&&!c&&!done&&!s.belts;
                box(x-4,80,8,craneY-80,ink); box(x-2,80,4,craneY-80,steel);
                box(x-21,75,47,26,shade);
                button(x,craneY,i,ready,done);
            });
        }
        function laneLabel(x,y,i,color) {
            plate(x-11,y-11,23,22,dark,color);
            const rows=i?[30,17,17,30,17,17,30]:[14,17,17,31,17,17,17];
            rows.forEach((bits,j)=>{ for (let k=0;k<5;k++) if (bits & (16>>k)) box(x-5+k*2,y-7+j*2,2,2,color); });
        }
        function sorter({y},i) {
            const item=s.order[i], done=s.installed.includes(item), selected=c?.lane===i;
            const color=selected && phase==='return'?red:done?mint:colors[item];
            if (!s.belts) laneLabel(32,y,i,color);
            arm(y,color,selected && phase==='arm',done);
            if (done) load(0,y-5,item);
        }
        function drawRacks() {
            racks.forEach((x,i) => {
                plate(x-22,67,45,29,dark,rim);
                for (let j=-18;j<=18;j+=6) box(x+j-1,71,3,16,steel);
                hazard(x-17,87,35);
                if (!s.installed.includes(i) && (!c || c.item!==i || (moving&&age<1000))) load(x,75,i);
            });
        }
        function hoist() {
            // Suspended rail, counterweights and motor carriage.
            ctx.translate(0,20);
            box(327,18,439,15,shade); box(320,-12,448,24,ink);
            for (let x=320;x<768;x+=32) {
                line(x,9,x+19,-9,7,rust); line(x,7,x+19,-11,3,gold);
                box(x+25,-9,3,18,steel); light(x+13,14,10,colors[0],13);
            }
            for (const y of [-17,6]) {
                plate(318,y,452,9,rust,gold);
                for(let x=336;x<765;x+=32) { box(x,y+2,9,5,ink); box(x+2,y+3,3,2,rim); }
            }
            for (const x of [318,770]) {
                plate(x-13,-21,26,47,steel,rim);
                for(let j=0;j<6;j++) box(x-8,-15+j*5,16,3,ink);
                light(x,19,13,red,13);
            }
            for (const dx of [-10,7]) { box(carriageX+dx,10,4,hookY-9,ink); box(carriageX+dx+1,10,1,hookY-9,rim); }
            plate(carriageX-43,-21,87,41,steel,rim);
            for (const dx of [-31,31]) hub(carriageX+dx,0,11,gold);
            plate(carriageX-24,-24,49,46,rust,gold); plate(carriageX-20,-20,41,27,dark,rim);
            for(let j=-15;j<=15;j+=5) { box(carriageX+j-1,-16,3,18,steel); box(carriageX+j-1,-15,2,7,rim); }
            hazard(carriageX-20,9,41); light(carriageX,19,21,moving?mint:colors[0],20);
            if (holding) load(carriageX,hookY+15,c.item);
            plate(carriageX-19,hookY-5,39,12,steel,rim); hazard(carriageX-13,hookY-4,27);
            for (const dx of [-17,13]) box(carriageX+dx,hookY+4,5,8,gold);
            light(carriageX,hookY+5,16,holding?mint:red,17);
        }
        return {floor,sorter,hoist,racks:drawRacks,load};
    }

    function drawMachinery(ctx, t, awake) {
        // All anchors are world pixels. A shared clock keeps the two ends of each machine in step.
        if (!t) return;
        const transform = ctx.getTransform?.();
        function visible(x, y, w, h) {
            if (!transform || !ctx.canvas) return true;
            const {a, d, e, f} = transform;
            return x*a+e < ctx.canvas.width && (x+w)*a+e > 0 && y*d+f < ctx.canvas.height && (y+h)*d+f > 0;
        }
        const cyan = '#4cfff8', white = '#fffbf0', gold = '#ffb338', pink = '#ff60db';
        const signal = awake ? '#76ff96' : cyan;
        function pixel(x,y,w,h,color) {
            ctx.fillStyle = color;
            ctx.fillRect(Math.round(x),Math.round(y),w,h);
        }
        function glow(x,y,r,color) {
            if (!ctx.createRadialGradient) return;
            const g = ctx.createRadialGradient(x,y,0,x,y,r);
            g.addColorStop(0,color+'9c');
            g.addColorStop(1,color+'00');
            pixel(x-r,y-r,2*r,2*r,g);
        }
        function sweep(x,y,count,spacing,width,color) {
            const step = Math.floor(t/150)%count;
            for (let i=0;i<3;i++) {
                const a = x+spacing*((step+count-i)%count);
                pixel(a,y,width,2,i===0 ? white : i===1 ? color : color+'99');
                if (!i) glow(a+width/2,y,9,color);
            }
        }
        ctx.save();
        machinery.fans(ctx,t,visible);
        if (visible(250,80,440,400)) {
            // Charge climbs through the induction columns, then down around the core.
            for (let j=0;j<7;j++) {
                const x = (17+4*j)*16, y = 120-((t/60+j*9)%25);
                pixel(x-6,y,13,1,white);
                pixel(x-4,y+1,8,2,signal);
            }
            const x=29*16, y=11*16+140;
            const phase = t%3000/3000;
            glow(x,y,23+5*Math.sin(phase*Math.PI*2),signal);
            for (let j=0;j<12;j++) {
                const f = (phase+j*.173)%1;
                const u = x+(j%2 ? 1 : -1)*(33+j%5+Math.sin(j+f*10)*2), v = y+51-f*103;
                pixel(u,v,2,2,cyan);
                pixel(u+1,v,1,1,white);
                if (j%3===0) pixel(u+1,v+2,1,2,cyan+'88');
            }
            for (let j=0;j<2;j++) {
                const f = (phase+j/2)%1, v = y-52+f*103;
                for (let k=-41;k<=41;k++) {
                    if (Math.abs(k)<29 && Math.abs(v-y)<28) continue;
                    pixel(x+k,v+Math.sqrt(1-(k/41)**2)*6,1,1,signal+'aa');
                }
            }
            sweep(426,441,7,12,5,signal);
        }
        if (visible(858,46,242,93)) {
            // Bright rivulets and irregular, ballistic splashes from the three casting dies.
            for (const x of [889,976,1063]) {
                glow(x,107,19+3*Math.sin(t/190+x),gold);
                pixel(x-2,72+(t/18+x)%31,3,7,white);
                for (let k=0;k<8;k++) {
                    const f=(t/(830+k*33)+.17*k+x*.02)%1;
                    if (f>.8) continue;
                    const u=x+(k%2?1:-1)*f*(11+2*k), v=109-4*f*(.8-f)*(21+k*3);
                    pixel(u,v,2,2,f<.34?white:gold);
                    pixel(u,v+2,1,2,'#ff6947');
                }
            }
        }
        if (visible(696,632,400,80)) {
            sweep(44*16,40*16+11,23,16,12,awake ? signal : pink);
            for(const x of [46,49,53,58,62,65]){
                if ((Math.floor(t/450)+x)%3===0) pixel(x*16+4,42*16+10,9,1,white);
            }
        }
        if (visible(690,880,315,159)) {
            // Stagger the two hydraulic relief valves. Jets escape outward past the high press feet.
            for(const side of [-1,1]) {
                const x=53*16+side*111, y=54*16+108;
                const pulse=(t+(side<0 ? 0 : 490))%machinery.pressPeriod;
                if (pulse>1550) continue;
                for(let k=0;k<8;k++){
                    const f=(pulse-k*75)/1000;
                    if(f<0||f>1) continue;
                    const u=x+side*(4+Math.sqrt(f)*26)+Math.sin(f*8+k)*3, v=y-f*f*46;
                    const r=2+Math.floor(f*6);
                    ctx.globalAlpha=(1-f)*.42;
                    pixel(u-r,v-2,r*2,5,'#c7c2ef');
                    pixel(u-r+2,v-r,r*2-3,r*2,'#9bb2e4');
                }
                ctx.globalAlpha=1;
            }
            sweep(49*16-7,60*16+7,5,48,15,awake ? signal : gold);
        }
        ctx.restore();
    }

    const logs = [
        ['01   /   Reactor', 'The core plays back the last six seconds of every shift.', 'At midnight, it played a seventh.'],
        ['02   /   Sky rail', 'Three crates came up from a floor below the last stop.', 'The shipping labels were in my handwriting.'],
        ['03   /   Intake', 'I pulled the breaker. The belt kept running.', 'Every empty socket was tapping out my old badge number.'],
        ['04   /   Bypass', 'We split the restart across two plates. I kept one key.', 'My echo walked away with the other.'],
        ['05   /   Service tunnel', 'If the doors open, leave the recorder on.', 'I need you to remember the way back.']
    ];

    function guide(ctx, journal, view) {
        if (!state || !view.player) return;
        const now = frameTime(view);
        const t = view.reducedMotion ? 0 : now;
        const x = Math.round(view.player.x/16), y = Math.round(view.player.y/16);
        const W = ctx.canvas.width/view.scale, H = ctx.canvas.height/view.scale;
        const {archives, found} = journal;
        ctx.scale(view.scale,view.scale);
        ctx.save();
        ctx.translate(Math.round(-view.cameraX),Math.round(-view.cameraY));
        const bob = Math.round(2*Math.sin(t/265));
        for (const [k,[i,j]] of archives.entries()) {
            if (Math.abs(i-x)>21 || Math.abs(j-y)>13) continue;
            const u=px(i), v=px(j);
            const read=found.includes(k);
            const color=read ? mint : gold;
            ctx.fillStyle=ink;
            ctx.fillRect(u-9,v-4,19,10);
            ctx.fillStyle=color;
            ctx.fillRect(u-7,v-2,15,2);
            const a = v-13+bob;
            ctx.fillStyle=ink;
            ctx.fillRect(u-9,a-6,19,13);
            ctx.fillStyle=color;
            ctx.fillRect(u-7,a-5,15,11);
            ctx.fillStyle=ink;
            ctx.fillRect(u-5,a-3,11,5);
            ctx.fillRect(u-3,a+3,7,2);
            ctx.fillStyle=ice;
            for (const d of [-1,1]) ctx.fillRect(u+d*3-1,a-2,3,3);
            if (read && Math.abs(i-x)+Math.abs(j-y)<=1) lastLog={k,at:now};
        }
        ctx.restore();
        // Draw display text separately from the native-resolution world art.
        function panel(u,v,w,h,c) {
            ctx.fillStyle='#08051bf2';
            ctx.fillRect(u,v+2,w,h-4);
            ctx.fillRect(u+2,v,w-4,h);
            ctx.fillStyle='#523667';
            ctx.fillRect(u+3,v,w-6,1);
            ctx.fillStyle=c;
            ctx.fillRect(u,v+3,2,h-6);
            ctx.fillRect(u+w-5,v+h-5,2,2);
        }
        function text(u,v,str,color,size,width,bold=true) {
            ctx.fillStyle=color;
            ctx.font=(bold?'bold ':'')+size+'px sans-serif';
            ctx.fillText(str,u,v,width);
        }
        const echoPad=x===20 && (y===82 || y===88) && !state.awake;
        const rail=y>=120 && state.rail;
        const dispatch=x>=104 && state.dispatch;
        let info='LOG '+found.length+'/'+archives.length;
        if (rail) info=rail.issued ? 'TICKET   '+self.RelayRail.pattern(rail) : 'LAST STOP';
        else if (dispatch) info='FLIGHT '+dispatch.round;
        else if (echoPad) info=(y===82?'A':'B')+(state.light?' HELD':' OFFLINE');
        self.RelayGuide.panel(ctx,state,view,{text:info,color:gold,keep:echoPad});
        if (Math.hypot(view.player.x-welcome.x,view.player.y-welcome.y)>24) welcome.at=0;
        let story;
        if (rail) {
            if (conductor && now-conductor.at<4800) story=conductor.lines;
        } else if (dispatch) {
            const letter=self.RelayDispatch.letters(dispatch,x,y);
            if (letter) lastLetter={letter,at:now};
            if (lastLetter && now-lastLetter.at<6500 && y>=104) story=lastLetter.letter;
            if (!story && launchTime!==undefined && now-launchTime<6500) {
                story=['NIGHT DISPATCH   /   SENT','The courier slips through the ring.',
                    dispatch.reply ? 'Ride the lift east of the ring to collect your reply.' :
                        'Step on NEW for another flight or head west to the line.'];
            }
        } else if (lastLog && now-lastLog.at<6500) {
            story=logs[lastLog.k];
        } else if (state.awake && (now-ending<9500 || (found.length===archives.length && x<22 && Math.abs(y-85)<=2))) {
            story=found.length===archives.length ?
                ['07   /   The missing second','A voice on the tape whispers your badge number.', '“You found the way back. This time, we both clock out.”'] :
                ['07   /   Line restored','The core starts beating. A second pulse answers from below.', 'There is a gap in the recording.'];
        } else if (now-welcome.at<9500) {
            story=['RELAY–07 WORKS     /     NIGHT SHIFT  '+state.round,
                'At midnight the crew cut the power. The line kept moving.',
                'Restore the line for the labs, or head east for mail duty.'];
        }
        if (story) {
            const width=Math.min(W-32,302), left=Math.round((W-width)/2), top=y>=104 && x>=44 ? 6 : Math.floor(H-63);
            panel(left,top,width,47,gold);
            text(left+10,top+12,story[0],gold,8.5,width-22);
            text(left+10,top+26,story[1],ice,9,width-22,false);
            text(left+10,top+38,story[2],'#dacfff',9,width-22,false);
        }
    }

    function entries(s,view) {
        const cargo = cargoEntries(s,view);
        return view.reducedMotion ? cargo : cargo.concat(machinery.overhead(view,frameTime(view)));
    }

    self.RendererExtensions.register('relay-factory',{layer:'ground',subpixel:true,draw:ground,entries});
    self.RendererExtensions.register('relay-guide',{layer:'foreground',draw:guide});
})();
