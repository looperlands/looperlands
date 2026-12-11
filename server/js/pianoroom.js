const {songs, Keys, minPitch, maxPitch} = require('../../shared/js/piano');
const Types = require('../../shared/js/gametypes');

function contains(rect, player) {
    return player.x >= rect.x && player.y >= rect.y && player.x < rect.x + rect.w && player.y < rect.y + rect.h;
}

class PianoRoom {
    static fromMap(world) {
        const bench = Object.values(world.map.triggers || {}).find(t => t.minigame === 'piano');
        const room = bench && world.map.getSceneAt(bench.x, bench.y);
        return room ? new PianoRoom(world, bench, room) : null;
    }
    constructor(world, bench, room, clock = Date.now) {
        this.world = world; this.bench = bench; this.room = room; this.clock = clock;
        this.audience = new Set();
        this.queue = new Set();
        this.owner = null;
    }
    send(player, type, data = {}) { player.send([Types.Messages.PIANO, {type, ...data}]); }
    present(player, area) {
        return !player.isDead && !player.disconnected && !player.isBot() && contains(area, player);
    }
    snapshot(player, now) {
        this.send(player, 'sync', {own: player === this.owner, mode: this.mode, song: this.song,
            elapsed: now - this.origin, notes: Array.from(this.keys.notes.values(), n => ({pitch: n.pitch, at: n.at}))});
    }
    syncAudience(now, refresh = false) {
        for (const p of Object.values(this.world.players)) {
            if (p === this.owner) continue;
            if (this.present(p, this.room)) {
                if (refresh || !this.audience.has(p)) { this.audience.add(p); this.snapshot(p, now); }
            } else if (this.audience.delete(p) && !p.disconnected) this.send(p, 'quiet');
        }
    }
    start(mode, index, now) {
        this.mode = mode; this.song = index;
        this.keys = new Keys();
        this.origin = now + (mode === 'song' ? songs[index].countIn : 0);
        this.snapshot(this.owner, now);
        this.syncAudience(now, true);
        this.nextAudienceAt = now + 100;
    }
    isSeated(player) { return this.owner === player && contains(this.bench, player); }
    seat(player, now) {
        this.world.releasePlayerAggro(player);
        player.clearTarget();
        this.owner = player;
        this.limitFrom = now; this.presses = 0;
        this.waitUntil = this.queue.size ? now + 90000 : 0;
        this.send(player, 'seat');
        this.start('idle', -1, now);
        if (this.waitUntil) this.send(player, 'waiting', {remaining: 90000});
    }
    vacate(now, reason) {
        if (!this.owner) return;
        if (!this.owner.disconnected) this.send(this.owner, 'released', {reason});
        for (const p of this.audience) if (!p.disconnected) this.send(p, 'quiet');
        this.owner = null;
        this.audience.clear();
        for (const next of this.queue) {
            this.queue.delete(next);
            if (this.present(next, this.bench)) { this.seat(next, now); break; }
            if (!next.disconnected) this.send(next, 'released', {reason: 'left'});
        }
    }
    cancelTurn(player) {
        this.queue.delete(player);
        if (!this.queue.size && this.waitUntil) {
            this.waitUntil = 0;
            if (this.owner && !this.owner.disconnected) this.send(this.owner, 'no-wait');
        }
    }
    forget(player) {
        this.cancelTurn(player);
        this.audience.delete(player);
        if (player === this.owner) this.vacate(this.clock(), 'left');
    }
    tick(now = this.clock()) {
        if (!this.owner) return;
        for (const p of this.queue) if (!this.present(p, this.bench)) {
            this.cancelTurn(p);
            if (!p.disconnected) this.send(p, 'released', {reason: 'left'});
        }
        if (!this.queue.size) this.waitUntil = 0;
        if (!this.present(this.owner, this.bench)) return this.vacate(now, 'left');
        if (this.mode === 'song' && now >= this.origin + songs[this.song].duration + 350) {
            this.send(this.owner, 'finished');
            if (this.queue.size) return this.vacate(now, 'next');
            this.start('idle', -1, now);
        } else if (this.mode !== 'song' && this.waitUntil && now >= this.waitUntil) {
            return this.vacate(now, 'next');
        }
        if (now >= this.nextAudienceAt) {
            this.syncAudience(now);
            this.nextAudienceAt = now + 100;
        }
    }
    command(player, action, value) {
        const now = this.clock();
        if (action === 'leave') {
            if (player === this.owner) this.vacate(now, 'left');
            else this.cancelTurn(player);
            return;
        }
        if (!this.present(player, this.bench)) {
            if (action === 'sit') this.send(player, 'released', {reason: 'distance'});
            return;
        }
        if (action === 'sit') {
            if (!this.owner) return this.seat(player, now);
            if (this.owner === player || this.queue.has(player)) return;
            this.queue.add(player);
            if (!this.waitUntil) this.waitUntil = now + 90000;
            this.send(player, 'queued');
            this.send(this.owner, 'waiting', {remaining: Math.max(0, this.waitUntil - now)});
            return;
        }
        if (player !== this.owner) return;
        if (action === 'stop') {
            if (this.mode !== 'idle') {
                if (this.queue.size) this.vacate(now, 'next');
                else this.start('idle', -1, now);
            }
            return;
        }
        if (this.mode === 'idle') {
            if (action === 'free') this.start('free', -1, now);
            else if (action === 'song' && Number.isInteger(value) && songs[value]) this.start('song', value, now);
            return;
        }
        const at = now - this.origin;
        const sound = (type, pitch) => {
            for (const listener of this.audience) {
                if (this.present(listener, this.room)) this.send(listener, type, {pitch, at});
            }
        };
        if (action === 'pedal' && this.mode === 'free' && (value === 1 || value === 0)) {
            this.keys.pedal(value === 1, sound);
        } else if (Number.isInteger(value) && value >= minPitch && value <= maxPitch) {
            if (action === 'up') this.keys.lift(value, sound);
            if (action === 'down') {
                if (now - this.limitFrom >= 1000) { this.limitFrom = now; this.presses = 0; }
                if (++this.presses <= 40) this.keys.press(value, at, sound);
            }
        }
    }
}
module.exports = PianoRoom;
