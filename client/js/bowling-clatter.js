define(function () {
    // Lacquered wood: a short noisy attack, two resonances, then lighter secondary taps.
    const clips = new Map();
    return function clatter(count) {
        const taps = Math.min(7, Math.max(1, count));
        return context => {
            if (clips.has(taps)) return clips.get(taps);
            const rate = 22050, clip = context.createBuffer(1, Math.ceil((.19 + taps * .036) * rate), rate);
            const data = clip.getChannelData(0);
            for (let k = 0; k < taps; k++) {
                const start = Math.round(rate * (.033 * k + (k % 3) * .008));
                const pitch = 328 + (k * 97) % 470;
                for (let i = start; i < data.length; i++) {
                    const t = (i-start)/rate, wave = 2*Math.PI*pitch*t;
                    const knock = Math.exp(-34*t) * (.58*Math.sin(wave) + .25*Math.sin(wave*2.72));
                    const crack = (Math.random()*2-1)*.46*Math.exp(-170*t);
                    data[i] += (knock+crack) * Math.min(1,t*1100) / (1+k*.31);
                }
            }
            clips.set(taps, clip);
            return clip;
        };
    };
});
