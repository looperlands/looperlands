// All activity on this line is personal. Its machines sit on the same decks
// as the shared shift, but the gauges and courier follow the local packet.
(function () {
    const ink='#0a061c', steel='#544576', rim='#b1a3e6', ice='#faffff';
    const cyan='#4cffff', pink='#ff5ee9', gold='#ffbf40', mint='#5bffab', red='#ff527f';
    const px = n => n*16+8;
    const replies = [
        ['01   /   No return address', '“Your letter reached the floor below the last stop.', 'The lift has no button for us. Send a light.”'],
        ['02   /   Postmarked tomorrow', '“We saw your light through the grating. One of us', 'tapped back. Did you hear your badge number?”'],
        ['03   /   Clocking out', '“We followed the courier up the shaft. Check your', 'pocket. You have both halves of the key now.”']
    ];

    function letters(s,x,y) {
        if (y<104) return;
        const i = s.mailboxes.findIndex(([a,b]) => a===x && b===y);
        if (i<0) return;
        return i<s.delivered ? replies[i] : ['DEAD LETTERS   /   BOX '+(i+1),
            'Something is rattling in the chute.',
            'Send '+(i+1-s.delivered)+' more '+(i===s.delivered ? 'courier' : 'couriers')+' to open this box.'];
    }

    // A native 3x5 readout remains sharp when the game scales up the deck.
    const digits=['75557','26227','71747','71717','55711','74717','74757','71111','75757','75717'];
    function gauge(box,x,y,level,capacity) {
        const value=level+'/'+capacity;
        const left=x-4*value.length;
        box(left-3,y-7,value.length*8+5,14,ink);
        for (let i=0;i<value.length;i++) {
            const glyph=digits[value[i]] || '11244';
            for (let j=0;j<5;j++) for (let k=0;k<3;k++) {
                if (glyph[j] & (4>>k)) box(left+i*8+k*2,y-5+j*2,2,2,value[i]==='/' ? rim : ice);
            }
        }
    }

    function tanks({box,glow,pad,label},bank,t) {
        const {selected,solved,levels,capacity}=bank;
        bank.pads.forEach(([x,y],i) => {
            const u=px(x), bottom=px(y)-46;
            const color=solved ? mint : selected===i ? gold : cyan;
            const height=Math.round(55*levels[i]/capacity[i]);
            box(u-16,bottom-height,33,height,solved ? '#1fa477' : '#167eae');
            for (let n=1;n<height;n+=5) box(u-15,bottom-n,31,1,'#44dafa');
            if (height) {
                box(u-16,bottom-height,33,2,color);
                box(u-13,bottom-height,21,1,ice);
                box(u-14,bottom-height,2,height,'#8defff');
                for (let n=0;n<6;n++) box(u-10+n*4,bottom-1-(t/75+n*13)%height,2,1,ice);
            }
            glow(u,bottom-height,18,color);
            gauge(box,u,bottom-24,levels[i],capacity[i]);
            pad(x,y,color,'ABC'[i]);
            if (i===selected) label(u,px(y)+19,'FROM',gold);
        });
        if (!solved) pad(...bank.reset,red,'R');
    }

    function signalArray({box,glow,pad},signal,t) {
        signal.pads.forEach(([x,y],i) => {
            const u=px(x), v=px(y);
            const lit=signal.lights[i];
            const color=signal.solved ? mint : lit ? pink : rim;
            pad(x,y,color);
            // Solid diamonds and empty sockets also distinguish on/off without hue.
            if (lit) {
                for (let k=-5;k<=5;k++) box(u-5+Math.abs(k),v+k,11-Math.abs(k)*2,1,color);
                box(u-1,v-2,3,5,ice);
                for (const dx of [-16,13]) box(u+dx,v-2,4,5,color);
            } else {
                box(u-4,v-4,9,9,steel);
                box(u-2,v-2,5,5,ink);
            }
        });
        if (!signal.solved) pad(...signal.reset,red,'R');
        const u=px(134), v=px(83)-107;
        glow(u,v,signal.solved ? 32 : 14,mint);
        if (signal.solved) {
            for (let i=0;i<3;i++) {
                const h=(i*17+t/20)%51;
                box(u-h/2,v-6-h,h+1,2,mint);
            }
        }
    }

    // Twin fans spin up before the courier climbs away through the ring.
    function courier({box,glow},u,v,t,age) {
        const thrust=Math.min(1,age/850);
        const rise=Math.max(0,(age-750)/1000);
        v+=Math.round(2*Math.sin(t/270)-rise*rise*118);
        const hot=thrust>0 ? gold : cyan;
        glow(u,v,41,hot);
        box(u-32,v-4,65,9,ink);
        box(u-31,v-3,63,5,steel);
        box(u-31,v-3,63,1,rim);
        for (const d of [-1,1]) {
            const x=u+28*d;
            box(x-6,v-8,13,16,ink);
            box(x-5,v-7,11,11,rim);
            box(x-4,v-6,9,8,steel);
            box(x-3,v-4,7,3,hot);
            box(x-2,v-4,5,1,ice);
            const span=Math.round(7+5*Math.cos(t/(45-thrust*31)));
            box(x-span,v-10,span*2+1,2,ice);
            box(x-2,v-12,5,5,ink);
            box(x-1,v-11,3,2,gold);
            const tail=3+Math.round(thrust*(14+5*Math.sin(t/38)));
            box(x-3,v+6,7,tail,hot);
            box(x-1,v+6,3,tail+2,ice);
            glow(x,v+8,8+thrust*13,hot);
        }
        // Pixel Studio source in art/relayfactory/works/postal-courier.pxa.
        const copper='#9b4c42', amber='#ef9442', paper='#ffe29b', cream='#fff3cd';
        box(u-17,v-8,35,16,ink);
        box(u-14,v-11,29,21,ink);
        box(u-11,v-13,23,4,ink);
        box(u-16,v-6,33,12,steel);
        box(u-16,v-6,33,4,rim);
        box(u-14,v-7,29,15,copper);
        box(u-13,v-9,27,15,amber);
        box(u-11,v-10,23,16,gold);
        box(u-9,v-12,19,3,gold);
        box(u-8,v-12,16,1,cream);
        box(u-9,v-10,6,1,cream);
        box(u-12,v-6,25,9,ink);
        box(u-10,v-7,21,11,ink);
        box(u-9,v-6,19,2,'#1c3954');
        for (const d of [-1,1]) {
            const x=u+6*d;
            box(x-1,v-5,3,7,'#2d8399');
            box(x-1,v-4,3,5,cyan);
            box(x-1,v-4,2,2,ice);
            box(u+11*d-1,v+4,3,2,copper);
            box(u+11*d-1,v+4,2,1,cream);
        }
        box(u-10,v+6,21,14,ink);
        box(u-9,v+20,19,1,ink);
        box(u-8,v+8,17,11,paper);
        box(u-8,v+8,17,5,cream);
        box(u-8,v+18,17,1,amber);
        for (const d of [-1,1]) {
            for (let i=0;i<4;i++) {
                box(u+(d>0?7-2*i:2*i-8),v+8+i,2,1,copper);
                box(u+d*(8-i),v+17-i,1,1,amber);
            }
        }
        box(u-2,v+11,5,4,copper);
        box(u-1,v+11,3,3,'#ea5a46');
        box(u-1,v+11,2,1,cream);
    }

    function hangar(brush,s,t,elapsed,reduced) {
        const {box,glow,label,pad}=brush;
        const [x,y]=s.launch, u=px(x), v=px(y);
        const sent=s.launchedAt!=null;
        const ready=s.coolant.solved && s.signal.solved;
        const age=sent ? (reduced ? Infinity : elapsed) : 0;
        const color=sent || ready ? mint : gold;
        for (const d of [-1,1]) {
            const lit=d<0 ? s.coolant.solved : s.signal.solved;
            label(u+d*91,v-18,(d<0?'COOLANT':'SIGNAL')+(lit?' OK':''),lit ? mint : red);
            for (let n=0;n<5;n++) {
                const light=lit && (reduced || Math.floor(t/150)%5===n);
                box(u+d*55-2,v+37-n*14,5,4,light ? ice : lit ? mint : steel);
            }
        }
        if (age<1900) courier(brush,u,v-81,t,age);
        else glow(u,v-115,36,mint);
        pad(x,y,color,sent ? 'SENT' : ready ? 'SEND' : 'WAIT');
        if (sent) pad(...s.replay,gold,'NEW');
    }

    function ground(brush,s,y,t,elapsed,reduced) {
        if (y<33) tanks(brush,s.coolant,t);
        if (y>24 && y<59) hangar(brush,s,t,elapsed,reduced);
        if (y>65 && y<108) signalArray(brush,s.signal,t);
        if (y>=103) {
            for (let i=0;i<replies.length;i++) {
                const open=i<s.delivered;
                const [x,row]=s.mailboxes[i];
                brush.label(px(x),px(row),open ? 'READ' : 'BOX '+(i+1),open ? mint : gold);
            }
        }
    }

    self.RelayDispatch={ground,letters};
})();
