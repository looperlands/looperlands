// Local-only fixtures. Stage IDs select authored setups, never client-supplied quest flags.
const {flag} = require('./quests/objectives');
const {books, questFor, villagePortraits} = require('./quests/burrwood-bestiary');
const {quest: moments} = require('./quests/a-quiet-second');
const {quest: morning} = require('./quests/burrwood-morning');
const {quest: sky} = require('./quests/sky-in-pieces');
const {quest: couriers, bags, tree} = require('./quests/burrwood-couriers');
const {quest: plum, nest, mice} = require('../world-definitions/burrwood-dormice-quest');
const {placements, actions} = require('../../tools/tiles/burrwood.json');
const map = require('../maps/world_server_burrwood.json');
const {quests} = require('../../tools/quests/burrwood.json');
const wildlife = quests.find(q => q.id === 'BURR_PHOTOS');
const jobs = [...quests, ...require('../world-definitions/burrwood-mill').quests, ...require('../world-definitions/burrwood-bakery').quests,
    ...require('../world-definitions/burrwood-stitch').quests, ...require('../world-definitions/burrwood-orchard').quests,
    ...require('../world-definitions/burrwood-choir').quests, plum, morning, questFor(map), villagePortraits(map, wildlife), moments, sky, couriers];
const byId = Object.fromEntries(jobs.map(q => [q.id, q]));
const stages = [];
function add(group, id, label, x, y, check, setup = {}) {
    stages.push({group, id, label, x, y, check, ...setup});
}
const river = 'River Road';
const launch = placements.find(p => p.action === 'raceWalnutBoats');
add(river, 'fleet', 'The Entire Fleet', launch.x - 1, launch.y + launch.height - 1,
    'Press E or click the green sail sign on the pier to your right. Beat Purl through four bridges to Kingfisher Reach.');
function stop(action, label, check, setup, id = action) {
    const {x, y} = placements.find(p => p.action === action);
    add(river, id, label, x, y, check, setup);
}
stop('turnWinch', 'Toothmark Dam · Winch', 'Press E to turn the handle. Compare the sound after Pike releases the brake.', {finished: ['BURR_RUN']});
stop('flyPaperPlane', 'Kite Crossing · Wind test', 'Try an early launch and a delivery on the gust. Check the binoculars to the west.', {finished: ['BURR_MAIL']});
stop('knockPipe', 'Moleworks · Speaking pipe', 'Listen to the pipe before fitting the washers. Walk west to the cart and helmet.', {finished: ['BURR_SKY']});
stop('lookGlowNewt', 'Spore Warrens · Lamp trail', 'Photograph the newt with P. Follow the glowcaps east, then north.', {finished: ['BURR_SKY']});
stop('floatTestBoat', 'The Siphon · Practice run', 'Launch a paper boat. Walk east to Minnow and check that both plans are still open.', {quest: 'BURR_RUN'});
stop('lookRescueKit', 'The Siphon · Relief crew', 'Read Rudder’s note and head east to the ladder.', {finished: ['BURR_RUN']});
stop('lookRiverBottle', 'Trout Run · Swim drawing', 'Uncork the bottle and check the drawing. The landing is northwest.', {finished: ['BURR_STAMP']});
stop('lookRiverBottle', 'Trout Run · Sail drawing', 'Compare the drawing with the swim ending.', {finished: ['BURR_STAMP'], boat: true}, 'river-sail');
stop('turnWinch', 'Toothmark Dam · Repaired', 'Turn the winch again with the mill running.', {finished: ['BURR_MILL']}, 'river-mended');
stop('knockPipe', 'Moleworks · Repaired', 'Try the pipe after Loam gets both washers.', {finished: ['BURR_LOCKS']}, 'river-quiet');
add(river, 'river-oak', 'Fallen oak', 66, 120, 'Walk behind the log west of Stump Square and compare it with the split logs in Pike’s Workshop.');
add(river, 'river-kindling', 'Pike’s Workshop · Kindling', 18, 485, 'Check the logs in the southwest corner, then visit the workbench to the north.');

