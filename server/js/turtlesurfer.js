const {sendRecordReceipt} = require('./minigamerecordreceipt');
const {randomUUID} = require('crypto');
const Course = require('../../shared/js/turtlesurf');
const Types = require('../../shared/js/gametypes');
const {cancelFishing} = require('./fishingequipment');

const {SHARKBOSS, M88NJAWS, SEACREATURE, TENTACLE, TENTACLE2, M88NOCTOPUSSY} = Types.Entities;
const waterKinds = new Set([SHARKBOSS, M88NJAWS, SEACREATURE, TENTACLE, TENTACLE2, M88NOCTOPUSSY]);

function sheltered(player, mob) {
    return !!player?.turtleRide && waterKinds.has(mob?.kind);
}

function publish(player, run) {
    const state = {phase:run.phase, lap:run.lap, x:run.x, y:run.y, seconds:run.seconds,
        roll:run.roll, cleared:run.cleared, passed:run.passed, clean:run.clean, misses:run.misses,
        score:run.score, gatePoints:run.gatePoints};
    const packet = [Types.Messages.TURTLE_SURF, player.id, state];
    player.broadcast({serialize: () => packet}, false);
}

function returnToDock(player, run) {
    player.setPosition(run.dock.x,run.dock.y);
    player.zone_callback();
    player.turtleRide=null;
    Object.assign(run,run.dock,{phase:'left'});
    publish(player,run);
    player.server.combat?.teleport(player);
}

function recordResult(run) {
    if (run.score > 0) {
        run.recordScore(run.score).catch(error => console.warn('Turtle Surfer score delivery failed:', error.message));
    }
}

function command(player, action, platform) {
    const run = player.turtleRide;
    if (run) {
        if (run.phase !== 'riding') return;
        if (action === 'leave') {
            run.phase='exiting';
            recordResult(run);
            run.transitionUntil=Date.now()+320;
            publish(player,run);
        }
        else if (action === 'left' || action === 'right' || action === 'steady') {
            run.lean = action === 'left' ? -1 : Number(action === 'right');
        }
        return;
    }
    if (action !== 'mount') return;
    const berth = player.server.turtleBerth;
    const atBerth = berth && player.x >= berth.x && player.x < berth.x + berth.w &&
        player.y >= berth.y && player.y < berth.y + berth.h;
    if (!atBerth || player.sequenceLock || player.isDead || player.isBot()) {
        player.send([Types.Messages.TURTLE_SURF, player.id, {phase:'unavailable'}]);
        return;
    }
    const ride = player.turtleRide = Course.create(Course.launch(berth));
    const board = 'turtlesurfer.precision';
    const runId = randomUUID(), nftId = player.nftId, wallet = player.walletId;
    player.lastRankedTurtleRun = runId;
    ride.recordScore = async score => {
        const receipt = await platform.recordMinigameScore(board, runId, nftId, score, wallet);
        if (player.lastRankedTurtleRun === runId) sendRecordReceipt(player, board, runId, score, receipt);
    };
    ride.dock = {x:ride.start.x, y:berth.y};
    ride.lastTick = Date.now();
    player.clearTarget();
    cancelFishing(player);
    player.server.releasePlayerAggro(player, mob => sheltered(player, mob));
    player.server.combat?.teleport(player);
    publish(player, ride);
}

function tick(player, now) {
    const run = player.turtleRide;
    if (!run || now - run.lastTick < 80) return;
    if (player.isDead || player.disconnected || player.clientReloadPending) {
        player.turtleRide = null;
        return;
    }
    const dt = Math.min(.25, (now - run.lastTick) / 1000);
    run.lastTick = now;
    if (run.phase !== 'riding') {
        if (now < run.transitionUntil) return;
        if (run.phase === 'exiting') returnToDock(player,run);
        else {
            // The scripted bite uses the same death, despawn and revive path as field damage.
            player.applyDamage({type:'hazard',kind:SHARKBOSS,name:'a reef shark'},player.hitPoints);
        }
        return;
    }
    Course.advance(run, dt);
    const x = Math.round(run.x), y = Math.round(run.y);
    if (!player.server.isValidPosition(x, y)) { returnToDock(player,run); return; }
    if (x !== player.x || y !== player.y) {
        player.setPosition(x, y);
        player.zone_callback();
    }
    if (run.phase !== 'riding') {
        recordResult(run);
        run.transitionUntil=now+360;
    }
    publish(player,run);
}
module.exports = {command, tick, sheltered};
