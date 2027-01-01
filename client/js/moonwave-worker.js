// An opt-in preview material. The origin stays on the map when the caster moves.
(function (root, factory) {
    if (typeof module === 'object' && module.exports) module.exports = factory();
    else root.RendererExtensions.register('moonwave', factory());
})(typeof self !== 'undefined' ? self : null, function () {
    function sample(cast, view, mapId) {
        const age = (view.healthTime - cast.start) / cast.duration;
        if (cast.mapId !== mapId || !(age >= 0 && age < 1)) return;
        const x = cast.x + Math.round(-view.cameraX), y = cast.y + Math.round(-view.cameraY);
        // Keep a still, illuminated seal without displacement or twinkling.
        if (view.reducedMotion) return [x, y, 0, 1];
        return [x, y, age, Math.min(1, age * 16, (1 - age) * 4)];
    }

    const shader = `
    float band(float d, float width) {
        return 1.0 - smoothstep(0.0, width, abs(d));
    }

    float stars(vec2 p, float t, float wake) {
        // One four-point sparkle per cell, rising in the wake of the wave.
        p.y += floor(t * 36.0);
        vec2 cell = floor(p / 19.0);
        float seed = fract(sin(dot(cell, vec2(41.3, 73.7))) * 4375.3);
        vec2 center = floor(vec2(seed, fract(seed * 26.0)) * 13.0) + 3.0;
        vec2 q = abs(mod(p, 19.0) - center);
        float glint = pow(max(0.0, sin(t * 17.0 + seed * 31.0)), 4.0);
        float crossLight = step(min(q.x, q.y), .1) * step(max(q.x, q.y), glint * 3.0);
        return (crossLight + .26 * band(length(q), 4.0)) * (.25 + glint) * wake;
    }

    vec3 worldEffect(inout ivec2 pixel) {
        vec2 local = vec2(pixel) - effectData.xy;
        vec2 plane = local * vec2(1.0, 1.55);
        float d = length(plane);
        float t = effectData.z;
        float angle = atan(plane.y, plane.x + .001);
        float radius = 30.0 + 300.0 * t * (1.3 - .3 * t);
        float ripple = sin(angle * 9.0 + t * 10.0) + sin(angle * 5.0 - t * 13.0);
        float front = d - radius - ripple * 2.0;
        float wake = smoothstep(-105.0, -16.0, front) * (1.0 - smoothstep(-16.0, 3.0, front));
        float energy = effectData.w;
        if (t > 0.0) {
            float shift = (4.0 * band(front + 4.0, 15.0) - 2.5 * band(front - 7.0, 8.0)
                - 2.0 * band(front + 21.0, 13.0)) * energy;
            pixel = clamp(pixel + ivec2(round(local * shift / max(d, 1.0))), ivec2(0), textureSize(world, 0) - 1);
        }

        vec3 ice = vec3(.51, .99, 1.0), blue = vec3(.04, .50, .98), violet = vec3(.51, .16, 1.0);
        vec3 light = ice * band(front, 2.6) + blue * (.54 * band(front, 14.0) + .22 * band(front, 34.0));
        light += violet * (.60 * band(front + 15.0 + ripple * 2.0, 3.0) + .23 * wake);
        light += vec3(.97, .97, .71) * stars(local, t, wake);

        // A rotating ring of eight diamonds marks where the pulse originated.
        float sector = mod(angle + t * 1.4 + .3927, .7854) - .3927;
        vec2 gem = abs(vec2(sin(sector), cos(sector)) * d - vec2(0.0, 26.0));
        float seal = band(d - 21.0, 1.5) + .7 * band(d - 31.0, 1.7)
            + band(gem.x * 1.5 + gem.y - 4.0, 1.6) + .28 * band(d - 26.0, 11.0);
        light += ice * seal * (1.0 - smoothstep(.26, .77, t));
        return light * energy;
    }`;

    const wgsl = `
    fn band(d: f32, width: f32) -> f32 {
        return 1.0 - smoothstep(0.0, width, abs(d));
    }

    fn stars(local: vec2f, t: f32, wake: f32) -> f32 {
        let p = local + vec2f(0, floor(t * 36.0));
        let cell = floor(p / 19.0);
        let seed = fract(sin(dot(cell, vec2f(41.3, 73.7))) * 4375.3);
        let center = floor(vec2f(seed, fract(seed * 26.0)) * 13.0) + 3.0;
        let q = abs(p - 19.0 * cell - center);
        let glint = pow(max(0.0, sin(t * 17.0 + seed * 31.0)), 4.0);
        let crossLight = step(min(q.x, q.y), .1) * step(max(q.x, q.y), glint * 3.0);
        return (crossLight + .26 * band(length(q), 4.0)) * (.25 + glint) * wake;
    }

    fn worldEffect(pixel: vec2i, effectData: vec4f) -> WorldEffect {
        let local = vec2f(pixel) - effectData.xy;
        let plane = local * vec2f(1.0, 1.55);
        let d = length(plane);
        let t = effectData.z;
        let angle = atan2(plane.y, plane.x + .001);
        let radius = 30.0 + 300.0 * t * (1.3 - .3 * t);
        let ripple = sin(angle * 9.0 + t * 10.0) + sin(angle * 5.0 - t * 13.0);
        let front = d - radius - ripple * 2.0;
        let wake = smoothstep(-105.0, -16.0, front) * (1.0 - smoothstep(-16.0, 3.0, front));
        let energy = effectData.w;
        var point = pixel;
        if (t > 0.0) {
            let shift = (4.0 * band(front + 4.0, 15.0) - 2.5 * band(front - 7.0, 8.0)
                - 2.0 * band(front + 21.0, 13.0)) * energy;
            point += vec2i(round(local * shift / max(d, 1.0)));
        }

        let ice = vec3f(.51, .99, 1.0);
        let blue = vec3f(.04, .50, .98);
        let violet = vec3f(.51, .16, 1.0);
        var light = ice * band(front, 2.6) + blue * (.54 * band(front, 14.0) + .22 * band(front, 34.0));
        light += violet * (.60 * band(front + 15.0 + ripple * 2.0, 3.0) + .23 * wake);
        light += vec3f(.97, .97, .71) * stars(local, t, wake);

        let sector = fract((angle + t * 1.4 + .3927) / .7854) * .7854 - .3927;
        let gem = abs(vec2f(sin(sector), cos(sector)) * d - vec2f(0.0, 26.0));
        let seal = band(d - 21.0, 1.5) + .7 * band(d - 31.0, 1.7)
            + band(gem.x * 1.5 + gem.y - 4.0, 1.6) + .28 * band(d - 26.0, 11.0);
        light += ice * seal * (1.0 - smoothstep(.26, .77, t));
        return WorldEffect(point, light * energy);
    }`;
    return {layer: 'material', sample, shader, wgsl};
});
