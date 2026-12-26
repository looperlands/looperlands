const {hasChoices} = require('./queststate');
const {fishingAreas} = require('../../maps/world_server_burrwood.json');
const {getName} = require('../../../shared/js/altnames');

const id = 'BURR_MORNING';
const bobbin = 1800000054;
const willow = 1800000055;
const knot = 'burr:willow:knot';
const guide = 'burr:willow:guide';

// Area IDs survive changes to the catch tables. A lake name alone can refer
// to several different piers, and the same species also swims off the pier.
function colour(areaId, fish, amount) {
    const pier = fishingAreas.find(area => area.id === areaId);
    if (!pier?.fish.some(row => row.item === fish)) throw new Error('Missing Burrwood pier catch: ' + fish);
    const {x, y, width, height} = pier;
    return {id: fish, eventType: 'RELEASE_FISH', target: fish, amount, area: {x, y, width, height},
        label: getName(fish) + ' · ' + pier.name + ' · Rod ' + pier.level};
}

const quest = {
    id, mapId: 'burrwood', name: 'Every Colour of Morning', requiredQuest: 'BURR_FISH',
    npc: bobbin, returnToNpc: bobbin, requiredLevel: 1, level: 1, startTool: willow,
    dialogueOnly: true, ordered: false, fishingFloat: 'float-burrwood_sunrise',
    startText: '“Minnow asked what sunrise looks like up here. I tried posting her a jar of it. By the time it reached Trout Run it was half past three.”',
    longText: 'Only the listed catches swim free. Show Bobbin a Gale Knot, then a Sump Carapace for rod upgrades.',
    returnHint: 'Take the finished postcard to Bobbin in the straw hat on the pier south of Oak Hall.',
    endText: '“Seven colours, right down to that little pink line where the sky meets the water. I’ll put it in the first post to Minnow.”\n\n“Keep the Sunrise Float. Now you can watch the sun come up every time you cast.”',
    objectives: [
        colour('157', 'alderdace', 25), colour('276', 'briarbarb', 12), colour('161', 'kingfisherdart', 3),
        colour('159', 'sundewgoby', 4), colour('165', 'lanternbelly', 3),
        colour('163', 'echoeel', 5), colour('278', 'spraywing', 2)
    ]
};

const started = {if: 'quest_open', quest: id};
const ready = {if: 'quest_ready', quest: id};
const finished = {if: 'quest_completed', quest: id};
const start = [{if: 'quest_completed', quest: quest.requiredQuest}, {if_not: 'quest_open', quest: id}];
const fitKnot = [started, {if_not: 'choice_made', choice: knot}, {if: 'has_item', item: 1800000113}];
const fitGuide = [started, {if: 'choice_made', choice: knot}, {if_not: 'choice_made', choice: guide}, {if: 'has_item', item: 1800000105}];
const dialogue = {
    id: 'burrwood_morning', name: quest.name, npc: bobbin, key: 'burrwood-bobbin', start: 'hello',
    nodes: {
        hello: {
            text: 'Bobbin holds a fish scale up to the light. “Seven colours in one little river. Would you believe it?”',
            options: [
                {text: 'Who’s the postcard for?', goto: 'postcard', conditions: start},
                {text: 'Here are all seven colours.', goto: 'send', conditions: [ready]},
                {text: 'How do I collect the colours?', goto: 'help', conditions: [started, {if_not: 'quest_completed', quest: id}]},
                {text: 'Can you upgrade my Willow Rod?', goto: 'rod', conditions: [started, {if_not: 'choice_made', choice: guide}]},
                {text: 'Did Minnow get the postcard?', goto: 'reply', conditions: [finished]},
                {text: 'I’ll leave you to it.', goto: 'bye'}
            ]
        },
        postcard: {
            text: quest.startText + '\n\n“Let’s paint her a postcard. I’ll borrow a glint from each fish you catch at the right pier and slip it straight back. You keep all the others.”',
            options: [{text: 'I’ll fish the seven piers.', goto: 'accept', conditions: start}, {text: 'Maybe later.', goto: 'bye'}]
        },
        accept: {
            text: '“Open your Journal with X for the seven piers. Try an Alder dace here at Post bridge. Fish straight south from the boards. Come back when the card is full and I’ll give you my Sunrise Float.”',
            actions: [{type: 'handout_quest', quest: id, conditions: start}]
        },
        help: {text: '“Look in your Journal for the right fish and pier. Cast straight off the end of the boards. The fish swims free and its colour stays on the card. Try any pier you like.”'},
        rod: {
            text: '“Bring me a Gale Knot from a Gale Moth north of Burr for level 2. For level 3 I’ll copy the curve of a Sump Carapace. Try Sump Beetles east of the Flying Yard. You keep both samples. A levelled rod of your own works too.”',
            options: [
                {text: 'Copy my Gale Knot. (Level 2)', goto: 'knot', conditions: fitKnot},
                {text: 'Trace my Sump Carapace. (Level 3)', goto: 'guide', conditions: fitGuide},
                {text: 'I’ll come back.', goto: 'bye'}
            ]
        },
        knot: {
            text: '“There. Even a gale won’t untie that. Your Willow Rod can fish level 2 waters in Burrwood now.”',
            actions: [{type: 'record_choice', choice: knot, conditions: fitKnot}],
            options: [{text: 'What about level 3?', goto: 'rod'}, {text: 'Time to fish.', goto: 'bye'}]
        },
        guide: {
            text: '“A smooth little guide for the line. That’s level 3. Your Willow Rod can reach every pier in Burrwood.”',
            actions: [{type: 'record_choice', choice: guide, conditions: fitGuide}]
        },
        send: {text: quest.endText, actions: [{type: 'complete_quest', quest: id, conditions: [ready]}]},
        reply: {text: '“She sent a card back! It’s black, with one little silver dot. That’s the moon from the bottom of Trout Run.”'},
        bye: {text: '“Mind the loose board. That’s where I keep my lunch.”'}
    }
};

function willowLevel(kind, data) {
    if (kind !== willow || !hasChoices(data, [knot])) return;
    return hasChoices(data, [guide]) ? 3 : 2;
}

module.exports = {quest, dialogue, willowLevel};
