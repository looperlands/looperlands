const {factoryGates, blockedSteps, denied} = require('./relay-gates');
const {returnToFloor} = require('./relay-correction');
const {occupiedPlates} = require('./relay-plates');
const {createShift, echoPlates} = require('./relay-shift');
const {dispatchPacket, dispatchStep} = require('./relay-dispatch');
const {railPacket, railStep} = require('./relay-rail');

const archives = [[35, 29], [96, 22], [19, 58], [64, 97], [19, 121]];
const nearDispatch = player => player?.x >= 89 && player.y < 132;
const nearStation = player => player?.y >= 110 && (player.x >= 104 || player.y >= 132);

function createScene(world) {
    const shift = createShift();
    const freight = Object.values(world.map?.triggers || {}).filter(t => t.trigger === 'freightUp' || t.trigger === 'freightDown');
    const plates = [...echoPlates, ...freight.map(t => [t.x,t.y])];
    const linkedPlates = [...plates, ...shift.state.controls.rocker];
    let previous = new Map(), contacts = [];

    function callOut(key, text) {
        const crew = world.npcBehavior;
        const actor = crew?.routines.get(key);
        if (actor && !actor.sceneOwner) crew.speak(actor, text);
    }

    function tick() {
        const now = Date.now();
        const players = Object.values(world.players).filter(p => p.hasEnteredGame && !p.isDead && !p.isBot());
        // Take one snapshot so a restart can't strand a second player crossing this tick.
        const positions = new Map(players.map(p => [p.id, [p.x, p.y]]));
        const {bridge, power, light, awake} = shift.state;
        const delivered = shift.state.belts?.delivered;
        const gates = factoryGates(shift.state);
        for (const player of players) {
            const from = previous.get(player.id);
            if (denied(gates,from,positions.get(player.id),world.map)) {
                positions.set(player.id,returnToFloor(player,from || [56,42]));
            }
        }
        for (const id of previous.keys()) if (!positions.has(id)) shift.forget(id);
        for (const player of players) {
            const to = positions.get(player.id), from = previous.get(player.id);
            if (from && from[0] === to[0] && from[1] === to[1]) continue;
            const tape = archives.findIndex(([x, y]) => Math.abs(x - to[0]) + Math.abs(y - to[1]) <= 1);
            if (tape >= 0) {
                const progress = player.sceneProgress ??= {};
                const tapes = progress.relayFactoryTapes ??= [];
                if (!tapes.includes(tape)) tapes.push(tape);
            }
            if (!from) continue;
            const message = shift.step(player.id, from, to, now, positions);
            if (message) world.sendNotifications(player, message);
            if (nearStation(player)) {
                const action = railStep(player.sceneProgress?.relayRail, from, to, player.id);
                if (action?.state) (player.sceneProgress ??= {}).relayRail = action.state;
                if (action?.message) world.sendNotifications(player, action.message);
            }
            if (nearDispatch(player)) {
                const action = dispatchStep(player.sceneProgress?.relayDispatch, from, to, now);
                if (action?.state) (player.sceneProgress ??= {}).relayDispatch = action.state;
                if (action?.message) world.sendNotifications(player, action.message);
            }
        }
        const {belts} = shift.state;
        contacts = occupiedPlates(belts && !belts.delivered ? linkedPlates : plates, positions);
        previous = positions;
        const event = shift.tick(now, positions);
        if (event) for (const player of players) world.sendNotifications(player, event);

        // One call per change on the shared floor. The normal speech rules keep
        // it local and leave conversations and player interactions alone.
        if (!bridge && shift.state.bridge) callOut('relay-latch', 'All six sections locked. Come on across!');
        if (!power && shift.state.power) callOut('relay-fuse', 'There! I can hear the crane winding up.');
        if (!delivered && belts?.delivered) callOut('relay-tick', 'Cell away! The optics crew’s up next.');
        if (!light && shift.state.light) callOut('relay-prism', 'Got a beam! Sending it up to Hush.');
        if (!awake && shift.state.awake) callOut('relay-hush', 'Two heartbeats. Which one’s ours?');
    }

    return {
        tick,
        signal(key) { return shift.state[key] === true; },
        forget(player) {
            shift.forget(player.id);
            previous.delete(player.id);
        },
        packet(player) {
            const script = 'relay-factory-worker.js';
            // Freight power outlives foot contact for the trigger's release delay.
            const lifts = freight.map(({x,y,trigger}) => [x,y,world.checkTriggerActive(trigger)]);
            const labs = world.server?.worldsMap?.relaylabs?.scenes?.get('relay-labs');
            const archiveRead = labs?.archiveRead === true;
            const gates = factoryGates(shift.state);
            const dispatch = nearDispatch(player) ? dispatchPacket(player.sceneProgress?.relayDispatch) : undefined;
            const rail = nearStation(player) ? railPacket(player.sceneProgress?.relayRail) : undefined;
            return {reportTileSteps: true, blockedSteps:blockedSteps(gates), rendererExtensions: [
                {id: 'relay-factory', script, data: {...shift.state, archiveRead, gates, contacts, lifts, dispatch, rail}},
                {id: 'relay-guide', script, data: {archives, found: Array.from(player?.sceneProgress?.relayFactoryTapes || [])}}
            ]};
        }
    };
}

function register(target) {
    target.register('relayfactory', {id: 'relay-factory', signals: ['bridge', 'power', 'light', 'awake'],
        npcBehavior: require('../npc-behaviors/relayfactory'), createScene});
}

module.exports = {register, createScene};
