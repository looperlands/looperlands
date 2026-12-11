const {performance} = require('node:perf_hooks');
const Types = require('../../shared/js/gametypes');
const Layout = require('../../shared/js/echovaultlayout');
const Messages = require('./message');
const {visitEcho, paired, puzzleProgress, readMemory} = require('./echo-vault-rules');

class EchoVault {
    constructor(world, now = () => performance.now()) {
        this.world = world;
        this.now = now;
        this.attempts = new WeakMap();
    }

    state(player, now) {
        if (!this.attempts.has(player)) this.attempts.set(player, {
            since:now, track:[{at:now, x:player.x, y:player.y}], stage:0,
            mask:0, echo:null, dwell:null, issue:'', epoch:1, nextStep:now, nextAction:0
        });
        return this.attempts.get(player);
    }

    active(player) {
        return player.hasEnteredGame && !player.isDead && this.world.players[player.id] === player;
    }

    forget(player) {
        this.attempts.delete(player);
    }

    trim(s, now) {
        while (s.track.length > 1 && s.track[1].at <= now - Layout.RECORD_MS) s.track.shift();
    }

    send(player, s, now, correction = false) {
        this.trim(s, now);
        const chamber = Layout.chambers[s.stage], interval = Layout.RECORD_MS / 24;
        const samples = s.echo
            ? s.echo.path
            : s.track;
        const start = s.echo?.from ?? now - Layout.RECORD_MS;
        let index = 0;
        const timeline = Array.from({length:24}, (_, slot) => {
            const t = start + slot * interval;
            if (t < s.since) return 0;
            while (samples[index + 1]?.at <= t) index++;
            const sample = samples[index];
            if (Layout.at(sample,chamber.a)) return 2;
            if (Layout.at(sample,chamber.b)) return 3;
            if (Layout.at(sample,chamber.clock)) return 4;
            return 1;
        });
        const elapsed = s.echo ? now - s.echo.castAt : null;
        const packet = {epoch:s.epoch, mask:s.mask, stage:s.stage, issue:s.issue, timeline,
            ready:now - s.since >= Layout.RECORD_MS, age:Math.min(Layout.RECORD_MS, now - s.since),
            replay:elapsed, ghost:s.echo?.point || null, rune:!!s.echo?.rune,
            progress:puzzleProgress(chamber,s.echo),
            memory:readMemory(chamber,s.track,now - Layout.RECORD_MS,now),
            player:[player.x, player.y], correction};
        this.world.pushToPlayer(player, {serialize: () => [Types.Messages.ECHO_VAULT, packet]});
        s.lastPacket = now;
    }

    command(player, type, x, y, epoch) {
        if (!this.active(player)) return;
        const now = this.now(), s = this.state(player, now);
        if (type === 'step') {
            if (epoch !== s.epoch) return;
            this.step(player, s, x, y, now);
            return;
        }
        if (!['cast','reset','sync'].includes(type) || now < s.nextAction) return;
        s.nextAction = now + 240;
        if (type === 'sync') {this.send(player,s,now);return;}
        if (epoch !== s.epoch) return;
        if (type === 'reset') {
            const {x,y} = Layout.entry;
            this.move(player,x,y, true);
            const next = this.stateAfterReset(player,s,now);
            this.attempts.set(player,next);
            this.send(player,next,now,true);
            return;
        }
        if (s.mask === Layout.COMPLETE_MASK) return;
        if (s.echo) s.issue = 'There is already an echo.';
        else if (now - s.since < Layout.RECORD_MS) s.issue = 'Let the six-second memory fill.';
        else {
            this.trim(s,now);
            const from = now - Layout.RECORD_MS;
            s.echo = {castAt:now, from, path:s.track.slice(), index:0, point:s.track[0],
                progress:0,last:-1};
            visitEcho(Layout.chambers[s.stage],s.echo,s.echo.point);
            s.dwell = null; s.issue = '';
        }
        this.send(player,s,now);
    }

