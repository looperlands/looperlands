const Types = require('../../shared/js/gametypes');
const Messages = require('./message');
const {cancelFishing} = require('./fishingequipment');
const config = require('../world-definitions/beach-waves');
const T = Types.Messages;
const distance = (a,b) => Math.abs(a.x-b.x) + Math.abs(a.y-b.y);
const status = (player, state) => player.send([T.BEACH_WAVES, state]);
const steps = [[1,0],[-1,0],[0,1],[0,-1]];

class BeachWaves {
    constructor(world, settings = config, now = Date.now) {
        this.world = world;
        this.config = settings;
        this.now = now;
        this.queue = [];
        this.runs = new Set();
        this.detached = new Map();
        this.marshal = world.addNpc(Types.Entities.GUARD, settings.marshal.x, settings.marshal.y);
    }

    introduce(player) {
        if (player.isBot()) return;
        status(player, {phase:'beacon', marshal:this.marshal.id, ...this.config.marshal, area:this.config.area});
    }

    lobby() {
        this.queue.forEach((p,i) => status(p,{phase:'lobby', size:this.queue.length, host:i===0}));
    }

    withdraw(p) {
        if (!this.queue.includes(p)) return;
        this.queue = this.queue.filter(member => member !== p);
        if (!p.disconnected) status(p,{phase:'closed'});
        this.lobby();
    }

    command(p, action, x, y) {
        if (p.beachRun) {
            if (action === 'step') p.beachRun.step(p,x,y);
            if (action === 'strike') p.beachRun.hit(p);
            if (action === 'leave') p.beachRun.leave(p);
            return;
        }
        if (action === 'leave') return this.withdraw(p);
        // The incoming command itself counts as one pending message.
        if (!['solo','join','start'].includes(action)) return;
        if (!this.eligible(p, 1)) return status(p,{phase:'unavailable'});
        if (action === 'solo' && !this.queue.includes(p)) this.start([p]);
        if (action === 'join' && !this.queue.includes(p)) {
            if (this.queue.length === 4) return status(p,{phase:'full'});
            this.queue.push(p);
            this.lobby();
        }
        if (action === 'start' && this.queue[0] === p) {
            for (const member of [...this.queue]) if (!this.eligible(member, member===p ? 1 : 0)) this.withdraw(member);
            if (this.queue[0] === p && this.queue.length >= 2) this.start(this.queue.splice(0));
        }
    }

    eligible(p, allowedPending = 0) {
        return this.world.players[p.id] === p && p.hasEnteredGame && !p.disconnected && !p.isDead &&
            !p.sequenceLock && !p.turtleRide && !p.isBot() && !p.clientReloadPending &&
            (p.pendingMessages || 0) <= allowedPending && distance(p,this.marshal) <= 3;
    }

    start(players) {
        const run = new BeachRun(this,players);
        this.runs.add(run);
        for (const p of players) {
            cancelFishing(p);
            p.clearTarget();
            this.world.closePlayerCompanions(p);
            this.world.releasePlayerAggro(p);
            this.world.combat?.disable(p);
            p.broadcast(new Messages.Destroy(p));
            this.world.removeFromGroups(p);
            this.world.scenes?.forget(p);
            clearInterval(p.flowInterval);
            // Keep the authenticated connection and its public return position. Public combat,
            // group delivery and background world effects only enumerate the ordinary registries.
            delete this.world.entities[p.id];
            delete this.world.players[p.id];
            delete this.world.outgoingQueues[p.id];
            this.detached.set(p.id,p);
            p.beachRun = run;
        }
        run.begin();
    }

    restore(p) {
        this.detached.delete(p.id);
        p.beachRun = null;
        if (p.disconnected) return;
        this.world.players[p.id] = p;
        this.world.outgoingQueues[p.id] = [];
        this.world.addEntity(p);
        p.send(new Messages.Teleport(p).serialize());
        this.world.pushRelevantEntityListTo(p);
        this.world.pushToggledLayersTo(p);
        this.world.pushTileStagesTo(p);
        p.startFlowPolling();
    }

    tick() {
        const now = this.now();
        if (now < (this.nextTick || 0)) return;
        this.nextTick = now + 100;
        for (const p of [...this.queue]) if (!this.eligible(p)) this.withdraw(p);
        for (const run of this.runs) run.tick(now);
    }

