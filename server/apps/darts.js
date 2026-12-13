const {sendRecordReceipt} = require('../js/minigamerecordreceipt');
const TableChat = require('./tablechat');
const {randomUUID} = require('crypto');
const rules = require('../../client/apps/darts/rules');

const Practice = require('./darts-practice');

const graceMs = 30000;
const listeningForDarts = player => player.hasEnteredGame && !player.isDead && !player.disconnected && !player.isBot();
const isVariant = variant => typeof variant === 'string' && Object.hasOwn(rules.variants, variant);

function newCard() {
    return {game: rules.create(1), run: randomUUID()};
}

// Public seats share one match. Practice belongs to each visitor, including
// while waiting for an opponent or returning from a finished match.
class DartsRoom {
    constructor(world, area) {
        this.world = world;
        this.chat = new TableChat();
        this.area = area;
        this.visitors = new Set();
        this.seats = [];
        this.queue = [];
        this.size = 2;
        this.bestOf = 3;
        this.variant = '301';
        this.offer = null;
        this.game = null;
        this.revision = 0;
        this.deadline = 0;
        this.invitations = new Map();
    }

    nearby(player) {
        const {x, y, w, h} = this.area;
        return !player.isDead && !player.disconnected && !player.isBot() &&
            player.x >= x && player.x < x + w && player.y >= y && player.y < y + h;
    }

    // The world grants a single-use seat credential. The iframe never needs a
    // Looper login session and a standalone visitor cannot submit ranked scores.
    open(player, platform) {
        const packet = require('../../shared/js/gametypes').Messages.DARTS;
        if (!this.nearby(player)) return player.send([packet, {unavailable: true}]);
        const ticket = randomUUID();
        this.invitations.set(player, {ticket, expires: Date.now() + 15000, platform});
        player.send([packet, {ticket}]);
    }

    claim(socket, ticket) {
        for (const [player, offer] of this.invitations) {
            if (offer.ticket !== ticket) continue;
            this.invitations.delete(player);
            if (offer.expires <= Date.now() || !this.nearby(player) ||
                [...this.visitors].some(peer => peer.player === player)) break;
            this.connect(socket, player, offer.platform);
            return true;
        }
        return false;
    }

    connect(socket, player, platform) {
        const existing = player && this.seats.find(p => p.until &&
            p.player.walletId === player.walletId && p.player.nftId === player.nftId);
        const peer = existing || {card: newCard(), cardRevision: 0, nextThrow: 0};
        Object.assign(peer, {socket, player, platform, until: 0});
        this.visitors.add(peer);
        if (existing) {
            if (this.active() === peer) this.deadline = Date.now() + peer.timeLeft;
        } else this.join(peer);
        socket.on('action', input => {
            if (peer.socket !== socket || !this.visitors.has(peer)) return;
            this.tick();
            if (this.visitors.has(peer)) this.command(peer, input);
        });
        socket.on('disconnect', () => {
            if (socket === peer.socket) this.drop(peer, !!player);
        });
        this.publish();
    }

    join(peer) {
        peer.solo = false;
        peer.training = null;
        if (this.game || this.seats.includes(peer)) return;
        this.seats.push(peer);
        if (this.seats.length === this.size) this.start();
    }

    active() {
        return this.seats[this.game?.pending[0]];
    }

    seatOf(peer) {
        const index = this.seats.indexOf(peer);
        return this.game?.out.includes(index) ? -1 : index;
    }

    mode(peer) {
        if (peer.training?.cpu) return 'cpu';
        if (peer.solo) return 'solo';
        return this.game ? 'match' : 'waiting';
    }

    chatPlayers() {
        return this.game ? this.seats.filter(peer => this.visitors.has(peer) && !peer.solo &&
            (!peer.player || this.nearby(peer.player))) : [];
    }

    talk(peer, text, scope) {
        const players = this.chatPlayers();
        const name = peer.player?.name || 'Player ' + (this.seats.indexOf(peer) + 1);
        this.chat.send(players, peer, name, text, scope, (recipient, chat) => recipient.socket.emit('chat', chat));
    }

