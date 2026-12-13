const Types = require('../../shared/js/gametypes');
const {SeasonalScene} = require('../js/seasonalscene');

const sign = {key: 'penguin-ice:sign', kind: 'villagesign1', label: 'Penguin ice puzzle', interactionLabel: 'Play', x: 148, y: 26};

function register(target) {
    target.register('duckville', {
        id: 'winter-penguin-puzzle',
        dialogues: [{
            key: sign.key, npc: Types.getKindFromString(sign.kind), name: sign.label, start: 'play',
            nodes: {play: {activity: 'penguin-ice', text: 'Slide in a straight line. Can you come to a stop on the flag?'}}
        }],
        createScene(world) {
            const sceneId = world.map.getSceneAt(sign.x, sign.y)?.id;
            // The sign stands just east of the rink, beside the flag.
            const rink = {id: 'winter-penguin-puzzle', script: 'winter-penguin-puzzle-worker.js',
                data: {sceneId, x: sign.x - 10, y: sign.y - 2}};
            const actors = new SeasonalScene(world, [{actors: [sign], ambientSounds: []}]);
            return {
                tick: () => actors.tick(),
                packet: () => sceneId != null ? {rendererExtensions: [rink]} : {}
            };
        }
    });
}

module.exports = {register};
