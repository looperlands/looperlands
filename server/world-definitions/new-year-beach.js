const {isAvailable} = require('../js/contentavailability');

// The lantern line sits on the last strip of sand below the Party Beach stage.
const shore = {sceneId: 633, x: 58, y: 466};
const rendererExtensions = ['new-year-lanterns', 'new-year-fireworks'].map(id => ({
    id, script: 'new-year-beach-worker.js', data: shore
}));

function register(target, event) {
    const schedule = {...event.availability, enabled: event.enabled};
    target.register('main', {id: 'new-year-beach', createScene: () => ({
        packet: () => ({rendererExtensions: isAvailable(schedule) ? rendererExtensions : []})
    })});
}

module.exports = {register};
