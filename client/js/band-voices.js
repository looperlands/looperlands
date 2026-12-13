define(function () {
    'use strict';

    // A string's bright pick attack fades faster than its body. The electric
    // piano has a slightly inharmonic tine that rings over a softer fundamental.
    const guitar = [
        {partials: [1, .52, .31, .12, -.07, -.09, -.04], level: .16, attack: .004, decay: .95, bend: 13},
        {partials: [0, .28, .5, .47, .12, -.25, -.28, -.17, 0, .1], level: .072, attack: .001, decay: .075, bend: 28}
    ];
    const bass = [
        {partials: [1, .42, .2, .08, .03], level: .19, attack: .006, decay: .75, bend: 19},
        {partials: [0, .3, .46, .33, .24, .16, .08], level: .07, attack: .002, decay: .052, bend: 29}
    ];
    const keys = [
        {partials: [1, .09, .035], level: .14, attack: .009, decay: 1.65},
        {partials: [1, .18], ratio: 2.992, level: .045, attack: .003, decay: .22}
    ];
    const instruments = [guitar, bass, null, keys];
    const caches = new WeakMap();

    function tone(ctx, output, cache, layer, frequency, volume, start, length) {
        if (!cache.has(layer)) {
            const sine = Float32Array.from([0, ...layer.partials]);
            cache.set(layer, ctx.createPeriodicWave(new Float32Array(sine.length), sine));
        }
        const oscillator = ctx.createOscillator(), envelope = ctx.createGain();
        oscillator.setPeriodicWave(cache.get(layer));
        oscillator.frequency.value = frequency * (layer.ratio || 1);
        if (layer.bend) {
            oscillator.detune.setValueAtTime(layer.bend, start);
            oscillator.detune.exponentialRampToValueAtTime(.1, start + .08);
        }
        const level = layer.level * volume;
        const sustain = Math.min(length, 6 * layer.decay);
        const end = start + sustain + .11;
        envelope.gain.setValueAtTime(0, start);
        envelope.gain.linearRampToValueAtTime(level, start + layer.attack);
        envelope.gain.exponentialRampToValueAtTime(level * Math.exp(-sustain / layer.decay), start + sustain);
        envelope.gain.exponentialRampToValueAtTime(.00001, end);
        oscillator.connect(envelope);
        envelope.connect(output);
        oscillator.onended = () => { oscillator.disconnect(); envelope.disconnect(); };
        oscillator.start(start);
        oscillator.stop(end);
    }

    // One-shot kit samples are rendered once, only when that pad is first hit.
    const tau = 2 * Math.PI;
    function drumHead(t, hz, drop, decay) {
        const phase = tau * (hz * t + drop * .022 * (1 - Math.exp(-t / .022)));
        return (Math.sin(phase) + .17 * Math.sin(phase * 1.58)) * Math.exp(-t / decay);
    }
    function cymbal(t, air, decay) {
        const shimmer = Math.sin(tau * 3647 * t) + Math.sin(tau * 5071 * t) + Math.sin(tau * 7283 * t);
        return (air + .075 * shimmer) * Math.exp(-t / decay);
    }
    function clap(t, mid) {
        const slap = t < .036 ? Math.exp(-(t % .012) * 260) : Math.exp(-(t - .036) * 23);
        return mid * slap;
    }
    const kit = [
        {length: .46, peak: .24, hit: (t, mid) => drumHead(t, 51, 132, .087) + .32 * mid * Math.exp(-360 * t)},
        {length: .28, peak: .23, hit: (t, mid, air) => .48 * drumHead(t, 182, 63, .035) + (mid + .34 * air) * Math.exp(-19 * t)},
        {length: .09, peak: .12, hit: (t, mid, air) => cymbal(t, air, .016)},
        {length: 1.25, peak: .18, hit: (t, mid, air) => cymbal(t, air + .54 * mid, .29)},
        {length: .48, peak: .22, hit: (t, mid) => drumHead(t, 98, 56, .092) + .46 * mid * Math.exp(-130 * t)},
        {length: .38, peak: .22, hit: (t, mid) => drumHead(t, 151, 81, .073) + .46 * mid * Math.exp(-130 * t)},
        {length: .3, peak: .2, hit: clap},
        {length: .46, peak: .14, hit: (t, mid, air) => cymbal(t, air, .089)}
    ];

    function drumSample(ctx, pad) {
        const rate = 24000;
        const buffer = ctx.createBuffer(1, Math.ceil(pad.length * rate), rate);
        const data = buffer.getChannelData(0);
        let low = 0, mid = 0, peak = 0;
        for (let i = 0; i < data.length; i++) {
            const noise = Math.random() * 2 - 1;
            low += .21 * (noise - low);
            mid += .72 * (noise - mid);
            const fade = Math.min(1, i / 24, (data.length - 1 - i) / 240);
            data[i] = pad.hit(i / rate, mid - low, noise - mid) * fade;
            peak = Math.max(peak, Math.abs(data[i]));
        }
        const scale = pad.peak / peak;
        for (let i = 0; i < data.length; i++) data[i] *= scale;
        return buffer;
    }

    return function play(context, outputNode, slot, pitches, lengthMs, whenSeconds = context.currentTime) {
        if (!caches.has(context)) caches.set(context, new Map());
        const cache = caches.get(context);
        const start = Math.max(context.currentTime, whenSeconds);
        if (slot === 2) {
            const pad = kit[pitches[0]];
            if (!cache.has(pad)) cache.set(pad, drumSample(context, pad));
            const source = context.createBufferSource();
            source.buffer = cache.get(pad);
            source.connect(outputNode);
            source.onended = () => source.disconnect();
            source.start(start);
            return;
        }
        const length = Math.max(.035, Math.min(6, lengthMs / 1000));
        const volume = 1 / pitches.length ** .73;
        for (const pitch of pitches) {
            const frequency = 440 * 2 ** ((pitch - 69) / 12);
            for (const layer of instruments[slot]) {
                tone(context, outputNode, cache, layer, frequency, volume, start, length);
            }
        }
    };
});
