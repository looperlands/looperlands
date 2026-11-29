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

function registerChalice(target, event) {
    const cup = event?.actors.find(actor => actor.key === 'new-year:chalice');
    if (!cup) return;
    const schedule = {...event.availability, enabled: event.enabled};
    const glint = {id: 'new-year-chalice', script: 'new-year-chalice-worker.js', data: {x: cup.x, y: cup.y}};
    target.register('m88n', {
        id: 'new-year-toast',
        createScene: world => ({
            packet(player) {
                if (!player || Math.abs(player.x - cup.x) > 24 || Math.abs(player.y - cup.y) > 20 ||
                    !isAvailable(schedule, player.holidayPreview?.date)) return {};
                const session = player.holidayPreview ? player.holidayPreview.session : world.server.cache.get(player.sessionId);
                const choices = session?.gameData?.choices || [];
                return choices.includes('new-year:toast-delivered') && !choices.includes('new-year:cup-raised')
                    ? {rendererExtensions: [glint]} : {};
            }
        })
    });
}

module.exports = {register, registerChalice};
