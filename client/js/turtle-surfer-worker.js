(function () {
    const images = {};
    function art(name) {
        if (!(name in images)) {
            images[name] = null;
            fetch('../img/1/'+name+'.png').then(r => r.blob()).then(createImageBitmap)
                .then(image => { images[name] = image; }).catch(error => console.warn(name, error));
        }
        return images[name];
    }
    RendererExtensions.register('turtle-surfer',{layer:'entities', entries(data, view) {
        const entries = [];
        function at(x, y, depth, paint) {
            const left = Math.round(x-view.cameraX), top = Math.round(y-view.cameraY);
            if (left < -36 || top < -36 || left > view.viewportWidth+36 || top > view.viewportHeight+36) return;
            entries.push({y:depth, draw(ctx) {
                ctx.scale(view.scale,view.scale);
                ctx.translate(left,top);
                ctx.imageSmoothingEnabled = false;
                paint(ctx);
            }});
        }
        const shell = art('turtle-surfer'), flag = data.gates.length && art('turtle-surf-buoy');
        for (const t of data.turtles) {
            const x = t.x+8, y = t.y+11, frame = view.reducedMotion ? 0 : data.frame;
            at(x,y,t.y+8,ctx => {
                ctx.fillStyle = '#86d7ce';
                ctx.fillRect(-15,3,5,1); ctx.fillRect(11,3,5,1);
                if (t.angle) ctx.rotate(t.angle);
                if (t.rider && !view.reducedMotion) {
                    const trail = Math.round(t.speed*1.6) + frame;
                    ctx.fillStyle = '#91dbce';
                    for (const side of [-1,1]) {
                        ctx.fillRect(side*10,-12,2,4);
                        ctx.fillRect(side*12,-17,2,3);
                        ctx.fillRect(side*14,-18-trail,1,4);
                    }
                }
                if (t.rider) ctx.scale(1-.14*Math.abs(t.roll),1);
                if (shell) ctx.drawImage(shell,frame*32,0,32,32,-16,-16,32,32);
            });
            if (t.rider) at(x,y,t.y+17,ctx => {
                const lean = Math.round(t.roll*3);
                ctx.lineWidth = 2;
                ctx.strokeStyle = '#553d32';
                ctx.beginPath(); ctx.moveTo(-7,1); ctx.lineTo(-5+lean,-10);
                ctx.moveTo(6,2); ctx.lineTo(5+lean,-9); ctx.stroke();
                ctx.lineWidth = 1; ctx.strokeStyle = '#ffd18a'; ctx.stroke();
            });
        }
        const guide = data.guide;
        if (guide) {
            for (const mark of guide.foam) {
                const x=mark.x*16+8, y=mark.y*16+12;
                at(x,y,y-16,ctx => {
                    ctx.rotate(Math.atan2(mark.dy,mark.dx));
                    ctx.fillStyle='#267b81';
                    ctx.fillRect(-3,-1,6,3);
                    ctx.fillStyle='#c8f4dc';
                    ctx.fillRect(-2,-1,4,1);
                    ctx.fillRect(1,0,2,1);
                });
            }
            at(guide.x+8, guide.y-24, guide.y+30, ctx => {
                const radius = 15;
                const height = x => Math.round(5*(x/radius)**2);
                const low = guide.target && Math.round(guide.target.min*radius);
                const high = guide.target && Math.round(guide.target.max*radius);
                for (let x=-radius; x<=radius; x++) {
                    const y = height(x);
                    const onTarget = guide.target && x>=low && x<=high;
                    const thickness = onTarget ? 3 : 1;
                    ctx.fillStyle = '#173443';
                    ctx.fillRect(x,y-1,1,thickness+2);
                    ctx.fillStyle = onTarget ? '#94f3a5' : Math.abs(x/radius)>.78 ? '#ef937a' : '#aec4c1';
                    ctx.fillRect(x,y,1,thickness);
                }
                const x = Math.round(guide.roll*radius), y = height(x)+3;
                ctx.fillStyle = '#173443';
                ctx.fillRect(x-1,y,3,2);
                ctx.fillRect(x-2,y+2,5,3);
                ctx.fillStyle = '#ffdb78';
                ctx.fillRect(x,y+1,1,1);
                ctx.fillRect(x-1,y+2,3,2);
            });
        }
        const shark = art('sharkboss');
        if (shark) for (const bite of data.bites) {
            const progress = view.reducedMotion ? .6 : bite.progress;
            const frame = Math.min(2,Math.floor(progress*3));
            at(bite.x+8,bite.y+12,bite.y+18,ctx => {
                ctx.globalAlpha=Math.min(1,(1-bite.progress)*4);
                ctx.drawImage(shark,frame*64,64,64,64,-50+progress*24,-32,64,64);
            });
        }
        if (flag) data.gates.forEach((g,index) => {
            for (const [side,post] of [g.left,g.right].entries()) at(post.x*16+8,post.y*16+12,post.y*16+13,ctx => {
                ctx.globalAlpha = index ? .55 : 1;
                ctx.scale(side ? -1 : 1,1);
                ctx.drawImage(flag,-6,-18);
            });
        });
        return entries;
    }});
})();
