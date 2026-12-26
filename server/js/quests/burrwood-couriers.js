const Types = require('../../../shared/js/gametypes');
const {id, title} = require('../../../client/js/couriers-worker');
const {bags, tree} = require('../../world-definitions/burrwood-courier-sites');

const npc = name => Types.getKindFromString('burrwood_' + name);
const letters = {
    dam: ['rye', 'Your last loaf had a little waterwheel baked into the crust. How did you make it turn?', 'Try the yellow-roofed bakery east of Oak Hall.'],
    briar: ['brisk', 'I found another left boot in the berry patch. Do you still need a right one?', 'Ask by the bridge at the Heron Steps.'],
    heron: ['dimple', 'A seventh little passenger says the spare sling fits. Thank you for the stitches!', 'Take the balloon and look for the harness maker in Sundew Mere.'],
    kite: ['rudder', 'Captain Minnow reports all twelve aboard. Please keep the west wheel slow for us.', 'Look for the Riverkeeper down in the Siphon.'],
    crown: ['burr', 'The pie lift came back full of spines again. Next time, ride up with the pie!', 'Try the orchard at Briarberry Covert.'],
    spore: ['iris', 'You waited all afternoon for my wings to open. Did the photograph come out?', 'Ask the photographer on the north bank of Stump Pond.'],
    mere: ['tock', 'Please stop stamping the hour on my feathers. I’ll use the Rookery clock from now on.', 'Take the east ladder in Oak Hall. Find the clerk upstairs.'],
    falls: ['loam', 'Your night shift left two washers on my desk. Shall I send them down to the pumps?', 'Try the writing desk in the northwest Moleworks.'],
    copper: ['pip', 'Six seats and seven passengers. I counted twice before your glider took off!', 'Take the balloon to the Flying Yard and find the pilot.'],
    glow: ['sorrel', 'I left a wet sock in your best room. Please add the drying fee to my bill.', 'Ask at the inn in Kingfisher Reach.'],
    quartz: ['bobbin', 'The willow you lent me bent almost double. The fish got away but the knot held.', 'Ask the angler in a straw hat south of Oak Hall.'],
    kiln: ['cob', 'My parcel went up your chute twice. Could you sort it into the downhill sack this time?', 'Look for the sorter by the yellow roof at Crown Post.']
};
const repairs = [
    ['step', 'pike', 'Get a spare plank from Pike at Toothmark Dam.', 'Clear the vines and fit the doorstep'],
    ['boxes', 'tock', 'Ask Tock in the Rookery for the old sorting drawers.', 'Mount the mail cubbies'],
    ['lamps', 'pea', 'Ask Pea at the brass wheel in the Moleworks for two pit lamps.', 'Light the porch lanterns'],
    ['sign', 'mallow', 'Collect the original post sign from Mallow in Stump Square.', 'Raise the envelope sign']
];
const tile = (key, label) => ({id: key, eventType: 'TILE_ACTION', target: 'couriers:' + key, label});
const talk = (key, name, label) => ({id: key, eventType: 'NPC_TALKED', target: npc(name), label});
const quest = {
    id, name: title, npc: npc('mallow'), mapId: 'burrwood', requiredQuest: 'BURR_STAMP',
    requiredLevel: 1, level: 1, localBuilder: true, dialogueOnly: true, ordered: false,
    startText: '“When the pumps ran backwards, twelve mailbags went missing. The ink ran off the addresses. But look at the backs of these stamps. That’s a piece of the old post road!”',
    inProgressText: '“Follow the old routes in your Journal. Ask around with each letter. The stamps fit together like a map.”',
    endText: 'Under the lid, a note in twelve different hands reads “For the next courier.”\n\nCourier’s Boots give you 5% more movement speed on every map. You can switch the letter trail off in this Journal.',
    objectives: [
        ...bags.flatMap(({id, place, clue}) => {
            const [name, letter] = letters[id];
            return [tile('bag-' + id, place + ' · ' + clue), talk('letter-' + id, name, letter)];
        }),
        ...repairs.flatMap(([key, name, errand, job]) =>
            [talk('part-' + key, name, errand), tile('fit-' + key, job)]),
        tile('chest', 'Open the courier chest')
    ]
};

// Use the pending snapshot taken when the interaction began. A conversation
// before finding a bag (or before finishing the previous job) never counts.
function route(pending) {
    const missing = new Set(pending);
    const lost = bags.filter(bag => missing.has('bag-' + bag.id));
    const carried = bags.filter(bag => !missing.has('bag-' + bag.id) && missing.has('letter-' + bag.id));
    const stage = repairs.filter(([key]) => !missing.has('fit-' + key)).length;
    const steps = [...lost.map(bag => 'bag-' + bag.id), ...carried.map(bag => 'letter-' + bag.id)];
    if (!steps.length && missing.size) steps.push(pending[0]);
    return {lost, carried, stage, steps};
}

module.exports = {quest, route, letters, tree, bags};
