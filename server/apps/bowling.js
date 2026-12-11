const TableChat = require('./tablechat');
const Rules = require('../../client/apps/bowling/rules');
const Types = require('../../shared/js/gametypes');

class BowlingLane {
    constructor(world, area, clock = Date.now) {
        this.world = world;
        this.area = area;
        this.clock = clock;
        this.chat = new TableChat(clock);
        this.scene = world.map.getSceneAt(area.x, area.y);
        this.source = {x:area.x + .5, y:area.y - 5, radius:16, volume:1};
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
            game:this.game, chatScope:this.chat.scope(this.chatPlayers()), names:this.seats.map(player => player.name)}));
    }
    forget(player, reason = 'left') {
        if (!this.seats.includes(player)) return;
        for (const p of this.seats) {
            if (!p.disconnected) this.send(p, {type:'closed', reason:p === player ? reason : 'opponent-left'});
        }
        this.seats = [];
        this.game = this.shot = null;
        this.revision++;
    }
    command(player, action, revision, position, angle, power) {
        if (action === 'leave') return this.forget(player);
        if (!this.present(player)) return;
        const now = this.clock();
        if (action === 'solo' || action === 'versus') {
            if (this.seats.includes(player)) return;
            if (this.seats.length && (action !== 'versus' || this.game)) return this.send(player, {type:'busy'});
            this.seats.push(player);
            this.game = (action === 'solo' || this.seats.length === 2) ? Rules.create(this.seats.length) : null;
            this.deadline = now + 120000;
            this.revision++;
            return this.publish();
        }
        if (action !== 'roll' || !this.game || this.game.done || this.shot || this.seats[this.game.turn] !== player ||
            revision !== this.revision || ![position,angle,power].every(Number.isInteger) ||
            Math.abs(position) > 100 || Math.abs(angle) > 100 || power < 0 || power > 100) return;
        const release = {position, angle, power};
        const outcome = Rules.simulate(this.game.mask, release);
        this.shot = {outcome, started:now, sounded:false};
        this.revision++;
        this.deadline = now + 120000;
        for (const p of this.seats) this.send(p, {type:'roll', mask:this.game.mask, release});
    }
    impact(count) {
        const {x,y,radius} = this.source;
        const room = this.scene;
        if (!room) return;
        for (const p of Object.values(this.world.players)) {
            if (this.seats.includes(p) || p.isDead || p.disconnected || p.isBot() ||
                p.x < room.x || p.x >= room.x+room.w || p.y < room.y || p.y >= room.y+room.h ||
                Math.hypot(p.x-x,p.y-y) >= radius) continue;
            this.send(p, {type:'impact', source:this.source, count});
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
            this.impact(Rules.count(this.game.mask) - Rules.count(shot.outcome.remaining));
        }
        if (elapsed < shot.outcome.duration + 400) return;
        Rules.record(this.game, shot.outcome.remaining);
        this.shot = null;
        this.publish();
    }
}
module.exports = BowlingLane;
