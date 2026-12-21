const entities = require('../../../shared/js/mapmakerentities.json');
const npcKind = id => entities.find(entry => entry.type === 'npc' && entry.id === id).kind;

// Quest givers use the normal hand-in first. These conversations fill the
// gaps between jobs and let a returning player read their own ending again.
const finished = quest => ({if: 'quest_completed', quest});
const sailed = {if: 'choice_made', choice: 'burr:boat'};
const {quest: couriers} = require('../quests/burrwood-couriers');
const offer = [finished(couriers.requiredQuest), {if_not: 'quest_open', quest: couriers.id}];

const mallow = {
    npc: npcKind('burrwood_mallow'),
    name: 'Mallow',
    start: 'petition',
    resume_conditions: [
        {...finished('BURR_MAIL'), goto: 'canopy'},
        {...finished('BURR_SKY'), goto: 'wheels'},
        {...finished('BURR_LOCKS'), goto: 'nursery'},
        {...finished('BURR_RUN'), goto: 'postcard'},
        {...finished('BURR_STAMP'), goto: 'letter'}
    ],
    nodes: {
        petition: {text: '“Mallow, postmaster. The post has started delivering fish. I need two witnesses before the council tears down Pike’s dam.”'},
        canopy: {text: '“My warrant opens the teal doors behind me. Ask Sedge in Oak Hall about the order to reopen the uphill post.”'},
        wheels: {text: '“Take the upper-left stairs in Oak Hall. The well south of the cellar leads to Loam. He can shut down the post pumps.”'},
        nursery: {text: '“Rudder is watching the west wheel in the Siphon. Reach him through the well in the southeast of the Spore Warrens.”'},
        postcard: {text: '“The fish are home. Pike still needs us. Ask Rudder at the west wheel for The Twelfth Postcard. Stamp it in northern Trout Run and bring it to Sedge.”'},
        letter: {
            text: 'Mallow holds up a letter with a tiny bite out of one corner. “This one’s for you. Shall I read it again?”',
            options: [
                {text: 'What about the lost mailbags?', goto: 'couriers', conditions: offer},
                {text: 'How do I deliver a letter?', goto: 'directions', conditions: [
                    {if: 'quest_open', quest: couriers.id}, {if_not: 'quest_completed', quest: couriers.id}
                ]},
                {text: 'The post office is open again.', goto: 'boots', conditions: [finished(couriers.id)]},
                {text: 'What did Captain Minnow write?', goto: 'sail', conditions: [sailed]},
                {text: 'How did the little ones get home?', goto: 'swim', conditions: [{if_not: 'choice_made', choice: 'burr:boat'}]},
                {text: 'How’s Pike doing?', goto: 'mill'}
            ]
        },
        couriers: {
            text: couriers.startText,
            options: [
                {text: 'I’ll take the old route.', goto: 'accept', conditions: offer},
                {text: 'Another time.', goto: 'letter'}
            ]
        },
        accept: {
            text: '“Here’s the route book. Open your Journal with X and pick any stop. I’d try below the mill wheel at Toothmark Dam first. Bring the letters to their owners and keep the stamps.”',
            actions: [{type: 'handout_quest', quest: couriers.id, conditions: offer}]
        },
        directions: {text: '“Read the envelope in your Journal. Talk to whoever you think it’s for. If you guessed wrong, ask around. Someone will know where to look.”'},
        boots: {text: '“You heard the little bell, then? For years I could only remember what it sounded like.”'},
        sail: {text: '“Dear friend, our mail boat is a hammock now. It fits twelve if we all breathe in. Your place at the pier is ready. Love, Captain Minnow and crew.”'},
        swim: {text: '“Dear friend, my little brother leads the shoal now. We still take the last bend slowly, so nobody swims alone. Come for a dip. Love, Minnow and family.”'},
        mill: {text: '“Sedge said sorry and tore up the order. The mill is turning, all twelve are safe and the council has given Pike a new job. Postbox inspector.”'}
    }
};

const rudder = {
    npc: npcKind('burrwood_rudder'),
    name: 'Rudder',
    start: 'watch',
    resume_conditions: [
        {...finished('BURR_RUN'), goto: 'letter'},
        {...finished('BURR_STAMP'), goto: 'home'},
        {conditions: [finished('BURR_STAMP'), sailed], goto: 'captain'}
    ],
    nodes: {
        watch: {text: '“I’m Rudder. I’ll watch the little ones until Loam clears those wheels.”'},
        letter: {text: '“Stamp the postcard under the turf roof in Trout Run. Show it to Sedge in Oak Hall. The council needs to hear from all twelve.”'},
        home: {text: '“Minnow leads the little ones past my wheel every morning. I turn it slowly. We’ve got all the time in the world.”'},
        captain: {text: '“Captain Minnow wants a second boat. I told her to take it up with the dockmaster. She appointed her smallest brother.”'}
    }
};

const sedge = {
    npc: npcKind('burrwood_sedge'),
    name: 'Sedge',
    start: 'witnesses',
    resume_conditions: [
        {...finished('BURR_SKY'), goto: 'wheels'},
        {...finished('BURR_LOCKS'), goto: 'pilot'},
        {...finished('BURR_RUN'), goto: 'evidence'},
        {...finished('BURR_STAMP'), goto: 'celebration'}
    ],
    nodes: {
        witnesses: {text: '“Mallow needs two witnesses. Find him outside the teal doors in Stump Square.”'},
        wheels: {text: '“Loam is below the cellar well. Take the stairs at the upper left and head south.”'},
        pilot: {text: '“The well beyond the green wheel leads to the Siphon. Find Rudder at the west wheel.”'},
        evidence: {text: '“Rudder has the nursery’s postcard in the Siphon. Stamp it at the north bypass in Trout Run, then bring it here. I can still save the dam.”'},
        celebration: {text: '“Pike’s dam stays. The whole town is celebrating! Go south through the doors to Stump Square. Mallow has a letter for you.”'}
    }
};

module.exports = {dialogues: [mallow, rudder, sedge]};
