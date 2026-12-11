const TableChat = require('./tablechat');
const {Chess} = require('chess.js');
const {Messages} = require('../../shared/js/gametypes');
const {contains} = require('../../shared/js/gameplayzones');

const REJOIN_MS = 60_000;
const COLOURS = ['w', 'b'];
const opposite = colour => colour === 'w' ? 'b' : 'w';
const identity = player => player.sessionId;
const canSit = player => player.hasEnteredGame && !player.isDead && !player.disconnected && !player.isBot() && !!identity(player);

class ChessRoom {
    static fromMap(world) {
        const chairs = Object.values(world.map.triggers || {}).filter(trigger => trigger.minigame === 'chess');
        if (chairs.length !== 2) return null;
        chairs.sort((a, b) => a.x - b.x);
        return new ChessRoom(chairs, Date.now, world);
    }

    constructor(chairs, clock = Date.now, world = null) {
        this.chairs = chairs;
        this.world = world;
        this.spectatorCueAt = -Infinity;
        this.clock = clock;
        this.chat = new TableChat(clock);
        this.reset();
    }

    reset() {
        this.seats = {};
        this.game = new Chess();
        this.started = false;
        this.result = null;
        this.last = null;
        this.repetitions = new Map();
        this.recordPosition();
    }

    chair(player) {
        return COLOURS[this.chairs.findIndex(chair => contains(chair, player.x, player.y))];
    }

    seatOf(player) {
        return COLOURS.find(colour => this.seats[colour]?.player === player);
    }

    recordPosition() {
        const key = this.game.fen().split(' ').slice(0, 4).join(' ');
        const count = (this.repetitions.get(key) || 0) + 1;
        this.repetitions.set(key, count);
        return count;
    }

    canClaimDraw() {
        return this.game.isThreefoldRepetition() || this.game.isDrawByFiftyMoves();
    }

    send(player, data) {
        player.send([Messages.CHESS, data]);
    }

    chatPlayers() {
        return COLOURS.map(side => this.seats[side]?.player).filter(player => player && canSit(player) && this.seatOf(player) === this.chair(player));
    }

    talk(player, text, scope) {
        const players = this.chatPlayers();
        // Old chess clients can still process the snapshot without knowing about chat.
        this.chat.send(players, player, player.name, text, scope, (recipient, chat) => {
            this.send(recipient, {...this.snapshot(this.seatOf(recipient)), chat});
        });
    }

    snapshot(colour, error = null) {
        const seats = Object.fromEntries(COLOURS.map(side => [
            side, this.seats[side] ? {name: this.seats[side].name, connected: !!this.seats[side].player, entityId: this.seats[side].entityId} : null
        ]));
        return {
            colour, seats, fen: this.game.fen(), turn: this.game.turn(), last: this.last, result: this.result,
            started: this.started, check: this.game.inCheck(), error, chatScope: this.chat.scope(this.chatPlayers()),
            legal: this.started && !this.result && seats.w?.connected && seats.b?.connected && this.game.turn() === colour
                ? this.game.moves({verbose: true}).map(({from, to, promotion}) => from + to + (promotion || '')) : [],
            canClaimDraw: this.started && !this.result && this.game.turn() === colour && this.canClaimDraw()
        };
    }

    publish() {
        for (const colour of COLOURS) {
            const player = this.seats[colour]?.player;
            if (player && !player.disconnected) this.send(player, this.snapshot(colour));
        }
    }

    open(player) {
        const colour = this.chair(player);
        if (!canSit(player) || !colour) return this.send(player, {unavailable: 'Sit at one of the chess table’s two chairs.'});
        const held = COLOURS.find(side => this.seats[side]?.identity === identity(player));
        if (held && held !== colour) return this.send(player, {unavailable: 'Return to your original chair.'});
        const prior = this.seats[colour];
        if ((prior && prior.identity !== identity(player)) || (this.result && !prior)) {
            return this.send(player, {unavailable: 'That chair is busy. Try again when the table is free.'});
        }
        if (prior?.player && prior.player !== player) return this.send(player, {unavailable: 'That chair is already connected.'});
        this.seats[colour] = {identity: identity(player), entityId: player.id, name: String(player.name || 'Looper').slice(0, 40), player, until: 0};
        this.started ||= !!(this.seats.w && this.seats.b);
        this.publish();
    }