    forgetPlayer(p) {
        this.withdraw(p);
        p.beachRun?.leave(p);
    }
}

class BeachRun {
    constructor(manager,players) {
        this.manager = manager;
        this.config = manager.config;
        this.size = players.length;
        this.members = new Map(players.map((p,i) => [p,{
            id:p.id, x:this.config.starts[i][0], y:this.config.starts[i][1],
            hp:this.config.playerHp, nextHit:0, nextStep:0
        }]));
        this.mobs = new Map();
        this.wave = 0;
        this.deadline = null;
    }

    send(packet, except) {
        for (const p of this.members.keys()) if (p !== except) p.send(packet);
    }

    begin() {
        this.pause();
        for (const [p,member] of this.members) {
            p.send([T.LIST,...[...this.members.keys()].filter(peer=>peer!==p).map(peer=>peer.id)]);
            p.send(new Messages.Teleport(member).serialize());
            for (const [peer,pos] of this.members) if (peer !== p) {
                const packet = peer.spawn().serialize();
                packet[3] = pos.x; packet[4] = pos.y;
                p.send(packet);
            }
        }
    }

    publish() {
        const wave = this.config.waves[this.wave-1];
        const timeLeftMs = this.deadline === null ? null : Math.max(0,this.deadline-this.manager.now());
        const standing = [...this.members.values()].filter(m=>m.hp>0).length;
        for (const [p,m] of this.members) status(p,{phase:this.phase, wave:this.wave, total:this.config.waves.length,
            size:this.size, standing, gone:this.size-this.members.size, hp:m.hp, maxHp:this.config.playerHp, timeLeftMs,
            startsInMs:this.phase==='warning' ? Math.max(0,this.next-this.manager.now()) : null,
            remaining:this.pending + this.mobs.size, lanes:wave.lanes, elites:this.eliteCount});
    }

    pause() {
        this.phase = 'warning';
        this.deadline = null;
        this.wave++;
        this.spec = this.config.waves[this.wave-1];
        this.count = this.spec.pack.length + Math.ceil(this.spec.pack.length*.75)*(this.size-1);
        this.eliteCount = Array.from({length:this.count},(_,i)=>this.spec.pack[i%this.spec.pack.length]).filter(rank=>rank.elite).length;
        this.pending = this.count;
        this.next = this.manager.now() + this.config.pauseMs;
        for (const member of this.members.values()) if (member.hp) member.hp = Math.min(this.config.playerHp, member.hp+this.config.recovery);
        this.publish();
    }

    inside(x,y) {
        const a = this.config.area;
        return Number.isInteger(x) && Number.isInteger(y) && x>=a.x && x<a.x+a.width && y>=a.y && y<a.y+a.height &&
            this.manager.world.isValidPosition(x,y);
    }

    step(p,x,y) {
        const m = this.members.get(p), now = this.manager.now();
        if (m.x===x && m.y===y) return;
        if (!m.hp || !this.inside(x,y) || distance(m,{x,y})!==1 || now<m.nextStep-250) {
            p.send(new Messages.Teleport(m).serialize());
            return;
        }
        m.nextStep = Math.max(now,m.nextStep)+90;
        Object.assign(m,{x,y});
        this.send(new Messages.Move(m).serialize(),p);
    }

    pollingInfo() {
        const characterInfo = {};
        for (const mob of this.mobs.values()) characterInfo[mob.id] = {hitPoints:mob.hitPoints, maxHitPoints:mob.maxHitPoints, classEmoji:''};
        return {characterInfo};
    }

    hit(p,id,ranged = false) {
        const m = this.members.get(p), now = this.manager.now();
        if (this.expire(now)) return;
        const mob = id === undefined ? [...this.mobs.values()].sort((a,b)=>distance(a,m)-distance(b,m))[0] : this.mobs.get(id);
        if (!m.hp || now<m.nextHit || this.phase!=='wave') return;
        if (!mob || distance(mob,m)>(ranged ? 4 : 1)) {
            if (id===undefined && now>=(m.nextMissCue || 0)) {
                m.nextMissCue=now+1000;
                status(p,{phase:'miss'});
            }
            return;
        }
        m.nextHit = now+550;
        mob.receiveDamage(4,p.id);
        this.send(new Messages.Attack(p.id,mob.id).serialize(),p);
        this.send(new Messages.Damage(mob,4).serialize());
        status(p,{phase:'hit',kind:mob.kind,damage:4,hp:mob.hitPoints,maxHp:mob.maxHitPoints});
        if (mob.hitPoints <= 0) {
            this.mobs.delete(mob.id);
            this.send(mob.despawn().serialize());
            if (!this.mobs.size && !this.pending) {
                if (this.wave===this.config.waves.length) this.finish(true);
                else this.pause();
            } else this.publish();
        }
    }

