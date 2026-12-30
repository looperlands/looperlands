// Follow local footsteps before the MOVE round trip. Only server positions can
// complete a puzzle, start an ice slide or move a distant player's cargo.
(function (root, factory) {
    if (typeof module === 'object' && module.exports) module.exports = factory;
    else root.createRelayLoadMotion = factory;
})(typeof self === 'undefined' ? null : self, function createRelayLoadMotion({allow, ice = false} = {}) {
    const same = (a,b) => a[0]===b[0] && a[1]===b[1];
    const distance = (a,b) => Math.abs(a[0]-b[0])+Math.abs(a[1]-b[1]);
    let version, confirmed, position, previous, pending, slide;

    function contact(from, player, floor) {
        const [x,y]=player;
        const dx=Math.sign(x-previous[0]), dy=Math.sign(y-previous[1]);
        if (distance(player,previous)>1 || Math.abs(dx)+Math.abs(dy)!==1) return;
        if (dx ? y!==from[1] : x!==from[0]) return;
        const gap=(from[0]-x)*dx+(from[1]-y)*dy;
        if (gap<0 || gap>=1) return;
        const to=[from[0]+dx,from[1]+dy];
        if (!allow || allow(from,to,floor)) return {from,to,dx,dy};
    }

    function glide(origin,now,length) {
        return {origin,from:position,start:now,duration:ice ? 125+70*(length-1) : 120};
    }

    return function sample(tile, cycle, view, now) {
        const player=[view.player.x/16,view.player.y/16];
        if (!confirmed || version!==cycle || view.reducedMotion) {
            version=cycle;
            previous=player;
            confirmed=position=tile;
            pending=slide=null;
            return tile;
        }

        if (!same(tile,confirmed)) {
            const length=distance(tile,confirmed);
            const straight=tile[0]===confirmed[0] || tile[1]===confirmed[1];
            // Acknowledgements for this or the previous stride must not replay it.
            if (pending && ice && length>1 && straight && same(confirmed,pending.from) &&
                    distance(pending.to,tile)===length-1) {
                pending.coast=true;
            } else if (!pending || (!same(tile,pending.from) && !same(tile,pending.to))) {
                pending=null;
                slide=straight && (length===1 || ice) ? glide(confirmed,now,length) : null;
            }
            confirmed=tile;
        }

        const origin=pending?.to ?? slide?.origin ?? tile;
        const push=!pending?.coast && contact(origin,player,view.sources?.walkable);
        previous=player;
        if (push) {
            const coast=ice && slide && distance(origin,tile)>1 && distance(push.to,tile)===distance(origin,tile)-1;
            pending={...push,start:now,coast};
            slide=null;
        }

        if (pending) {
            const {from,to,dx,dy,coast}=pending;
            const f=1+(player[0]-from[0])*dx+(player[1]-from[1])*dy;
            if (now-pending.start<400 && f>=0) {
                if (f<1) return position=[from[0]+dx*f,from[1]+dy*f];
                if (!coast && !same(tile,to)) return position=to;
                position=to;
            }
            // On ice the confirmed destination can be several tiles ahead. Carry
            // on from the visible point, never from the previous network target.
            if (ice && !same(position,tile)) slide=glide(null,now,distance(position,tile));
            pending=null;
        }
        if (slide) {
            const f=(now-slide.start)/slide.duration;
            if (f<1) return position=slide.from.map((v,i)=>v+(tile[i]-v)*f);
            slide=null;
        }
        return position=tile;
    };
});
