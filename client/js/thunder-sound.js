// A short, bright crack rolls into low, uneven echoes. One buffer per strike,
// generated only after Soundscape confirms that a listener can hear it.
define(function () {
    return function thunderSound(seed) {
        return context => {
            const rate = 12000;
            const random = () => {
                seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
                return seed / 4294967296;
            };
            const echo = .25 + random() * .28, roll = .95 + random() * .55;
            const buffer = context.createBuffer(1, rate * 4, rate), data = buffer.getChannelData(0);
            let crack = 0, body = 0, bass = 0, drift = 0, peak = 0;
            // Interpolate the slow envelopes to keep the main thread work small.
            const block = 120;
            let snap = 1, rumble = 1, snapStep, rumbleStep;
            for (let i = 0; i < data.length; i++) {
                if (i % block === 0) {
                    const t = (i + block) / rate;
                    snapStep = (Math.exp(-14 * t) + .42 * Math.exp(-35 * Math.abs(t - echo)) - snap) / block;
                    rumbleStep = (Math.exp(-1.25 * t) + .52 * Math.exp(-5 * Math.abs(t - echo)) +
                        .34 * Math.exp(-3.5 * Math.abs(t - roll)) - rumble) / block;
                }
                crack += .5 * (random() * 2 - 1 - crack);
                body += .145 * (crack - body);
                bass += .053 * (body - bass);
                drift += .016 * (bass - drift);
                const value = snap * (crack - body) * .42 + rumble * ((body - bass) * .68 + (bass - drift) * 3);
                data[i] = value * Math.min(1, i / (rate * .009), (data.length - 1 - i) / (rate * .3));
                peak = Math.max(peak, Math.abs(data[i]));
                snap += snapStep;
                rumble += rumbleStep;
            }
            for (let i = 0; i < data.length; i++) data[i] *= .95 / peak;
            return buffer;
        };
    };
});