    spawn(now) {
        const i = this.count-this.pending, lanes = this.spec.lanes;
        const [x,y] = this.config.lanes[lanes[i%lanes.length]];
        const Mob = require('./mob');
        const stats = this.spec.pack[i%this.spec.pack.length];
        const mob = new Mob(this.manager.world.nextMobId(),stats.kind,x,y);
        mob.elite = Boolean(stats.elite);
        mob.level = stats.level;
        mob.resetHitPoints(stats.hp);
        mob.attackDamage = stats.damage;
        mob.nextSwing = now+this.config.swingMs;
        this.mobs.set(mob.id,mob);
        this.pending--;
        this.send(mob.spawn().serialize());
    }

    expire(now) {
        if (this.deadline === null || now < this.deadline) return false;
        this.finish(false,'timeout');
        return true;
    }

    tick(now) {
        if (this.expire(now)) return;
        if (now<this.next) return;
        this.next = now+this.config.moveMs;
        const opening = this.phase==='warning';
        if (opening) {
            this.phase='wave';
            this.deadline = now + this.config.waveTimeMs;
            this.publish();
        }
        const batch = opening ? this.spec.lanes.length : Math.ceil(this.size/2);
        for (let i=0;i<batch && this.pending;i++) this.spawn(now);
        for (const mob of this.mobs.values()) {
            const target = [...this.members.values()].filter(m=>m.hp).sort((a,b)=>distance(a,mob)-distance(b,mob))[0];
            if (!target) return this.finish(false);
            if (distance(target,mob)<=1) {
                if (now>=mob.nextSwing) {
                    mob.nextSwing=now+this.config.swingMs;
                    this.send(new Messages.Attack(mob.id,target.id).serialize());
                    target.hp=Math.max(0,target.hp-mob.attackDamage);
                    const victim=this.manager.detached.get(target.id);
                    status(victim,{phase:'hurt',attacker:mob.id,kind:mob.kind,damage:mob.attackDamage,hp:target.hp});
                    if (!target.hp) {
                        this.send(new Messages.Destroy(target).serialize(),victim);
                    }
                    this.publish();
                    if (!target.hp && ![...this.members.values()].some(m=>m.hp)) return this.finish(false);
                }
            } else {
                const next = steps.map(([dx,dy])=>({x:mob.x+dx,y:mob.y+dy}))
                    .filter(t=>this.inside(t.x,t.y) && distance(t,target)<distance(mob,target) &&
                        ![...this.mobs.values()].some(other=>other!==mob && distance(other,t)===0))
                    .sort((a,b)=>distance(a,target)-distance(b,target))[0];
                if (next) {
                    mob.setPosition(next.x,next.y);
                    this.send(new Messages.Move(mob).serialize());
                }
            }
        }
    }

    result(p,phase,reason) {
        const cleared = phase==='won' ? this.wave : this.wave-1;
        p.beachBest ||= {};
        p.beachBest[this.size] = Math.max(cleared,p.beachBest[this.size] || 0);
        if (!p.disconnected) status(p,{phase,cleared,size:this.size,best:p.beachBest[this.size],reason});
        this.manager.restore(p);
    }

    leave(p) {
        if (this.expire(this.manager.now())) return;
        this.members.delete(p);
        this.send(new Messages.Destroy(p).serialize());
        this.result(p,'left');
        if (![...this.members.values()].some(m=>m.hp)) this.finish(false);
        else this.publish();
    }

    finish(won,reason = 'defeated') {
        this.deadline = null;
        this.manager.runs.delete(this);
        this.mobs.clear();
        for (const p of this.members.keys()) this.result(p,won?'won':'lost',won ? undefined : reason);
        this.members.clear();
    }
}

module.exports = BeachWaves;
