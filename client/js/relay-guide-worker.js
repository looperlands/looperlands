if (!self.RelayObjectives) importScripts('relay-objectives-worker.js');

(function () {
    const ink='#0b081f', mint='#5bffab', gold='#ffc255', cyan='#5cf4ff', white='#f4f4ff';
    let cached;
    function path(s, x,y, target) {
        const {mask,width,height}=s.guide;
        const id=(a,b)=>a+b*width;
        const start=id(x,y), end=id(...target);
        const key=[width,start,end,s.bridge,s.gates.length,s.box,s.cell,s.volts,s.cargo?.phase,s.installed?.length,s.locks?.map(r=>r.crates)].join('/');
        if (cached?.key===key) return cached.tiles;
        const avoid=new Set();
        for (const [a,b,w,h] of s.gates) {
            for (let i=a;i<a+w;i++) for (let j=b;j<b+h;j++) avoid.add(id(i,j));
        }
        // Never send the player over an unintended control or through a load.
        if (s.locks) {
            for (const room of s.rooms) for (const tile of room.pads) avoid.add(id(...tile));
            for (const room of s.locks) for (const p of [...room.crates,room.reset]) avoid.add(id(...p));
            for (const p of [s.restartTile,[42,45]]) avoid.add(id(...p));
        } else {
            if (s.dispatch) {
                const {coolant,signal,launch,replay,mailboxes}=s.dispatch;
                for (const p of [...coolant.pads,...signal.pads,coolant.reset,signal.reset,
                    launch,replay,...mailboxes,[159,45],[159,109]]) avoid.add(id(...p));
            }
            if (s.rail) {
                const {ticket,whistle,switches,valves}=s.rail;
                for (const p of [ticket,whistle,...switches,...valves]) avoid.add(id(...p));
            }
            if (!s.bridge) avoid.add(id(...s.box));
            if (s.belts && !s.belts.delivered) for (const end of s.controls.rocker) avoid.add(id(...end));
            for (const p of [s.cell,[82,83],[86,83],[90,83],[80,108],[86,108],[92,108],
                ...s.controls.mirrors,[54,115],[62,115],[48,86],[69,86],[19,85],[49,9],[56,51],[90,30],[89,57]]) avoid.add(id(...p));
        }
        avoid.delete(end);
        const parent=new Int32Array(width*height).fill(-1);
        const queue=[start];
        parent[start]=start;
        for (const p of queue) {
            if (p===end) break;
            for (const q of [p+width,p-1,p+1,p-width]) {
                if (parent[q]!==-1 || avoid.has(q)) continue;
                const span=s.bridge && q>=id(60,83) && q<=id(65,83);
                if (!span && !(mask[q>>>5] & (1<<(q&31)))) continue;
                queue.push(q);
                parent[q]=p;
            }
        }
        const tiles=[];
        if (parent[end]>=0) for (let p=end; p!==start; p=parent[p]) tiles.push([p%width,Math.floor(p/width)]);
        cached={key,tiles};
        return tiles;
    }

    function ground(ctx,s,view) {
        if (!s.gates) return;
        function box(x,y,w,h,c) {ctx.fillStyle=c;ctx.fillRect(x,y,w,h);}
        for (const [a,b,w,h,direction] of s.gates) {
            const x=a*16, y=b*16;
            if (x>view.cameraX+view.viewportWidth+8 || y>view.cameraY+view.viewportHeight+16 ||
                x+w*16<view.cameraX-8 || y+h*16<view.cameraY-8) continue;
            const vertical=direction==='W', size=16*(vertical?h:w);
            function stripe(i,j,l,k,c) {
                if(vertical) box(x+j,y+i,k,l,c);
                else box(x+i,y+j,l,k,c);
            }
            stripe(0,2,size,14,ink);
            stripe(0,3,size,2,'#9b7897');
            stripe(0,6,size,7,'#512341');
            stripe(0,12,size,2,'#ff4979');
            for(let n=0;n<size;n+=8) for(let j=0;j<5;j++) stripe(n+1+j,10-j,3,1,'#ed4b71');
            const u=x+w*8,v=y+h*8;
            box(u-7,v-8,15,16,ink);
            box(u-4,v-6,9,7,gold);
            box(u-2,v-4,5,4,ink);
            box(u-5,v-1,11,7,gold);
            box(u-1,v+1,3,3,ink);
        }
        if (!s.guide) return;
        const x=Math.round(view.player.x/16),y=Math.round(view.player.y/16);
        const {target}=objective(s,x,y);
        const route=path(s,x,y,target);
        const live=Math.floor(view.parallaxTime/135);
        for (let i=0;i<route.length;i++) {
            const [a,b]=route[i];
            const u=a*16+8,v=b*16+8;
            if (u<view.cameraX || v<view.cameraY || u>view.cameraX+view.viewportWidth || v>view.cameraY+view.viewportHeight) continue;
            if (i===0) {
                for (const d of [-1,1]) for (const q of [-1,1]) {
                    box(u+d*10-1,v+q*10-1,3,3,gold);
                }
            } else {
                box(u-2,v-2,5,5,ink);
                box(u-1,v-1,3,3,!view.reducedMotion && (i+live)%5===0 ? white : cyan);
            }
        }
    }

    function objective(s,x,y) {
        return s.locks ? self.RelayObjectives.labs(s,x,y) : self.RelayObjectives.factory(s,x,y);
    }

    // Keep the text timer local to the player. A moving target, a new scene
    // packet or a change of compass direction should never reopen the card.
    let notice;
    function visibility(s,task,view) {
        const now=view.parallaxTime ?? 0;
        const guide=!!s.guide;
        const key=task.step+task.title+(s.secure || s.dungeon ? '' : task.goal);
        const {x,y}=view.player;
        if (!notice || notice.key!==key || (guide && !notice.guide) || now<notice.start) {
            notice={key,guide,x,y,start:now,until:now+(guide ? 7000 : 3600)};
        } else if (notice.guide && !guide) {
            notice.guide=false;
            notice.until=Math.min(now,notice.until);
        }
        // Once the player follows the trail, let them see the room.
        if (Math.hypot(x-notice.x,y-notice.y)>=16) {
            notice.until=Math.min(notice.until,Math.max(notice.start+1100,now+300));
        }
        if (view.reducedMotion) return now<notice.until ? 1 : 0;
        const progress=Math.max(0,Math.min(1,(now-notice.start)/160,(notice.until+220-now)/220));
        return progress*progress*(3-2*progress);
    }

    function lines(ctx,content,width) {
        const rows=[];
        let row='';
        for (const word of content.split(' ')) {
            const next=row ? row+' '+word : word;
            if (row && ctx.measureText(next).width>width) {
                rows.push(row);
                row=word;
            } else row=next;
        }
        rows.push(row);
        return rows;
    }

    function panel(ctx,s,view,status={}) {
        const x=Math.round(view.player.x/16), y=Math.round(view.player.y/16);
        const task=objective(s,x,y);
        const dx=task.target[0]-x,dy=task.target[1]-y;
        const heading=Math.abs(dx)+Math.abs(dy)<2?'HERE':(Math.abs(dy)>2*Math.abs(dx)?'':dx>0?'E':'W');
        const bearing=heading==='HERE'?heading:(Math.abs(dx)>2*Math.abs(dy)?'':dy>0?'S':'N')+heading;
        const amount=visibility(s,task,view);
        const bottom=!s.locks && ((y>=104 && x>=44) || (s.dispatch && x>=104 && y<32));
        const {width,height}=ctx.canvas;
        const small=height<=260;
        const size=small ? 12 : 16, line=size+2;
        const right=width-9, margin=small ? 5 : 8, edge=bottom ? height-margin : margin;
        const paper='#301f29ef', cream='#fff3cc', amber='#ffda88';
        ctx.save();
        // The map and its actors are zoomed. Keep field text in display pixels.
        ctx.scale(1/view.scale,1/view.scale);
        ctx.font=size+'px GraphicPixel, monospace';
        ctx.textAlign='left';
        ctx.textBaseline='middle';
        function box(u,v,w,h,c) {
            ctx.fillStyle=c;
            ctx.fillRect(u,v,w,h);
        }
        function frame(u,v,w,h) {
            box(u+2,v,w-4,h,'#211822');
            box(u,v+2,w,h-4,'#211822');
            box(u+2,v+2,w-4,h-4,paper);
            box(u+3,v+1,w-6,1,'#975f49');
            box(u+3,v+h-3,w-6,1,'#68404a');
        }
        function text(value,u,v,color,limit) {
            ctx.fillStyle=color;
            ctx.fillText(value,u,v,limit);
        }

        // Keep only the bearing and H key at rest. A plate or locked door can
        // still explain itself without bringing the objective back.
        const pinned=status.keep ? status.text : '';
        const compact=63+(pinned ? Math.ceil(ctx.measureText(pinned).width)+9 : 0);
        const bar=small ? 22 : 28, top=bottom ? edge-bar : edge;
        function shortcut(mid) {
            text(bearing,right-56,mid,cream,31);
            box(right-24,mid-9,19,18,'#150f1a');
            box(right-23,mid-9,17,16,s.guide ? cyan : '#b47c55');
            box(right-22,mid-8,15,13,s.guide ? '#214247' : '#513239');
            text('H',right-19,mid-1,s.guide ? cyan : amber,12);
        }
        if (amount<1) {
            ctx.globalAlpha=1-amount;
            frame(right-compact,top,compact,bar);
            shortcut(top+bar/2);
            if (pinned) text(pinned,right-compact+7,top+bar/2,status.color,compact-67);
        }
        if (amount>0) {
            // The clock and menu occupy the first 100 display pixels on mobile.
            const w=small ? width-116 : Math.min(width-20,260);
            const inner=w-20;
            const wrap=value=>small ? [value] : lines(ctx,value,inner);
            const goal=wrap(task.goal);
            const details=s.guide ? [...wrap(task.why),...wrap(task.how)] : [];
            const footer=status.text && (status.keep || !s.guide);
            const ticks=s.locks && !small;
            const h=bar+(goal.length+details.length+(footer?1:0))*line+(s.guide?5:0)+(ticks?9:5);
            const u=right-w+Math.round(14*(1-amount)), v=bottom ? edge-h : edge;
            ctx.globalAlpha=amount;
            frame(u,v,w,h);
            shortcut(v+bar/2);
            const title=task.step.replaceAll(' ','')+'  '+task.title;
            text(title,u+10,v+bar/2,amber,w-78);
            let row=v+bar+line/2-2;
            for (const value of goal) {
                text(value,u+10,row,cream,inner);
                row+=line;
            }
            if (s.guide) {
                box(u+10,row-line/2+1,inner,1,'#80504a');
                row+=5;
                for (const value of details) {
                    text(value,u+10,row,'#e8cdbb',inner);
                    row+=line;
                }
            }
            if (footer) text(status.text,u+10,row,status.color,inner);
            if (ticks) {
                const completed=s.dungeon ? s.dungeon.cleared : s.locks.map(b=>b.solved);
                const spacing=Math.floor(inner/completed.length);
                completed.forEach((done,i)=>box(u+10+spacing*i,v+h-8,spacing-3,3,done ? mint : '#705360'));
            }
        }
        ctx.restore();
    }

    self.RelayGuide={ground,panel,path};
})();
