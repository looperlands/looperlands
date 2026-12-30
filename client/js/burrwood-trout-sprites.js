define([], function () {
    // The original 48px artwork paints both splashes on a single waterline.
    // These limits in map tiles leave room for the whole 35px wake between
    // the painted banks. The authored trout4 marker itself is on land.
    const waterlines = {
        trout0: [77.5, 123.75, 81.5, 124.25],
        trout1: [90.5, 126.75, 95.5, 126.75],
        trout2: [133.5, 84.5, 141.5, 86.5],
        trout3: [12.5, 121.5, 14.75, 122.75],
        trout4: [132, 393.6, 132.5, 397.5],
        trout5: [42.5, 390.625, 48.25, 390.75]
    };

    return function placeTrout(effect, seed) {
        if (!Object.hasOwn(waterlines, effect.id)) return;
        // The server-synced cycle seed stays fixed through the last splash.
        const choice = Math.imul(seed ^ (seed >>> 16), 0x9e3779b1);
        const [left, top, right, bottom] = waterlines[effect.id];
        effect.x = Math.round(16 * (left + (right - left) * (choice >>> 16) / 65536));
        effect.y = Math.round(16 * (top + (bottom - top) * (choice & 65535) / 65536)) + 16;
    };
});
