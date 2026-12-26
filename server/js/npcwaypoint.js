const DialogueFormat = require('../../shared/js/dialogueformat');

function validIdleAnimation(name) {
    return name === undefined || (typeof name === 'string' && /^idle_[a-z0-9_]{1,40}$/.test(name));
}

function validWaypoint(stop) {
    return Number.isFinite(stop.waitSeconds) && stop.waitSeconds >= 1 &&
        validIdleAnimation(stop.idleAnimation) &&
        (!stop.line || DialogueFormat.isValid(stop.line)) &&
        (!stop.sound || ['watersplash', 'honk', 'npc'].includes(stop.sound));
}

module.exports = {validIdleAnimation, validWaypoint};
