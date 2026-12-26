// Moving hardware on the Relay-07 tiles. Coordinates are native world pixels.
(function () {
    const ink = '#0c0720', steel = '#544571', rim = '#af94d5', ice = '#fffaff';
    const cyan = '#59faff', pink = '#ff5ee9', gold = '#ffb338', rust = '#af4528';
    const pressPeriod = 4220;

    // Only the rotors with unobstructed blades on the ground layer. The intake
    // pipes are separate overhead tiles and will still cross in front of them.
    const fanBanks = [
        {
            centres: [[256,800], [352,800], [448,800]], interval: 24,
            edge: [170,154,204], blade: [71,57,104], gap: [9,12,30], lit: true
        },
        {
            centres: [
                [192,304], [784,384], [992,384],
                [448,1520], [544,1520], [1296,1520], [1376,1520],
                [736,1632], [816,1632], [880,1632], [960,1632], [1040,1632], [1536,1872]
            ],
            interval: 43, edge: [143,112,171], blade: [65,49,89], gap: [13,7,30]
        }
    ];
    const radius = 27, size = 2*radius+1, frames = 16;

    // Rasterize one blade pitch once per palette. Only the annulus is opaque,
    // leaving the original illuminated hub, rim and mounting bolts intact.
    function rotorStrip({lit,edge,blade,gap}) {
        const strip = new OffscreenCanvas(size * frames, size);
        const ctx = strip.getContext('2d');
        const image = ctx.createImageData(strip.width, size);
        for (let y=-radius; y<=radius; y++) for (let x=-radius; x<=radius; x++) {
            const r = Math.hypot(x,y);
            if (r<9.5 || r>26.5) continue;
            // Ten swept blades. Keep the phase positive through a full pitch.
            const angle = Math.atan2(y,x)*10/(2*Math.PI) + 6 + 4/r;
            const light = lit ? (radius-r)/18 : 0;
            for (let frame=0; frame<frames; frame++) {
                const f = (angle-frame/frames)%1;
                const rgb = f < 1.65/r ? edge : f < .72 ? blade : gap;
                const i = ((y+radius)*strip.width + frame*size + x+radius)*4;
                image.data[i] = rgb[0] + light*19;
                image.data[i+1] = rgb[1] + light*79;
                image.data[i+2] = rgb[2] + light*72;
                image.data[i+3] = 255;
            }
        }
        ctx.putImageData(image,0,0);
        return strip;
    }

    function fans(ctx, t, visible) {
        for (const bank of fanBanks) {
            for (let i=0; i<bank.centres.length; i++) {
                const [x,y] = bank.centres[i];
                if (!visible(x-radius,y-radius,size,size)) continue;
                bank.strip ??= rotorStrip(bank);
                const step = (Math.floor(t/bank.interval) + i*5)%frames;
                const frame = i%2 ? frames-1-step : step;
                ctx.drawImage(bank.strip,frame*size,0,size,size,x-radius,y-radius,size,size);
            }
        }
    }

    function ease(t, start, duration) {
        const f = Math.max(0, Math.min(1, (t-start)/duration));
        return f*f*(3-2*f);
    }

    function painter(ctx) {
        function box(x,y,w,h,color) {
            ctx.fillStyle = color;
            ctx.fillRect(Math.round(x),Math.round(y),w,h);
        }
        function glow(x,y,r,color) {
            const g = ctx.createRadialGradient(x,y,0,x,y,r);
            g.addColorStop(0,color+'c0');
            g.addColorStop(1,color+'00');
            box(x-r,y-r,2*r,2*r,g);
        }
        function sparks(x,y,side,age) {
            if (age>580) return;
            glow(x,y,Math.round(17-age/45),gold);
            for (let i=0; i<10; i++) {
                const f = (age-i*17)/410;
                if (f<0 || f>1) continue;
                const u = x+side*f*(13+i*3), v = y+36*f*f-(24+(i*19)%47)*f;
                box(u,v,2,2,f<.28 ? ice : gold);
                box(u-side,v+(f<.45 ? 2 : -1),1,1,'#ff693b');
            }
        }
        return {box,glow,sparks};
    }

    function automaton({box,glow,sparks}, t, player) {
        // The visor follows a player crossing the span, blinking between welds.
        const gaze = Math.round(Math.max(-9,Math.min(9,(player.x+8-896)/16)));
        const blink = t%4900;
        const h = 12-Math.round(11*(ease(blink,0,100)-ease(blink,155,135)));
        for (let y=-21; y<=21; y++) {
            const inset = Math.max(0,Math.abs(y)-15);
            box(849+inset,573+y,90-2*inset,1,y%4 ? '#26143e' : '#3c1b50');
        }
        for (const side of [-1,1]) {
            const x = 896+side*23+gaze;
            glow(x,573,16+h,'#fc2aff');
            glow(x,573,7+h,'#ff62f5');
            const bevel = Math.min(4,h);
            box(x-7,572-h+bevel,15,2*(h-bevel)+3,pink);
            box(x-4,571-h,9,2*h+5,pink);
            box(x-5,573-h+bevel,11,2*(h-bevel)+1,ice);
            for (let j=0; j<bevel; j++) {
                box(x-2-j,573-h+j,5+2*j,1,ice);
                box(x-2-j,573+h-j,5+2*j,1,ice);
            }
            sparks(side<0 ? 824 : 972,side<0 ? 586 : 561,side,(t+(side<0 ? 0 : 1450))%2900);
        }
    }

    function press({box,glow,sparks}, t) {
        // Strike at the start of the steam cycle, dwell, then retract slowly.
        const phase = t%pressPeriod;
        const travel = 1-ease(phase,310,1190)+ease(phase,pressPeriod-380,380);
        const y = 946+Math.round(17*travel);
        for (const x of [807,848,889]) {
            box(x-7,945,15,y-945,ink);
            box(x-5,945,11,y-945,steel);
            box(x-3,945,5,y-945,rim);
            box(x-2,945,2,y-945,ice);
        }
        box(790,y,117,11,ink);
        box(792,y+1,113,7,'#2b183d');
        box(792,y+1,113,1,rim);
        box(796,y+8,105,2,rust);
        for (let x=795; x<=895; x+=12) {
            for (let j=0; j<4; j++) box(x+3-j,y+3+j,5,1,j===0 ? ice : gold);
        }
        for (const side of [-1,1]) {
            const x = 848+side*52;
            glow(x,y+9,11,gold);
            box(x-3,y+8,7,2,ice);
            sparks(x,y+10,side,phase);
        }
    }

    function trolley({box,glow}, t) {
        // Lower the head at the dock and scan the two crates at the other stop.
        const cycle = t%7200;
        const x = 1162+Math.round(134*(ease(cycle,850,2050)-ease(cycle,4650,2050)));
        const dock = 1-ease(cycle,220,570)+ease(cycle,6700,500);
        const scan = ease(cycle,2900,370)-ease(cycle,4200,400);
        const y = 340+Math.round(24*dock+7*scan);
        for (const side of [-1,1]) {
            const u = x+side*7;
            box(u-2,328,5,y-328,ink);
            box(u,328,1,y-328,rim);
        }
        for (const [v,w,h] of [[311,47,26],[y,33,12]]) {
            const left = x-(w-1)/2;
            box(left,v+2,w,h-4,ink);
            box(left+2,v,w-4,h,ink);
            box(left+3,v+2,w-6,h-4,steel);
            box(left+3,v+2,w-6,1,rim);
            box(left+4,v+h-4,w-8,2,rust);
            for (const edge of [left+2,left+w-5]) {
                box(edge,v+3,3,h-6,ink);
                box(edge+1,v+4,1,2,ice);
            }
        }
        box(x-18,316,37,14,ink);
        for (let i=-14; i<=14; i+=7) {
            box(x+i-2,318,5,10,rust);
            box(x+i-2,318,3,8,gold);
            box(x+i-2,318,3,2,ice);
            if (i===7*((Math.floor(cycle/120)%5)-2)) box(x+i-2,318,4,8,ice);
        }
        const light = scan>0 ? cyan : gold;
        glow(x,y+6,14,light);
        box(x-10,y+4,21,4,ink);
        box(x-8,y+5,17,2,light);
        if (cycle>=3270 && cycle<4200) {
            const row = 360+Math.floor((cycle-3270)/930*22);
            box(x-17,359,34,row-358,'#54fffa38');
            box(x-17,row,34,2,cyan);
            box(x-13,row,26,1,ice);
        }
    }

    // These machines are baked into the overhead tiles. Draw on the same
    // surface so actors can pass underneath and roof trusses stay in front.
    function overhead(view, t) {
        const entries = [];
        const dx = Math.round(-view.cameraX), dy = Math.round(-view.cameraY);
        function add(x,y,w,h,paint) {
            if (x+dx>=view.viewportWidth || y+dy>=view.viewportHeight || x+w+dx<=0 || y+h+dy<=0) return;
            entries.push({y:y+h, renderAbove:true, draw(ctx) {
                ctx.scale(view.scale,view.scale);
                ctx.translate(dx,dy);
                paint(painter(ctx),t,view.player);
            }});
        }
        add(779,520,240,90,automaton);
        add(747,924,203,68,press);
        add(1138,311,182,74,trolley);
        return entries;
    }

    self.RelayMachinery = {fans, overhead, pressPeriod};
})();
