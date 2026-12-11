(function(root, factory) {
    if (typeof module === 'object' && module.exports) module.exports = factory(require('./mobhealthbar-worker'), require('./attackwarning-worker'));
    else {
        if (!root.MobHealthBars) importScripts('mobhealthbar-worker.js');
        if (!root.AttackWarning) importScripts('attackwarning-worker.js');
        const renderer = factory(root.MobHealthBars, root.AttackWarning);
        root.RendererExtensions.register('combat-prototype-ground', {layer:'ground', draw:renderer.ground, backgroundEmission:renderer.backgroundEmission});
        root.RendererExtensions.register('combat-prototype', {layer:'foreground', draw:renderer.draw});
    }
})(typeof self !== 'undefined' ? self : null, function(HealthBars, Warning) {
    const healthBars = new HealthBars.Bars();
    const warningTile = Warning.tile;

    // A pair of amber ticks converges on each exposed edge. The two halves
    // only join on the server's impact phase, never on a late windup frame.
    function drawEdge(ctx, x, y, vertical, length, impact, emission) {
        if (!emission) {
            ctx.fillStyle = 'rgba(57,23,37,.82)';
            ctx.fillRect(x, y, vertical ? 3 : 12, vertical ? 12 : 3);
        }
        ctx.fillStyle = impact ? '#fff5cb' : '#ffbd50';
        const near = 1, far = 11 - length;
        if (vertical) {
            ctx.fillRect(x+1,y+near,1,length);
            ctx.fillRect(x+1,y+far,1,length);
        } else {
            ctx.fillRect(x+near,y+1,length,1);
            ctx.fillRect(x+far,y+1,length,1);
        }
    }

    function drawLane(ctx, state, view, emission = false) {
        const {lane,phase} = state;
        if (!lane?.length) return;
        const impact = phase === 'lunge' || phase === 'impact';
        const progress = phase === 'windup' ? Math.max(0, Math.min(1, 1-(state.until-state.now)/(state.windup||850))) : 1;
        const length = impact ? 5 : state.reducedMotion ? 3 : 2 + Math.min(2,Math.floor(progress*3));
        // At most nine tiles. Use the actual footprint: doors and walls can
        // remove any tile, so a rectangle around the mob would be misleading.
        const has = (x,y) => lane.some(tile=>tile.x===x && tile.y===y);
        for (const tile of lane) {
            const x = tile.x*16-view.cameraX, y = tile.y*16-view.cameraY;
            if (!emission) warningTile(ctx,x,y,progress,impact);
            if (!has(tile.x,tile.y-1)) drawEdge(ctx,x+2,y,false,length,impact,emission);
            if (!has(tile.x,tile.y+1)) drawEdge(ctx,x+2,y+13,false,length,impact,emission);
            if (!has(tile.x-1,tile.y)) drawEdge(ctx,x,y+2,true,length,impact,emission);
            if (!has(tile.x+1,tile.y)) drawEdge(ctx,x+13,y+2,true,length,impact,emission);
        }
    }

    const renderer = {
        backgroundEmission(state, view) {
            if (view.lightIntensity >= 1) return null;
            // Match the ground pass at fractional camera positions. Only
            // request the existing masked light surface for visible warnings.
            const cameraX = -Math.round(-view.cameraX), cameraY = -Math.round(-view.cameraY);
            const visible = attack => attack.lane?.some(tile => {
                const x = tile.x*16-cameraX, y = tile.y*16-cameraY;
                return x+16>0 && y+16>0 && x<view.viewportWidth && y<view.viewportHeight;
            });
            if (!visible(state) && !state.fieldAttacks?.some(visible)) return null;
            return ctx => {
                ctx.globalAlpha = 1-view.lightIntensity;
                const origin = {cameraX,cameraY};
                drawLane(ctx,state,origin,true);
                for (const attack of state.fieldAttacks || []) drawLane(ctx,attack,origin,true);
            };
        },
        ground(ctx, state, view) {
            for (const attack of state.fieldAttacks || []) renderer.ground(ctx,attack,view);
            drawLane(ctx,state,view);
            if (state.pattern === 'slam') { renderer.slamGround(ctx,state,view);return; }
            if (state.phase === 'windup') {
                const progress = Math.max(0, Math.min(1, 1-(state.until-state.now)/(state.windup||850)));
                const pulse = .5 + .5*Math.sin(state.now/45);
                const x = state.mobX+8-view.cameraX, y = state.mobY+14-view.cameraY;
                ctx.beginPath(); ctx.ellipse(x,y,7+progress*5,3+progress*2,0,0,Math.PI*2);
                ctx.fillStyle = `rgba(255,120,55,${.18+progress*.25+pulse*.12})`; ctx.fill();
                ctx.strokeStyle = '#ffcf80'; ctx.lineWidth = 1; ctx.stroke();
            }
        },
        slamGround(ctx,state,view) {
            const age=state.now-state.impactAt;
            if(!state.impactAt||age<0||age>=400)return;
            const x=state.mobX+8-view.cameraX,y=state.mobY+14-view.cameraY;
            const t=state.reducedMotion?0:age/400;
            ctx.strokeStyle=`rgba(255,209,141,${1-age/400})`;ctx.lineWidth=1;
            ctx.beginPath();ctx.ellipse(x,y,12+16*t,5+8*t,0,0,Math.PI*2);ctx.stroke();
            for(const [dx,dy] of [[-1,-1],[1,-1],[-1,1],[1,1]]){
                ctx.beginPath();ctx.moveTo(x+dx*3,y+dy*2);
                ctx.lineTo(x+dx*(9+6*t),y+dy*(5+3*t));
                ctx.lineTo(x+dx*(15+6*t),y+dy*(4+5*t));ctx.stroke();
                if(!state.reducedMotion){
                    ctx.fillStyle=`rgba(240,196,142,${(1-age/400)*.7})`;
                    ctx.fillRect(x+dx*(18+5*t),y+dy*9-5*t,2,2);
                }
            }
        },
        draw(ctx, state, view) {
            for (const attack of state.fieldAttacks || []) { ctx.save();renderer.draw(ctx,attack,view);ctx.restore(); }
            if (!state.mob) return;
            ctx.scale(view.scale || 1, view.scale || 1);
            const x=state.mobX+8-view.cameraX, y=state.mobY-25-view.cameraY;
            if (!state.ordinary) {
            healthBars.draw(ctx,state.showHealthBar ? [{id:state.mob.id||'trainer',x,y,hp:state.mob.hp,maxHp:state.mob.maxHp,width:32}] : [],
                {cameraX:0,cameraY:0,scale:1},state.now||0,state.reducedMotion);
            }
            ctx.font='6px sans-serif'; ctx.textAlign='center'; ctx.textBaseline='bottom';
            ctx.lineWidth=2; ctx.strokeStyle='#241d25'; ctx.fillStyle='#fff0ce';
            const name = Number.isFinite(state.mob.level) ? `Lv. ${state.mob.level} LUNGER` : 'LUNGER';
            if (!state.ordinary) { ctx.strokeText(name,x,y-10); ctx.fillText(name,x,y-10); }
            if (state.phase==='windup') {
                const progress=Math.max(0,Math.min(1,1-(state.until-state.now)/(state.windup||850)));
                ctx.fillStyle='#ffd183'; ctx.fillRect(x-17,y+5,34*progress,2);
                for (let i=0; i<4; i++) {
                    const rise=state.reducedMotion?8:(state.now/35+i*5)%18;
                    ctx.globalAlpha=.4+progress*.6;
                    ctx.fillRect(x-12+i*8,y+30-rise,1,2);
                }
                ctx.globalAlpha=1;
            }

        }
    };
    return renderer;
});
