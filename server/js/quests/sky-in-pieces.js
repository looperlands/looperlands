const Types = require('../../../shared/js/gametypes');
const {id, title, scenes, pose} = require('../../../client/js/burrwoodsky-worker');
const {weather, atmosphere} = require('../../../tools/worlds/burrwood.json');
const WorldTime = require('../../../client/js/worldtime-worker');
const SceneWeather = require('../../../client/js/weather-worker');
const WorldClock = require('../worldclock');
const {isActive} = require('./burrwood-bestiary');

const pages = {
    balloon: ['Striped balloon', 'Stump Square, east of the bakery.'],
    dam: ['Toothmark Dam', 'Find the waterwheel west of Stump Square.'],
    crown: ['Crown Post', 'Photograph the mail chute high in the canopy.'],
    falls: ['Seven Falls', 'Follow the east road past Sundew Mere.'],
    glider: ['Sunrise · Flying Yard', 'Catch the first light on the glider’s wings, 05:00–07:00.'],
    inn: ['Rain · Dry Sock Inn', 'Photograph the inn from outside in a shower.'],
    bridge: ['Snow · Heron Steps', 'Catch the snow over the little river bridge west of the Heron Steps.'],
    telescope: ['Moonlight · The Rookery', 'Frame the telescope southwest of the stairs, 19:00–05:00.'],
    conker: ['The Little Fisherman', 'Frame Conker beside the upper brook in Briarberry Covert.'],
    friends: ['An Unlikely Friendship', 'Watch for a copper butterfly just above the hedgehog south of Rye Bakery.'],
    tea: ['Afternoon Tea', 'Frame Kip to the left of Oona outside the lotus house at Sundew Mere, 14:00–19:00.'],
    market: ['Three’s a Crowd', 'Frame Tansy between Fenn above and Purl below at the west market before supper, 19:00–19:30.'],
    dive: ['The Golden Dive · Sunrise', 'Bait the fish at Kingfisher Reach. Catch the golden kingfisher mid-dive at sunrise.'],
    frogs: ['The Rain Orchestra · Rain', 'Arrange three hollow reeds at Stump Pond. Catch all three frogs singing in the rain.'],
    kites: ['The Silent Messenger · Snow', 'Repair three letter kites at Kite Crossing. Frame the white owl between them in the snow.'],
    blue: ['The Blue Hour · Moonlight', 'Gather nectar in Briarberry Covert. Wake the west, east and middle moonflowers in order. Catch the blue butterfly landing by moonlight.']
};
const special = scenes.filter(scene => scene.preps.length);
const preparationFlag = (id, index) => 'burr:sky:' + id + ':' + index;
const iris = 1800000081;
const quest = {
    id, mapId: 'burrwood', name: title, npc: iris, returnToNpc: iris,
    requiredLevel: 1, level: 1, localBuilder: true, dialogueOnly: true, ordered: false, photoScene: 'sky-in-pieces',
    startText: '“I tried to draw all of Burrwood on one long sheet. By the time I reached the falls, the light had changed.”\n\n“Take my notebook. Match the sixteen sketches in any order. Each photograph brings a little piece of your panorama to life.”',
    inProgressText: '“That’s {{done}} of {{amount}} sketches. Check your Journal for the next bit of good light.”',
    returnHint: 'Take your finished notebook back to Iris on the north bank of Stump Pond.',
    endText: '“Look! Even the wings move. Wait a minute. That one’s come off the page!”\n\n“A blue butterfly. Stand still a little while. I think it likes your shoulder.”',
    objectives: scenes.map(({id, stand, preps}) => {
        const [photoName, label] = pages[id];
        return {id, eventType: 'PHOTO_TAKEN', target: 'sky:' + id, amount: 1, photoName, label, ...stand,
            requiredChoices: preps.map((_, i) => preparationFlag(id, i + 1))};
    })
};

function preparations(data) {
    const choices = new Set(data.choices);
    return Object.fromEntries(special.map(({id, preps}) => {
        let count = 0;
        while (count < preps.length && choices.has(preparationFlag(id, count + 1))) count++;
        return [id, count];
    }));
}

// Use the outdoor lighting curve and weather phase that the game renders.
// The weather cycle is 56 minutes, so it drifts relative to the hour-long day.
const {dawn, dawnDuration, dusk, duskDuration} = atmosphere.find(area => area.sceneId === '4').dayNight;
function conditionsAt(time) {
    const hour = WorldTime.minuteOfDay(time) / 60;
    const {phase} = SceneWeather.sample(weather, time);
    return {sunrise: hour >= dawn && hour < dawn + dawnDuration, moonlight: hour >= dusk + duskDuration || hour < dawn,
        rain: phase === 'rain', snow: phase === 'snow'};
}

// SceneWeather switches phase halfway through each fade. Keep these timestamps
// absolute so the notebook can count down without a fresh packet every second.
function forecastAt(time) {
    const period = weather.sequence.reduce((total, row) => total + row.duration * 1000, 0);
    const forecast = {};
    let start = weather.transition * 500;
    for (const {type, duration} of weather.sequence) {
        const end = start + duration * 1000;
        if (type === 'rain' || type === 'snow') {
            const offset = (Math.floor((time - end) / period) + 1) * period;
            forecast[type] = {start: start + offset, end: end + offset};
        }
        start = end;
    }
    return forecast;
}

