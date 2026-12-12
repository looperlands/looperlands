const {sendRecordReceipt} = require('./minigamerecordreceipt');
const {randomUUID} = require('crypto');
const {performance} = require('perf_hooks');
const {songs, Keys, scoreBoard, minPitch, maxPitch} = require('../../shared/js/piano');
const Performance = require('../../shared/js/piano-performance');
const {modes, allowsVariants, chartFor, scoreScale} = require('../../shared/js/piano-difficulty');
const rankedActions = new Map([['ranked-song', 'normal'], ['ranked-beginner', 'beginner'], ['ranked-expert', 'expert']]);
const practiceActions = new Map([['practice', 'normal'], ['practice-beginner', 'beginner'], ['practice-expert', 'expert']]);
const Types = require('../../shared/js/gametypes');
const MAX_SCORE_SYNC_DELAY = 175;

function contains(rect, player) {
    return player.x >= rect.x && player.y >= rect.y && player.x < rect.x + rect.w && player.y < rect.y + rect.h;
}

class PianoRoom {
    static fromMap(world) {
        const bench = Object.values(world.map.triggers || {}).find(t => t.minigame === 'piano');
        const room = bench && world.map.getSceneAt(bench.x, bench.y);
        return room ? new PianoRoom(world, bench, room) : null;
    }
    constructor(world, bench, room, clock = () => performance.now()) {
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
            elapsed: now - this.origin, ...(player === this.owner && this.ranked ? {ranked: true} : {}),
            ...(this.practice ? {practice: true} : {}),
            ...(this.difficulty !== 'normal' ? {difficulty: this.difficulty} : {}),
            notes: Array.from(this.keys.notes.values(), n => ({pitch: n.pitch, at: n.at}))});
    }
    syncAudience(now, refresh = false) {
        for (const p of Object.values(this.world.players)) {
            if (p === this.owner) continue;
            if (this.present(p, this.room)) {
                if (refresh || !this.audience.has(p)) { this.audience.add(p); this.snapshot(p, now); }
            } else if (this.audience.delete(p) && !p.disconnected) this.send(p, 'quiet');
        }
    }
    start(mode, index, now, {ranked = null, practice = false, difficulty = ranked?.difficulty ?? 'normal'} = {}) {
        this.mode = mode; this.song = index; this.ranked = ranked;
        this.difficulty = difficulty; this.practice = practice;
        this.chart = mode === 'song' ? chartFor(songs[index], difficulty, practice) : null;
        if (mode !== 'idle') this.lastRankedId = ranked?.id ?? null;
        this.keys = new Keys();
        this.origin = now + (this.chart?.countIn ?? 0);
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
        this.send(player, 'seat', {canRank: !!player.nftId, chartVariants: true, practice: true});
        this.start('idle', -1, now);
        if (this.waitUntil) this.send(player, 'waiting', {remaining: 90000});
    }
    vacate(now, reason) {
        if (!this.owner) return;
        if (!this.owner.disconnected) this.send(this.owner, 'released', {reason});
        for (const p of this.audience) if (!p.disconnected) this.send(p, 'quiet');
        this.owner = null;
        this.ranked = null;
        this.lastRankedId = null;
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
        if (this.songEnded(now)) {
            this.finish(now);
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
    songEnded(now) {
        return this.mode === 'song' && now >= this.origin + this.chart.duration + 350 + (this.ranked?.delay ?? 0);
    }
    finish(now) {
        const owner = this.owner, ranked = this.ranked;
        this.ranked = null;
        if (!ranked) { this.send(owner, 'finished'); return; }
        const {id, nftId, wallet, platform, judge, board, difficulty, scale} = ranked;
        judge.advance(now - this.origin - (ranked.delay ?? 0));
        const {accuracy, best, earned, maximum, streak, groups} = judge;
        const score = Math.round(judge.score * scale);
        this.send(owner, 'finished', {id, board, difficulty, score, accuracy, best, grades: judge.grades,
            perfect: earned === maximum, fullCombo: streak === groups.size});
        if (!score) {
            this.send(owner, 'score-result', {id, status: 'empty'});
            return;
        }
        const report = status => { if (!owner.disconnected) this.send(owner, 'score-result', {id, status}); };
        Promise.resolve().then(() => platform.recordMinigameScore(board, id, nftId, score, wallet, {difficulty}))
            .then(receipt => {
                report(receipt?.accepted === true ? 'saved' : 'unavailable');
                if (this.owner === owner && this.lastRankedId === id) sendRecordReceipt(owner, board, id, score, receipt);
            }, () => report('unavailable'));
    }
    startSong(player, action, index, now, platform) {
        const difficulty = practiceActions.get(action) ?? rankedActions.get(action);
        if (!difficulty) return;
        if (difficulty !== 'normal' && !allowsVariants(songs[index])) return;
        if (practiceActions.has(action)) {
            this.start('song', index, now, {practice: true, difficulty});
            return;
        }
        if (!player.nftId || typeof platform?.recordMinigameScore !== 'function') {
            this.start('song', index, now);
            return;
        }
        const ranked = {id: randomUUID(), nftId: player.nftId, wallet: player.walletId, platform, board: scoreBoard(index),
            difficulty, scale: scoreScale(songs[index], difficulty),
            judge: new Performance(chartFor(songs[index], difficulty), undefined, true), lanes: new Map(), started: now};
        this.start('song', index, now, {ranked});
    }
    canPress(now) {
        if (now - this.limitFrom >= 1000) { this.limitFrom = now; this.presses = 0; }
        return ++this.presses <= 40;
    }
    playRanked(action, lane, now, at, sound) {
        if (!Number.isInteger(lane) || lane < 0 || lane >= modes[this.ranked.difficulty].lanes) return;
        const {judge, lanes} = this.ranked;
        if (!['lane-up', 'lane-down'].includes(action)) return;
        this.ranked.delay ??= 0;
        const judgedAt = at - this.ranked.delay;
        if (action === 'lane-up') {
            const note = lanes.get(lane);
            if (!note) return;
            lanes.delete(lane);
            judge.lift(note.heldNote, judgedAt);
            if (![...lanes.values()].some(other => other.pitch === note.pitch)) this.keys.lift(note.pitch, sound);
        } else if (action === 'lane-down' && !lanes.has(lane) && this.canPress(now)) {
            const note = judge.strike(lane, judgedAt);
            if (!note) return;
            lanes.set(lane, note);
            this.keys.press(note.pitch, at, sound);
        }
    }
    command(player, action, value, platform) {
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
        if (this.songEnded(now)) { this.tick(now); return; }
        if (action === 'stop') {
            if (this.mode !== 'idle') {
                if (this.queue.size) this.vacate(now, 'next');
                else this.start('idle', -1, now);
            }
            return;
        }
        if (this.mode === 'idle') {
            if (action === 'free') this.start('free', -1, now);
            else if (Number.isInteger(value) && songs[value]) {
                if (action === 'song') this.start('song', value, now);
                else this.startSong(player, action, value, now, platform);
            }
            return;
        }
        const at = now - this.origin;
        const sound = (type, pitch) => {
            for (const listener of this.audience) {
                if (this.present(listener, this.room)) this.send(listener, type, {pitch, at});
            }
        };
        if (this.ranked) {
            if (action === 'score-ready' && value === 0 && this.ranked.delay === undefined) {
                // The client mirrors the game clock on receipt of sync. Bound the observed round trip
                // and lock it once, before notes are playable, instead of trusting event timestamps.
                this.ranked.delay = at < 0 ? Math.min(MAX_SCORE_SYNC_DELAY, now - this.ranked.started) : 0;
                return;
            }
            this.playRanked(action, value, now, at, sound);
        } else if (action === 'pedal' && this.mode === 'free' && (value === 1 || value === 0)) {
            this.keys.pedal(value === 1, sound);
        } else if (Number.isInteger(value) && value >= minPitch && value <= maxPitch) {
            if (action === 'up') this.keys.lift(value, sound);
            if (action === 'down' && this.canPress(now)) this.keys.press(value, at, sound);
        }
    }
}
module.exports = PianoRoom;
