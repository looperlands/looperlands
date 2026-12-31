const Types = require('../../shared/js/gametypes');
const {completedIds} = require('../js/quests/queststate');
const {books, activeBook, paused} = require('../js/quests/burrwood-bestiary');
const sky = require('../../client/js/burrwoodsky-worker');
const moments = require('../../client/js/burrwood-moments-worker');
const {placements} = require('../../tools/tiles/burrwood.json');
const {passages} = require('./burrwood-passages');
const {quest: plum, mice, nest} = require('./burrwood-dormice-quest');
const couriers = require('../js/quests/burrwood-couriers');
const {placedFx} = require('../../tools/worlds/burrwood.json');
const deliveries = require('../../tools/quests/burrwood.json').quests.flatMap(q =>
    q.objectives.filter(step => step.eventType === 'DELIVER_ITEM').map(step => step.target));

const sharedStations = {
    BURR_STITCH: {public: 'Use the thread rack east of Pip in the Flying Yard.', clubhouse: 'Use the wool beside the sofa.'},
    BURR_SLICES: {public: 'Use the pies at Rye Bakery.', clubhouse: 'Use a pie on the long table or in the east kitchen.'}
};

const starts = {
    BURR_MAIL: 'Find Mallow by the teal doors in Stump Square.',
    BURR_SKY: 'Show Mallow’s warrant to Sedge on the rug in Oak Hall.',
    BURR_LOCKS: 'Find Loam by the writing desk in the northwest Moleworks.',
    BURR_RUN: 'Find Rudder at the west wheel in the Siphon.',
    BURR_MILL: 'Ask Pike at Toothmark Dam why the waterwheel keeps catching.',
    BURR_DOCK: 'Ask Pike outside his workshop about the dock behind the waterwheel.',
    [plum.id]: 'Find Petal, the rabbit just north of the striped balloon in Stump Square, east of Oak Hall.',
    BURR_CHOIR: 'Ask Thistle, the rabbit west of the ferry pond at Toothmark Dam, about the empty bowls.',
    BURR_STITCH: 'Ask Mothkin about the unfinished shawl.',
    BURR_SLICES: 'Visit Rye in the yellow-roofed bakery east of Oak Hall. Ask about the extra plates.',
    BURR_PIE: 'Meet Burr beside the pie lift in Briarberry Covert.',
    BURR_BOOT: 'Find Brisk by the bridge on the Heron Steps.',
    BURR_FLIGHT: 'Meet Pip beside the glider in the Flying Yard.',
    BURR_SHIFT: 'Ask Loam in the Moleworks about the night shift.',
    BURR_STAMP: 'Ask Rudder in the Siphon for the postcard.',
    BURR_COURIERS: 'Ask Mallow by the teal doors in Stump Square about the lost mailbags.',
    BURR_HUNT: 'Ask Loam in the Moleworks about the flood.',
    BURR_FISH: 'Meet Bobbin at the pier south of Oak Hall.',
    BURR_MORNING: 'Ask Bobbin about the postcard on the pier south of Oak Hall.',
    BURR_LIGHTS: 'Ask Sorrel inside the Dry Sock Inn, east of Stump Square, about the lights in Lavaland.',
    BURR_BELL: 'Ask Sorrel inside the Dry Sock Inn about her missing lunchbox. Optional level 48 fight.',
    BURR_PHOTOS: 'Ask Iris on the north bank of Stump Pond for the wildlife book.',
    BURR_FIELD_GUIDE: 'Ask Iris by Stump Pond for the traveller’s guide.',
    [sky.id]: 'Ask Iris on the north bank of Stump Pond for The Sky in Pieces.',
    [moments.id]: 'Ask Iris on the north bank of Stump Pond for ' + moments.title + '.',
    BURR_PORTRAITS: 'Ask Iris by Stump Pond for the village portrait book.'
};

