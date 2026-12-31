const {quest, nest, mice} = require('./burrwood-dormice-quest');
const {completed} = require('../js/quests/queststate');
const {installInteraction} = require('./burrwood-interaction');

const id = 'burrwood-dormice';
const nearby = (player, site) => Math.max(Math.abs(player.x - site.x), Math.abs(player.y - site.y)) <= 1;
const atNest = (id, label) => ({...nest, id, label});

function createScene(world) {
    const {progress} = require('../js/quests/objectives');
    const busy = new Set();
    const rescues = new WeakMap();
    // Only the optional walk ends at the forest boundary. Rescues are saved by the quest engine.
    const walking = new WeakSet();

    // The quest engine replaces choices on save. Reuse the same four results between ambience polls.
    function rescued(data) {
        const {choices} = data;
        if (!choices) return new Set();
        if (!rescues.has(choices)) {
            rescues.set(choices, new Set(progress(data, quest).filter(step => step.done).map(step => step.id)));
        }
        return rescues.get(choices);
    }

    function trail(player) {
        if (!player || world.map?.getSceneAt?.(player.x, player.y)?.id !== 991) {
            walking.delete(player);
            return;
        }
        const session = world.server?.cache?.get(player.sessionId);
        if (!session?.gameData || session.nftId !== player.nftId) return;
        const data = session.gameData;
        const finished = completed(data, quest.id);
        const active = data.quests?.IN_PROGRESS?.some(q => (q.questKey || q.id) === quest.id);
        const saved = active ? rescued(data) : new Set();
        const tucked = finished || saved.has('nest');
        const actions = [];
        const animals = mice.map(({id, name, x, y}) => {
            if (tucked) return {id, ...nest, state: walking.has(player) ? 'following' : 'home'};
            if (saved.has(id)) return {id, x, y, state: 'following'};
            if (active) actions.push({id, x, y, label: 'Call ' + name});
            else actions.push({id: 'watch-' + id, x, y, label: 'Watch ' + name});
            return {id, x, y, state: 'lost'};
        });
        if (finished) actions.push(walking.has(player) ? atNest('rest', 'Tuck them in') : atNest('walk', 'Walk with the dormice'));
        else if (tucked) actions.push(atNest('home', 'Check the nest'));
        else if (saved.size === mice.length) actions.push(atNest('nest', 'Tuck them in'));
        else actions.push(atNest(active ? 'look' : 'inspect', 'Look in the nest'));
        return {actions, animals, saved};
    }

    return {
        forget(player) {walking.delete(player);},
        packet(player) {
            const visible = trail(player);
            if (!visible) return;
            return {dormice: visible.actions, rendererExtensions: [
                {id, script: id + '-worker.js', data: {nest, mice: visible.animals}}
            ]};
        },
        event(player, type, data) {
            // Call the mice in any order, but never credit the nest before the last rescue.
            const pending = data.allowedObjectives?.[quest.id];
            if (type !== 'TILE_ACTION' || !pending) return;
            const actions = trail(player)?.actions || [];
            data.allowedObjectives[quest.id] = pending.filter(key => actions.some(site => site.id === key && nearby(player, site)));
        },
        async interact(player, key) {
            const {nftId} = player;
            if (busy.has(nftId)) return;
            const current = trail(player);
            const action = current?.actions.find(site => site.id === key);
            if (!action || !nearby(player, action)) return;
            if (key.startsWith('watch-') || key === 'inspect') {
                return {message: 'A tiny pawprint in plum juice. Ask Petal just north of the balloon in Stump Square.'};
            }
            if (key === 'look') return {message: 'The nest is empty. Find all three dormice around the pond.'};
            if (key === 'home') return {message: 'Fast asleep. Tell Petal in Stump Square.'};
            if (key === 'walk') {
                walking.add(player);
                return {message: 'Three little shadows! They’ll head home when you leave Plum Forest.'};
            }
            if (key === 'rest') {
                walking.delete(player);
                return {message: 'Three sleepy noses tucked into the leaves.'};
            }
            const objective = quest.objectives.find(step => step.id === key);
            busy.add(nftId);
            try {
                await player.playerEventBroker.tileAction({action: objective.target, stage: objective.stage});
                const saved = trail(player)?.saved;
                if (!saved?.has(key)) return;
                if (key === 'nest') return {message: 'All tucked in! Tell Petal by the balloon in Stump Square.'};
                if (saved.size === mice.length) return {message: 'All three! Lead them to the leaf nest in the clearing south of the pond.'};
                const mouse = mice.find(mouse => mouse.id === key);
                return {message: mouse.name + ' scampers after you. ' + saved.size + ' of ' + mice.length + '.'};
            } finally {
                busy.delete(nftId);
            }
        }
    };
}

module.exports = {id, quests: [quest], createScene, installHttp: installInteraction(id)};
