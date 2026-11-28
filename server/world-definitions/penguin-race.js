const Types = require('../../shared/js/gametypes');
const {isAvailable} = require('../js/contentavailability');

const scarves = ['Berry red', 'Orange', 'Lemon yellow', 'Leaf green', 'Turquoise', 'Sky blue', 'Violet', 'Rose pink'];
const bibs = scarves.map((scarf, index) => ({number: index + 1, scarf, node: 'bib_' + (index + 1)}));
const raceId = 'winter-penguin-race';

function raceBoard(board, availability) {
    const choices = bibs.map(bib => ({text: '#' + bib.number + ' · ' + bib.scarf, goto: bib.node}));
    const nodes = {
        board: {
            text: 'Eight scarves hang from eight pegs. Pick a penguin to cheer for! Watch the ice beside the board. The first bird to reach the flag wins.',
            options: [{text: 'Read bibs 1–4', goto: 'first'}, {text: 'Read bibs 5–8', goto: 'second'}]
        },
        first: {text: 'Who gets your cheer?', options: choices.slice(0, 4)},
        second: {text: 'Who gets your cheer?', options: choices.slice(4)}
    };
    for (const bib of bibs) {
        nodes[bib.node] = {text: 'You pin your ribbon beside #' + bib.number + ' · ' + bib.scarf + '. Look for the gold marker above your penguin. Come back to change your pick.'};
    }
    return {key: board.key, npc: Types.getKindFromString(board.kind), name: board.label, availability, start: 'board', nodes};
}

function register(target, event) {
    const board = event?.actors.find(actor => actor.key === 'christmas:penguin-race');
    if (!board) return;
    const availability = {...event.availability, enabled: event.enabled};
    target.register('duckville', {
        id: raceId, dialogues: [raceBoard(board, availability)],
        createScene(world) {
            const sceneId = world.map.getSceneAt(board.x, board.y)?.id;
            const picks = new WeakMap();
            return {
                event(player, type, data) {
                    if (type !== 'DIALOGUE_SELECTED' || data.npcKey !== board.key || !isAvailable(availability)) return;
                    const bib = bibs.find(candidate => candidate.node === data.node);
                    if (bib) picks.set(player, bib.number);
                },
                packet(player) {
                    if (sceneId == null || !isAvailable(availability)) return {};
                    // The cheering board stands just beyond the east end, beside the finish flag.
                    return {rendererExtensions: [{id: raceId, script: 'winter-penguin-race-worker.js',
                        data: {sceneId, x: board.x - 10, y: board.y - 2, pick: picks.get(player) ?? null}}]};
                },
                forget(player) {picks.delete(player);}
            };
        }
    });
}

module.exports = {register};