    send(peer) {
        const seat = this.seatOf(peer);
        const match = this.game && !peer.solo;
        const mode = this.mode(peer);
        const privateGame = peer.training || peer.card;
        const deadline = match ? this.active()?.until || this.deadline : peer.training?.deadline || 0;
        const chatPlayers = this.chatPlayers();
        const chatScope = this.chat.scope(chatPlayers);
        const ownName = peer.player?.name || 'Player 1';
        peer.socket.emit('table', {
            chatScope: chatPlayers.includes(peer) ? chatScope : null,
            mode, seat: match ? seat : 0, host: seat === 0, size: this.size, bestOf: this.bestOf,
            variant: this.variant, offer: match && seat >= 0 && this.offer?.from !== peer ? this.offer?.variant : undefined,
            game: match ? this.game : privateGame.game, revision: match ? this.revision : peer.cardRevision,
            names: peer.solo ? (peer.training?.cpu ? [ownName, 'CPU'] : [ownName])
                : this.seats.map((p, i) => p.player?.name || 'Player ' + (i + 1)),
            actors: this.seats.map(p => p.player?.id),
            away: match ? this.seats.map(p => !!p.until) : [], ready: this.seats.map(p => !!p.ready),
            remaining: Math.max(0, deadline - Date.now()),
            queued: this.queue.indexOf(peer) + 1, waiting: this.queue.length,
            saved: match ? undefined : peer.card.saved
        });
    }

    publish() {
        for (const peer of this.visitors) this.send(peer);
    }

    showOnFloor(game, player) {
        if (!this.world) return;
        const packet = require('../../shared/js/gametypes').Messages.DARTS;
        const {x, y} = this.area;
        const floor = {marks: game?.marks || [], solo: game?.phase === 'solo'};
        if (player) {
            const {lastThrow, event, result, legResult, scores} = game;
            floor.from = {x: player.x, y: player.y};
            floor.impact = {lastThrow, event, result, legResult, scores};
        }
        this.world.pushToAdjacentGroups(this.world.map.getGroupIdFromPosition(x, y), {
            serialize: () => [packet, {floor}]
        });
    }

    start(opener = null) {
        this.revision++;
        for (const peer of this.seats) {
            peer.ready = false;
            peer.nextThrow = 0;
        }
        this.offer = null;
        this.game = rules.create(this.seats.length, opener, this.bestOf, this.variant);
        this.afterVisit();
        this.showOnFloor();
    }

    async record(peer) {
        const {card, player, platform} = peer;
        const board = 'darts.nexus-nine', value = card.game.scores[0];
        let receipt;
        try {
            receipt = await platform.recordMinigameScore(board, card.run, player.nftId, value);
            card.saved = true;
        } catch (error) {
            card.saved = false;
            console.warn('Nexus Nine score delivery failed:', error.message);
        }
        if (peer.card !== card || !this.visitors.has(peer)) return;
        this.send(peer);
        sendRecordReceipt(player, board, card.run, value, receipt);
    }

    afterVisit() {
        const game = this.game;
        const duration = game.result && this.queue.length ? 5000 : game.phase === 'break' ? rules.breakMs : rules.visitMs;
        this.deadline = Date.now() + duration;
        const next = this.active();
        if (next?.until) next.timeLeft = rules.visitMs;
    }

    playRoomSound(game) {
        if (!this.world) return;
        const {map, players} = this.world;
        const {x, y, w} = this.area;
        const room = map.getSceneAt(x, y);
        if (!room) return;
        // Iframe visitors already get the throw from the match state.
        const watching = new Set([...this.visitors].map(peer => peer.player));
        const source = {x: x + w / 2, y: y - .5};
        const packet = require('../../shared/js/gametypes').Messages.DARTS;
        const message = [packet, {roomSound: {source, miss: game.lastThrow.name === 'Miss'}}];
        for (const listener of Object.values(players)) {
            if (!listeningForDarts(listener) || watching.has(listener) ||
                map.getSceneAt(listener.x, listener.y) !== room) continue;
            listener.send(message);
        }
    }