const story = 'River mystery';
add(story, 'start', 'Stump Square', 86, 121, 'Toggle hints with H or the menu. Follow the postmarks to Mallow.');
add(story, 'witnesses', 'Two witnesses', 59, 118, 'Cross west into Toothmark Dam. The trail should continue to Pike.', {quest: 'BURR_MAIL'});
add(story, 'east', 'One witness left', 113, 118, 'Cross into Kingfisher Reach and ask Zip about the fish.', {quest: 'BURR_MAIL', steps: 1});
add(story, 'report', 'Mallow’s warrant', 87, 120, 'Hand in both statements. Follow the next clue through the teal doors.', {quest: 'BURR_MAIL', report: true});
add(story, 'hall', 'Oak Hall', 86, 118, 'Walk through the unlocked doors. Check that the trail continues to Sedge.', {finished: ['BURR_MAIL']});
add(story, 'sky', 'The Rookery', 28, 437, 'Take the upper-right ladder. Follow the trail north to Tock.', {quest: 'BURR_SKY'});
add(story, 'crossing', 'Kite Crossing', 58, 206, 'Enter Kite Crossing. The next clue should point toward Cob.', {quest: 'BURR_SKY', steps: 1});
add(story, 'chute', 'Mail chute', 144, 237, 'Ride the chute and report to Sedge. Check the west stair.', {quest: 'BURR_SKY', report: true});
add(story, 'cellar', 'Root Cellar', 85, 439, 'Use the well and follow the trail to Loam.', {finished: ['BURR_SKY']});
add(story, 'locks', 'Two Washers Short', 29, 284, 'Ask Pea about the washers. Follow the trail to the Rust Mites.', {quest: 'BURR_LOCKS'});
add(story, 'mites', 'Rust Mites', 62, 318, 'Defeat two mites, pick up two washers and visit Reed.', {quest: 'BURR_LOCKS', steps: 1});
add(story, 'reed', 'Green wheel', 145, 284, 'Show Reed the washers. Follow the trail back to Loam.', {quest: 'BURR_LOCKS', steps: 2});
add(story, 'gauge', 'Pressure gauge', 28, 283, 'Give Loam the washers. Watch the pressure gauge settle.', {quest: 'BURR_LOCKS', steps: 3});
add(story, 'run', 'The Siphon', 25, 392, 'Choose Minnow’s rescue plan. Return to Rudder.', {quest: 'BURR_RUN'});
add(story, 'stamp', 'Trout Run', 80, 391, 'Take the east ladder. Stamp the postcard near the north bypass.', {quest: 'BURR_STAMP'});
add(story, 'bypass', 'Postcard delivery', 136, 381, 'Use the bypass and report to Sedge in Oak Hall.', {quest: 'BURR_STAMP', report: true});
for (const boat of [false, true]) {
    add(story, boat ? 'boat' : 'swim', boat ? 'A captain’s welcome' : 'The river sings again', 28, 447,
        'Leave through the south doors and watch the homecoming.', {finished: ['BURR_STAMP'], boat});
}

const side = 'Side stories';
add(side, 'plum-petal', plum.name + ' · Petal', 103, 108,
    'Ask Petal about her ear. Cross the bridge south of the balloon and follow the postmarks to Plum Forest.');
add(side, 'plum-trail', plum.name + ' · Trail', 86, 151,
    'Walk south between the flowering plum trees. Press E beside each dormouse in any order and watch the line grow.', {quest: plum.id});
add(side, 'plum-nest', plum.name + ' · Nest', nest.x, nest.y + 1,
    'Press E to tuck all three into their nest. Walk north past the pond to return to Stump Square.', {quest: plum.id, steps: mice.length});
add(side, 'plum-return', plum.name + ' · Home', 131, 919,
    'Walk north into Stump Square. Head northeast from the portal, cross the bridge and tell Petal.', {quest: plum.id, report: true});
add(side, 'plum-walk', plum.name + ' · Walk', nest.x, nest.y + 1,
    'Press E at the leaf nest to take the dormice for another walk around the pond.', {finished: [plum.id]});
add(side, 'orchard-inn', 'Cinder Orchard · Sorrel', 142, 480,
    'Talk to Sorrel about the lights. Take the camera job and ask about her missing lunchbox.');
