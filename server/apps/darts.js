const {randomUUID} = require('crypto');
const Types = require('../../shared/js/gametypes');
const rules = require('../../client/apps/darts/rules');

const packet = Types.Messages.DARTS;
const graceMs = 30000;
const idleMs = 90000;

// One fixture per world. Seats survive a lost connection, spectators never
// receive a player's private aim, and the existing world socket owns identity.
class DartsRoom {
    constructor(world, area) {
        this.world = world;
        this.area = area;
        this.viewers = new Set();
        this.queue = [];
        this.seats = [];
        this.game = null;
        this.revision = 0;
        this.deadline = 0;
        this.nextThrow = 0;
    }

    nearby(player) {
        const {x, y, w, h} = this.area;
        return !player.isDead && !player.disconnected && !player.isBot() &&
            player.x >= x && player.x < x + w && player.y >= y && player.y < y + h;
    }

    send(player) {
        const seat = this.seats.findIndex(s => s.player === player);
        const active = this.game && this.seats[this.game.pending[0]];
        player.send([packet, {
            revision: this.revision, game: this.game, seat,
            names: this.seats.map(s => s.name),
            actors: this.seats.map(s => s.player?.id),
            away: this.seats.map(s => !!s.until),
            ready: this.seats.map(s => !!s.ready),
            remaining: Math.max(0, (active?.until || this.deadline) - Date.now()),
            queued: this.queue.indexOf(player) + 1,
            waiting: this.queue.length, saved: this.saved
        }]);
    }

    publish() {
        for (const player of this.viewers) this.send(player);
    }

    showOnFloor(player) {
        const {x, y} = this.area;
        const marks = this.game?.marks || [];
        const floor = {marks, solo: this.game?.phase === 'solo', from: player && {x: player.x, y: player.y}};
        const group = this.world.map.getGroupIdFromPosition(x, y);
        this.world.pushToAdjacentGroups(group, {serialize: () => [packet, {floor}]});
    }

    reset() {
        this.revision++;
        this.game = null;
        this.seats = [];
        this.saved = undefined;
        this.deadline = this.queue.length ? Date.now() + 20000 : 0;
        this.showOnFloor();
    }

    start(opener = null) {
        this.revision++;
        this.seats.forEach(s => { s.ready = false; });
        this.game = rules.create(this.seats.length, opener);
        this.runId = randomUUID();
        this.nextThrow = 0;
        this.saved = undefined;
        this.deadline = Date.now() + (this.seats.length === 1 ? idleMs : rules.visitMs);
        this.showOnFloor();
    }

    async record(platform, player) {
        const {game, runId} = this;
        try {
            await platform.recordMinigameScore('darts.nexus-nine', runId, player.nftId, game.scores[0]);
            if (this.game === game) this.saved = true;
        } catch (error) {
            if (this.game === game) this.saved = false;
            console.warn('Nexus Nine score delivery failed:', error.message);
        }
        if (this.game === game) this.publish();
    }

    afterVisit() {
        const over = this.game.result;
        this.deadline = Date.now() + (over && this.queue.length ? 5000 : rules.visitMs);
        const next = this.seats[this.game.pending[0]];
        if (!over && next.until) next.timeLeft = rules.visitMs;
    }

    throw(player, x, y, held, platform) {
        if (![x, y, held].every(Number.isFinite) || Math.hypot(x, y) > 110 || held < 0 || held > 60000) return this.send(player);
        if (!this.seats.length) {
            this.seat(player);
            this.start();
        }
        const game = this.game;
        if (!game || game.result || this.seats[game.pending[0]].player !== player || Date.now() < this.nextThrow) return this.send(player);
        const {dx, dy} = rules.release(game.serial, held);
        rules.land(game, x + dx, y + dy);
        this.revision++;
        this.nextThrow = Date.now() + 250;
        this.showOnFloor(player);
        if (game.phase === 'solo' && !game.result) this.deadline = Date.now() + idleMs;
        else if (!game.darts || game.result) this.afterVisit();
        if (game.result === 'card') void this.record(platform, player);
        this.publish();
    }

    seat(player) {
        this.queue = this.queue.filter(p => p !== player);
        this.seats.push({player, name: player.name, wallet: player.walletId, nft: player.nftId});
        this.deadline = Date.now() + idleMs;
    }

