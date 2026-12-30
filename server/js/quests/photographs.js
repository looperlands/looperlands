// A photo identifies the actors and placed sprites drawn in the shutter frame.
// Only the server translates those instances into quest targets. All placements
// of the same animated artwork count as one species, wherever it was spotted.
const Types = require('../../../shared/js/gametypes');
const names = require('../../../shared/js/altnames');
const {targetForMob} = require('./burrwood-bestiary');
const npcTarget = kind => 'npc:' + kind;
const isSubject = row => row.sprite && !row.hazard && row.attackingMob === undefined;
const usesCamera = quest => quest?.objectives?.some(o => o.eventType === 'PHOTO_TAKEN');

function catalog(npcs, placements) {
    const targets = npcs.map(npc => ({id: npcTarget(npc.id), name: npc.name}));
    const sprites = new Map();
    for (const row of placements.filter(isSubject)) {
        if (!sprites.has(row.sprite.image)) sprites.set(row.sprite.image, row.name);
    }
    for (const [id, name] of sprites) targets.push({id, name: name + ' (any placement of this sprite)'});
    return targets;
}

function supported(worldId) {
    return require('../worlddefinitions').definitions.quests.some(quest => 'world_' + quest.mapId === worldId && usesCamera(quest));
}

function nearby(player, ids) {
    const seen = new Map(), world = player.server;
    const includeSelf = world.id === 'world_burrwood' && ids.has(String(player.id));
    // Bound a wide shot even if a client supplies IDs from a different scene.
    const close = (x, y) => Math.abs(x - player.x) <= 16 && Math.abs(y - player.y) <= 11;
    for (const id of ids) {
        const npc = world.npcs[id];
        const mob = world.id === 'world_burrwood' && world.mobs?.[id];
        if (mob && !mob.isDead && mob.hitPoints > 0 && Types.isMob(mob.kind) && close(mob.x, mob.y)) {
            seen.set(targetForMob(mob.kind), names.getName(Types.getKindAsString(mob.kind)));
        }
        if (npc && close(npc.x, npc.y)) {
            const name = names.getName(Types.getKindAsString(npc.kind));
            seen.set(npcTarget(npc.kind), name);
            if (includeSelf) seen.set('portrait:' + npc.kind, name);
        }
    }
    for (const row of world.placedFx?.rows || []) {
        if (ids.has('fx:' + row.id) && isSubject(row) &&
            close(row.x + row.width / 2, row.y + row.height / 2 - row.sprite.frameHeight * row.scale / 32)) {
            seen.set(row.sprite.image, row.name);
        }
    }
    return seen;
}

async function record(player, shot, ids) {
    if (!Number.isSafeInteger(shot) || shot < 0 || !Array.isArray(ids) || ids.length > 64) return;
    // Shot zero is a preparation at a scene, never a shutter release.
    let prepare;
    if (shot === 0) {
        if (ids.length !== 1 || typeof ids[0] !== 'string') return;
        prepare = /^prepare:([a-z]{1,24}):([1-9])$/.exec(ids[0]);
        if (!prepare) return;
    } else if (!ids.every(id => typeof id === 'string' && /^(?:\d{1,20}|fx:[a-z0-9_-]{1,64}|sky:[a-z]{1,24}|moment:[a-z0-9_-]{1,24})$/i.test(id))) return;
    const {sessionId, server, playerEventBroker: broker} = player;
    const session = broker.cache.get(sessionId);
    if (!session || player.isDead || player.disconnected || 'world_' + session.mapId !== server.id) return;
    const {questsByID} = require('./quests');
    const {progress} = require('./objectives');
    const {isAvailable} = require('../contentavailability');
    const active = (session.gameData.quests?.IN_PROGRESS || []).map(saved => questsByID[saved.questKey || saved.id])
        .filter(q => usesCamera(q) && q.mapId === session.mapId && isAvailable(q.availability));
    if (!active.length) return;
    const reply = result => {
        if (!player.disconnected && broker.cache.get(sessionId)?.mapId === session.mapId) player.send([Types.Messages.WORLD_PHOTO, shot, result]);
    };
    const sceneId = active.find(q => q.photoScene)?.photoScene;
    const scene = sceneId && server.scenes?.get(sceneId);
    if (prepare) {
        const result = await scene?.prepare?.(player, prepare[1], Number(prepare[2]));
        if (result) reply(result);
        return;
    }
    const framed = new Set(ids);
    const seen = nearby(player, framed);
    const composition = scene?.photo(player, framed);
    if (composition?.target) seen.set(composition.target, composition.photoName);
    const matches = o => o.eventType === 'PHOTO_TAKEN' && seen.has(o.target);
    const framedQuest = active.find(q => q.objectives.some(matches));
    const before = new Map(active.map(q => [q.id, progress(session.gameData, q)]));
    try {
        if (framedQuest) await broker.photoTaken(new Set(seen.keys()));
    } catch (error) {
        console.error('Unable to record photo', error.message);
        reply({failed: true});
        return;
    }
    const latest = broker.cache.get(sessionId);
    if (!latest) return;
    // One shutter release can advance both a survey and a larger field guide.
    // Prefer a new hand-in over an older book's partial or duplicate count.
    const updates = active.map(quest => {
        const steps = progress(latest.gameData, quest);
        const added = steps.filter((o, i) => matches(o) && o.count > before.get(quest.id)[i].count);
        return {quest, steps, added};
    });
    const advancing = updates.filter(row => row.added.length);
    const {quest, steps} = advancing.find(row => row.steps.every(o => o.done)) ||
        advancing[0] || updates.find(row => row.quest === framedQuest) || updates[0];
    const added = advancing.flatMap(row => row.added);
    const done = steps.filter(o => o.done).length;
    reply({added: [...new Set(added.map(o => o.photoName || seen.get(o.target)))], duplicate: [...before.values()].some(list => list.some(o => o.done && matches(o))),
        done, total: steps.length, returnHint: done === steps.length ? quest.returnHint : undefined,
        ...(quest.photoScene ? {scene: true} : {}), ...(composition?.message ? {message: composition.message} : {})});
}

// One exposure takes 215 ms to animate before the client reports it.
// Include a short network hop without accepting a client timestamp.
const shutterAllowance = 350;
module.exports = {catalog, supported, record, nearby, shutterAllowance};