add(side, 'orchard-photos', 'Lights with Feet · Landing', 10, 942,
    'Use the camera [P] east of the lift, then north along the west bank. Open the Journal [X] to check both portraits.',
    {quest: 'BURR_LIGHTS', second: 'BURR_BELL'});
add(side, 'orchard-lunchbox', 'The Dented Lunchbox · Rifthorn', 25, 936,
    'Defeat the Rifthorn across the copper bridge to recover the lunchbox. Follow the return trail to Sorrel with H.',
    {quest: 'BURR_BELL', finished: ['BURR_LIGHTS']});
add(side, 'orchard-return', 'Cinder Orchard · Keepsake', 142, 480,
    'Give Sorrel the photos and the lunchbox. Pick a use for the tin, then ask what’s on the menu.',
    {quest: 'BURR_LIGHTS', second: 'BURR_BELL', report: true});
add(side, 'acorns', 'Tumble’s Acorns', 10, 155, 'Speak to Tumble. Tap or drag on the field to lock your aim. Drag the power slider to change how far the acorn rolls after a bounce. Press ROLL. Keyboard players can aim with up/down, set power with left/right and roll with Space. Escape or X to leave.');
add(side, 'mill-start', 'A Tooth Short · Pike', 32, 116, 'Ask Pike about the wheel. Enter the workshop just north of him.', {finished: ['BURR_RUN']});
add(side, 'mill-bench', 'A Tooth Short · Gears', 32, 472, 'Inspect the gears. Test the drive, then return to Pike to release the brake.', {quest: 'BURR_MILL'});
add(side, 'mill-hatch', 'A Tooth Short · Millrace', 38, 478, 'Step right through the open hatch. Use the ladder to return.', {finished: ['BURR_MILL']});
add(side, 'dock-start', 'Two Tugs for Up · Pike', 32, 116, 'Ask Pike about the dock, test the rope and bell, then report back.', {finished: ['BURR_MILL']});
add(side, 'dock-bell', 'Two Tugs for Up · Bell', 49, 474, 'Try the bolted lift north of you. Ring the bell on its left and report to Pike.', {quest: 'BURR_DOCK', steps: 1});
add(side, 'dock-lift', 'Two Tugs for Up · Lift', 50, 475, 'Walk north to the well. Return through the dock hatch by the waterwheel.', {finished: ['BURR_DOCK']});
add(side, 'dock-fishing', 'Toothmark Dam · Dock fishing', 15, 119, 'Cast one or two tiles south with the Willow Rod. The hatch beside the wheel leads back to the mill.', {finished: ['BURR_DOCK', 'BURR_FISH']});
add(side, 'lava-fishing', 'Cinder Orchard · Lava fishing', 44, 951,
    'Press E or tap the lava on either side of the bridge. Listen for the sizzle and check your catch in the Field Guide.',
    {finished: ['BURR_FISH'], time: '22:00'});
