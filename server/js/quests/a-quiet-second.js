const {id, title, scenes, ready} = require('../../../client/js/burrwood-moments-worker');
const {pools} = require('../../../client/js/burrwood-koi-worker');
const {isActive} = require('./burrwood-bestiary');
const WorldClock = require('../worldclock');
const {shutterAllowance} = require('./photographs');
const {sample} = require('../../../client/js/weather-worker');
const {weather} = require('../../../tools/worlds/burrwood.json');

const iris = 1800000081;
const quest = {
    id, mapId: 'burrwood', name: title, npc: iris, returnToNpc: iris,
    requiredLevel: 1, level: 1, localBuilder: true, dialogueOnly: true, ordered: false, photoScene: 'burrwood-moments',
    startText: '“I sat by the river all morning. Just as I put my camera away, a kingfisher came up with a silver fish.”\n\n“Will you catch the little moments I missed? Pick any page in the Journal. It tells you where to wait and when. Press P when the moment comes.”',
    inProgressText: '“You’ve caught {{done}} of {{amount}} moments. Try another page while you wait for the light to change.”',
    returnHint: 'Bring the completed book to Iris on the north bank of Stump Pond, behind Oak Hall.',
    endText: '“That last duckling! I was so sure it had gone home.”\n\n“Let’s sit here and look through these together. I saved two Bramble Tarts for you.”',
    reward: {item: 1800000037, amount: 2},
    objectives: scenes.map(({id, x, y, photoName, label}) => ({
        id, x, y, photoName, label, eventType: 'PHOTO_TAKEN', target: 'moment:' + id, amount: 1
    }))
};

// Fireflies stay inside the log during snowfall. Match the outdoor scene
// with the same weather sequence, including the fade between phases.
function availableAt(subject, time) {
    return ready(subject, time) && (subject !== 'hollow' || sample(weather, time).snow < .05);
}

function createScene(world) {
    function activeData(player) {
        const session = player && world.server?.cache?.get(player.sessionId);
        if (session?.mapId === quest.mapId && isActive(session.gameData, id)) return session.gameData;
    }

    return {
        packet(player) {
            const data = activeData(player);
            if (!data) return;
            const done = require('./objectives').progress(data, quest).filter(o => o.done).map(o => o.id);
            return {moments: {active: true, done}, rendererExtensions: [
                {id: quest.photoScene, script: 'burrwood-moments-renderer-worker.js', data: {done}}
            ]};
        },
        photo(player, ids) {
            if (!activeData(player)) return;
            const targets = [...ids].filter(token => token.startsWith('moment:'));
            if (targets.length !== 1) return;
            const step = quest.objectives.find(o => o.target === targets[0]);
            if (!step || !Number.isFinite(player.x) || !Number.isFinite(player.y)) return;
            const scene = world.map.getSceneAt(step.x, step.y);
            if (!scene || world.map.getSceneAt(player.x, player.y)?.id !== scene.id) return;
            const near = (x,y) => Math.abs(player.x - x) <= 10 && Math.abs(player.y - y) <= 8;
            const inRange = step.id === 'deep' ? pools.some(([x,y]) => near(x,y)) : near(step.x,step.y);
            if (!inRange) {
                return {message: 'Move closer to the watch point in your Journal.'};
            }
            const now = WorldClock.now();
            if (!availableAt(step.id, now) && !availableAt(step.id, now - shutterAllowance)) return {message: step.label};
            return step;
        }
    };
}

module.exports = {quest, createScene};
