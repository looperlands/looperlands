// Floor inlays and a non-colliding ghost, drawn in world pixels by the scene renderer.
(function (root) {
    let avatar, loading;
    const violet = '#c9b0ff', gold = '#ffcb81', teal = '#a1f4dd';
    const at = (point,x,y) => point?.x === x && point?.y === y;
    function draw(ctx,data,view) {
        if (!data) return;
        if (!loading) loading = fetch('../img/1/clotharmor.png').then(r => r.blob())
            .then(createImageBitmap).then(result => {avatar = result;}).catch(() => {});
        const p = (x,y,w,h,color) => {ctx.fillStyle=color;ctx.fillRect(x,y,w,h);};
        ctx.save();
        ctx.scale(view.scale,view.scale);
        ctx.translate(-Math.round(view.cameraX),-Math.round(view.cameraY));
        const visible = (x,y) => x*16 >= view.cameraX - 28 && y*16 >= view.cameraY - 38 &&
            x*16 <= view.cameraX + ctx.canvas.width/view.scale && y*16 <= view.cameraY + ctx.canvas.height/view.scale;
        data.chambers.forEach((c,i) => {
            for (const [j,[x,y]] of [c.a,c.b].entries()) {
                if (!visible(x,y)) continue;
                const lit = at(data.player,x,y) || at(data.ghost,x,y), color = j ? gold : violet;
                const a=x*16,b=y*16+1;
                p(a+1,b+3,14,10,'#1c1829'); p(a+2,b+2,12,12,lit?color:'#6e5878');
                p(a+3,b+3,10,9,lit?'#766988':'#39324b');
                p(a+6,b+5,1,6,color);if(j) p(a+9,b+5,1,6,color);
                if (lit) {p(a,b+5,1,4,color);p(a+15,b+5,1,4,color);}
            }
            if (c.clock && visible(...c.clock)) {
                const [x,y]=c.clock, a=x*16,b=y*16;
                p(a+3,b+2,10,12,'#151c2d');p(a+4,b+3,8,1,teal);p(a+4,b+12,8,1,teal);
                p(a+5,b+4,6,2,'#51958b');p(a+7,b+6,2,4,teal);p(a+5,b+10,6,2,'#51958b');
                if (data.stage === i && (c.rule === 'swap' ? data.progress > 0 : data.rune)) {p(a+2,b+6,1,4,teal);p(a+13,b+6,1,4,teal);}
            }
            for (const [j,[x,y]] of (c.markers || []).entries()) {
                if (!visible(x,y)) continue;
                const a=x*16,b=y*16, activated = data.stage === i && j < data.progress;
                const color = activated ? teal : gold;
                p(a+3,b+3,10,10,'#202239');
                p(a+3,b+4,10,8,activated ? '#387d72' : '#6e4a4b');
                p(a+5,b+3,6,1,color);p(a+5,b+12,6,1,color);
                for(let k=0;k<=j;k++) p(a+6+k*2,b+6,1,4,color);
            }
            const [x,y]=c.gate, a=x*16,b=y*16;
            if (!visible(x,y)) return;
            if ((1<<i)&data.mask) {
                p(a+1,b+3,14,11,'#1b4e56');p(a+4,b+4,8,8,'#45847f');p(a+5,b+11,6,1,teal);
            } else {
                p(a,b+1,16,14,'#211b2c');p(a,b+1,16,2,'#ad8585');p(a,b+13,16,2,'#5d435e');
                for(let j=2;j<16;j+=4) {p(a+j,b+2,2,11,'#8e708e');p(a+j+1,b+4,1,7,'#5f4b65');}
                p(a+6,b+6,4,4,'#e5ad76');
            }
        });
        if (data.objective && visible(...data.objective)) {
            const [x,y]=data.objective, a=x*16,b=y*16;
            // Keep the objective shape legible without glow/colour and outside the seal symbol.
            p(a+4,b-7,8,1,'#211624');p(a+5,b-6,6,2,gold);
            p(a+6,b-4,4,1,gold);p(a+7,b-3,2,1,gold);
        }
        if (data.ghost && visible(data.ghost.x,data.ghost.y)) {
            const x=data.ghost.x*16,y=data.ghost.y*16;
            p(x+3,y+13,10,2,'#83ecce9e'); p(x+1,y+14,14,1,'#80e8bf55');
            if(avatar) {
                ctx.globalAlpha=.78;ctx.filter='brightness(1.45) sepia(.7) hue-rotate(95deg)';
                ctx.drawImage(avatar,0,8*32,32,32,x-8,y-12,32,32);
                ctx.filter='none';ctx.globalAlpha=1;
            } else p(x+5,y+1,6,11,teal);
            p(x+6,y-6,4,1,teal);p(x+7,y-7,2,3,teal);
        }
        ctx.restore();
    }
    root.RendererExtensions.register('echo-vault',{layer:'ground',draw});
})(self);
