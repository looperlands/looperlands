const {Messages} = require('../../shared/js/gametypes');
const {contains} = require('../../shared/js/gameplayzones');
const {games, ticksPerSecond, validInputs, isLounge} = require('../../shared/js/midway');

// One projection per physical machine. Scores are validated separately from this
// cosmetic stream. No image, identity, score or sound data comes from the client.
const projections = new WeakMap();
const packetLimit = 64;
const idleMs = 2500;
const intervalMs = 75;

function present(player) {
    return player.hasEnteredGame && !player.isDead && !player.disconnected && !player.isBot();
}

function nearby(world, trigger, room, listener) {
    if (!present(listener) || world.map.getSceneAt(listener.x, listener.y) !== room) return false;
    return isLounge(room) || Math.hypot(listener.x - trigger.x, listener.y - trigger.y) <= 16;
}

// Socket.IO preserves order. New spectators get the bounded input history in
// chunks ending on tick boundaries. Regular listeners receive just the delta.
function packets(run, offset) {
    const {header, tick, inputs} = run;
    const result = [];
    while (inputs.length - offset > packetLimit) {
        let end = offset + packetLimit;
        while (inputs[end][0] === inputs[end - 1][0]) end--;
        result.push([...header, inputs[end][0], inputs.slice(offset, end)]);
        offset = end;
    }
    result.push([...header, tick, inputs.slice(offset)]);
    return result;
}

function project(player, trigger, run, now) {
    const world = player.server;
    const room = world.map.getSceneAt(trigger.x, trigger.y);
    const audience = new WeakSet();
    let catchup, live;
    for (const listener of Object.values(world.players)) {
        if (listener === player || !nearby(world, trigger, room, listener)) continue;
        audience.add(listener);
        if (run.tick === -1) {
            listener.send([...run.header, -1, []]);
            continue;
        }
        const continuing = run.audience.has(listener) && now - run.sentAt < idleMs;
        if (!continuing && run.tick > 0) listener.send([...run.header, 0, []]);
        const updates = continuing ? (live ??= packets(run, run.offset)) : (catchup ??= packets(run, 0));
        for (const update of updates) listener.send(update);
    }
    run.audience = audience;
    run.sentAt = now;
    run.offset = run.inputs.length;
}

module.exports = function relayMidway(player, id, seed, tick, inputs, now = Date.now()) {
    const world = player.server;
    if (world?.id !== 'world_duckville' || !present(player) || !Number.isSafeInteger(id) ||
        !Number.isSafeInteger(seed) || seed < 0 || seed > 0xffffffff || !Number.isSafeInteger(tick) ||
        !Array.isArray(inputs) || inputs.length > packetLimit) return;

    const trigger = world.map.triggers[id];
    if (!trigger || !Object.hasOwn(games, trigger.minigame) || !contains(trigger, player.x, player.y)) return;
    const {rules} = games[trigger.minigame];
    const run = projections.get(trigger);
    if (tick === 0) {
        if (inputs.length || (run && now - run.started < 500)) return;
        if (run && run.tick !== -1 && run.owner !== player.id && now - run.updated < idleMs) {
            const owner = world.players[run.owner];
            if (owner && present(owner) && contains(trigger, owner.x, owner.y)) return;
        }
        const next = {
            owner: player.id, seed, header: [Messages.MIDWAY, id, player.id, seed],
            tick, inputs: [], started: now, updated: now, credit: 15,
            nextSend: now + intervalMs, audience: new WeakSet()
        };
        projections.set(trigger, next);
        return project(player, trigger, next, now);
    }
    if (!run || run.owner !== player.id || run.seed !== seed || run.tick === -1) return;
    if (tick === -1) {
        if (inputs.length) return;
        run.tick = -1;
        run.inputs = [];
        return project(player, trigger, run, now);
    }

    // Allow brief network jitter without letting an idle cabinet bank a whole
    // game's worth of ticks and forcing every spectator to fast-forward it.
    const credit = Math.min(ticksPerSecond * 2, run.credit + (now - run.updated) * ticksPerSecond / 1000);
    const delta = tick - run.tick;
    if (delta <= 0 || delta > credit || run.inputs.length + inputs.length > rules.maxInputs ||
        !validInputs(rules, inputs, run.tick, tick)) return;

    run.inputs.push(...inputs);
    run.credit = credit - delta;
    run.updated = now;
    run.tick = tick;
    // Bank at most one extra send. A game's final tick may immediately follow
    // the regular six-tick update. Bursts beyond this keep their inputs queued.
    if (now < run.nextSend && tick !== rules.maxTicks) return;
    run.nextSend = Math.max(now, run.nextSend + intervalMs);
    project(player, trigger, run, now);
};