    finish(winner, reason) {
        this.result = {winner, reason};
    }

    remove(colour, byDisconnect) {
        const seat = this.seats[colour];
        if (!seat) return;
        if (byDisconnect && this.started && !this.result) {
            seat.player = null;
            seat.until = this.clock() + REJOIN_MS;
        } else {
            delete this.seats[colour];
            if (this.started && !this.result) this.finish(opposite(colour), 'resignation');
        }
        if (!this.seats.w && !this.seats.b) this.reset();
        this.publish();
    }

    forget(player) {
        const colour = this.seatOf(player);
        if (colour) this.remove(colour, true);
    }

    tick() {
        for (const colour of COLOURS) {
            const seat = this.seats[colour];
            if (!seat) continue;
            if (seat.player?.disconnected) this.remove(colour, true);
            else if (seat.player && (!canSit(seat.player) || this.chair(seat.player) !== colour)) {
                if (!seat.player.disconnected) this.send(seat.player, {unavailable: 'You left the chess table.'});
                this.remove(colour, false);
            } else if (!seat.player && seat.until <= this.clock()) {
                delete this.seats[colour];
                if (this.seats[opposite(colour)] && !this.result) this.finish(opposite(colour), 'disconnect');
                if (!this.seats.w && !this.seats.b) this.reset();
                this.publish();
            }
        }
    }

    cueSpectators(move) {
        const {world} = this;
        if (world?.id !== 'world_duckville') return;
        const {x, y} = this.chairs[0];
        const scene = world.map.getSceneAt(x, y);
        const other = this.chairs[1];
        if (!scene || world.map.getSceneAt(other.x, other.y) !== scene) return;
        const now = this.clock();
        if (now < this.spectatorCueAt) return;
        this.spectatorCueAt = now + 140;
        const packet = [Messages.CHESS, {type: 'spectator-cue', captured: !!move.captured, position: this.game.fen().split(' ')[0],
            from: move.from, to: move.to}];
        for (const listener of Object.values(world.players)) {
            if (canSit(listener) && !this.seatOf(listener) && world.map.getSceneAt(listener.x, listener.y) === scene) {
                listener.send(packet);
            }
        }
    }

    command(player, action, input) {
        this.tick();
        if (action === 'open') return this.open(player);
        const colour = this.seatOf(player);
        if (!colour) return;
        if (action === 'leave') return this.remove(colour, false);
        if (!this.started || this.result || !this.seats[opposite(colour)]?.player || this.game.turn() !== colour) return;
        if (action === 'claim') {
            if (this.canClaimDraw()) {
                this.finish(null, this.game.isThreefoldRepetition() ? 'repetition' : 'fifty-move rule');
                this.publish();
            }
            return;
        }
        if (action !== 'move' || typeof input !== 'string' || !/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(input)) return;
        let move;
        try {
            move = this.game.move({from: input.slice(0, 2), to: input.slice(2, 4), promotion: input[4]});
        } catch {
            return this.send(player, this.snapshot(colour, 'That move is not legal.'));
        }
        this.last = move.from + move.to;
        const repeats = this.recordPosition();
        const halfMoves = Number(this.game.fen().split(' ')[4]);
        if (this.game.isCheckmate()) this.finish(colour, 'checkmate');
        else if (this.game.isStalemate()) this.finish(null, 'stalemate');
        else if (this.game.isInsufficientMaterial()) this.finish(null, 'insufficient material');
        else if (repeats >= 5) this.finish(null, 'fivefold repetition');
        else if (halfMoves >= 150) this.finish(null, 'seventy-five-move rule');
        this.publish();
        this.cueSpectators(move);
    }
}

module.exports = ChessRoom;
