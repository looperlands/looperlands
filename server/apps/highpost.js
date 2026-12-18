const { highPostPosition } = require('../../shared/js/cabinet-cues');
const { Messages } = require('../../shared/js/gametypes');
const { contains } = require('../../shared/js/gameplayzones');
const { HighPostRules, score } = require('./highpost-rules');
const { highPostBoard, boards } = require('../js/minigameboards');
const { startSettlement, settle } = require('./highpost-score');

const MATCH_MS = 5 * 60_000;
const REJOIN_MS = 60_000;
const REVEAL_MS = 1_100;

function tableOwner(player) {
    const wallet = typeof player.walletId === 'string' ? player.walletId.trim().toLowerCase().split(':')[0] : '';
    const nft = typeof player.nftId === 'string' ? player.nftId.trim() : '';
    return wallet && nft ? {wallet, nft} : null;
}

function sameTableOwner(seat, player) {
    const owner = tableOwner(player);
    return !!owner && seat?.owner?.wallet === owner.wallet && seat.owner.nft === owner.nft;
}


class HighPostTable {
    static fromMap(world) {
        const trigger = Object.values(world.map.triggers || {}).find(entry => entry.minigame === 'highpost');
        if (!trigger) return null;
        return new HighPostTable(trigger, Date.now, () => {
            const room = world.map.getSceneAt(trigger.x, trigger.y);
            if (!room) return;
            for (const listener of Object.values(world.players)) {
                if (listener.hasEnteredGame && !listener.isDead && !listener.disconnected && !listener.isBot() &&
                    highPostPosition(trigger.x, trigger.y, trigger.w, listener.x, listener.y).gain > 0 &&
                    world.map.getSceneAt(listener.x, listener.y) === room) {
                    listener.send([Messages.CABINET_CUE, trigger.id, 'reveal', 2]);
                }
            }
        });
    }

    constructor(trigger, clock = Date.now, onReveal) {
        this.onReveal = onReveal;
        this.trigger = trigger;
        this.clock = clock;
        this.reset();
    }

    reset() {
        this.seats = [null, null];
        this.spectators = new Set();
        this.game = null;
        this.deadline = 0;
        this.nextFlip = 0;
        this.cpuReadyAt = 0;
        this.draws = new Set();
        this.rematches = new Set();
        this.settlement = null;
    }

    allowed(p) {
        return p.hasEnteredGame && !p.isDead && !p.disconnected && !p.isBot() && !!p.sessionId &&
            contains(this.trigger, p.x, p.y);
    }

    send(p, state) {
        p.send([Messages.HIGHPOST, state]);
    }

    snapshot(seat) {
        const active = this.game?.snapshot(seat) ?? null;
        return { seat, active, rankings: boards.has(highPostBoard), secondsRemaining: active && !active.result
            ? Math.ceil(Math.max(0, this.deadline - this.clock()) / 1000) : 0,
        seats: this.seats.map(s => s ? { name: s.name, cpu: !!s.cpu, classic: !!s.classic, connected: !!s.player || !!s.cpu } : null),
        draws: [...this.draws], rematches: [...this.rematches] };
    }

    publish() {
        this.seats.forEach((s, seat) => { if (s?.player && this.allowed(s.player)) this.send(s.player, this.snapshot(seat)); });
        for (const p of this.spectators) {
            if (this.allowed(p)) this.send(p, this.snapshot(-1));
            else this.spectators.delete(p);
        }
    }

    start(strategic) {
        this.game = new HighPostRules({ strategic });
        this.settlement = startSettlement(this.seats, strategic);
        this.rematches.clear();
        this.draws.clear();
        this.nextFlip = 0;
        this.cpuReadyAt = 0;
        this.deadline = this.clock() + MATCH_MS;
    }

