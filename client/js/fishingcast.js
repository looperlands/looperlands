define(function () {
    // Guide points in tile-local pixels for the shared held-rod animation rig.
    // Snap to the individual rod's opaque artwork, including short and oversized rods.
    const tips = {
        idle_right: [[21, -1], [21, -2]], idle_up: [[17, -3]], idle_down: [[-8, 5], [-8, 6]],
        atk_right: [[24, -11], [28, -4], [29, 6], [28, 13], [27, 16]],
        atk_up: [[-11, -9], [-3, -16], [7, -19], [17, -17], [21, -11]],
        atk_down: [[28, 17], [12, 23], [5, 23], [-9, 19], [-16, 4]]
    };
    const rodTips = new WeakMap();
    let sampler;

    function artworkTip(rod, pose, index, guide) {
        const animation = rod?.animationData[pose];
        if (!animation) return guide;
        const frame = index % animation.length, key = pose + frame;
        let cache = rodTips.get(rod);
        if (cache?.has(key)) return cache.get(key);
        const image = rod.getImage();
        if (!image) return guide;
        if (!cache) { cache = new Map(); rodTips.set(rod, cache); }
        let tip = guide;
        const w = rod.width, h = rod.height, scale = rod.dynamicNFT ? 1 : rod.scale;
        if (!sampler) sampler = document.createElement('canvas').getContext('2d', {willReadFrequently: true});
        sampler.canvas.width = w;
        sampler.canvas.height = h;
        sampler.imageSmoothingEnabled = false;
        sampler.drawImage(image, frame * w * scale, animation.row * h * scale, w * scale, h * scale, 0, 0, w, h);
        let pixels;
        try {
            pixels = sampler.getImageData(0, 0, w, h).data;
        } catch (_) {
            // Some browsers restrict canvas readback, even for visible sprite art.
            cache.set(key, guide);
            return guide;
        }
        // Aim beyond the template tip, so a longer rod pays out from its end too.
        const aimX = 2 * guide[0] - 8, aimY = 2 * guide[1] - 8;
        let nearest = Infinity;
        for (let i = 0; i < w * h; i++) {
            if (pixels[i * 4 + 3] < 160) continue; // Ignore translucent swing trails.
            const x = i % w + rod.offsetX + .5, y = Math.floor(i / w) + rod.offsetY + .5;
            const distance = (x - aimX) ** 2 + (y - aimY) ** 2;
            if (distance < nearest) { nearest = distance; tip = [x, y]; }
        }
        cache.set(key, tip);
        return tip;
    }

    function rodTip(caster, float, rod, size) {
        const dx = float.gridX - caster.gridX, dy = float.gridY - caster.gridY;
        const facing = dx ? 'right' : dy < 0 ? 'up' : 'down';
        const anim = caster.currentAnimation;
        const pose = anim?.name?.replace('_left', '_right') || 'idle_' + facing;
        const guides = tips[pose] || tips['idle_' + facing];
        const index = anim?.currentFrame.index || 0;
        const [x, y] = artworkTip(rod, pose, index, guides[index % guides.length]);
        return {x: caster.x + (caster.flipSpriteX ? size - x : x),
            y: caster.y + y + (caster.sprite?.groundOffsetY || 0)};
    }

    function frame(float, caster, rod, spriteName, size, now) {
        const tip = caster && rodTip(caster, float, rod, size);
        if (tip && now < float.landAt && (!float.launchTip || now < float.releaseAt)) {
            float.launchTip = tip;
        }
        return {
            tip, launchTip: float.launchTip, spriteName,
            gridX: float.gridX, gridY: float.gridY, isLava: float.isLava,
            releaseAt: float.releaseAt, landAt: float.landAt, biteAt: float.biteAt,
            reelAt: float.reelAt, reelDuration: float.reelDuration
        };
    }

    return {frame};
});