add(side, 'pie', 'Pie With a Side of Spines', 42, 44, 'Follow the route to Rye Bakery, then hunt Crust Thieves.', {quest: 'BURR_PIE'});
add(side, 'boots', 'A Pair of Left Feet', 132, 116, 'Ask Sorrel about the boot, then find Quill in the archive.', {quest: 'BURR_BOOT', finished: ['BURR_MAIL']});
add(side, 'flight', 'Six Seats for Seven', 40, 546, 'Talk to Dimple, test the wind and visit Thimble.', {quest: 'BURR_FLIGHT'});
add(side, 'thistle', 'The Missing Chord · Thistle', 33, 143, 'Ask Thistle who usually taps back. Follow the pawprints east to Zip.', {time: '11:00'});
add(side, 'choir-zip', 'The Missing Chord · Tracks', 134, 117, 'Ask Zip about the three rabbits outside the Dry Sock Inn.', {quest: 'BURR_CHOIR'});
for (const [i, step] of byId.BURR_CHOIR.objectives.slice(1).entries()) {
    const {x, y} = placements.find(p => p.action === step.target);
    add(side, ['harmony', 'choir-basin', 'choir-quartz'][i], 'The Missing Chord · ' + actions[step.target].name, x, y,
        'Press E or tap the large crystal. Copy the lights to call the kit home.', {quest: 'BURR_CHOIR', steps: i + 1, time: '21:30'});
}
add(side, 'choir-return', 'The Missing Chord · Home', 33, 143, 'Tap the root with Thistle and look in your inventory.', {quest: 'BURR_CHOIR', report: true});
add(side, 'stitch', 'Stitch in Time · Thread rack', 50, 546, 'Press E and stitch the ten squares. Return to Mothkin by the balloon to hear the ending.', {quest: 'BURR_STITCH', time: '11:45'});
add(side, 'stitch-clubhouse', 'Stitch in Time · Clubhouse wool', 33, 768, 'Click the wool by the west sofa or press E. All ten patterns are open for practice. Ask Mothkin about the shawl to begin the story.', {time: '16:20'});
add(side, 'stitch-final', 'Stitch in Time · Last square', 33, 768, 'Press E by the knitting basket. Finish the shawl and talk to Mothkin here after four.', {quest: 'BURR_STITCH', steps: 9, time: '16:20'});
add(side, 'draft', 'Seven Falls', 127, 544, 'Press E beside the white dandelion, then talk to Thimble.', {quest: 'BURR_FLIGHT', steps: 1});
add(side, 'shift', 'The Night Shift', 66, 331, 'Hunt Sump Beetles and save one cordial for the hand-in.', {quest: 'BURR_SHIFT'});
add(side, 'hunt', 'The Flood That Grew Feet', 124, 306, 'Defeat Bogbloom, collect the gear and return to Loam.', {quest: 'BURR_HUNT'});
const kitchenShift = {finished: ['BURR_FISH']};
add(side, 'midnight-kitchen', 'Midnight Kitchen · Dry Sock Inn', 149, 480, 'Click the kettle on the right-hand soup counter or press E. Stock up on drops, fish and wild plants before serving. Track ingredients with H.', kitchenShift);
add(side, 'brewing', 'Morel’s Kettle · Brewing', 149, 480, 'Press E, then Brew potions. Try Sunplum + Alder dace for fishing luck or Glow Morel + Woodmint to reveal plants. Assign a potion to a quick slot in Inventory.', kitchenShift);
add(side, 'kitchen-stock', 'Midnight Kitchen · Stocked bag', 149, 480, 'Press E and take the shift. Prep four stacks from your bag. Follow the three recipe steps and tap each row on green.', kitchenShift);
add(side, 'kitchen-forage', 'Forage · Kingfisher Reach', 126, 110, 'Press E to pick the berries above you. The other ingredients for the first order are in your bag. Take them to the Dry Sock Inn.', kitchenShift);
add(side, 'kitchen-warrens', 'Midnight Kitchen · Spore Warrens', 145, 280, 'Press E at the bubbling cauldron beside the brass gears west of the green wheel.', {finished: ['BURR_SKY', 'BURR_FISH']});
add(side, 'rare-water', 'Water plants · Trout Run', 134, 391, 'Find the floating golden leaf west of the pier. Stand directly above it on the bank and press E to skim it. Press E again to fish.', {finished: ['BURR_RUN', 'BURR_FISH']});
add(side, 'rare-sky', 'Rare plants · The Upside Down', 87, 604, 'Look for rising drops either side of the glider and farther south. Press E beside a hanging plant to pluck it.', {finished: ['BURR_FLIGHT']});
add(side, 'rare-dock', 'Rare plants · Pike’s dock', 14, 117, 'Look in the water on both sides of the dock. Stand directly beside a bloom and press E. Both go into the kettle’s Rare shelf.', {finished: ['BURR_DOCK', 'BURR_FISH']});
add(side, 'rare-club', 'Rare plants · Long Table', 65, 760, 'Gather Toastroot in the east kitchen and look for Hearth Rose by the long table. Try a rare finish at the kettle.', kitchenShift);
add(side, 'kitchen-clubhouse', 'Midnight Kitchen · Clubhouse', 67, 759, 'Click the kettle by the bread shelves or press E. The herb counter, inn and dungeon share your orders and points.', {...kitchenShift, time: '12:00'});
add(side, 'fish', 'A Bite for Bobbin', 81, 121, 'Use the supplied rod at the pier. Catch an Alder dace for Bobbin.', {quest: 'BURR_FISH'});
add(side, 'morning-start', morning.name + ' · Bobbin', 80, 121,
    'Talk to Bobbin in the straw hat. Accept his postcard quest and open the Journal with X.', {finished: [morning.requiredQuest]});
