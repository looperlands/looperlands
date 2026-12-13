const {sendRecordReceipt} = require('../js/minigamerecordreceipt');
const {randomUUID} = require('node:crypto');
const TableChat = require('./tablechat');
const Rules = require('../../client/apps/bowling/rules');
const Types = require('../../shared/js/gametypes');
const {sameAudioScene} = require('../../shared/js/cabinet-cues');
const {bowlingBoard} = require('../js/minigameboards');

class BowlingLane {
    constructor(world, area, clock = Date.now) {
        this.world = world;
        this.area = area;
        this.clock = clock;
        this.chat = new TableChat(clock);
        const {w = 0, h = 0} = world.map.getSceneAt(area.x, area.y) || {};
        this.source = {x:area.x + .5, y:area.y - 5, radius:Math.hypot(w, h) + 12, volume:.85};
        this.seats = [];
        this.revision = 0;
    }
    send(player, event) { player.send([Types.Messages.BOWLING, event]); }
    present(p) {
        const {x,y,w,h} = this.area;
        return !p.isDead && !p.disconnected && !p.isBot() && p.x >= x && p.x < x+w && p.y >= y && p.y < y+h;
    }
    chatPlayers() {
        return this.game ? this.seats.filter(player => this.present(player)) : [];
    }
    talk(player, text, scope) {
        this.chat.send(this.chatPlayers(), player, player.name, text, scope, (recipient, chat) => this.send(recipient, {type: 'chat', chat}));
    }
    publish() {
        this.seats.forEach((p, seat) => this.send(p, {type:'table', seat, revision:this.revision,
            game:this.game, scoreStatus:this.game?.done && this.game.cards.length === 1 ?
                (this.ranked ? 'saving' : 'unranked') : undefined, chatScope:this.chat.scope(this.chatPlayers()), names:this.seats.map(player => player.name),
            actors:this.seats.map(player => player.id)}));
    }
    forget(player, reason = 'left') {
        if (!this.seats.includes(player)) return;
        for (const p of this.seats) {
            if (!p.disconnected) this.send(p, {type:'closed', reason:p === player ? reason : 'opponent-left'});
        }
        if (this.shot) this.spectatorCue({type:'spectator-stop'});
        this.seats = [];
        this.game = this.shot = this.ranked = null;
        this.revision++;
    }
    command(player, action, revision, position, angle, power, platform) {
        if (action === 'leave') return this.forget(player);
        if (!this.present(player)) return;
        const now = this.clock();
        if (action === 'solo' || action === 'versus') {
            if (this.seats.includes(player)) return;
            if (this.seats.length && (action !== 'versus' || this.game)) return this.send(player, {type:'busy'});
            this.seats.push(player);
            this.game = (action === 'solo' || this.seats.length === 2) ? Rules.create(this.seats.length) : null;
            this.ranked = action === 'solo' && player.nftId && typeof platform?.recordMinigameScore === 'function'
                ? {id:randomUUID(), nftId:player.nftId, wallet:player.walletId, platform} : null;
            this.deadline = now + 120000;
            this.revision++;
            return this.publish();
        }
        if (action !== 'roll' || !this.game || this.game.done || this.shot || this.seats[this.game.turn] !== player ||
            revision !== this.revision || ![position,angle,power].every(Number.isInteger) ||
            Math.abs(position) > Rules.maxPosition || Math.abs(angle) > 100 || power < 0 || power > 100) return;
        const release = {position, angle, power};
        const outcome = Rules.simulate(this.game.mask, release);
        this.shot = {outcome, started:now, sounded:false};
        this.revision++;
        this.deadline = now + 120000;
        const shot = {mask:this.game.mask, release};
        for (const p of this.seats) this.send(p, {type:'roll', ...shot});
        this.spectatorCue({type:'spectator-roll', ...shot});
    }
    async saveScore(player, ranked, value, revision) {
        let status = 'saved', receipt;
        try {
            receipt = await ranked.platform.recordMinigameScore(bowlingBoard, ranked.id, ranked.nftId, value, ranked.wallet);
        } catch (error) {
            status = 'unavailable';
            console.warn('Bowling score delivery failed:', error.message);
        }
        if (this.ranked !== ranked || !this.present(player)) return;
        this.send(player, {type:'score-status', revision, status});
        sendRecordReceipt(player, bowlingBoard, ranked.id, value, receipt);
    }
    spectatorCue(event) {
        // Map authoring can replace scene objects without recreating the lane.
        const scene = this.world.map.getSceneAt(this.area.x, this.area.y);
        if (!scene) return;
        for (const player of Object.values(this.world.players)) {
            if (this.seats.includes(player) || player.isDead || player.disconnected || player.isBot() ||
                !sameAudioScene('bowling', scene, this.world.map.getSceneAt(player.x, player.y))) continue;
            this.send(player, {...event, source:this.source});
        }
    }
    tick() {
        if (!this.seats.length) return;
        const absent = this.seats.find(p => !this.present(p));
        if (absent) return this.forget(absent);
        const now = this.clock();
        if (now >= this.deadline) return this.forget(this.seats[0], 'timeout');
        const shot = this.shot;
        if (!shot) return;
        const elapsed = now - shot.started;
        if (!shot.sounded && shot.outcome.impactMs !== null && elapsed >= shot.outcome.impactMs) {
            shot.sounded = true;
            const count = Rules.count(this.game.mask) - Rules.count(shot.outcome.remaining);
            if (count) this.spectatorCue({type:'impact', count});
        }
        if (elapsed < shot.outcome.duration + 400) return;
        Rules.record(this.game, shot.outcome.remaining);
        this.shot = null;
        this.publish();
        if (this.game.done && this.ranked) {
            void this.saveScore(this.seats[0], this.ranked, Rules.scores(this.game.cards[0]).at(-1), this.revision);
        }
    }
}
module.exports = BowlingLane;
