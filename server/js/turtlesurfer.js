const Course = require('../../shared/js/turtlesurf');
const Types = require('../../shared/js/gametypes');
const {cancelFishing} = require('./fishingequipment');

const {SHARKBOSS, M88NJAWS, SEACREATURE, TENTACLE, TENTACLE2, M88NOCTOPUSSY} = Types.Entities;
const waterKinds = new Set([SHARKBOSS, M88NJAWS, SEACREATURE, TENTACLE, TENTACLE2, M88NOCTOPUSSY]);

function sheltered(player, mob) {
    return !!player?.turtleRide && waterKinds.has(mob?.kind);
}

function publish(player, run) {
    const state = {phase:run.phase, x:run.x, y:run.y, seconds:run.seconds,
        roll:run.roll, cleared:run.cleared, passed:run.passed, clean:run.clean};
    const packet = [Types.Messages.TURTLE_SURF, player.id, state];
    player.broadcast({serialize: () => packet}, false);
}

function end(player, phase) {
    const run = player.turtleRide;
    if (!run) return;
    player.turtleRide = null;
    run.phase = phase;
    run.x = player.x;
    run.y = player.y;
    publish(player, run);
    player.server.combat?.teleport(player);
}

function command(player, action) {
    const run = player.turtleRide;
    if (run) {
        if (action === 'leave') end(player, 'left');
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
    Course.advance(run, dt);
    const x = Math.round(run.x), y = Math.round(run.y);
    if (!player.server.isValidPosition(x, y)) { end(player, 'left'); return; }
    if (x !== player.x || y !== player.y) {
        player.setPosition(x, y);
        player.zone_callback();
    }
    if (run.phase === 'finish') {
        player.setPosition(run.dock.x, run.dock.y);
        player.zone_callback();
    }
    if (run.phase !== 'riding') end(player, run.phase);
    else publish(player, run);
}
module.exports = {command, tick, sheltered};
