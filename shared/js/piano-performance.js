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
            this.lanes = new Map();
            for (const note of this.notes) {
                if (!this.groups.has(note.at)) this.groups.set(note.at, {notes: []});
                this.groups.get(note.at).notes.push(note);
                if (!this.lanes.has(note.lane)) this.lanes.set(note.lane, []);
                this.lanes.get(note.lane).push(note);
            }
            this.pending = new Map(this.groups);
            this.maximum = this.notes.reduce((sum,n) => sum + (n.hold ? 200 : 100), 0);
            this.score = this.earned = this.streak = this.best = 0;
        }
        get multiplier() { return Math.min(4, 1 + Math.floor(this.streak / 10)); }
        get accuracy() { return Math.round(100 * this.earned / this.maximum); }
        get grades() {
            const totals = {perfect: 0, good: 0, missed: 0};
            for (const note of this.notes) {
                if (note.grade !== null) totals[note.rating ?? 'missed']++;
            }
            return totals;
        }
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
            const notes = this.lanes.get(lane);
            if (!notes) return null;
            // An unplayed note in reach takes priority. Otherwise sound the closest
            // pitch, even after a miss. Ties stay with the earlier note.
            let note, nearest = notes[0], distance = Infinity, error = Infinity;
            for (const candidate of notes) {
                const delta = Math.abs(candidate.at - time);
                if (delta < distance) { nearest = candidate; distance = delta; }
                if (candidate.grade === null && delta <= this.song.good && delta < error) {
                    note = candidate; error = delta;
                }
                if (candidate.at > time + this.song.good) break;
            }
            if (!note) return {pitch: nearest.pitch, heldNote: null};
            const group = this.groups.get(note.at);
            group.multiplier ??= this.multiplier;
            const perfect = error <= this.song.perfect;
            note.rating = perfect ? 'perfect' : 'good';
            note.grade = this.precise ? this.timingPoints(error, perfect) : perfect ? 100 : 60;
            note.holding = note.hold > 0;
            this.settle(group);
            this.award(perfect ? 'Perfect' : 'Good', note.grade, group.multiplier);
            return {pitch: note.pitch, heldNote: note.holding ? note : null, rating: note.rating};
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
            else {
                note.rating = 'missed';
                this.groups.get(note.at).broken = true; this.streak = 0; this.award('Early release', 0, 1);
            }
        }
        advance(time) {
            for (const [at, group] of this.pending) {
                if (at > time) break;
                if (!group.settled && time > at + this.song.good) {
                    for (const n of group.notes) if (n.grade === null) n.grade = 0;
                    this.settle(group);
                    this.award('Miss', 0, 1);
                }
                for (const n of group.notes) if (n.holding && time >= at + n.hold) this.lift(n, time);
                if (group.settled && !group.notes.some(n => n.holding)) this.pending.delete(at);
            }
        }
    }
    return Performance;
}));
