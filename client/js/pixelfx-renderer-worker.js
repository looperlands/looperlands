/* global RendererExtensions, AttackWarning */
(() => {
    importScripts('attackwarning-worker.js', 'wildlife-worker.js');
    let Painter, sheets, defaults, rockets, loadingRockets;
    const outputs = new WeakMap();
    import('./spritesheetpainter.mjs').then(({SpriteSheetPainter})=>{sheets=new SpriteSheetPainter();}).catch(error=>console.warn('Sprite renderer:',error.message));
    import('./pixelfxpainter.mjs').then(({PixelFxPainter}) => {Painter=PixelFxPainter;defaults=new Painter();}).catch(error=>console.warn('PixelFX renderer:',error.message));
    RendererExtensions.register('pixel-fx', {layer:'entities', entries(effects,view) {
        if(!Painter)return [];
        // Never feed cached textures from one backend into another.
        if (view.uploadEffect && !outputs.has(view.uploadEffect)) {
            outputs.set(view.uploadEffect, new Painter(undefined, view.uploadEffect));
        }
        const standard = view.uploadEffect ? outputs.get(view.uploadEffect) : defaults;
        standard.beginFrame();
        rockets?.beginFrame(view.uploadEffect);
        // The entity pass supplies native viewport dimensions, but draws in
        // scaled coordinates. Cull against the same rounded edges as drawImage.
        const width = view.viewportWidth * view.scale, height = view.viewportHeight * view.scale;
        const entries = [];
        for (const e of effects) {
            if (view.terrainLayers?.replacesEffect?.(e.id)) continue;
            // Staggered Midnight Firework emotes share a single 76-frame animation.
            // Keep those frames together without evicting combat and scenery effects.
            const rocket = e.effect === 'explosions/firework-rocket';
            if (rocket && !loadingRockets) {
                loadingRockets = import('./new-year-fireworks.mjs').then(({FireworkPainter}) => {
                    rockets = new FireworkPainter(8 * 1024 * 1024);
                }).catch(error => console.warn('Firework renderer:', error.message));
            }
            const painter = rocket && rockets ? rockets : standard;
            const dx = e.x - view.cameraX, dy = e.y - view.cameraY;
            const x = dx * view.scale, y = dy * view.scale, scale = e.scale * view.scale;
            // Keep the existing warm-up range for sprite sheets and lazy modules.
            const nearby = Math.abs(dx) < view.viewportWidth / view.scale + 1024 && Math.abs(dy) < view.viewportHeight / view.scale + 1024;
            const rect = !e.sprite && painter.destination(e.effect, x, y, scale);
            if (!rect && !nearby) continue;
            const appearance = !e.sprite && {palette:e.palette,seed:e.seed,options:e.options,hue:e.hue,removeBackdrop:e.removeBackdrop};
            if (rect && (rect.left >= width || rect.top >= height || rect.left + rect.width <= 0 || rect.top + rect.height <= 0)) {
                if (nearby && painter === standard) painter.frame(e.effect, e.time, {...appearance, simulateOnly: true});
                continue;
            }
            entries.push({y:e.y,renderAbove:e.sprite?.renderAbove,draw(ctx){
                if(e.sprite){sheets?.draw(ctx,e.sprite,e.time,x,y,scale,self.placeWildlife(e,view));return;}
                painter.draw(ctx,e.effect,e.time,x,y,scale,appearance);
            }});
        }
        return entries;
    }});
    RendererExtensions.register('pixel-fx-tiles', {layer:'ground',draw(ctx,rows,view) {
        const s=view.scale;
        for(const row of rows) {
            const x=(row.x*16-view.cameraX)*s,y=(row.y*16-view.cameraY)*s;
            if(x+row.width*16*s<0 || y+row.height*16*s<0 || x>ctx.canvas.width || y>ctx.canvas.height)continue;
            const progress=row.phase.kind==='warning'?1-row.phase.remaining/row.hazard.warningMs:1;
            for(let dy=0;dy<row.height;dy++)for(let dx=0;dx<row.width;dx++) {
                AttackWarning.tile(ctx,x+dx*16,y+dy*16,progress,row.phase.kind==='active');
            }
            if(row.phase.kind==='warning') {
                ctx.globalAlpha=1;ctx.font='8px sans-serif';ctx.textAlign='center';ctx.textBaseline='bottom';
                ctx.lineWidth=2;ctx.strokeStyle='#241d25';ctx.fillStyle='#fff0ce';
                const label=(row.phase.remaining/1000).toFixed(1),cx=x+row.width*8,cy=y-2;
                ctx.strokeText(label,cx,cy);ctx.fillText(label,cx,cy);
            }

        }
    }});
})();
