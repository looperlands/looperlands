const {isAvailable} = require('../js/contentavailability');

const celebrationDays = {annual: {start: '12-31', end: '01-02'}};
// The lantern line sits on the last strip of sand below the Party Beach stage.
const shore = {sceneId: 633, x: 58, y: 466};
const beachExtensions = ['new-year-lanterns', 'new-year-fireworks'].map(id => ({
    id, script: 'new-year-beach-worker.js', data: shore
}));

function register(target, event, maps) {
    const schedule = {...event.availability, enabled: event.enabled};
    for (const mapId of maps) {
        const beach = mapId === 'main' ? beachExtensions : [];
        const celebration = [...beach, {
            id: 'new-year-world-fireworks', script: 'new-year-world-worker.js',
            data: mapId === 'main' ? {headlineSceneId: shore.sceneId} :
                mapId === 'duckville' ? {outdoorSceneIds: [740, 742, 743]} : {}
        }];
        target.register(mapId, {
            id: 'new-year',
            createScene: () => ({
                packet(player) {
                    const date = player?.holidayPreview?.date;
                    if (!isAvailable(schedule, date)) return {};
                    return {rendererExtensions: isAvailable(celebrationDays, date) ? celebration : beach};
                }
            })
        });
    }
}

module.exports = {register};