    throw(peer, {mode, revision, horizontalMs, verticalMs}) {
        const match = this.game && !peer.solo;
        const game = match ? this.game : (peer.training || peer.card).game;
        if (mode !== this.mode(peer) || game.result || Date.now() < peer.nextThrow ||
            revision !== (match ? this.revision : peer.cardRevision) || (match ? this.active() !== peer : game.pending[0] !== 0) ||
            ![horizontalMs, verticalMs].every(ms => Number.isSafeInteger(ms) && ms >= 0)) return this.send(peer);
        const {x, y} = rules.aim(game.pace, horizontalMs, verticalMs);
        rules.land(game, x, y);
        peer.nextThrow = Date.now() + 250;
        if (match || !this.game) this.showOnFloor(game, peer.player);
        if (!match) {
            peer.cardRevision++;
            if (peer.training) peer.training.afterThrow();
            else if (game.result && peer.player) void this.record(peer);
            return this.send(peer);
        }
        this.playRoomSound(game);
        this.revision++;
        if (!game.darts || game.result) this.afterVisit();
        this.publish();
    }

    selectBoard(peer, variant) {
        if (!isVariant(variant)) return;
        if (this.game && this.seatOf(peer) >= 0 && this.seats.length === 2 && variant !== this.variant) {
            if (this.offer?.variant === variant && this.offer.from !== peer) {
                this.variant = variant;
                this.start();
            } else this.offer = {variant, from: peer};
            return;
        }
        if (!this.game && (!this.seats.length || peer === this.seats[0]) && this.seats.length <= 2) {
            this.variant = variant;
            this.size = 2;
        }
        this.join(peer);
        if (!this.game && this.seats.length === this.size) this.start();
    }

    command(peer, input) {
        const action = input?.action;
        if (action === 'chat') return this.talk(peer, input.text, input.scope);
        if (action === 'throw') return this.throw(peer, input);
        if (action === 'solo' || action === 'cpu') {
            const variant = input.variant ?? 'nine';
            if (action === 'cpu' && variant !== '301') return;
            if (variant !== 'nine' && !isVariant(variant)) return;
            const bestOf = this.bestOf;
            if (!peer.solo) {
                peer.solo = true;
                this.unseat(peer);
            }
            peer.training = variant === 'nine' ? null : new Practice(variant, action === 'cpu', bestOf);
            peer.cardRevision++;
            peer.nextThrow = 0;
        } else if (action === 'board') {
            this.selectBoard(peer, input.variant);
        } else if (action === 'join' && peer.solo) {
            this.join(peer);
        } else if (!this.game && this.variant === '301' && peer === this.seats[0] && action === 'format') {
            this.bestOf = this.bestOf === 3 ? 1 : 3;
        } else if (!this.game && this.variant === '301' && peer === this.seats[0] && action === 'count') {
            this.size = this.size === 4 ? Math.max(2, this.seats.length) : this.size + 1;
            if (this.seats.length === this.size) this.start();
        } else if (action === 'next' && this.game && !peer.solo && this.seatOf(peer) < 0) {
            if (this.queue.includes(peer)) this.queue = this.queue.filter(p => p !== peer);
            else this.queue.push(peer);
            if (this.game.result) this.afterVisit();
        } else if (action === 'rematch' && (peer.solo || !this.game) && (peer.training || peer.card).game.result) {
            if (peer.training) peer.training = new Practice(peer.training.game.variant, peer.training.cpu, peer.training.game.bestOf);
            else peer.card = newCard();
            peer.cardRevision++;
            peer.nextThrow = 0;
            return this.send(peer);
        } else if (action === 'rematch' && this.game?.result && this.seatOf(peer) >= 0 && !this.queue.length) {
            peer.ready = true;
            const seats = this.remaining();
            if (seats.every(p => p.ready)) {
                const first = this.game.opener;
                const next = this.seats.slice(first + 1).concat(this.seats.slice(0, first + 1)).find(p => seats.includes(p));
                this.seats = seats;
                if (seats.length >= 2) this.start(seats.indexOf(next));
                else this.reset();
            }
        } else return this.send(peer);
        this.publish();
    }