add(side, 'morning-upgrade', morning.name + ' · Willow Rod', 80, 121,
    'Bring the supplied Gale Knot and Sump Carapace to Bobbin. Upgrade the Willow Rod and try deeper waters.',
    {quest: morning.id, items: {1800000113: 1, 1800000105: 1}});
add(side, 'morning-last', morning.name + ' · Last catch', 81, 122,
    'Cast directly south at Post bridge. Catch the last Alder dace, check the postcard with X and return to Bobbin.',
    {quest: morning.id, oneLeft: 'alderdace'});
add(side, 'morning-float', morning.name + ' · Sunrise Float', 81, 122,
    'Cast directly south. Look for the animated Sunrise Float, then walk away to stop fishing.', {finished: [morning.id]});
add(side, 'parallel', 'Multiple active quests', 86, 121, 'Use the quest picker to switch between Pike and the fishing pier.', {quest: 'BURR_MAIL', second: 'BURR_FISH'});

const photos = 'Iris’s photo books';
add(photos, 'iris', 'Choose a book', 99, 85, 'Talk to Iris, choose a book, then pause or resume it.');
for (const id of books) {
    const job = byId[id];
    add(photos, id, job.name, 99, 85, 'Follow the first subject. Take a photo with P and check the next clue.', {quest: id, finished: ['BURR_STAMP']});
    const reward = id === sky.id ? 'blue butterfly' : id === moments.id ? 'Bramble Tart' : 'frame';
    add(photos, id + '-return', 'Hand in · ' + job.name, 99, 85, 'Give the completed book to Iris and check the ' + reward + ' reward.', {quest: id, report: true, finished: ['BURR_STAMP']});
}
const watches = {stag: '06:21', iris: '08:21', doe: '17:02', koi: '08:17', hollow: '02:30'};
for (const [steps, step] of moments.objectives.entries()) {
    add(moments.name, 'moment-' + step.id, step.photoName, step.x, step.y, step.label + ' Press P to take a photo.',
        {quest: moments.id, steps, finished: ['BURR_STAMP'], time: watches[step.id] || '11:00'});
}
const light = {glider: '05:40', inn: '13:15', bridge: '20:00', telescope: '22:10', tea: '15:00',
    market: '19:05', dive: '05:35', frogs: '13:15', kites: '20:00', blue: '22:00'};
for (const [steps, step] of sky.objectives.entries()) {
    const instructions = step.requiredChoices.length ? ' Follow the prompts with E first.' : '';
    add(sky.name, 'sky-' + step.id, step.photoName, step.x, step.y, step.label + instructions + ' Take a photo with P.',
        {quest: sky.id, steps, finished: ['BURR_STAMP'], time: light[step.id] || '11:00'});
}
add(sky.name, 'sky-butterfly', 'Blue butterfly · Completed panorama', 99, 85,
    'Walk, stop and wait for the butterfly. Open your album to see the finished panorama.', {finished: ['BURR_STAMP', sky.id]});
for (const [subject, x, y, check] of [
    ['reed-frog', 101, 83, 'Look east along the bank. Wait for a hop or a puff of the yellow throat.'],
    ['fox-kit', 92, 142, 'Watch the grass above the fork. The kit sniffs the ground and curls up.'],
    ['river-otter', 49, 131, 'Face south across the ferry pond. Watch for the otter to lift a mussel.'],
    ['sky-jay', 95, 213, 'Look just south of you on Kite Crossing. Try a shot in flight.'],
    ['glow-snail', 127, 309, 'Look near the mushrooms in Spore Warrens. Watch the shell brighten.']
]) {
    const steps = wildlife.objectives.findIndex(o => o.id === subject);
    if (steps < 0) continue; // An editor draft may omit a subject.
    add(photos, 'photo-' + subject, wildlife.objectives[steps].photoName, x, y, check + ' Press P to take a photo.',
        {quest: wildlife.id, steps, finished: ['BURR_STAMP']});
}

