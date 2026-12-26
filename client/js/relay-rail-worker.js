// The switches, manometer and locomotive belong to the passenger's own ticket.
(function () {
    const ink='#0b081f', ivory='#fff4c2', teal='#47ffe3', mint='#5bffab';
    const brass='#ffc55b', pink='#ff5ee9', steel='#544576', cyan='#4cffff';
    const px = n => n*16+8;
    const pattern = s => s.pattern.map(up => up ? 'UP' : 'DN').join(' ');

    function switchYard({box,glow,pad,label},s) {
        s.switches.forEach(([x,y],i) => {
            const u=px(x), v=px(y)-76;
            const up=s.points[i], sign=up ? -1 : 1;
            const color=s.pointsSet ? mint : up ? cyan : pink;
            box(u-22,v-1,16,3,color);
            for (let k=0;k<15;k++) box(u-8+k,v+sign*k-1,3,3,color);
            box(u+6,v+sign*14-1,15,3,color);
            box(u+17,v+sign*14-3,7,7,color);
            glow(u+20,v+sign*14,12,color);
            label(u,v+37,s.issued ? (s.pattern[i] ? 'UP' : 'DN') : '?',brass);
            pad(x,y,s.issued ? color : steel,up ? 'UP' : 'DN');
        });
    }

    function boiler({box,glow,pad,label},s,t) {
        const [x,y]=s.valves[1], u=px(x), v=px(y)-37;
        const hot=s.pressure===s.target, color=hot ? mint : brass;
        for (let i=0;i<s.capacity;i++) {
            const a=u+(i-s.capacity/2)*8;
            box(a+1,v-3,6,6,i<s.pressure ? color : steel);
            if (i===s.target-1) box(a+1,v-6,6,2,ivory);
        }
        label(u,v-41,s.pressure+' / '+s.target,color);
        for (let i=0;i<9;i++) {
            const age=(i*8+t/26)%36;
            box(u-32+i*8,v-24-age,2,3,age>25 ? '#ff8444' : brass);
        }
        glow(u,v-23,24,color);
        s.valves.forEach(([a,b],i) => {
            const change=s.increments[i];
            pad(a,b,!s.issued ? steel : hot ? mint : change<0 ? cyan : brass,(change>0 ? '+' : '')+change);
        });
    }

    function platform({box,glow,pad,label},s,t) {
        const [x,y]=s.whistle, u=px(x), base=px(y)-56;
        const ready=s.pointsSet && s.pressure===s.target;
        pad(x,y,s.running ? mint : ready ? brass : steel,s.running ? 'GO' : 'WHISTLE');
        if (!s.running) {
            label(u-63,px(y),'POINTS',s.pointsSet ? mint : pink);
            label(u+63,px(y),'STEAM',s.pressure===s.target ? mint : pink);
            return;
        }
        for (const i of [68,99]) {
            box(px(i)-4,base-63,9,9,ink);
            box(px(i)-4,base-48,9,9,mint);
            glow(px(i),base-44,18,mint);
        }
        // The beam and lit signals remain on when the viewer reduces motion.
        for (let i=0;i<12;i++) box(u+154+i*6,base-73-i,6,7+2*i,'#ffec985c');
        glow(u+147,base-70,36,ivory);
        for (let i=0;i<8;i++) {
            const age=(t/26+11*i)%88;
            const a=u+101-age*.6+4*Math.sin(i+age/8), b=base-129-age;
            const r=4+Math.floor(age/7);
            const c=age>56 ? '#cceeff33' : '#ddf7ff99';
            box(a-r,b-r/2,2*r,r,c);
            box(a-r/2,b-r,r,2*r,c);
        }
        // Steam escapes at the piston on every stroke.
        for (let j=0;j<7;j++) {
            const age=(t/22+j*4)%52;
            if (age<32) box(u+105+age,base-26+age*.6,3+age/3,3+age/5,'#c7ffff66');
        }
        for (let i=0;i<30;i++) {
            if ((i+Math.floor(t/110))%5===0) box((69+i)*16,base+3,14,3,mint);
        }
    }

    function ground(draw,s,x,y,t) {
        if (y<124) return;
        if (x>110 && y<156) {
            draw.pad(...s.ticket,s.issued ? mint : brass,s.issued ? 'OK' : 'TICKET');
            if (s.issued) draw.label(px(s.ticket[0]),px(s.ticket[1])-18,pattern(s),brass);
        }
        if (x<65 && y<164) switchYard(draw,s);
        if (x>50 && x<119) {
            if (y>143) boiler(draw,s,t);
            if (y<166) platform(draw,s,t);
        }
    }

    // Only react to confirmed milestones while the player is here. Re-entering
    // the station with a punched ticket must not replay the crew's dialogue.
    function response(before,s) {
        if (!before || !s) return;
        if (!before.issued && s.issued) return ['PUNCH    /    NIGHT RAIL',
            '“Keep your ticket. Fork needs this switch pattern.”','Left to right     '+pattern(s)];
        if (!before.pointsSet && s.pointsSet) return ['FORK    /    TRACK CLEAR',
            '“The rails are locked. I can feel them humming.”',
            s.pressure===s.target ? '“Give Bell the signal on the platform.”' : '“Kettle still needs steam in the boiler house.”'];
        if (before.pressure!==s.target && s.pressure===s.target) return ['KETTLE    /    STEAM UP',
            '“That’s the first time in years the needle’s moved.”',
            s.pointsSet ? '“Sound the whistle on the platform.”' : '“Find Fork in the west yard and set the points.”'];
        if (!before.running && s.running) return ['BELL    /    LAST STOP',
            '“That whistle woke the crew on the floor below.”',
            'A second whistle answers. Someone down there is coming home.'];
    }

    self.RelayRail = {ground,response,pattern};
})();
