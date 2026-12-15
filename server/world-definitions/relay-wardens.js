const names = ['relaycryo', 'relayspin', 'relayoptic'];

// A Warden belongs to a single lab cycle. The scene, not a respawn timer,
// brings a fresh one online after the team restarts the console.
function createWardens(world) {
    const Mob = require('../js/mob');
    const Types = require('../../shared/js/gametypes');
    let mobs;
    function spawn(units) {
        mobs = units.map(({from},i) => {
            const mob = new Mob(world.nextMobId(),Types.getKindFromString(names[i]),...from);
            mob.handleRespawn = () => {};
            mob.onMove(world.onMobMoveCallback.bind(world));
            mob.onExitCombat(world.onMobExitCombatCallback.bind(world));
            world.addMob(mob);
            return mob;
        });
    }

    function patrol(i, point) {
        const mob = mobs[i];
        if (mob.isDead) return null;
        // The normal LooperLands combat controller owns pursuit while aggroed.
        if (mob.isInCombat()) return [mob.x,mob.y];
        const [x,y] = point.map(Math.round);
        if (mob.x !== x || mob.y !== y) mob.move(x,y);
        return point;
    }

    function disable(i) {
        const mob = mobs[i];
        if (!mob.isDead) world.despawn(mob);
    }

    return {spawn,patrol,disable};
}

module.exports = {createWardens};
