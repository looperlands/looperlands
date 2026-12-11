(function (root, factory) {
    if (typeof module === 'object' && module.exports) module.exports = factory();
    else root.NexusBowler = factory();
})(globalThis, function () {
    'use strict';
    const fallback = {src:'../../img/1/clotharmor.png', config:{
        width:32, height:32, animations:{idle_up:{row:5, length:2}, walk_up:{row:4, length:4}, atk_up:{row:3, length:5}}
    }};
    const phases = {
        idle:{advance:0, lean:0, hand:4, animation:'idle_up', frame:0},
        gather:{advance:1, lean:1, hand:7, animation:'walk_up', frame:0},
        swing:{advance:2, lean:1, hand:9, animation:'walk_up', frame:2},
        release:{advance:4, lean:2, hand:0, animation:'atk_up', frame:1},
        follow:{advance:5, lean:2, hand:0, animation:'atk_up', frame:3},
        finish:{advance:4, lean:1, hand:0, animation:'walk_up', frame:0},
        rest:{advance:3, lean:0, hand:0, animation:'idle_up', frame:0}
    };
    function pose(phase, progress, age, reduced = false) {
        if (reduced) return phase === 'roll' ? phases.rest : phases.idle;
        if (phase === 'roll') return age < 75 ? phases.release : age < 160 ? phases.follow : age < 280 ? phases.finish : phases.rest;
        if (phase === 'charge' || phase === 'pending') return progress < .55 ? phases.gather : phases.swing;
        return phases.idle;
    }
    function frame(source, name, nr) {
        const {image, config} = source;
        const {width, height, animations} = config;
        const row = animations?.[name] ?? animations?.idle_up ?? animations?.idle_down;
        if (!Number.isInteger(row?.row) || row.row < 0 || (row.row + 1) * height > image.naturalHeight ||
            !Number.isInteger(row.length) || row.length < 1 || width > image.naturalWidth) return null;
        return {x:Math.min(nr, row.length-1, Math.floor(image.naturalWidth/width)-1)*width, y:row.row*height};
    }
    function sprites() {
        const actors = new Map();
        function load(avatar) {
            const {src, config} = avatar || {};
            const {width, height} = config || {};
            if (typeof src !== 'string' || ![width, height].every(n => Number.isInteger(n) && n > 0 && n <= 1536)) return null;
            const image = new Image();
            const source = {image, config};
            // Use the same visible world sprite URL, never an address or login credential.
            image.src = src;
            return source;
        }
        const defaultSprite = load(fallback);
        function set(actorId, avatar) {
            const old = actors.get(actorId);
            // Retain the currently loaded sprite during a change of outfit.
            const same = old?.current.src === avatar?.src;
            if (same) return;
            const source = load(avatar);
            if (source) actors.set(actorId, {current:{...source, src:avatar.src}, previous:old?.current});
        }
        function clearExcept(ids) {
            for (const id of actors.keys()) if (!ids.includes(id)) actors.delete(id);
        }
        function draw(ctx, actorId, x, y, current) {
            const actor = actors.get(actorId);
            for (const source of [actor?.current, actor?.previous, defaultSprite]) {
                if (!source?.image.complete || !source.image.naturalWidth) continue;
                const f = frame(source, current.animation, current.frame);
                if (!f) continue;
                const {width, height} = source.config;
                const scale = 27 / Math.max(width, height);
                const w = Math.max(1, Math.round(width * scale)), h = Math.max(1, Math.round(height * scale));
                const bodyX = x - 5, footY = y + 18 - current.advance;
                ctx.fillStyle = '#613f3d66';
                ctx.fillRect(bodyX - 6, footY - 3, 12, 3);
                ctx.drawImage(source.image, f.x, f.y, width, height,
                    bodyX - Math.floor(w/2) + current.lean, footY - h, w, h);
                return;
            }
        }
        return {draw, set, clearExcept};
    }
    return {pose, frame, sprites};
});
