// Paint only the run's pickups and UFOs. Terrain, occlusion and the equipped Looper
// use the normal Duckville world renderer.
(function () {
    const images = new Map();
    function sprite(name) {
        if (!images.has(name)) {
            images.set(name,null);
            fetch('../img/1/'+name+'.png').then(response => {
                if (!response.ok) throw new Error(name);
                return response.blob();
            }).then(createImageBitmap).then(image => images.set(name,image))
                .catch(error => console.warn('UFO Chase sprite:',error));
        }
        return images.get(name);
    }
    // The four saucer sheets share the same hull. Replace just the green running
    // lights on the first sheet to give all vulnerable UFOs a single quiet palette.
    let paleSaucer;
    function vulnerableSaucer() {
        const original = sprite('m88nufo1');
        if (!original || paleSaucer) return paleSaucer;
        const sheet = new OffscreenCanvas(original.width,original.height);
        const context = sheet.getContext('2d');
        context.drawImage(original,0,0);
        const pixels = context.getImageData(0,0,sheet.width,sheet.height);
        const rgba = pixels.data;
        for (let i=0; i<rgba.length; i+=4) {
            const green = rgba[i+1];
            if (green-rgba[i] < 22 || green-rgba[i+2] < 22) continue;
            rgba[i] = green-16;
            rgba[i+1] = green+27;
            rgba[i+2] = green+50;
        }
        context.putImageData(pixels,0,0);
        paleSaucer = sheet;
        return sheet;
    }
    RendererExtensions.register('ufo-chase',{layer:'entities', entries(run,view) {
        const entries = [];
        // Breathe once every 36 simulation ticks (1.2 seconds). Keep the hull opaque.
        const pulse = run.power && (view.reducedMotion ? 0.65 : (1 + Math.cos(run.power*Math.PI/18))/2);
        function stamp(actor,name,size,row,col,offsetY,flip) {
            const x = Math.round(actor.x*16-view.cameraX), y = Math.round(actor.y*16-view.cameraY);
            if (x < -32 || y < -32 || x > view.viewportWidth+16 || y > view.viewportHeight+16) return;
            const image = name === 'vulnerable-saucer' ? vulnerableSaucer() : sprite(name);
            if (!image) return;
            entries.push({y:actor.y*16+12,draw(ctx) {
                ctx.save();
                ctx.scale(view.scale,view.scale);
                ctx.translate(x+8,y+offsetY);
                if (flip) ctx.scale(-1,1);
                if (name === 'vulnerable-saucer') {
                    ctx.save();
                    ctx.strokeStyle = '#70fff0';
                    ctx.globalAlpha = 0.48 + 0.42*pulse;
                    ctx.lineWidth = 1.25;
                    ctx.beginPath();
                    ctx.ellipse(0,12,10+3*pulse,4+2*pulse,0,0,Math.PI*2);
                    ctx.stroke();
                    ctx.restore();
                }
                ctx.drawImage(image,col*size,row*size,size,size,-size/2,0,size,size);
                ctx.restore();
            }});
        }
        const frame = Math.floor(run.tick/6);
        for (const point of run.gold) stamp(point,'ufo-chase-gold',16,0,0,0,false);
        for (const point of run.potions) stamp(point,'ufo-chase-potion',16,0,view.reducedMotion ? 0 : frame%4,0,false);
        for (const pad of run.recharging || []) {
            const x = Math.round(pad.x*16+8-view.cameraX), y = Math.round(pad.y*16+8-view.cameraY);
            if (x < -16 || y < -16 || x > view.viewportWidth+16 || y > view.viewportHeight+16) continue;
            entries.push({y:pad.y*16,draw(ctx) {
                ctx.save();
                ctx.scale(view.scale,view.scale);
                ctx.fillStyle = '#171527'; ctx.fillRect(x-10,y-7,20,14);
                ctx.fillStyle = pad.seconds <= 3 ? '#ffb971' : '#78dacf';
                ctx.fillRect(x-10,y+6,20,1);
                ctx.font = 'bold 9px monospace'; ctx.textAlign = 'center';
                ctx.fillText(pad.seconds+'s',x,y+3);
                ctx.restore();
            }});
        }
        if (run.cherry) stamp(run.cherry,'item-m88ncherry',16,0,0,0,false);
        for (const ufo of run.ufos) {
            const row = {up:5,down:8,right:2,left:2}[ufo.facing];
            const name = run.power ? 'vulnerable-saucer' : 'm88nufo'+ufo.id;
            stamp(ufo,name,20,row,frame%5,-7,ufo.facing==='left');
        }
        return entries;
    }});
})();