const world = 'Village and dungeons';
add(world, 'clubhouse-pie', 'The Long Table · A Fair Slice', 36, 761, 'Click the lattice pie at the west end of the table or press E. Cut and serve a pie.', {time: '12:00'});
add(world, 'bakery-quest', 'Room for One More', 134, 441, 'Serve a pie at each table size. Return to Rye for two tarts.', {quest: 'BURR_SLICES'});
add(world, 'bakery', 'Rye Bakery · A Fair Slice', 134, 441, 'Tap the pie below you or press E. Make three pieces with two full cuts and check the wish bonus.');
add(world, 'tickets', 'Two blue tickets', 107, 121, 'Watch the lunch crowd and meet Purl and Tansy. Ask for a local story, then follow a lead.', {time: '11:20'});
add(world, 'crossings', 'West market gossip', 75, 120, 'Listen by the parcel cart as the orchard and east post rounds cross.', {time: '15:15'});
add(world, 'timetable', 'The missing minute', 36, 121, 'Ask Purl about his ticket. Find Vellum and compare their accounts with Fenn’s.', {time: '07:00'});
add(world, 'petal', 'Wildlife patrol', 103, 109, 'Watch Petal hop north of the balloon. Block the trail and step aside.');
add(world, 'supper', 'The Long Table', 46, 762, 'Wait for Tansy to reach the table. Watch the pie arrive and the lamp light.', {time: '19:31'});
add(world, 'books', 'Clubhouse bookshelf', 19, 746, 'Inspect the books, explore beyond the shelf and check Mysteries in the Field Guide.', {time: '21:00'});
add(world, 'coats', 'Dry Sock Inn', 151, 474, 'Check the pegs, explore the nook and return to the inn.');
add(world, 'postmark', 'Stump Square post', 88, 121, 'Read the post twice. Check your Field Guide before and after the second visit.');
add(world, 'copper', 'Copperroot', 10, 650, 'Explore the public cavern route and check the return lift.');
for (const [id, label, x, y] of [
    ['moth', 'Under the Table', 100, 770], ['post', 'Lost Post', 12, 833], ['mill', 'Dewmill', 153, 806],
    ['choir', 'Amethyst Choir', 12, 878], ['letters', 'The Letterwood', 97, 895]
]) add(world, id, label, x, y, 'Check the floor entrance, encounter, chest and exit.');

add(couriers.name, 'couriers-start', 'Mallow · After the river mystery', 83, 120,
    'Talk to Mallow by the teal doors and accept the missing mail route.', {finished: [couriers.requiredQuest]});
// Stand clear of the bag. Avoid the tower wall at Crown Post and the Emberbloom prompt at Copperroot.
const bagApproaches = {crown: [-1, 1], copper: [-1, 0]};
for (const [index, bag] of bags.entries()) {
    const [dx, dy] = bagApproaches[bag.id] || [1, 1];
    add(couriers.name, 'couriers-bag-' + bag.id, 'Mailbag ' + (index + 1) + ' · ' + bag.place, bag.x + dx, bag.y + dy,
        'Press E to recover the letter. Open the Journal with X and read the clue to its recipient.',
        {quest: couriers.id, steps: index * 2});
    if (index === 0) add(couriers.name, 'couriers-letter-dam', 'First delivery · Rye Bakery', 142, 441,
        'Talk to Rye. Check for the first stamp and the next mailbag clue. Talk again to check that the stamp counts once.',
        {quest: couriers.id, steps: 1});
}
const delivered = bags.length * 2;
add(couriers.name, 'couriers-letter-kiln', 'Last delivery · Crown Post', 144, 188,
    'Talk to Cob and open the Journal. The twelfth stamp should reveal the way to the old post office.',
    {quest: couriers.id, steps: delivered - 1});
add(couriers.name, 'couriers-stamps', 'All twelve stamps', tree.x, tree.y + 1,
    'Check the stamped letters in the Journal. Follow the first repair clue and bring the part back to the hollow tree.',
    {quest: couriers.id, steps: delivered});
