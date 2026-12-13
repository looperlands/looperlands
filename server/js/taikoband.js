const {performance} = require('perf_hooks');
const {Messages} = require('../../shared/js/gametypes');
const Stage = require('../../shared/js/taiko-stage');
const songs = require('../../shared/js/band-songs');

const MAX_HIT_LAG_MS = 250;
const present = player => !player.disconnected && !player.isDead && !player.isBot();
const listening = player => present(player) && Stage.inEarshot(player.x, player.y);
const send = (player, event) => player.send([Messages.BAND, event]);

class TaikoBand {
    static fromMap(world) {
        return world.id === 'world_' + Stage.mapId ? new TaikoBand(world) : null;
    }

    constructor(world, clock = () => performance.now()) {
        this.world = world;
        this.clock = clock;
        this.members = new Map();
        this.listeners = new Set();
        this.limits = new WeakMap();
        this.song = -1;
    }

    // Map insertion order keeps leadership with the longest-serving musician,
    // including when they switch instruments.
    get leader() { return this.members.values().next().value; }

    isPlaying(player) {
        return this.members.has(player) && present(player) && Stage.onStage(player.x, player.y);
    }

    snapshot(now) {
        const members = Stage.instruments.map(() => null);
        for (const [player, {slot, auto, request}] of this.members) {
            members[slot] = {id: player.id, name: String(player.name || 'Looper').slice(0, 40), auto};
            if (request !== undefined) members[slot].request = request;
        }
        return {type: 'sync', members, leader: this.leader.slot, song: this.song,
            elapsed: this.song < 0 ? 0 : now - this.origin};
    }

    sync(now, refresh = true) {
        if (!this.members.size) {
            this.song = -1;
            for (const player of this.listeners) if (!player.disconnected) send(player, {type: 'quiet'});
            this.listeners.clear();
            return;
        }
        let state;
        for (const player of Object.values(this.world.players)) {
            if (listening(player)) {
                if (!refresh && this.listeners.has(player)) continue;
                this.listeners.add(player);
                state ??= this.snapshot(now);
                send(player, {...state, own: this.members.get(player)?.slot ?? -1});
            } else if (this.listeners.delete(player) && !player.disconnected) {
                send(player, {type: 'quiet'});
            }
        }
        this.nextAudienceAt = now + 100;
    }

    release(player) {
        if (!this.members.delete(player)) return false;
        if (this.leader) delete this.leader.request;
        return true;
    }

    forget(player) {
        this.listeners.delete(player);
        if (this.release(player)) this.sync(this.clock());
    }

    tick(now = this.clock()) {
        if (!this.members.size) return;
        let changed = false;
        for (const player of this.members.keys()) {
            if (!this.isPlaying(player)) {
                this.release(player);
                changed = true;
            }
        }
        if (this.song >= 0 && now - this.origin >= songs[this.song].duration) {
            this.song = -1;
            changed = true;
        }
        if (changed || now >= this.nextAudienceAt) this.sync(now, changed);
    }

    // Keep rapid chords separate from roster changes. Neither budget resets
    // when the performer releases or changes instruments.
    allowed(player, action, now) {
        let limits = this.limits.get(player);
        if (!limits || now >= limits.until) {
            limits = {until: now + 1000, hits: 32, controls: 8};
            this.limits.set(player, limits);
        }
        return action === 'hit' ? limits.hits-- > 0 : limits.controls-- > 0;
    }

    join(player, slot, now) {
        if (!Stage.onStage(player.x, player.y)) return send(player, {type: 'error', message: 'Step onto the stage to play.'});
        if (!Stage.instruments[slot]) return;
        const member = this.members.get(player);
        if (member?.slot === slot) return;
        for (const other of this.members.values()) {
            if (other.slot === slot) return send(player, {type: 'error', message: 'That instrument is taken. Pick another.'});
        }
        if (member) member.slot = slot;
        else {
            this.world.releasePlayerAggro(player);
            player.clearTarget();
            this.members.set(player, {slot, auto: false});
        }
        this.sync(now);
    }

    play(player, {slot, auto}, key, now, elapsed) {
        let at = 0;
        if (this.song >= 0) {
            if (auto || !Number.isFinite(elapsed)) return;
            // Adjacent notes can share a lane. Resolve the player's tap against
            // our chart, allowing for the sync trip out and the tap coming back.
            const receivedAt = now - this.origin;
            at = Math.min(receivedAt, Math.max(receivedAt - MAX_HIT_LAG_MS, elapsed));
        } else if (elapsed !== 0) return;
        const note = Stage.hit(songs[this.song], slot, key, at);
        if (!note) return;
        const event = {type: 'hit', slot, pitches: note.pitches, length: note.length, at};
        for (const listener of this.listeners) {
            if (listener !== player && listening(listener)) send(listener, event);
        }
    }

    command(player, action, value, elapsed) {
        const now = this.clock();
        if (action === 'leave') {
            if (this.release(player)) this.sync(now);
            return;
        }
        if (!Number.isInteger(value) || !present(player) || this.world.players[player.id] !== player ||
            !this.allowed(player, action, now)) return;
        if (action === 'join') {
            this.tick(now);
            return this.join(player, value, now);
        }
        if (!this.isPlaying(player)) return;
        const member = this.members.get(player);
        if (action === 'hit') return this.play(player, member, value, now, elapsed);
        if (action === 'request') {
            if (this.song >= 0 || member === this.leader || (value !== -1 && !songs[value])) return;
            if ((member.request ?? -1) === value) return;
            if (value === -1) delete member.request;
            else member.request = value;
            return this.sync(now);
        }
        if (action === 'auto' && (value === 0 || value === 1)) {
            if (member.auto === !!value) return;
            member.auto = !!value;
            return this.sync(now);
        }
        if (action !== 'start' && action !== 'stop') return;
        if (member !== this.leader) return send(player, {type: 'error', message: 'Only the bandleader can start or stop songs.'});
        if (action === 'start') {
            if (this.song >= 0 || !songs[value]) return;
            this.song = value;
            this.origin = now + songs[value].countIn;
            for (const musician of this.members.values()) delete musician.request;
        } else {
            if (this.song < 0) return;
            this.song = -1;
        }
        this.sync(now);
    }
}

module.exports = TaikoBand;
