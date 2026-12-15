// Floor controls share the native ground pass so players can stand on them.
self.RendererExtensions.register('floor-controls', {
    layer:'ground',
    draw(ctx, controls, view) {
        ctx.scale(view.scale,view.scale);
        ctx.translate(-view.cameraX,-view.cameraY);
        for (const {x,y,type,held,active} of controls) {
            const u=x*16, v=y*16+(held ? 2 : 0);
            ctx.fillStyle='#19192a';
            ctx.fillRect(u,v+2,16,14-(held ? 2 : 0));
            ctx.fillStyle=active ? '#72f5b5' : '#ffc669';
            ctx.fillRect(u+1,v+2,14,11);
            ctx.fillStyle='#373c54';
            ctx.fillRect(u+2,v+3,12,9);
            ctx.fillStyle=active ? '#72f5b5' : '#ffc669';
            if (type === 'switch') ctx.fillRect(u+(active ? 9 : 3),v+4,4,7);
            else ctx.fillRect(u+4,v+(held ? 9 : 6),8,2);
        }
    }
});
