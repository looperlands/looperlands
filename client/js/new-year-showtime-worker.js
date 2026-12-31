// The accelerated game day is shared by the beach performance and its distant spectators.
(function (root, factory) {
    if (typeof module === 'object' && module.exports) module.exports = factory();
    else if (typeof define === 'function' && define.amd) define(factory);
    else root.NewYearShowTime = factory();
})(typeof self !== 'undefined' ? self : null, function () {
    const duration = 90000;
    function elapsed(worldTime, dayDuration) {
        if (!Number.isFinite(worldTime) || !Number.isFinite(dayDuration) || dayDuration <= 0) return null;
        const dayTime = ((worldTime % dayDuration) + dayDuration) % dayDuration;
        const age = dayTime - dayDuration * 20 / 24;
        return age >= 0 && age < duration ? age : null;
    }
    const openingRocket = Object.freeze({
        effect: 'explosions/firework-rocket', palette: 'gold', scale: .34, seed: 27, duration: 3800,
    });
    const lanternCount = 12;
    const middle = lanternCount * 8;
    function atBeach(shore, sceneId) {
        return shore?.sceneId != null && String(sceneId) === String(shore.sceneId) &&
            Number.isFinite(shore.x) && Number.isFinite(shore.y);
    }

    // Scale around the middle of the shoreline on smaller views. Both the
    // renderer and spatial audio use this launch origin in world tiles.
    function beachLayout(shore, width, height) {
        const scale = Math.min(1, width / 480, height / 224);
        return {x: shore.x + middle * (1 - scale) / 16, y: shore.y + 1 + 3 * scale, scale};
    }

    // One score for the renderer and positional sound. Times are in milliseconds,
    // horizontal offsets and burst heights in world pixels from the waterline.
    function shot(at, shape, palette, x, height, radius, seed = at) {
        const burstAt = shape === 'palm' || shape === 'willow' ? 1050 : 850;
        const launchX = Math.round(middle + (x - middle) * .58);
        return {at, shape, palette, launchX, x, height, radius, burstAt, seed,
            duration: burstAt + (shape === 'willow' ? 3500 : 2800)};
    }
    const shots = [
        // The gold palm and its turquoise answer give way to a double ring.
        shot(6000, 'palm', openingRocket.palette, 22, 111, 84, openingRocket.seed),
        shot(11500, 'shell', 'cyber', 160, 125, 83),
        shot(15100, 'shell', 'ice', 43, 95, 55),
        shot(16700, 'ring', 'arcane', 112, 125, 79),
        shot(20900, 'palm', 'gold', 96, 123, 94),
        shot(21700, 'shell', 'neon', -8, 89, 49),
        shot(22000, 'shell', 'neon', 200, 89, 49),

        // Pairs trade sides, then break into a three-colour fan.
        shot(27000, 'ring', 'gold', 140, 103, 58),
        shot(28900, 'shell', 'cyber', -6, 132, 71),
        shot(29700, 'shell', 'ice', 62, 92, 54),
        shot(31400, 'palm', 'arcane', 125, 125, 75),
        shot(35100, 'shell', 'ice', 198, 132, 71),
        shot(35900, 'ring', 'cyber', 130, 92, 54),
        shot(37600, 'palm', 'neon', 67, 125, 75),
        shot(42000, 'palm', 'neon', 0, 104, 72),
        shot(42400, 'palm', 'arcane', 192, 104, 72),
        shot(43000, 'ring', 'gold', 96, 129, 78),
        shot(46700, 'shell', 'ice', 12, 103, 55),
        shot(47000, 'shell', 'ice', 180, 103, 55),
        shot(47400, 'willow', 'gold', 96, 132, 96),

        // A pause over the water, then an ice-blue sweep and a return in pink.
        shot(55700, 'palm', 'ice', -18, 92, 58),
        shot(56700, 'shell', 'cyber', 20, 109, 55),
        shot(57500, 'ring', 'ice', 58, 130, 62),
        shot(58500, 'shell', 'cyber', 96, 139, 70),
        shot(59700, 'ring', 'ice', 134, 130, 62),
        shot(60600, 'shell', 'cyber', 172, 109, 55),
        shot(61400, 'palm', 'ice', 210, 92, 58),
        shot(64500, 'palm', 'neon', 196, 96, 60),
        shot(65800, 'shell', 'arcane', 137, 132, 77),
        shot(67000, 'shell', 'neon', 55, 132, 77),
        shot(67900, 'palm', 'arcane', -4, 96, 60),
        shot(69000, 'willow', 'neon', 96, 135, 91),

        // Accelerate into a wide gold curtain that parts around the duck.
        shot(74800, 'palm', 'gold', 4, 109, 81),
        shot(75400, 'palm', 'ice', 188, 109, 81),
        shot(76000, 'ring', 'arcane', 96, 122, 85),
        shot(77800, 'shell', 'neon', 26, 127, 74),
        shot(78500, 'shell', 'gold', 166, 125, 76),
        shot(79300, 'ring', 'cyber', 56, 95, 61),
        shot(80200, 'ring', 'neon', 136, 95, 61),
        shot(80900, 'palm', 'arcane', 96, 132, 94),
        shot(81900, 'shell', 'ice', 32, 126, 67),
        shot(82200, 'shell', 'cyber', 160, 126, 67),
        shot(82900, 'shell', 'neon', -23, 95, 69),
        shot(83100, 'shell', 'arcane', 215, 95, 69),
        shot(83200, 'willow', 'gold', 96, 126, 104)
    ];
    return {duration, elapsed, openingRocket, shots, atBeach, beachLayout, lanternCount};
});