function hints(data, quests, world, player) {
    const {progress} = require('../js/quests/objectives');
    const completed = completedIds(data).filter(id => Object.hasOwn(starts, id));
    const active = (data.quests?.IN_PROGRESS || []).map(q => q.questKey || q.id);
    const room = player && world.map.getSceneAt(player.x, player.y);
    const actors = new Map(Object.values(world.npcs).map(npc => [npc.kind, npc]));
    function prerequisite(goal) {
        const scene = goal.area || world.map.getSceneAt(goal.x, goal.y)?.id;
        let id = [6, 7, 8, 13, 17].includes(scene) ? 'BURR_MAIL' :
            [9, 10, 14].includes(scene) ? 'BURR_SKY' : scene === 11 ? 'BURR_LOCKS' : scene === 12 ? 'BURR_RUN' : null;
        if (!id || completed.includes(id)) return;
        while (quests[id]?.requiredQuest && !completed.includes(quests[id].requiredQuest)) id = quests[id].requiredQuest;
        return quests[id];
    }

    function npcGoal(kind, clue, questId) {
        const npc = actors.get(kind);
        if (!npc) return {clue};
        const atTable = world.map.getSceneAt(npc.x, npc.y)?.id === 599;
        // Never send a non-holder into the private clubhouse.
        if (atTable && room?.id !== 599) {
            return {clue: 'This neighbour is at the Long Table. Try again after supper at 22:00.'};
        }
        if (questId === 'BURR_STITCH') {
            clue += atTable ? ' She’s here at the Long Table.' :
                ' Try the Dry Sock Inn in the morning or the balloon landing at noon.';
        }
        return {x: npc.x, y: npc.y, kind, clue};
    }

    function habitat(type, clue) {
        const house = world.scenes?.get('collection-doors');
        const area = world.map.mobAreas.find(a => a.type === type && a.nb > 0 && !house?.room(a.x, a.y));
        if (!area) return {clue};
        const x = area.x + Math.floor(area.width / 2), y = area.y + Math.floor(area.height / 2);
        return {x, y, radius: 4, clue};
    }

    function photo(step) {
        if (step.target.startsWith('sky:')) {
            const scene = sky.scenes.find(row => row.id === step.id);
            const next = scene.preps.find((_, i) => !data.choices?.includes(step.requiredChoices[i]));
            if (next) return {x: next.x, y: next.y, radius: 1, clue: next.label + ' [E]. ' + step.label};
            return {x: step.x, y: step.y, radius: 1, clue: 'Camera [P] · ' + step.label};
        }
        const [type, id] = step.target.split(':');
        if (type === 'moment') return {x: step.x, y: step.y, radius: 1, clue: 'Camera [P] · ' + step.label};
        if (type === 'mob') return habitat(id, 'Camera [P] · ' + step.label);
        if (type === 'npc' || type === 'portrait') {
            return npcGoal(Number(id), 'Photograph ' + step.photoName + ' [P]' +
                (type === 'portrait' ? ' with yourself in the frame.' : '.'));
        }
        const spots = placedFx.filter(fx => fx.sprite?.image === step.target);
        const usual = step.id === 'alder' ? spots.find(fx => world.map.getSceneAt(fx.x, fx.y)?.name === 'Stump Square') : spots[0];
        // The printed clue describes one reliable site. Keep a player who has
        // found another habitat on the trail to the nearest local sighting.
        let spot = usual;
        if (room && spots.length > 1) {
            const distance = fx => Math.abs(fx.x - player.x) + Math.abs(fx.y - player.y);
            spot = spots.filter(fx => world.map.getSceneAt(fx.x, fx.y)?.id === room.id)
                .sort((a, b) => distance(a) - distance(b))[0] || usual;
        }
        const clue = spot === usual ? step.label : 'Camera [P] · ' + step.photoName + ' · ' + room.name;
        return spot ? {x: spot.x, y: spot.y, radius: 4, clue} : {clue};
    }

    function next(quest) {
        if (!active.includes(quest.id)) {
            const clue = paused(data, quest.id) ? 'Return to Iris by Stump Pond to resume this book.' : starts[quest.id];
            return npcGoal(quest.npc, clue, quest.id);
        }
        const steps = progress(data, quest);
        const pending = steps.filter(row => !row.done);
        if (quest.id === couriers.quest.id && pending.length) {
            const {lost, carried} = couriers.route(pending.map(row => row.id));
            if (carried.length) {
                const letter = pending.find(row => row.id === 'letter-' + carried[0].id);
                return {clue: 'Ask around · “' + letter.label + '”'};
            }
            if (lost.length) return {x: lost[0].x, y: lost[0].y, radius: 5, clue: pending[0].label};
            const [next] = pending;
            if (next.eventType === 'NPC_TALKED') return npcGoal(next.target, next.label);
            const {x, y, place, clue} = couriers.tree;
            return {x, y, radius: 3, clue: place + ' · ' + next.label + '. ' + clue};
        }
        if (books.has(quest.id) && pending.length) {
            // These books are unordered. Prefer subjects that do not need a locked story door.
            let first;
            for (const subject of pending) {
                const goal = photo(subject);
                first ||= goal;
                if (goal.x == null) continue;
                if (!prerequisite(goal)) return goal;
            }
            return first;
        }
        const step = pending.find(o => o.eventType === 'RELEASE_FISH' && !prerequisite(o.area)) || pending[0];
        const delivery = steps.find(row => row.eventType === 'DELIVER_ITEM');
        if (delivery && (step === delivery || !step || step.id === 'reed') && (data.items?.[delivery.target] || 0) < (delivery.amount || 1)) {
            const hunt = steps.find(row => row.eventType === 'KILL_MOB');
            return habitat(Types.getKindAsString(hunt.target), hunt.label);
        }
        if (!step) return npcGoal(quest.returnToNpc, quest.returnHint || delivery?.label || 'Return to the quest giver.', quest.id);
        switch (step.eventType) {
            case 'PHOTO_TAKEN': return photo(step);
            case 'NPC_TALKED': return npcGoal(step.target, step.label);
            case 'DELIVER_ITEM': return npcGoal(step.recipient.npc, step.label);
            case 'KILL_MOB': return habitat(Types.getKindAsString(step.target), step.label);
            case 'CATCH_FISH': return {x: 81, y: 122, radius: 0, clue: step.label};
            case 'RELEASE_FISH': return {x: step.area.x + Math.floor(step.area.width / 2), y: step.area.y - 1,
                radius: 0, clue: step.label + ' · ' + step.count + '/' + step.amount + '. Cast south from the pier.'};
            case 'TILE_ACTION': {
                if (quest.id === plum.id) {
                    const {x, y} = mice.find(mouse => mouse.id === step.id) || nest;
                    return {x, y, clue: step.label};
                }
                const directions = sharedStations[quest.id];
                if (directions) {
                    const inside = room?.id === 599;
                    const stations = placements.filter(row => row.action === step.target &&
                        (world.map.getSceneAt(row.x, row.y)?.id === 599) === inside);
                    if (inside) {
                        const distance = p => Math.abs(p.x + (p.width - 1) / 2 - player.x) + Math.abs(p.y - player.y);
                        stations.sort((a, b) => distance(a) - distance(b));
                    }
                    const [station] = stations;
                    if (!station) return {clue: step.label};
                    const place = inside ? directions.clubhouse : directions.public;
                    return {x: station.x, y: station.y, clue: step.label + ' ' + place};
                }
                const tile = placements.find(row => row.action === step.target);
                return tile ? {x: tile.x, y: tile.y, clue: step.label} : {clue: step.label};
            }
            case 'AREA_ENTERED': {
                const scene = world.map.scenes.find(area => area.name === step.target);
                return {area: scene?.id, clue: step.label};
            }
            default: return {clue: step.label};
        }
    }

    const choices = Object.keys(starts).map(id => quests[id]).filter(q => q && !completed.includes(q.id) &&
        (q.id !== 'BURR_BELL' || active.includes(q.id) || active.includes('BURR_LIGHTS') || completed.includes('BURR_LIGHTS')) &&
        (!q.requiredQuest || completed.includes(q.requiredQuest)) &&
        (!books.has(q.id) || !activeBook(data) || active.includes(q.id)));
    // Activated passages have no public door for the route finder to follow.
    // Give directions out only after the player has entered the room.
    const passage = passages.find(p => p.scene === room?.id);
    const exit = passage && placements.find(p => p.action === passage.exit);
    function route(goal) {
        if (exit) return {x: exit.x, y: exit.y, clue: 'Use the south doorway to return to your route.'};
        const gate = prerequisite(goal);
        return gate ? {clue: 'First finish “' + gate.name + '”. Choose it above to follow the story.'} : goal;
    }
    const goals = choices.map(q => ({id: q.id, name: q.name, active: active.includes(q.id), ...route(next(q))}));
    const kitchen = world.scenes?.get('burrwood-kitchen')?.goal(player);
    if (kitchen) goals.push({id: kitchen.id, name: kitchen.name, active: true, ...route(kitchen)});
    if (room?.id === 13 && completed.includes('BURR_STAMP')) {
        const ending = data.choices?.includes('burr:boat') ? 'homecoming_sail' : 'homecoming_swim';
        if (!world.server.npcMemory?.has('burrwood', ending, player, 'sequence-finished')) {
            goals.unshift({id: ending, name: 'Homecoming', active: true, x: 86, y: 116,
                clue: 'Leave Oak Hall through the south doors to celebrate in Stump Square.'});
        }
    }
    return {completed, goals};
}

