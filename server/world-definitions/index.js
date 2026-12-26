const {definitions} = require('../js/worlddefinitions');
const installed = new WeakSet();
function register(target = definitions, options = {}) {
    if (installed.has(target)) return target;
    for (const map of ['main', 'oa', 'cobsfarm', 'cobsfarmcity', 'm88n', 'MRMlabs', 'shortdestroyers', 'robits', 'taikotown', 'bitcorn']) {
        target.register(map, {id: 'map-quests', quests: require('../js/quests/' + map).quests});
    }
    require('./main').register(target);
    require('./burrwood').register(target);
    require('./points-exchange').register(target);
    const root = options.root || require('path').resolve(__dirname, '../..');
    require('./seasons').register(root, target);
    const {createChristmasPostcardScene} = require('./christmas-postcards');
    for (const mapId of require(require('path').join(root, 'server/config.json')).maps) {
        if (mapId !== 'burrwood') target.register(mapId, {id: 'potions', createScene: require('./burrwood-brewing').createPotionScene});
        target.register(mapId, {id: 'scene-parallax', createScene: require('./parallax').createParallaxScene});
        target.register(mapId, {id: 'christmas-postcards', createScene: () => createChristmasPostcardScene(root, mapId)});
    }
    require('./relay-factory').register(target);
    require('./relay-labs').register(target);
    if (options.authored !== false && options.local !== false) {
        const root = options.root || require('path').resolve(__dirname, '../..');
        require('../js/localquestbuilder').registerLocalQuests(root, target, {strict: process.env.NODE_ENV === 'production'});
        require('../js/localworldauthoring').registerDialogues(root, target);
        require('../js/scriptedsequenceloader').register(root, target);
        // Read puzzle signals after the map-specific scenes have resolved the tick.
        require('../js/mechanisms').register(root, target);
    }
    installed.add(target); return target;
}
module.exports = {register};
