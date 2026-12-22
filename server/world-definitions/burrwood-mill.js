const {completed} = require('../js/quests/queststate');
const {solvedAll} = require('../../shared/js/mill-gears');
const action = 'lookWorkshop';
const bench = require('../../tools/tiles/burrwood.json').placements.find(p => p.action === action);
const wheel = require('../../tools/worlds/burrwood.json').placedFx.find(row => row.id === 'wheel0');
const brake = {x: (wheel.x + wheel.width / 2) * 16 + 32, y: (wheel.y + wheel.height / 2) * 16 - 58};
const quest = {
    id: 'BURR_MILL', name: 'A Tooth Short', mapId: 'burrwood', requiredQuest: 'BURR_RUN',
    npc: 1800000018, returnToNpc: 1800000018, requiredLevel: 1, level: 8,
    localBuilder: true, dialogueOnly: true, noExperience: true,
    startText: 'Repair the mill drives at the back bench in Pike’s Workshop, just north of Pike.',
    returnHint: 'Tell Pike outside the workshop to release the brake.',
    endText: 'The wheel turns. The hatch on the right of the workshop leads down to the millrace.',
    objectives: [{id: 'mesh', eventType: 'TILE_ACTION', target: action, stage: 'fit',
        label: 'Enter Pike’s Workshop at Toothmark Dam. Repair each drive at the back bench, then test the mill.'}]
};

const dockQuest = {
    id: 'BURR_DOCK', name: 'Two Tugs for Up', mapId: 'burrwood', requiredQuest: quest.id,
    npc: quest.npc, returnToNpc: quest.npc, requiredLevel: 1, level: 8,
    localBuilder: true, dialogueOnly: true, noExperience: true, ordered: false,
    startText: 'Help Pike test the old flour lift behind the waterwheel. Check the rope and the signal bell in either order.',
    returnHint: 'Tell Pike outside his workshop at Toothmark Dam that both lift tests passed.',
    endText: 'Pike unbolted the dock lift. Take the workshop hatch and use the north well in the millrace. Bring a Willow Rod! The hatch by the wheel brings you back.',
    objectives: [
        {id: 'rope', eventType: 'TILE_ACTION', target: 'millTestRope', stage: 'use',
            label: 'Test the red rope in the vise on the left side of Pike’s Workshop.'},
        {id: 'bell', eventType: 'TILE_ACTION', target: 'millRingBell', stage: 'use',
            label: 'Take the right hatch down to the millrace. Ring the brass bell left of the north well.'}
    ]
};

// The dock is an island in the outdoor scene. The millrace shares a scene with the workshop.
function millArea(x, y) {
    if (x >= 45 && x <= 55 && y >= 468 && y <= 487) return 'millrace';
    if (x >= 9 && x <= 19 && y >= 115 && y <= 119) return 'dock';
}

function createScene(world) {
    const dataFor = player => world.server?.cache?.get(player?.sessionId)?.gameData;
    const doors = Object.values(world.map?.doors || {});
    const hatch = doors.find(d => d.tquest === quest.id);
    const lift = doors.filter(d => d.tquest === dockQuest.id);
    const dockOpen = data => completed(data, quest.id) && completed(data, dockQuest.id);
    return {
        canUseDock: player => dockOpen(dataFor(player)),
        canWalk(player, x, y) {
            return millArea(player.x, player.y) === millArea(x, y);
        },
        canTeleport(player, x, y) {
            const target = millArea(x, y);
            if (target === 'dock' || millArea(player.x, player.y) === 'dock') {
                return dockOpen(dataFor(player)) && lift.some(d =>
                    player.x === d.x && player.y === d.y && x === d.tx && y === d.ty);
            }
            if (target !== 'millrace') return true;
            return !!hatch && player.x === hatch.x && player.y === hatch.y && x === hatch.tx && y === hatch.ty &&
                completed(dataFor(player), quest.id);
        },
        checkSpawn(player) {
            const data = dataFor(player);
            if (dockOpen(data)) return;
            const repaired = completed(data, quest.id);
            const checkpoint = player.lastCheckpoint?.id;
            if (checkpoint === 59 || (!repaired && (checkpoint === 57 || checkpoint === 60))) {
                player.lastCheckpoint = world.map.getCheckpoint(58);
                world.server.cache.get(player.sessionId).checkpointId = 58;
            }
            const area = millArea(player.x, player.y);
            if (area === 'dock' || (area === 'millrace' && !repaired)) player.setPosition(38, 478);
        },
        packet(player) {
            const data = dataFor(player);
            if (!data) return;
            const open = completed(data, quest.id);
            const active = data.quests?.IN_PROGRESS?.some(q => (q.questKey || q.id) === quest.id);
            const jammed = completed(data, quest.requiredQuest) && !open;
            const rendererExtensions = [
                {id: 'burrwood-mill', script: 'burrwood-mill-worker.js', data: {open, jammed, dockOpen: dockOpen(data)}}
            ];
            if (jammed) rendererExtensions.push({id: 'burrwood-brake', script: 'burrwood-brake-worker.js', data: brake});
            return {mill: {open, jammed, active}, rendererExtensions};
        }
    };
}

function installHttp(app, {cache, worlds}) {
    const busy = new WeakSet();
    app.post('/session/:sessionId/mill-gears', async (req, res) => {
        const {sessionId} = req.params;
        const session = cache.get(sessionId);
        if (session?.mapId !== 'burrwood') return res.sendStatus(404);
        const player = worlds().burrwood?.getPlayerById(session.entityId);
        const data = session.gameData;
        if (!player?.hasEnteredGame || player.sessionId !== sessionId || player.isDead || player.disconnected ||
            Math.max(Math.abs(player.x - bench.x), Math.abs(player.y - bench.y)) > 1 ||
            !completed(data, quest.requiredQuest) || completed(data, quest.id) ||
            !data.quests?.IN_PROGRESS?.some(q => (q.questKey || q.id) === quest.id) || busy.has(player)) return res.sendStatus(409);
        if (!solvedAll(req.body?.attempts)) return res.sendStatus(400);
        const {ready} = require('../js/quests/objectives');
        if (ready(data, quest)) return res.sendStatus(204);
        busy.add(player);
        try {
            await player.playerEventBroker.tileAction({action, stage: 'fit'});
            const latest = cache.get(sessionId);
            if (latest?.nftId !== session.nftId || latest?.mapId !== session.mapId) return res.sendStatus(409);
            return res.sendStatus(ready(latest.gameData, quest) ? 204 : 503);
        } catch (error) {
            console.error('Unable to save mill repair', error.message);
            return res.sendStatus(503);
        } finally {
            busy.delete(player);
        }
    });
}
module.exports = {id: 'burrwood-mill', quests: [quest, dockQuest], millArea, createScene, installHttp};