// The ambience snapshot already travels on change. Invalidate the guide only
// when a journal fact or a delivery balance changes, without polling over HTTP.
function createScene(world) {
    return {packet(player) {
        const data = player && world.server?.cache?.get?.(player.sessionId)?.gameData;
        if (!data) return;
        const {choices, quests, items} = data;
        return {hintRevision: [choices?.length, quests?.IN_PROGRESS?.length, quests?.COMPLETED?.length,
            quests?.FINISHED?.length, ...deliveries.map(item => items?.[item]),
            world.scenes?.get('burrwood-kitchen')?.revision(player, items),
            world.scenes?.get('burrwood-forage')?.revision(player)].join('/')};
    }};
}

function installHttp(app, {cache, worlds}) {
    app.get('/session/:sessionId/burrwood-hints', (req, res) => {
        const session = cache.get(req.params.sessionId);
        if (session?.mapId !== 'burrwood' || !session.gameData) return res.sendStatus(404);
        const world = worlds().burrwood;
        const player = world?.getPlayerById(session.entityId);
        if (!player) return res.sendStatus(404);
        res.set('Cache-Control', 'no-store').json(hints(session.gameData, require('../js/quests/quests').questsByID, world, player));
    });
}
module.exports = {id: 'burrwood-hints', createScene, installHttp, hints};