    stateAfterReset(player, s, now) {
        return {since:now, track:[{at:now,x:player.x,y:player.y}], stage:0,
            mask:0, echo:null, dwell:null, epoch:s.epoch+1, issue:'Attempt reset.', nextStep:now, nextAction:now + 240};
    }

    permitsCombat(mob, point) {
        return Layout.inCistern(mob) && Layout.inCistern(point);
    }

    move(player, x, y, teleport = false) {
        const inCistern = Layout.inCistern(player), staysInCistern = Layout.inCistern({x,y});
        player.setPosition(x,y);
        if (!staysInCistern || teleport) player.clearTarget();
        if (inCistern && !staysInCistern && !teleport) this.world.releasePlayerAggro(player);
        player.broadcast(teleport ? new Messages.Teleport(player) : new Messages.Move(player));
        if (teleport) {
            this.world.handlePlayerVanish(player);
            this.world.pushRelevantEntityListTo(player);
        } else {
            player.move_callback?.(x,y);
            player.zone_callback?.();
        }
    }

    canEnter(s, x, y) {
        const gate = Layout.gateAt(x,y);
        return (gate < 0 || !!((1 << gate)&s.mask)) && this.world.isValidPosition(x,y);
    }

    step(player, s, x, y, now) {
        const dx = x - player.x, dy = y - player.y;
        if (dx === 0 && dy === 0) return;
        const diagonal = dx !== 0 && dy !== 0;
        if (!Number.isInteger(x) || !Number.isInteger(y) ||
            Math.max(Math.abs(dx),Math.abs(dy)) !== 1 ||
            !this.canEnter(s,x,y) ||
            (diagonal && (!this.canEnter(s,x,player.y) || !this.canEnter(s,player.x,y))) ||
            now < s.nextStep) {
            // Invalidate queued predicted steps after correction; they belonged to the old route.
            s.epoch++; this.send(player,s,now,true);
            return;
        }
        // Match the client's longer diagonal travel time, with the same jitter allowance.
        const cost = Math.max(35, player.getMoveSpeed() * .85) * Math.hypot(dx,dy);
        s.nextStep = Math.max(s.nextStep + cost, now);
        this.move(player,x,y);
        const stage = Layout.stageAt(x);
        if (stage !== s.stage) {
            Object.assign(s,{stage,since:now,track:[],echo:null,dwell:null,issue:''});
        }
        s.track.push({at:now,x,y});
        this.trim(s,now);
    }

    advance(player, s, now) {
        if (!s.echo) return;
        const e = s.echo, chamber = Layout.chambers[s.stage];
        const time = now - e.castAt;
        if (time >= Layout.RECORD_MS) {
            s.echo = null; s.dwell = null;
            if (!((1 << s.stage)&s.mask)) s.issue = 'Echo faded. Try the route again; Reset starts the dungeon over.';
            return;
        }
        while (e.path[e.index + 1]?.at <= e.from + time) {
            e.index++;
            visitEcho(chamber,e,e.path[e.index]);
        }
        e.point = e.path[e.index];
        if (!paired(chamber,e,player)) {s.dwell = null;return;}
        s.dwell ??= now;
        if (now - s.dwell >= 350 && !((1 << s.stage)&s.mask)) {
            s.mask |= 1 << s.stage;
            s.issue = s.mask === Layout.COMPLETE_MASK ? 'Vault cleared. The final gate is open.' : 'Gate open. Walk through to the next chamber.';
            this.send(player,s,now);
        }
    }

    tick() {
        const now = this.now();
        for (const player of Object.values(this.world.players)) {
            if (!this.active(player)) {this.forget(player);continue;}
            const s = this.state(player,now);
            this.advance(player,s,now);
            if (now - (s.lastPacket ?? -Infinity) >= (s.echo ? 100 : 250)) this.send(player,s,now);
        }
    }
}

module.exports = EchoVault;
