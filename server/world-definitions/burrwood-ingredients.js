const entities = require('../../shared/js/mapmakerentities.json');
const names = require('../../shared/js/altnames');
const lakes = require('../js/lakes');
const map = require('../maps/world_server_burrwood.json');

// A stack has no record of where a fish was caught. Use the easiest source
// in Burrwood, including the individual piers and Pike's millpool.
const fishPotency = new Map();
function recordCatch(id, rarity) {
    const potency = rarity === 'legendary' ? 2 : ['rare', 'epic'].includes(rarity) ? 1 : 0;
    fishPotency.set(id, Math.min(fishPotency.get(id) ?? potency, potency));
}
for (const lake of new Set(Object.values(map.baseFishingTiles))) {
    for (const [id, rarity] of Object.entries(lakes[lake].fish)) recordCatch(id, rarity);
}
for (const area of map.fishingAreas) {
    if (area.scope !== 'closed') for (const {item, rarity} of area.fish) recordCatch(item, rarity);
}
const prizedLoot = new Map([['resin', 1], ['prism', 1], ['gin', 1], ['crown', 1], ['kilntea', 2]]);

// Only these local supplies may be spent. Oddities are reusable labels.
const ingredients = new Map();
function add(group, rows) {
    for (const [id, property, finish] of rows) {
        const entity = entities.find(entry => entry.id === 'burrwood_' + id);
        const item = {id, group, property, finish, name: entity?.name || names[id],
            kind: String(entity?.kind ?? id), sprite: entity?.sprite.id || id};
        if (group === 'Fish') item.potency = fishPotency.get(id);
        if (group === 'Loot') item.potency = prizedLoot.get(id);
        ingredients.set(id, item);
    }
}

add('Plants', [
    ['briarberry', 'Mending', 'Long'],
    ['honeycap', 'Mending', 'Bind'],
    ['glowmorel', 'Insight', 'Long'],
    ['mistbell', 'Veil', 'Bind'],
    ['emberbloom', 'Might', 'Strong'],
    ['sunplum', 'Fortune', 'Strong'],
    ['woodmint', 'Haste', 'Long'],
    ['reedheart', 'Angling', 'Long'],
    ['dewmelon', 'Angling', 'Bind'],
    ['velvetcap', 'Guard', 'Bind'],
    ['moonlace', 'Aim', 'Long'],
    ['copperbulb', 'Guard', 'Strong'],
    ['cinderfig', 'Insight', 'Strong']
]);

add('Fish', [
    ['coalfin', 'Guard', 'Long'],
    ['glassjaw', 'Angling', 'Bind'],
    ['sunforge', 'Might', 'Strong'],
    ['alderdace', 'Angling', 'Bind'],
    ['foxfin', 'Haste', 'Strong'],
    ['acornchub', 'Guard', 'Long'],
    ['quillfin', 'Aim', 'Strong'],
    ['waxseal', 'Fortune', 'Bind'],
    ['sunletter', 'Insight', 'Long'],
    ['briarbarb', 'Might', 'Strong'],
    ['kingfisherdart', 'Aim', 'Long'],
    ['willowveil', 'Veil', 'Bind'],
    ['reedloach', 'Angling', 'Long'],
    ['petalfin', 'Angling', 'Long'],
    ['plumgill', 'Mending', 'Long'],
    ['mudbutton', 'Guard', 'Bind'],
    ['catkinperch', 'Haste', 'Long'],
    ['sundewgoby', 'Mending', 'Bind'],
    ['ribbonroach', 'Veil', 'Long'],
    ['lanternbelly', 'Insight', 'Strong'],
    ['damrunner', 'Haste', 'Strong'],
    ['lotuscrown', 'Mending', 'Bind'],
    ['rootskulker', 'Veil', 'Long'],
    ['rainbowchar', 'Might', 'Strong'],
    ['pebblebull', 'Guard', 'Strong'],
    ['mistfin', 'Veil', 'Bind'],
    ['copperwhisker', 'Might', 'Long'],
    ['echoeel', 'Insight', 'Bind'],
    ['spraywing', 'Aim', 'Strong'],
    ['fallwarden', 'Guard', 'Long'],
    ['flourfin', 'Mending', 'Long'],
    ['splinterbarb', 'Might', 'Strong'],
    ['stonesucker', 'Guard', 'Long'],
    ['spindleloach', 'Haste', 'Long'],
    ['paddleperch', 'Angling', 'Long'],
    ['rivetscale', 'Guard', 'Strong'],
    ['glasswingkoi', 'Aim', 'Bind'],
    ['bellringer', 'Insight', 'Strong']
]);

add('Loot', [
    ['tart', 'Mending', 'Long'],
    ['cordial', 'Haste', 'Strong'],
    ['honey', 'Insight', 'Bind'],
    ['resin', 'Guard', 'Long'],
    ['pepper', 'Might', 'Strong'],
    ['kilntea', 'Insight', 'Long'],
    ['swirl', 'Mending', 'Bind'],
    ['skewer', 'Mending', 'Long'],
    ['shell', 'Guard', 'Strong'],
    ['fizz', 'Haste', 'Strong'],
    ['cog', 'Insight', 'Strong'],
    ['lily', 'Veil', 'Bind'],
    ['gills', 'Angling', 'Long'],
    ['acorn', 'Fortune', 'Bind'],
    ['letter', 'Mending', 'Bind'],
    ['wing', 'Veil', 'Long'],
    ['knot', 'Aim', 'Strong'],
    ['pickle', 'Mending', 'Strong'],
    ['curl', 'Mending', 'Long'],
    ['pear', 'Might', 'Strong'],
    ['bark', 'Guard', 'Long'],
    ['lamp', 'Insight', 'Long'],
    ['quartz', 'Aim', 'Strong'],
    ['gin', 'Might', 'Overboil'],
    ['crown', 'Insight', 'Strong'],
    ['cap', 'Mending', 'Strong'],
    ['prism', 'Aim', 'Bind'],
    ['chili', 'Haste', 'Overboil'],
    ['dumpling', 'Mending', 'Strong'],
    ['dust', 'Veil', 'Moonlit'],
    ['whistle', 'Guard', 'Bind']
]);

add('Oddities', [
    ['kilnkey'],
    ['fishpetition'],
    ['ponddecoy'],
    ['tinyfiddle'],
    ['oddsock'],
    ['riverwater'],
    ['snapdentures'],
    ['royalplunger'],
    ['risingsack'],
    ['pikelunch'],
    ['pikepencil'],
    ['clockduck'],
    ['pocketmill'],
    // Stamp the silhouette on the label without spending quest items or gear.
    ['pin'], ['writ'], ['washer'], ['ratchet'], ['willowrod'],
    ['iris_frame_wildlife'], ['iris_frame_travellers'], ['iris_frame_village'],
    ['starletter'], ['sockpin']
]);

for (const {item} of require('./burrwood-botanicals').plants) {
    ingredients.set(item.id, {...item, potency: item.minutes >= 360 ? 2 : 1});
}

module.exports = ingredients;
