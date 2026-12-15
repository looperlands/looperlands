// Both Relay maps render the feedback at native resolution in the ground pass.
// Extend the side lights past the player's boots so a held plate stays readable.
(function (root, factory) {
    if (typeof module === 'object' && module.exports) module.exports = factory();
    else root.RelayPlates = factory();
})(typeof self === 'undefined' ? null : self, function () {
    function underfoot(view,i,j) {
        return Math.round(view.player.x/16)===i && Math.round(view.player.y/16)===j;
    }

    function occupied(view,contacts,i,j) {
        return underfoot(view,i,j) || contacts?.some(([x,y]) => x===i && y===j);
    }

    function light(ctx,view,i,j,color) {
        const x=i*16+8, y=j*16+8;
        const ink='#0b081b';
        const pulse=view.reducedMotion ? 0 : Math.round(1+Math.sin(view.parallaxTime/135));
        function rect(dx,dy,w,h,tint) {
            ctx.fillStyle=tint;
            ctx.fillRect(x+dx,y+dy,w,h);
        }
        // The two plungers travel inwards. Their lower edge stays lit between pulses.
        for (const side of [-1,1]) {
            const u=side*12;
            rect(u-2,-5,5,12,ink);
            rect(u-1,-4,3,10,color);
            rect(u-1,-3+pulse,3,3,'#ffffff');
            rect(side*10-2,5,5,4,ink);
            rect(side*10-1,5,3,3,color);
        }
        rect(-8,8,17,4,ink);
        rect(-7,9,15,2,color);
        rect(-3,9,7,1,'#ffffff');
    }

    return {underfoot, occupied, light};
});
