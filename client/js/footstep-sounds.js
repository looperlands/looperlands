define(function () {
    'use strict';
    // Each surface occupies eight consecutive 280 ms clips in the same mono WAV.
    const surfaces = ['ground', 'rug', 'soil', 'grass', 'sand', 'snow', 'water', 'wood', 'stone'];
    const takes = 8, duration = .28;

    return class FootstepSounds {
        constructor(soundscape) {
            this.soundscape = soundscape;
            this.pools = new Map();
            this.nextStep = 0;
            this.light = false;
        }

        play(material) {
            const context = this.soundscape.context;
            if (context?.state !== 'running' || context.currentTime < this.nextStep) return;
            const buffer = this.soundscape.recording('bootsteps', 'audio/sounds/bootsteps.wav');
            if (!buffer) return;

            const surface = Math.max(0, surfaces.indexOf(material));
            if (!this.pools.has(surface)) {
                this.pools.set(surface, {order: Array.from({length: takes}, (_, i) => i), unheard: takes});
            }
            const pool = this.pools.get(surface);
            // Play every take once, then keep the last four out of the draw.
            const choices = pool.unheard || takes / 2;
            const index = Math.floor(Math.random() * choices);
            const offset = (surface * takes + pool.order[index]) * duration;
            const clip = {offset, duration, rate: .94 + Math.random() * .12};
            const gain = (this.light ? .18 : .23) * (.84 + Math.random() * .32);
            const voice = this.soundscape.playCue(() => buffer, {gain, pan: 0}, {clip});
            if (!voice) return;

            const [played] = pool.order.splice(index, 1);
            pool.order.push(played);
            if (pool.unheard) pool.unheard--;
            // Visual marks arrive as often as every 90 ms. Skip surplus marks
            // without queuing a sound that could play after movement stops.
            this.nextStep = context.currentTime + .33;
            this.light = !this.light;
        }
    };
});
