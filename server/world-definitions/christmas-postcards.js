const {isAvailable} = require('../js/contentavailability');
const {readDocument} = require('../js/localworldauthoring');
const legacyOutdoorAreas = require('./legacy-outdoor-areas');
const {typesForMap} = require('../../client/js/sceneenvironment');

const availability = {annual: {start: '12-15', end: '01-01'}};
const snow = {type: 'snow', intensity: .68, wind: .28};

function authoredWeatherExposure(root, mapId) {
    try {
        return readDocument(root, mapId).scenes || [];
    } catch (error) {
        console.warn('Could not read authored weather exposure for ' + mapId + ': ' + error.message);
        return [];
    }
}

function christmasForecast(root, mapId) {
    const scenes = authoredWeatherExposure(root, mapId);
    const legacy = legacyOutdoorAreas[mapId];
    const outdoor = scenes.filter(scene => scene.weatherExposure === 'outdoor').map(scene => String(scene.id));
    const indoor = scenes.filter(scene => scene.weatherExposure === 'indoor').map(scene => String(scene.id));
    // Production can serve the original map export without the Mapmaker scene metadata.
    return {...snow, areas: legacy?.areas, outdoorSceneIds: [...(legacy?.outdoorSceneIds || []), ...outdoor],
        indoorSceneIds: indoor};
}

function createChristmasPostcardScene(root, mapId) {
    const active = {christmasPostcards: true};
    // Burrwood keeps its own cycle, including occasional snow, during the postcard event.
    if (mapId !== 'burrwood' && typesForMap(mapId).includes(snow.type)) {
        active.christmasWeather = christmasForecast(root, mapId);
    }
    return {
        packet(player) {
            return isAvailable(availability, player?.holidayPreview?.date) ? active : undefined;
        }
    };
}

module.exports = {createChristmasPostcardScene};
