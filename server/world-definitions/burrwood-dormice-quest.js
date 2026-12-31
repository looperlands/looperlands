const petal = 1800000075;
const nest = {x: 125, y: 955};
const cobnut = {id: 'cobnut', name: 'Cobnut', x: 104, y: 937};
const figlet = {id: 'figlet', name: 'Figlet', x: 127, y: 924};
const smudge = {id: 'smudge', name: 'Smudge', x: 155, y: 936};
const mice = [cobnut, figlet, smudge];

function step(id, label) {
    return {id, eventType: 'TILE_ACTION', target: 'plumDormice', stage: id, label};
}

function coax(mouse, location) {
    return step(mouse.id, 'Press E beside ' + mouse.name + ' ' + location + '.');
}

const quest = {
    id: 'BURR_PLUM', name: 'A Pocketful of Plums', mapId: 'burrwood',
    npc: petal, returnToNpc: petal, level: 1, requiredLevel: 1,
    dialogueOnly: true, noExperience: true, ordered: false,
    startText: 'Find the dormice in any order around the pond in Plum Forest. Press E beside each one and they’ll follow you in a line.',
    longText: 'Cross the wooden bridge south of the striped balloon in Stump Square. Follow the road southwest. Below the glowing teal portal, walk south between the blossoms into Plum Forest.',
    returnHint: 'Walk north from the pond to Stump Square. At the teal portal, head northeast across the wooden bridge. Petal waits just north of the striped balloon.',
    endText: 'Three warm noses, all tucked in. Press E at the leaf nest in Plum Forest’s south clearing to take the dormice for another walk.',
    objectives: [
        coax(figlet, 'on the north bank of the pond'),
        coax(smudge, 'in the clearing east of the pond'),
        coax(cobnut, 'in the clearing west of the pond'),
        step('nest', 'Lead all three to the clearing south of the pond. Press E at the leaf nest under the flowering plum.')
    ]
};

module.exports = {quest, nest, mice};
