const Types = require('../../shared/js/gametypes');
const {isAvailable} = require('../js/contentavailability');

function register(target, event) {
    const sign = event?.actors.find(actor => actor.key === 'christmas:penguin-ice');
    if (!sign) return;
    const availability = {...event.availability, enabled: event.enabled};
    target.register('duckville', {
        id: 'winter-penguin-puzzle',
        dialogues: [{
            key: sign.key, npc: Types.getKindFromString(sign.kind), name: sign.label, availability, start: 'play',
            nodes: {play: {activity: 'penguin-ice', text: 'Slide in a straight line. Can you come to a stop on the flag?'}}
        }],
        createScene(world) {
            const sceneId = world.map.getSceneAt(sign.x, sign.y)?.id;
            // The sign stands just east of the rink, beside the flag.
            const rink = {id: 'winter-penguin-puzzle', script: 'winter-penguin-puzzle-worker.js',
                data: {sceneId, x: sign.x - 10, y: sign.y - 2}};
            return {packet: () => sceneId != null && isAvailable(availability) ? {rendererExtensions: [rink]} : {}};
        }
    });
}

module.exports = {register};
