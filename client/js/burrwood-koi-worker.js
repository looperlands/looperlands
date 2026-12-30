// The Siphon's deep pools support longfins all day. The red-crowned
// visitor only comes up into Sundew Mere's shallows in the morning.
(function (root) {
    'use strict';
    const pools = [
        [37.5,387.4,20,22,.36,0], [46.5,399.8,42,19,.45,2.4],
        [59.75,393.5,29,27,.32,4.2]
    ];
    const shallows = [[85.5,520.25,42,8,.45,Math.PI*1.35]];
    function swim(scene,view,minute,activity,out) {
        const deep = scene===11;
        const alpha = deep ? 1 : Math.max(0,Math.min(1,(15-Math.abs(510-minute))/2))*activity;
        if (!alpha || (!deep && scene!==205)) return;
        const t = view.reducedMotion ? 0 : view.parallaxTime*.001;
        let subject, nearest = Infinity;
        const routes = deep ? pools : shallows;
        for (let i=0;i<routes.length;i++) {
            const [tx,ty,rx,ry,speed,start] = routes[i];
            const phase = t*speed+start;
            const x = tx*16+rx*Math.sin(phase), y = ty*16+ry*Math.cos(phase);
            const heading = Math.atan2(-ry*Math.sin(phase),rx*Math.cos(phase));
            const distance = view.player ? Math.hypot(x-view.player.x-8,y-view.player.y-12) : Infinity;
            const visibility = alpha*Math.min(1,Math.max(0,(distance-10)/26));
            out.set([x,y,heading,visibility],i*4);
            if (visibility>.5 && distance<nearest) {
                nearest = distance;
                // The longfin extends 25 px behind its pivot, 16 ahead and
                // 12 on either side. Rotate that box into the shutter plane.
                const dx = Math.cos(heading), dy = Math.sin(heading);
                subject = {id:deep?'deep':'koi',x:x-4.5*dx,y:y-4.5*dy,
                    width:41*Math.abs(dx)+24*Math.abs(dy),height:41*Math.abs(dy)+24*Math.abs(dx)};
            }
        }
        return subject;
    }
    // A player can photograph any of the three Siphon pools.
    if (typeof module === 'object' && module.exports) module.exports = {pools};
    else root.BurrwoodKoi = {swim};
})(typeof self !== 'undefined' ? self : null);
