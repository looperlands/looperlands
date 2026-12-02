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
        if (flag) data.gates.forEach((g,index) => {
            const y = g.y*16+12;
            for (const sign of [-1,1]) at((g.x+sign*g.width)*16+8,y,y+1,ctx => {
                ctx.globalAlpha = index ? .55 : 1;
                ctx.scale(-sign,1);
                ctx.drawImage(flag,-6,-18);
            });
        });
        return entries;
    }});
})();
