const Types = require('../../shared/js/gametypes');
const {getName} = require('../../shared/js/altnames');
const {completed} = require('../js/quests/queststate');
const {targetForMob} = require('../js/quests/burrwood-bestiary');

const sorrel = Types.getKindFromString('burrwood_sorrel');
const rifthorn = Types.getKindFromString('burrwood_rifthorn');
// Levels describe the patrols. Neither trip is a level gate or a source of high-level XP.
const errand = {mapId: 'burrwood', npc: sorrel, returnToNpc: sorrel, dialogueOnly: true, noExperience: true};

function portrait(id, directions) {
    const photoName = getName(id);
    return {id, eventType: 'PHOTO_TAKEN', target: targetForMob(Types.getKindFromString(id)), amount: 1,
        photoName, label: 'Photograph a live ' + photoName + ' ' + directions};
}

const sign = {
    ...errand, id: 'BURR_LIGHTS', name: 'Lights with Feet', level: 41, medal: Types.Medals.HOT,
    startText: 'Help Sorrel make a warning sign for the molten river in Cinder Orchard.',
    longText: 'Ride the copper lift southeast of the Dry Sock Inn. Follow the caves to the Last Kiln and take the Lavaland lift south of the tally. Use the camera [P] from a distance.',
    returnHint: 'Show both photos to Sorrel at the Dry Sock Inn, east of Stump Square.',
    endText: 'Sorrel hangs your photos above the boot rack. “If the light has feet, don’t follow it.” She wraps a Velvetcap in a scrap of baking paper for you.',
    ordered: false,
    objectives: [
        portrait('burrwood_amberburrow', 'east of the Lavaland landing. Take the lift south of the Last Kiln tally.'),
        portrait('burrwood_flarecoat', 'north along the west bank of Cinder Orchard, before the first copper bridge.')
    ],
    reward: {item: Types.getKindFromString('burrwood_velvetcap'), amount: 1}
};

// Keep the original save key and objective ID so returning players keep their progress and pin.
const lunchbox = {
    ...errand, id: 'BURR_BELL', name: 'The Dented Lunchbox', level: 48, medal: Types.Medals.SHIELD,
    startText: 'A Rifthorn charged the bridge crew’s picnic. Sorrel’s copper lunchbox went with it, stuck on the horn.',
    longText: 'Take the Lavaland lift south of the Last Kiln tally. Cross the first copper bridge east of the landing. Bring friends for the level 48 fight.',
    returnHint: 'Take the dented lunchbox back to Sorrel at the Dry Sock Inn, east of Stump Square.',
    endText: 'Sorrel snips a tiny Rifthorn from the crumpled lid and bends the clasp into a fastening. You earned the Copper Crossing pin.',
    target: rifthorn,
    objectives: [{id: 'crossing', eventType: 'KILL_MOB', target: rifthorn, amount: 1,
        label: 'Defeat a Rifthorn in Cinder Orchard to recover the lunchbox. Look across the first copper bridge east of the landing.'}]
};

function createScene(world) {
    return {inventoryItems(player) {
        const data = world.server.cache.get(player.sessionId)?.gameData;
        if (!completed(data, lunchbox.id)) return {};
        // The saved quest is the receipt. Reopening the bag never mints another pin.
        return {burrwood_crossing_pin: {
            name: 'Copper Crossing pin', qty: 1, consumable: false,
            description: 'A tiny Rifthorn cut from the lid of Sorrel’s copper lunchbox.',
            effect: 'Turn it over and you can still read half of “Dry Sock Inn”.',
            art: {sheet: 'journal/copper-crossing', columns: 1, rows: 1, row: 0}
        }};
    }};
}

module.exports = {id: 'burrwood-orchard', quests: [sign, lunchbox], createScene};
