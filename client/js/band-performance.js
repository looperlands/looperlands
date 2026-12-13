(function (factory) {
    if (typeof define === 'function' && define.amd) define(factory);
    else if (typeof module !== 'undefined') module.exports = factory();
}(function () {
    // Feedback belongs to the musician. It never gates the sound or awards game rewards.
    const windowMs = 190;
    class BandPerformance {
        static get windowMs() { return windowMs; }

        constructor() {
            this.hits = this.misses = this.perfect = this.streak = this.best = 0;
            this.part = null;
        }

        follow(part, time) {
            if (part === this.part) return;
            this.part = part;
            this.streak = 0;
            this.next = 0;
            // Do not count the previous musician's notes or the automatic backing.
            while (part && part[this.next]?.at < time) this.next++;
        }

        advance(time) {
            if (!this.part) return false;
            const start = this.next;
            while (this.part[this.next]?.at < time - windowMs) this.next++;
            if (this.next === start) return false;
            this.misses += this.next - start;
            this.streak = 0;
            return true;
        }

        tap(note, time) {
            if (!this.part || Math.abs(time - note.at) > windowMs) return;
            const index = this.part.indexOf(note, this.next);
            if (index < 0) return;
            // When fast notes overlap, hitting the next one closes the previous one.
            if (index > this.next) {
                this.misses += index - this.next;
                this.streak = 0;
            }
            this.next = index + 1;
            this.hits++;
            this.best = Math.max(this.best, ++this.streak);
            if (Math.abs(time - note.at) <= 75) {
                this.perfect++;
                return 'Perfect!';
            }
            return time < note.at ? 'Early' : 'Late';
        }
    }
    return BandPerformance;
}));
