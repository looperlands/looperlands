const {factoryGates, blockedSteps, denied} = require('./relay-gates');
const {returnToFloor} = require('./relay-correction');
const {occupiedPlates} = require('./relay-plates');
const {createShift, echoPlates} = require('./relay-shift');

const archives = [[35, 29], [96, 22], [19, 58], [64, 97], [19, 121]];

function createScene(world) {
    const shift = createShift();
    const freight = Object.values(world.map?.triggers || {}).filter(t => t.trigger === 'freightUp' || t.trigger === 'freightDown');
    const plates = [...echoPlates, ...freight.map(t => [t.x,t.y])];
    const linkedPlates = [...plates, ...shift.state.controls.rocker];
    let previous = new Map(), contacts = [];

    function tick() {
        const now = Date.now();
        const players = Object.values(world.players).filter(p => p.hasEnteredGame && !p.isDead && !p.isBot());
        // Take one snapshot so a restart can't strand a second player crossing this tick.
        const positions = new Map(players.map(p => [p.id, [p.x, p.y]]));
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
        }
        const {belts} = shift.state;
        contacts = occupiedPlates(belts && !belts.delivered ? linkedPlates : plates, positions);
        previous = positions;
        const event = shift.tick(now, positions);
        if (event) for (const player of players) world.sendNotifications(player, event);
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
            return {reportTileSteps: true, blockedSteps:blockedSteps(gates), rendererExtensions: [
                {id: 'relay-factory', script, data: {...shift.state, archiveRead, gates, contacts, lifts}},
                {id: 'relay-guide', script, data: {archives, found: Array.from(player?.sceneProgress?.relayFactoryTapes || [])}}
            ]};
        }
    };
}

function register(target) {
    target.register('relayfactory', {id: 'relay-factory', signals: ['bridge', 'power', 'light', 'awake'], createScene});
}

module.exports = {register, createScene};
