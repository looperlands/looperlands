(function (factory) {
    if (typeof define === 'function' && define.amd) define(['../apps/bowling/rules'], factory);
    else if (typeof module === 'object' && module.exports) module.exports = factory(require('../apps/bowling/rules'));
})(function (Rules) {
    'use strict';
    const rate = 22050;
    const tau = 2 * Math.PI;
    const clamp = (x, min, max) => Math.min(max, Math.max(min, x));
    const make = (context, seconds) => context.createBuffer(1, Math.ceil(seconds * rate), rate);

    function noise(seed) {
        return () => {
            seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
            return seed / 0x80000000 - 1;
        };
    }

    function knock(into, delay, strength, index) {
        const first = Math.max(0, Math.round(delay * rate)), length = Math.min(into.length - first, .19 * rate);
        const random = noise(61031 + index * 2027), base = 276 + index * 73 % 224;
        for (let i = 0; i < length; i++) {
            const t = i / rate, phase = tau * base * t;
            const shell = Math.exp(-34 * t) * (.44 * Math.sin(phase) + .22 * Math.sin(phase * 2.64));
            const rack = .12 * Math.sin(phase * .53) * Math.exp(-48 * t);
            const crack = random() * .52 * Math.exp(-138 * t);
            into[first+i] += strength * (shell + rack + crack) * Math.min(1, t * 1700);
        }
    }

    function addPins(samples, delays) {
        // Firmer first hit, lighter off-axis pins, then two low deck/skitter sounds.
        const count = delays.length;
        if (!count) return;
        delays.forEach((time, index) => {
            const stagger = (index % 4) * .007;
            const strength = (.58 + count * .017) / (1 + index * .29);
            knock(samples, time + stagger, strength, index);
            if (index < 3) knock(samples, time + .066 + stagger, strength * .28, 12 + index);
        });
    }

    function finish(samples) {
        const ramp = .015 * rate;
        for (let i = 0; i < samples.length; i++) {
            samples[i] = Math.tanh(samples[i] * 1.15) * Math.min(i / ramp, (samples.length - i - 1) / ramp, 1);
        }
    }

    function clatter(count) {
        count = Number.isInteger(count) ? clamp(count, 0, 10) : 0;
        return context => {
            const delays = Array.from({length: count}, (_, i) => i * .027 + i % 3 * .008);
            const buffer = make(context, .21 + (delays.at(-1) ?? 0));
            const samples = buffer.getChannelData(0);
            addPins(samples, delays);
            finish(samples);
            return buffer;
        };
    }

    clatter.roll = function ({mask, release}, {pins = true} = {}) {
        return context => {
            const {frames, duration} = Rules.simulate(mask, release, true);
            const buffer = make(context, duration / 1000), samples = buffer.getChannelData(0);
            const step = Rules.stepMs / 1000;
            const delays = [];
            if (pins) frames.forEach((frame, i) => frame.pins.forEach(pin => { if (pin?.fall === 1) delays.push(i * step); }));

            // Follow the same fixed-step trajectory as the canvas, including impact deceleration.
            const random = noise(44729);
            const seams = [176, 147, 112, 90, 54, 29];
            let seam = 0, contact = 0, roughness = 0, rumble = 0, texture = 0;
            for (let i = 0; i < samples.length; i++) {
                const t = i / rate, index = Math.floor(t / step);
                const frame = frames[index];
                if (!frame) break;
                const prev = frames[index - 1]?.ball ?? {x:release.position * .25, y:Rules.startY ?? 198};
                const progress = t / step - index;
                const speed = clamp(Math.abs(frame.ball.y - prev.y) / 2.85, 0, 1);
                const y = prev.y + (frame.ball.y - prev.y) * progress;
                const x = prev.x + (frame.ball.x - prev.x) * progress;
                const gutter = clamp((Math.abs(x) - 30) / 7, 0, 1);
                const deckFade = clamp((y + 13) / 34, 0, 1);
                const launchFade = Math.min(1, t / .083);
                // Soft, broadband contact instead of a repeating rotation tone.
                const n = random();
                contact += (.12 + speed * .065) * (n - contact);
                rumble += .031 * (contact - rumble);
                texture += .091 * (contact - texture);
                if (seam < seams.length && y <= seams[seam]) {
                    roughness = (.19 + speed * .32) * (seam % 2 ? .65 : 1);
                    seam++;
                }
                roughness *= .997;
                const wood = rumble * (.95 + roughness) + (texture - rumble) * .19;
                const rail = rumble * .35 + (texture - rumble) * .06;
                const setDown = rumble * Math.exp(-34 * t) * .54;
                samples[i] = (wood * (1 - gutter) + rail * gutter + setDown) *
                    (.30 + speed * .52) * deckFade * launchFade;
            }
            addPins(samples, delays);
            finish(samples);
            return buffer;
        };
    };
    return clatter;
});
