// Native sprite footprints drive local wildlife reactions and camera framing.
(function (root, factory) {
    if (typeof module === 'object' && module.exports) module.exports = factory;
    else root.placeWildlife = factory(root);
})(typeof self === 'undefined' ? null : self, function (root) {
    const offsets = new Map();
    let activeMap;

    // The animation itself moves the birds. Ease off before a tighter bend,
    // leaving a pixel for rounding even at the edge of a wing or a wake.
    const clearances = new WeakMap();
    function clearance(area, points, left, top, scale) {
        const last = clearances.get(points);
        if (last && last.area === area && last.left === left && last.top === top && last.scale === scale) return last.space;
        let space = 16;
        for (let i = 0; i < points.length; i += 2) {
            const distance = root.WaterSurfaces.shore(area, left + points[i] * scale, top + points[i + 1] * scale);
            space = Math.min(space, Math.max(0, distance - 1.5));
        }
        clearances.set(points, {area, left, top, scale, space});
        return space;
    }

    // Measure against this frame's painted pixels. A duckling can be several
    // tiles away from the centre of its pond. The group moves as one.
    function avoidVisitor(e, points, now, waterArea, ahead) {
        const last = offsets.get(e.id);
        const {sprite, visitor, scale} = e;
        const swimming = sprite.avoid === 'swim';
        const radius = swimming ? 52 : 40;
        const left = e.x - sprite.frameWidth * scale / 2, top = e.y - sprite.frameHeight * scale;
        let dx = 0, dy = 0;
        if (visitor) {
            let distance = radius;
            for (let i = 0; i < points.length; i += 2) {
                const x = left + points[i] * scale - visitor.x, y = top + points[i + 1] * scale - visitor.y;
                const d = Math.hypot(x, y);
                if (d < distance) {distance = d; dx = x; dy = y;}
            }
            // Hold direction while the player passes through the original position.
            if (distance < 8 && last && Math.hypot(last.x, last.y) > 2) {dx = last.x; dy = last.y;}
            if (!dx && !dy && distance < radius) dx = 1;
            const travel = swimming ? Math.min(16, (radius - distance) * .48) : (radius - distance) * .5;
            const strength = travel / (Math.hypot(dx, dy) || 1);
            dx *= strength; dy *= strength;
        }
        const response = swimming ? 215 : 140;
        const follow = 1 - Math.exp(-Math.min(100, now - (last?.time ?? now - 16)) / (dx || dy ? response : 520));
        let x = (last?.x || 0) * (1 - follow) + dx * follow;
        let y = (last?.y || 0) * (1 - follow) + dy * follow;
        const area = visitor?.waterArea != null ? waterArea(visitor.waterArea) : last?.area;
        if (area && (x || y)) {
            let room = clearance(area, points, left, top, scale);
            for (let n = 1; ahead && n * 3 < room; n++) {
                room = Math.min(room, clearance(area, ahead(n), left, top, scale) + n * 3);
            }
            const fraction = Math.min(1, room / Math.hypot(x, y));
            x *= fraction; y *= fraction;
        }
        if (Math.abs(x) + Math.abs(y) < .25) offsets.delete(e.id);
        else offsets.set(e.id, {x, y, time: now, area});
        const movement = Math.hypot(x - (last?.x || 0), y - (last?.y || 0));
        const lift = sprite.avoid === 'hop' ? Math.min(7, movement * 6) : 0;
        return {x, y: y - lift};
    }

    function placement(e, view) {
        if (view.mapId !== activeMap) {activeMap = view.mapId; offsets.clear();}
        const scale = e.scale * view.scale;
        if (!e.react) offsets.delete(e.id);
        // World-layer bounds are native pixels. The sprite painter and photo
        // bitmap use display pixels, so only scale after culling.
        const x = e.x - view.cameraX, y = e.y - view.cameraY;
        const halfWidth = e.sprite.frameWidth * e.scale / 2;
        if (x + halfWidth < -48 || x - halfWidth > view.viewportWidth + 48 ||
            y < -48 || y - e.sprite.frameHeight * e.scale > view.viewportHeight + 48) {
            offsets.delete(e.id);
            return;
        }
        if (!view.photoSubjects && !e.visitor && !offsets.has(e.id)) return;
        return (points, left, top, ahead) => {
            if (e.react) {
                const shift = avoidVisitor(e, points, performance.now(), view.waterArea, ahead);
                left += Math.round(shift.x) * view.scale;
                top += Math.round(shift.y) * view.scale;
            }
            if (view.photoSubjects && e.id && points.length) {
                view.photoSubjects.push({id: 'fx:' + e.id, points: points.map((p, i) => (i % 2 ? top : left) + p * scale)});
            }
            return {left, top};
        };
    }
    return placement;
});