const repairs = couriers.objectives.filter(step => step.id.startsWith('fit-'));
for (const [index, repair] of repairs.entries()) {
    add(couriers.name, 'couriers-repair-' + (index + 1), 'Repair ' + (index + 1) + ' · ' + repair.label, tree.x, tree.y + 1,
        'Press E at the tree to fit the part. Check the repair and the next prompt.',
        {quest: couriers.id, steps: couriers.objectives.indexOf(repair)});
}
add(couriers.name, 'couriers-chest', 'Open the chest', tree.x, tree.y + 1,
    'Press E to claim the Courier’s Boots. Walk away and check the trail of letters.',
    {quest: couriers.id, steps: couriers.objectives.length - 1});
add(couriers.name, 'couriers-boots', 'Courier’s Boots · Completed route', 86, 121,
    'Walk across Stump Square. Stop, then walk under a tree to check the letter trail.', {finished: [couriers.id]});

function progressFor(stage) {
    const rows = [], choices = new Set(), items = {...stage.items};
    function prepare(id, complete) {
        const q = byId[id];
        if (!q || rows.some(row => row.questKey === id)) return;
        prepare(q.requiredQuest, true);
        rows.push({questKey: id, status: complete ? 'COMPLETED' : 'IN_PROGRESS'});
        const oneLeft = id === stage.quest ? stage.oneLeft : undefined;
        const count = complete || stage.report || oneLeft ? q.objectives.length : stage.steps || 0;
        for (const step of q.objectives.slice(0, count)) {
            const amount = (step.amount || 1) - (oneLeft && step.id === oneLeft ? 1 : 0);
            if (amount > 0) choices.add(flag(q, step, amount));
            for (const key of step.requiredChoices || []) choices.add(key);
        }
        if (q.startTool) items[q.startTool] = 1;
        if (complete && q.reward) items[q.reward.item] = (items[q.reward.item] || 0) + q.reward.amount;
        if (!complete) {
            const delivery = q.objectives.find(step => step.eventType === 'DELIVER_ITEM');
            const hunt = q.objectives.findIndex(step => step.eventType === 'KILL_MOB');
            if (delivery && hunt >= 0 && count > hunt) items[delivery.target] = delivery.amount || 1;
        }
    }
    for (const id of stage.finished || []) prepare(id, true);
    prepare(stage.quest, false);
    prepare(stage.second, false);
    if (stage.boat) choices.add('burr:boat');
    if (stage.id === 'lava-fishing') choices.add('burr:willow:knot');
    if (stage.id === 'brewing') {
        for (const food of require('../world-definitions/burrwood-ingredients').values()) {
            if (food.kind && (food.group !== 'Oddities' || food.kind === food.id)) items[food.kind] = 4;
        }
    }
    if (stage.id === 'kitchen-stock' || stage.id === 'kitchen-forage') {
        const {orders} = require('../world-definitions/burrwood-kitchen');
        const {dayOf} = require('./dailyplay');
        for (const food of orders(dayOf(Date.now()))[0].foods) {
            items[food.kind] = food.required - (stage.id === 'kitchen-forage' && food.item === 'briarberry' ? 2 : 0);
        }
    }
    return {quests: rows, choices: [...choices], items};
}

// A separate local wallet keeps the player's ordinary session and inventory intact.
function settingsFor(stage, catalog, platform) {
    const avatar = platform.unusedAsset(catalog.avatars);
    const weapon = platform.unusedAsset(catalog.weapons.filter(row => !row.fishingRod));
    if (!avatar || !weapon) throw new Error('No unused local test characters or weapons are available.');
    return {...catalog.defaults, walletId: '0x' + 'b'.repeat(40), nftId: avatar.nftId, weaponId: weapon.id,
        mapId: 'burrwood', checkpointId: 1, level: 45, weaponLevel: 40, title: 'Burrwood tester',
        x: stage.x, y: stage.y, timeOfDay: stage.time || '11:00',
        localDoorAccess: stage.y >= 732 ? 'allow-all' : 'local'};
}

module.exports = {stages, progressFor, settingsFor};