const near = (a, b, across, down) => Math.abs(a.x - b.x) <= across && Math.abs(a.y - b.y) <= down;
const portraits = {
    conker: actor => !!actor('conker'),
    tea: actor => actor('kip')?.x < actor('oona')?.x,
    market: actor => actor('fenn')?.y < actor('tansy')?.y && actor('tansy')?.y < actor('purl')?.y
};
function framed(scene, world, player, ids) {
    if (scene.id === 'friends') {
        return ids.has('fx:hedgehog0') && world.placedFx?.rows.some(row => row.id === 'hedgehog0' && near(scene, row, 0, 0));
    }
    const composition = portraits[scene.id];
    if (!composition) return true;
    // The camera supplies instance IDs, never the cast or their positions.
    // A passing stranger, a sleeper at home or a second photo can't fill a gap.
    const cast = new Map();
    for (const id of ids) {
        const npc = world.npcs[id];
        if (npc && (!world.entities || world.entities[id] === npc) && near(scene, npc, 4, 2) && near(player, npc, 7, 5)) {
            cast.set(npc.kind, npc);
        }
    }
    return composition(name => cast.get(Types.getKindFromString('burrwood_' + name)));
}

const lightHints = {sunrise: 'Try at sunrise, 05:00–07:00.', moonlight: 'Try by moonlight, 19:00–05:00.',
    rain: 'Wait for rain.', snow: 'Wait for snow.'};
// The first exposure paints a 215 ms shutter animation before reporting.
// Allow that and a short network hop without trusting a client timestamp.
const shutterAllowance = 350;
function photograph(world, player, ids, data, time) {
    // The camera frames one composition per exposure, even on a wide screen.
    const [scene, other] = scenes.filter(row => ids.has('sky:' + row.id));
    if (!scene || other || !near(player, scene, 16, 11)) return;
    if (world.map && world.map.getSceneAt(player.x, player.y)?.id !== world.map.getSceneAt(scene.x, scene.y)?.id) return;
    const {id, condition, preps} = scene;
    const objective = quest.objectives.find(step => step.id === id);
    if (portraits[id] || id === 'friends' || preps.length) {
        if (!near(player, scene, 5, 4)) return {message: 'Move a little closer to match the sketch.'};
    }
    const prepared = preparations(data)[id];
    if (preps[prepared]) return {message: preps[prepared].label + ' first. Press E nearby.'};
    const conditions = conditionsAt(time);
    if (!pose(id, time, prepared, conditions).ready) {
        const shutter = time - shutterAllowance;
        if (!pose(id, shutter, prepared, conditionsAt(shutter)).ready) {
            if (condition && !conditions[condition]) return {message: lightHints[condition]};
            return {message: 'Wait for the pose in the sketch, then retake the photo.'};
        }
    }
    if (!framed(scene, world, player, ids)) return {message: objective.label};
    return objective;
}

function createScene(world) {
    const pending = new Set();
    const sessionFor = player => world.server?.cache?.get(player.sessionId);
    const active = session => session?.mapId === quest.mapId && isActive(session.gameData, quest.id);
    return {
        packet(player) {
            if (!player) return;
            const session = sessionFor(player);
            if (!active(session)) return;
            const {gameData} = session;
            const done = require('./objectives').progress(gameData, quest).filter(o => o.done).map(o => o.id);
            const time = WorldClock.now();
            const sky = {active: true, done, preparations: preparations(gameData), conditions: conditionsAt(time)};
            return {sky: {...sky, forecast: forecastAt(time)}, rendererExtensions: [{id: 'burrwood-sky', script: 'burrwood-sky-worker.js', data: sky}]};
        },
        photo(player, ids) {
            const session = sessionFor(player);
            if (active(session)) return photograph(world, player, ids, session.gameData, WorldClock.now());
        },
        async prepare(player, id, index) {
            const session = sessionFor(player);
            const scene = special.find(row => row.id === id);
            if (!scene || !active(session) || pending.has(session.nftId)) return;
            const {gameData, nftId} = session;
            const next = preparations(gameData)[id];
            const step = scene.preps[next];
            if (!step || index !== next + 1 || !near(player, step, 1, 1)) return;
            const key = preparationFlag(id, index);
            pending.add(nftId);
            try {
                const saved = await require('../dao').registerChoice(nftId, key);
                if (!saved || saved.success === false || saved.status === false) throw new Error('Could not save preparation');
                const latest = sessionFor(player);
                if (latest?.nftId !== nftId) return;
                latest.gameData.choices = [...new Set([...(latest.gameData.choices || []), key])];
                world.server.cache.set(player.sessionId, latest);
                const following = scene.preps[index];
                if (following) return {message: 'Next, ' + following.label.toLowerCase() + '.'};
                const ready = conditionsAt(WorldClock.now())[scene.condition];
                return {message: ready ? 'Ready! Photograph the pose in your sketch.' : 'All set. ' + lightHints[scene.condition]};
            } catch {
                return {message: 'Couldn’t save that step. Press E to try again.'};
            } finally {
                pending.delete(nftId);
            }
        }
    };
}

module.exports = {id, quest, createScene, preparations, preparationFlag, conditionsAt};
