(function (factory) {
    if (typeof define === 'function' && define.amd) define(factory);
    else if (typeof module !== 'undefined') module.exports = factory();
}(function () {
    class Performance {
        constructor(song, feedback = () => {}, precise = false) {
            this.song = song;
            this.feedback = feedback;
            this.precise = precise;
            this.notes = song.notes.map(note => ({...note, grade: null, holding: false}));
            this.groups = new Map();
            for (const note of this.notes) {
                if (!this.groups.has(note.at)) this.groups.set(note.at, {notes: []});
                this.groups.get(note.at).notes.push(note);
            }
            this.maximum = this.notes.reduce((sum,n) => sum + (n.hold ? 200 : 100), 0);
            this.score = this.earned = this.streak = this.best = 0;
        }
        get multiplier() { return Math.min(4, 1 + Math.floor(this.streak / 10)); }
        get accuracy() { return Math.round(100 * this.earned / this.maximum); }
        settle(group) {
            if (group.settled || group.notes.some(n => n.grade === null)) return;
            group.settled = true;
            this.streak = !group.broken && group.notes.every(n => n.grade > 0) ? this.streak + 1 : 0;
            this.best = Math.max(this.best, this.streak);
        }
        award(grade, base, multiplier) {
            const points = base * multiplier;
            this.earned += base; this.score += points;
            this.feedback({grade, points, streak: this.streak, score: this.score});
        }
        strike(lane, time) {
            this.advance(time);
            const byDistance = this.notes.filter(n => n.lane === lane)
                .sort((a,b) => Math.abs(a.at-time) - Math.abs(b.at-time));
            if (!byDistance.length) return null;

            // The lane still has a pitch outside the scoring window. Only a timed hit owns a hold.
            const note = byDistance.find(n => n.grade === null && Math.abs(n.at-time) <= this.song.good);
            if (!note) return {pitch: byDistance[0].pitch, heldNote: null};
            const group = this.groups.get(note.at);
            group.multiplier ??= this.multiplier;
            const error = Math.abs(note.at - time);
            const perfect = error <= this.song.perfect;
            note.grade = this.precise ? this.timingPoints(error, perfect) : perfect ? 100 : 60;
            note.holding = note.hold > 0;
            this.settle(group);
            this.award(perfect ? 'Perfect' : 'Good', note.grade, group.multiplier);
            return {pitch: note.pitch, heldNote: note.holding ? note : null};
        }
        timingPoints(error, perfect) {
            // Fractional beats and the room origin can introduce sub-nanosecond rounding noise.
            if (error < 1e-6) return 100;
            if (perfect) return 100 - Math.ceil(20 * error / this.song.perfect);
            return 80 - Math.ceil(20 * (error - this.song.perfect) / (this.song.good - this.song.perfect));
        }
        lift(note, time) {
            if (!note?.holding) return;
            note.holding = false;
            if (time >= note.at + note.hold - this.song.good) this.award('Hold', 100, this.groups.get(note.at).multiplier);
            else { this.groups.get(note.at).broken = true; this.streak = 0; this.award('Early release', 0, 1); }
        }
        advance(time) {
            for (const [at, group] of this.groups) {
                if (at > time) break;
                if (!group.settled && time > at + this.song.good) {
                    for (const n of group.notes) if (n.grade === null) n.grade = 0;
                    this.settle(group);
                    this.award('Miss', 0, 1);
                }
                for (const n of group.notes) if (n.holding && time >= at + n.hold) this.lift(n, time);
            }
        }
    }
    return Performance;
}));
