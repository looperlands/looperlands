// Local walkthrough only. Never include these routes and answers in the game client.
const {stories, residentStories} = require('../world-definitions/burrwood-mysteries');
const {passages} = require('../world-definitions/burrwood-passages');
const {actions, placements} = require('../../tools/tiles/burrwood.json');
const {dialogues} = require('../../tools/worlds/burrwood.json');
const {npcs} = require('../npc-behaviors/burrwood.json');
const items = require('../../shared/js/mapmakerentities.json');

const hints = {
    'after-lights-out': 'At the Long Table, one book has been waiting a very long time to go back.',
    'a-good-fit': 'The innkeeper numbers almost everything that hangs on the wall.',
    'second-print': 'Iris sometimes makes two prints. The second one likes to stay warm.',
    'unusual-address': 'Check what the post office does when a letter has nowhere to go.',
    'six-seconds': 'A loose end at the mere belongs to somebody who dreams of flying.',
    'dry-route': 'The flood left a mark in the square. Listen to the wood twice.',
    reserved: 'The oldest seat in the square has a letter tucked into its roots.',
    'missing-slice': 'Ask a stargazer about the shape of the night sky.',
    'little-higher': 'Was it really the water that changed height at Toothmark Dam?',
    'heavy-wishes': 'A courier remembers when the birthday post got too heavy to fly.',
    'count-of-three': 'A spice seller has a curious way of measuring pepper.',
    'first-class': 'The name Seven Falls might be one short. Ask about the weather.',
    'still-there': 'A fallen log in the berry woods carries sound a long way. Listen for a reply.',
    'small-change': 'The first balloon had pockets. Find out what was in them.',
    'page-zero': 'A bookbinder remembers a book that kept growing.',
    ceasefire: 'Look for a small opening where the berries are stored.',
    minute: 'Someone folded a timetable to hide a second crossing.',
    socks: 'A green cross on a heel tells a first-time flier which way is up.',
    ink: 'Some letters tell their story before you read a single word.',
    spoons: 'Two workers disagree about how many spoons came back up the well.',
    loaf: 'One loaf was unusually heavy. Something went missing by the pond.',
    star: 'A light by the western road stays on even when the lamp is gone.',
    parcel: 'A parcel with no address can still reach the right person.'
};

const balloon = 'Take the striped balloon at 106, 115 in Stump Square to the Flying Yard. Walk east for Sundew Mere and Seven Falls. The return basket is at 24, 546.';
const inn = 'Enter the Dry Sock Inn at 133, 113 in Kingfisher Reach, east of Stump Square.';
const access = {
    'after-lights-out': 'You need a Woodland Folk avatar in your linked wallet. In Stump Square, walk north through the clubhouse door at 74, 115. Go up the west side to the window.',
    'a-good-fit': inn + ' Walk to the pegs on the upper right wall.',
    'six-seconds': balloon, 'missing-slice': balloon, 'first-class': balloon, loaf: balloon,
    'count-of-three': inn,
    'small-change': 'Try the balloon landing around 10:00. Both residents visit the area before Dewdrop leaves at 10:45. If you miss a round, your first conversation still counts.',
    ceasefire: 'Head northwest to Briarberry Covert. You can open the hatch at any time of day.',
    socks: 'Meet Mothkin in town first. After “Return to Sender”, enter Oak Hall at 86, 115 and take the upper-right ladder at 34, 434 to the Rookery. Walk east to Kite Crossing for Flit and Spool. The return stairs are at 25, 229.',
    spoons: 'Finish the first four river chapters through “A River With a Return Address”. From Oak Hall (86, 115), take the west stairs (22, 434) and the well (85, 443). Cross the Spore Warrens to the well at 147, 345 for the Siphon. The east ladder at 83, 391 leads to Trout Run. Return via 117, 390 and 17, 391 for Morel.'
};