    command(p, action, arg, platform = null) {
        const seat = this.seats.findIndex(s => s?.player === p);
        if (action === 'leave') return this.remove(p, false);
        if (!this.allowed(p)) {
            this.send(p, { unavailable: 'Stand by the card table at The Long Table.' });
            return;
        }
        if (action === 'open' || action === 'watch') {
            if (seat >= 0) return this.send(p, this.snapshot(seat));
            const now = this.clock();
            const held = this.seats.findIndex(s => !s?.player && s?.expires > now &&
                sameTableOwner(s, p));
            if (held >= 0) {
                if (this.seats[held].sessionId !== p.sessionId) this.settlement = null;
                this.seats[held].sessionId = p.sessionId;
                this.seats[held].player = p;
                this.seats[held].platform = platform;
                this.seats[held].expires = 0;
                this.spectators.delete(p);
                return this.publish();
            }
            this.spectators.add(p);
            return this.send(p, this.snapshot(-1));
        }
        if ((action === 'join' || action === 'join-classic') && seat < 0 && !this.seats.some(s => s?.sessionId === p.sessionId || sameTableOwner(s, p))) {
            const chair = this.seats.indexOf(null);
            if (chair === -1) return this.send(p, this.snapshot(-1));
            this.spectators.delete(p);
            const classic = action === 'join-classic';
            if (chair === 1 && this.seats[0].classic !== classic) return this.send(p, this.snapshot(-1));
            this.seats[chair] = { player: p, name: p.name, sessionId: p.sessionId, owner: tableOwner(p), classic, platform };
            if (chair === 1) this.start(!classic);
            return this.publish();
        }
        if (seat < 0) return;
        if (action === 'cpu' && seat === 0 && !this.seats[1] && !this.game) {
            this.seats[1] = { cpu: true, name: 'Postmaster Bot' };
            this.start(!this.seats[0].classic);
            return this.publish();
        }
        if (!this.game || !this.seats.every(s => s?.cpu || (s?.player && this.allowed(s.player)))) return;
        if (action === 'rematch' && this.game.result) {
            this.rematches.add(seat);
            if (this.seats[1]?.cpu || this.rematches.size === 2) this.start(this.game.strategic);
            return this.publish();
        }
        if (this.game.result) return;
        if (action === 'ready' && this.ready(seat, arg, !this.game.lastRound && this.clock() < this.deadline)) {
            if (this.seats[1]?.cpu) {
                // In Classic the Postmaster has no choice to think about.
                if (this.game.strategic) this.cpuReadyAt = this.clock() + REVEAL_MS;
                else this.autoReady(1);
            }
            return this.publish();
        }
        if (action === 'draw' && !this.game.pot.length && !this.game.intent.some(Boolean)) {
            this.draws.add(seat);
            if (this.seats[1]?.cpu || this.draws.size === 2) this.game.finish(null, 'mutual');
            return this.publish();
        }
    }

    ready(seat, arg, manual = false) {
        const before = this.game.last;
        if (!this.game.ready(seat, arg)) return false;
        this.draws.clear();
        if (before !== this.game.last) {
            this.nextFlip = this.clock() + REVEAL_MS;
            if (manual && this.settlement) this.settlement.manualReveals++;
            settle(this.settlement, this.seats, this.game.result);
            this.onReveal?.();
        }
        return true;
    }

    autoReady(seat) {
        if (this.game.intent[seat]) return false;
        const cards = this.game.players[seat].hand;
        const card = cards.reduce((best, c) => !best || score(c) > score(best) ? c : best, null);
        return this.ready(seat, card?.id);
    }

    tick() {
        const now = this.clock();
        for (const s of this.seats) {
            if (!s) continue;
            if (s.player && !this.allowed(s.player)) this.remove(s.player, true);
            if (s.expires && now >= s.expires) return this.clearSeat(this.seats.indexOf(s));
        }
        if (!this.game || this.game.result || !this.seats.every(s => s?.cpu || (s?.player && this.allowed(s.player)))) return;
        if (!this.game.lastRound && now >= this.deadline) {
            this.game.lastRound = true;
            this.publish();
        }
        if (now < this.nextFlip) return;
        if (this.game.lastRound) {
            const ready = this.game.intent.map(Boolean);
            if (!ready[0]) this.autoReady(0);
            if (!ready[1]) this.autoReady(1);
            return this.publish();
        }
        if (this.seats[1]?.cpu && this.game.intent[0] && now >= this.cpuReadyAt && this.autoReady(1)) return this.publish();
    }

    clearSeat(seat) {
        this.seats[seat] = null;
        this.game = null;
        this.settlement = null;
        this.draws.clear();
        this.rematches.clear();
        if (!this.seats[0] && this.seats[1]?.cpu) this.seats[1] = null;
        if (!this.seats[0] && this.seats[1]) this.seats = [this.seats[1], null];
        this.publish();
    }

    remove(p, hold) {
        this.spectators.delete(p);
        const seat = this.seats.findIndex(s => s?.player === p);
        if (seat < 0) return;
        if (!hold || !this.game || this.game.result) return this.clearSeat(seat);
        this.seats[seat].player = null;
        this.seats[seat].expires = this.clock() + REJOIN_MS;
        this.publish();
    }

    forget(p) {
        this.remove(p, true);
    }
}

module.exports = HighPostTable;