    remaining() {
        return this.seats.filter((p, i) => this.visitors.has(p) && !p.solo && !this.game?.out.includes(i));
    }

    reset() {
        const active = this.remaining();
        for (const peer of active) {
            if (this.game?.event === 'unattended' || (this.game?.result && !peer.ready)) peer.solo = true;
        }
        this.game = null;
        this.offer = null;
        this.deadline = 0;
        this.seats = this.queue.splice(0, this.size);
        this.seats.push(...active.filter(peer => !peer.solo).slice(0, this.size - this.seats.length));
        this.showOnFloor();
        if (!this.seats.length) {
            this.size = 2;
            this.bestOf = 3;
            this.variant = '301';
        } else if (this.seats.length === this.size) this.start();
    }

    unseat(peer, expired = false) {
        this.queue = this.queue.filter(p => p !== peer);
        const index = this.seatOf(peer);
        if (index === -1) return;
        if (!this.game) {
            this.seats.splice(index, 1);
            if (!this.seats.length) this.reset();
            return;
        }
        const left = this.seats.filter((p, i) => !this.game.out.includes(i) && !p.solo && (this.visitors.has(p) || p.until));
        if (this.game.result || !left.length || (left.length === 1 && !expired)) {
            return this.reset();
        }
        const wasActive = this.active() === peer;
        const phase = this.game.phase;
        rules.forfeit(this.game, index);
        this.revision++;
        if (wasActive || this.game.result || this.game.phase !== phase) {
            this.afterVisit();
            this.showOnFloor(this.game);
        }
    }

    drop(peer, reconnect) {
        if (!this.visitors.delete(peer)) return;
        if (reconnect && this.game && !this.game.result && this.seatOf(peer) >= 0 && !peer.solo) {
            peer.timeLeft = Math.max(0, this.deadline - Date.now());
            peer.until = Date.now() + graceMs;
        } else this.unseat(peer);
        this.publish();
    }

    leave(player, reconnect = false) {
        this.invitations.delete(player);
        const peer = [...this.visitors].find(p => p.player === player);
        if (peer) {
            this.drop(peer, reconnect);
            peer.socket.disconnect();
        } else if (!reconnect) {
            const held = this.seats.find(p => p.player === player && p.until);
            if (held) {
                held.until = 0;
                this.unseat(held);
                this.publish();
            }
        }
    }

    tick() {
        if (!this.game && !this.visitors.size && !this.invitations.size) return;
        const now = Date.now();
        for (const [player, offer] of this.invitations) {
            if (now >= offer.expires) this.invitations.delete(player);
        }
        for (const peer of this.visitors) {
            if (peer.player && !this.nearby(peer.player)) this.leave(peer.player);
            else if (peer.training?.tick(now)) {
                peer.cardRevision++;
                if (!this.game) this.showOnFloor(peer.training.game);
                this.send(peer);
            }
        }
        for (const peer of this.seats) {
            if (peer.until && now >= peer.until) {
                peer.until = 0;
                this.unseat(peer, true);
                this.publish();
            }
        }
        if (!this.game || now < this.deadline || this.active()?.until) return;
        if (this.game.result) this.reset();
        else {
            rules.timeout(this.game);
            this.revision++;
            if (this.game.event === 'unattended') this.reset();
            else {
                this.showOnFloor(this.game);
                this.afterVisit();
            }
        }
        this.publish();
    }
}

function installDarts(io, worlds = () => []) {
    const practice = new DartsRoom();
    const tables = io.of('/darts');
    tables.on('connection', socket => {
        const ticket = socket.handshake.auth?.ticket;
        if (!ticket) return practice.connect(socket);
        for (const world of worlds()) {
            if (world.darts?.claim(socket, ticket)) return;
        }
        socket.disconnect();
    });
    const timer = setInterval(() => practice.tick(), 100);
    timer.unref();
    io.httpServer.on('close', () => clearInterval(timer));
}

module.exports = {DartsRoom, installDarts};
