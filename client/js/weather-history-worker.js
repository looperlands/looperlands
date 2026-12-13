// Weather on the ground outlasts the particles in the air. Depths are in [0, 1].
(function (root, factory) {
    if (typeof module === 'object' && module.exports) module.exports = factory;
    else root.createWeatherHistory = factory;
})(typeof self !== 'undefined' ? self : null, function (sample) {
    const clamp = value => Math.max(0, Math.min(1, value));
    const meltSeconds = 150;
    let wet = 0, snow = 0, lastMap, lastScene, lastTime, lastSecond;
    function settle({rain, snow: flakes}, elapsed) {
        // Rain washes snow away and fresh powder buries pools.
        wet = clamp(wet + elapsed * (rain > 0 ? rain / 14 : -1 / 55 - flakes / 8));
        snow = clamp(snow + elapsed * (flakes > 0 ? flakes / 21 : -1 / meltSeconds - rain / 16));
    }
    return function ground(mapId, config, weather, clock, time, sceneId) {
        if (lastMap !== mapId) {
            wet = snow = 0;
            lastTime = lastSecond = undefined;
            lastMap = mapId;
        }
        if (config.mode === 'cycle' || config.mode === 'weighted') {
            // Recover recent weather on first arrival or a clock scrub. During
            // normal play only new seconds are integrated, even across rooms.
            const second = Math.floor(clock / 1000);
            const resume = lastSecond === undefined && lastTime !== undefined;
            const elapsed = resume ? Math.max(0, (time - lastTime) / 1000) : 0;
            const previousWet = resume ? wet - elapsed / 55 : 0;
            const previousSnow = resume ? snow - elapsed / meltSeconds : 0;
            if (lastSecond === undefined || lastSecond > second || second - lastSecond > meltSeconds) {
                wet = snow = 0;
                lastSecond = second - meltSeconds;
            }
            for (let i = lastSecond; i < second; i++) settle(sample(config, (i + .5) * 1000), 1);
            // Seasonal overrides can leave snow behind when normal weather resumes.
            wet = Math.max(wet, previousWet);
            snow = Math.max(snow, previousSnow);
            lastSecond = second;
        } else {
            // The clock or seasonal forecast can arrive just after the first
            // frame of the map cycle. A fixed snowy destination is already
            // covered in either case. Changing fixed presets in place builds up.
            if (weather.snow > 0 && (lastTime === undefined || lastScene !== sceneId || lastSecond !== undefined)) {
                snow = 1;
                wet = 0;
            }
            lastSecond = undefined;
            const elapsed = lastTime === undefined ? 0 : (time - lastTime) / 1000;
            settle(weather, Math.max(0, elapsed));
            wet = Math.max(wet, weather.rain * .18);
            snow = Math.max(snow, weather.snow * .08);
        }
        lastScene = sceneId;
        lastTime = time;
        return {wet, snow};
    };
});