// Pick a public stop on each resident’s actual round. Times are in-game hours.
const rounds = {
    wisp: 14, clove: 11, fenn: 6, nib: 17.5, rill: 6, oona: 6, mothkin: 10, dewdrop: 8.5,
    vellum: 9.5, hazel: 13.25, purl: 5, flit: 11, spool: 11, kip: 14, moss: 6,
    del: 14, bram: 11, morel: 14, wick: 14, peat: 14, fernwick: 15, tansy: 15, sloe: 13.5
};
const clock = hour => [Math.floor(hour), hour % 1 * 60].map(n => String(n).padStart(2, '0')).join(':');
const nameOf = npc => npc.replace('burrwood_', '');
function resident(npc, question, localStory = false) {
    const name = nameOf(npc);
    const title = 'Talk to ' + name[0].toUpperCase() + name.slice(1);
    const choices = localStory ? ['Tell me a local story.', question] : [question];
    if (name === 'mallow') return {title, npc, x: 83, y: 118, choices,
        note: 'By the teal doors. If Mallow offers a quest or takes a report, speak again.'};
    const phases = npcs.find(n => n.kind === npc).schedule.phases;
    const i = phases.findIndex(phase => phase.at === rounds[name]);
    const phase = phases[i];
    const route = phase.route.map(({x, y}) => ({x, y}));
    // The second stop on Dewdrop’s round is beside Mothkin at the balloon.
    if (name === 'dewdrop') route.unshift(...route.splice(1, 1));
    return {title, npc, choices, ...route[0], route, time: clock(phase.at) + '–' + clock(phases[i + 1]?.at ?? 24)};
}

function inspect(action) {
    const {x, y} = placements.find(p => p.action === action);
    const definition = actions[action];
    return {x, y, title: definition.prompt || definition.stages[0].name, object: definition.name};
}
function discovery({id, title, answer, steps}) {
    const stops = steps.map((step, index) => {
        if (step.npc) return resident(step.npc, step.option, index === 0);
        if (step.room) {
            const passage = passages.find(p => p.id === step.room);
            return {...inspect(passage.entrance), choices: [step.choice, 'Step through'],
                note: passage.private ? 'Use the middle bookcase, immediately left of the window.' : 'Find the loose peg beside the quilt.'};
        }
        const stop = inspect(step.action);
        if (step.choice) stop.choices = [step.choice];
        if (index && step.action === steps[0].action) stop.title += ' again';
        return stop;
    });
    const room = steps[0].room;
    if (room) {
        const action = room === 'stars' ? 'starParcels' : 'foldedTowels';
        const [reward] = actions[action].stages[0].rewards;
        const item = items.find(row => row.kind === Number(reward.item));
        stops.push({...inspect(action), optional: true, icon: item.sprite.id,
            note: item.name + ' · One per character. You can return for it after solving the mystery.'});
        stops.push({...inspect(passages.find(p => p.id === room).exit), exit: true, note: 'Use the south doorway to return.'});
    }
    return {id, title, answer, hint: hints[id], access: access[id], stops, group: room ? 'Hidden room' : 'Discovery'};
}

const dialogue = id => dialogues.find(d => d.id === id).nodes;
const reply = (node, key) => node.options.find(o => o.goto === key);
function residentStory({choice, title, answer}) {
    const id = choice.split(':').pop();
    const host = dialogues.find(d => d.nodes[id]?.actions?.some(a => a.choice === choice)).id;
    const resolution = reply(dialogue(host).hello, id);
    const stops = resolution.conditions.map(condition => {
        const witness = dialogues.find(d => d.nodes.aside?.actions?.some(a => a.choice === condition.choice)).id;
        return resident(witness, reply(dialogue(witness).story, 'aside').text, true);
    });
    // Both witnesses work in either order. Visit town before climbing to the canopy.
    if (id === 'socks') stops.reverse();
    stops.push(resident(host, resolution.text));
    const follow = dialogues.find(d => d.nodes[id + 'After']).id;
    stops.push({...resident(follow, reply(dialogue(follow).hello, id + 'After').text), optional: true});
    return {id, title, answer, hint: hints[id], access: access[id], stops, group: 'Resident story'};
}

function walkthrough() {
    const sloe = dialogue('burrwood_sloe');
    const ending = resident('burrwood_sloe', reply(sloe.hello, 'chair').text);
    ending.choices.push(reply(sloe.chair, 'eighth').text);
    return {
        entries: [...stories.map(discovery), ...residentStories.map(residentStory)],
        finale: {id: 'epilogue', title: 'One more seat', group: 'Epilogue',
            hint: 'Follow all seven resident stories, then return to Sloe.',
            access: 'This extra conversation is outside the 23 mysteries. To check missing marks, ask Sloe for a local story and choose “' +
                reply(sloe.story, 'marks').text + '”',
            stops: [ending, resident('burrwood_tansy', reply(dialogue('burrwood_tansy').hello, 'eighth').text)],
            answer: sloe.eighth.text + ' ' + dialogue('burrwood_tansy').eighth.text}
    };
}
module.exports = walkthrough;
