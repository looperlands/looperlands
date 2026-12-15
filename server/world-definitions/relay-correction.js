// Reconcile a stale walk path if another player closed the shutter or took the crate.
function returnToFloor(player, point) {
    const {Teleport} = require('../js/message');
    player.setPosition(...point);
    player.broadcast(new Teleport(player),false);
    player.zone_callback();
    return point;
}

module.exports = {returnToFloor};