    command(player, [, action, revision, x, y, held], platform) {
        this.tick();
        if (action === 'leave') return this.remove(player);
        if (!this.nearby(player)) return player.send([packet, {unavailable: true}]);
        if (action === 'open') {
            this.viewers.add(player);
            const seat = this.seats.find(s => s.until && s.wallet === player.walletId && s.nft === player.nftId);
            if (!seat) return this.send(player);
            seat.player = player;
            seat.until = 0;
            if (!this.game.result && this.seats[this.game.pending[0]] === seat) this.deadline = Date.now() + seat.timeLeft;
            return this.publish();
        }
        if (!this.viewers.has(player)) return;
        const index = this.seats.findIndex(s => s.player === player);
        if (revision !== this.revision || (!this.seats.length && this.queue.length && this.queue[0] !== player)) return this.send(player);
        if (action === 'throw') return this.throw(player, x, y, held, platform);
        if (action === 'join' && !this.game && index === -1 && this.seats.length < 4) {
            this.seat(player);
            this.revision++;
        } else if (action === 'start' && !this.game && index === 0 && this.seats.length >= 2) {
            this.start();
        } else if (action === 'next' && index === -1 && this.seats.length && !this.queue.includes(player)) {
            this.queue.push(player);
            if (this.game?.result) this.deadline = Math.min(this.deadline, Date.now() + 5000);
        } else if (action === 'rematch' && this.game?.result && index >= 0 && !this.seats[index].ready && !this.queue.length) {
            this.seats[index].ready = true;
            const active = this.seats.filter(s => s.player);
            if (active.every(s => s.ready)) {
                if (this.game.phase !== 'solo' && active.length < 2) return this.remove(player, true);
                const first = this.game.opener;
                const next = this.seats.slice(first + 1).concat(this.seats.slice(0, first + 1)).find(s => s.player);
                this.seats = active;
                this.start(active.length > 1 ? active.indexOf(next) : null);
            }
        } else if (action === 'back' && (index >= 0 || this.queue.includes(player))) {
            return this.remove(player, true);
        } else return this.send(player);
        this.publish();
    }

    disconnect(player) {
        const seat = this.seats.find(s => s.player === player);
        if (!seat || !this.game || this.game.result) return this.remove(player);
        this.viewers.delete(player);
        seat.player = null;
        seat.timeLeft = Math.max(0, this.deadline - Date.now());
        seat.until = Date.now() + graceMs;
        this.publish();
    }

    remove(player, keepWatching = false) {
        if (!this.viewers.has(player)) return;
        if (!keepWatching) this.viewers.delete(player);
        const index = this.seats.findIndex(s => s.player === player);
        if (index === -1 && !this.queue.includes(player)) return;
        this.queue = this.queue.filter(p => p !== player);
        if (index !== -1) this.release(index);
        else if (!this.seats.length && !this.queue.length) this.deadline = 0;
        this.publish();
    }

    release(index) {
        this.revision++;
        if (!this.game) {
            this.seats.splice(index, 1);
            if (!this.seats.length) this.reset();
            return;
        }
        const seat = this.seats[index];
        seat.player = null;
        seat.until = 0;
        if (!this.seats.some(s => s.player || s.until)) return this.reset();
        if (this.game.result) return;
        const active = this.game.pending[0] === index;
        const phase = this.game.phase;
        rules.forfeit(this.game, index);
        if (active || this.game.result || this.game.phase !== phase) this.afterVisit();
    }

    tick() {
        if (!this.viewers.size && !this.seats.length) return;
        const now = Date.now();
        for (const player of this.viewers) {
            if (!this.nearby(player)) this.remove(player);
        }
        for (let i = 0; i < this.seats.length; i++) {
            if (this.seats[i].until && now >= this.seats[i].until) {
                this.release(i);
                this.publish();
            }
        }
        if (!this.deadline || now < this.deadline) return;
        if (this.game && !this.game.result && this.seats[this.game.pending[0]].until) return;
        if (!this.seats.length) this.queue.shift();
        if (!this.game || this.game.result || this.game.phase === 'solo') this.reset();
        else {
            rules.timeout(this.game);
            // An unattended bull-off would otherwise keep repeating exact ties forever.
            if (this.game.event === 'tie' && !this.game.marks.length) this.reset();
            else {
                if (!this.game.marks.length) this.showOnFloor();
                this.revision++;
                this.afterVisit();
            }
        }
        this.publish();
    }
}

module.exports = DartsRoom;
