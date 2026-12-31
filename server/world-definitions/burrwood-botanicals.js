const {randomInt} = require('node:crypto');
const {millArea} = require('./burrwood-mill');

// A row on the animated botanical sheet. Sites stay server-side. The first
// growth varies by avatar and each harvest reserves a different next site.
const plants = [];
function plant(id, name, property, finish, source, minutes, room, sites, water = false) {
    const item = {id, name, property, finish, source, minutes, water, row: plants.length, group: 'Rare'};
    plants.push({item, room, sites});
}

plant('goldthistle', 'Goldthistle', 'Fortune', 'Wisp', 'Stump Square', 20, 4,
    [[91, 100], [114, 147], [100, 156], [106, 152]]);
plant('prismcap', 'Prismcap', 'Insight', 'Dew', 'Glowcap Basin', 360, 405,
    [[154, 627], [111, 627], [122, 639], [101, 639], [120, 653], [142, 666]]);
plant('toastroot', 'Toastroot', 'Guard', 'Overboil', 'Long Table clubhouse', 30, 599,
    [[64, 758], [70, 760], [62, 763], [70, 765]]);
plant('hearthrose', 'Hearth Rose', 'Mending', 'Wisp', 'Long Table clubhouse', 90, 599,
    [[32, 755], [38, 754], [52, 760], [39, 768]]);
const dock = 'Pike’s dock after Two Tugs for Up';
plant('tidecurl', 'Tidecurl', 'Angling', 'Wisp', dock, 30, 3,
    [[11, 114], [13, 114], [15, 114]], true);
plant('glasslotus', 'Glass Lotus', 'Fortune', 'Dew', dock, 360, 3,
    [[11, 120], [14, 120], [16, 120], [18, 120]], true);
plant('quillstar', 'Quillstar', 'Aim', 'Moonlit', 'A hidden study', 360, 959,
    [[117, 488], [125, 488], [115, 490], [123, 490]]);
plant('sudsbell', 'Suds Bell', 'Veil', 'Dew', 'A secret room at the inn', 90, 960,
    [[158, 489], [167, 487], [167, 492], [161, 492]]);

// Each floating plant has a clear bank one tile north. Leave authored
// fishing piers and their approach tiles free for the fishing prompt.
plant('foamflower', 'Foamflower', 'Angling', 'Buoyant', 'Stump Square riverbank', 10, 4,
    [[72, 122], [74, 122], [90, 126], [95, 126], [97, 126]], true);
plant('whorlweed', 'Whorlweed', 'Haste', 'Buoyant', 'Kingfisher Reach water', 20, 5,
    [[123, 123], [142, 124], [160, 125], [161, 125]], true);
plant('lotusberry', 'Lotus Berry', 'Mending', 'Dew', 'Sundew Mere shallows', 60, 205,
    [[66, 547], [71, 547], [95, 547], [100, 547], [105, 547], [83, 561], [88, 562]], true);
plant('fallstar', 'Fallstar', 'Fortune', 'Buoyant', 'Seven Falls shallows', 360, 206,
    [[141, 505], [149, 546], [124, 547], [160, 557], [148, 563], [134, 564]], true);

plant('rudderleaf', 'Rudderleaf', 'Angling', 'Buoyant', 'Trout Run near the pier', 25, 12,
    [[130, 393], [133, 393], [139, 392]], true);
plant('minnowpea', 'Minnow Pea', 'Fortune', 'Dew', 'Trout Run southern banks', 360, 12,
    [[120, 415], [133, 411], [150, 412], [168, 405]], true);
plant('rainbell', 'Rainbell', 'Insight', 'Wisp', 'The Upside Down near the glider', 45, 207,
    [[80, 598], [92, 598], [91, 609]]);
plant('batberry', 'Batberry', 'Veil', 'Moonlit', 'The Upside Down outer paths', 120, 207,
    [[56, 602], [76, 592], [109, 599], [110, 604]]);
plant('plumheart', 'Plumheart', 'Mending', 'Wisp', 'Plum Forest pond paths', 15, 991,
    [[121, 925], [132, 926], [142, 930], [115, 938], [136, 949]]);

function growing(world, player, herbs, now) {
    const room = world.map?.getSceneAt?.(player.x, player.y)?.id;
    if (room === 3 && (millArea(player.x, player.y) !== 'dock' ||
        !world.scenes.get('burrwood-mill').canUseDock(player))) return [];
    const sites = [];
    for (const plant of plants) {
        if (plant.room !== room) continue;
        const {id, name, row, water} = plant.item;
        const saved = herbs?.[id];
        if (saved?.readyAt > now) continue;
        const index = saved?.next < plant.sites.length ? saved.next : firstSite(player.nftId, plant);
        const [x, y] = plant.sites[index];
        sites.push({id, x, y, row, water, label: (water ? 'Skim ' : room === 207 ? 'Pluck ' : 'Pick ') + name});
    }
    return sites;
}

function firstSite(avatar, plant) {
    let seed = plant.item.row;
    for (const char of String(avatar).toLowerCase()) seed = (seed * 31 + char.charCodeAt(0)) >>> 0;
    return seed % plant.sites.length;
}

function harvest(world, player, herbs, request, now) {
    const site = growing(world, player, herbs, now).find(row => row.id === request.id &&
        row.x === request.x && row.y === request.y);
    if (!site || player.fishingRequest || player.pendingFish?.expiresAt > now) return;
    const dx = Math.abs(site.x - player.x), dy = Math.abs(site.y - player.y);
    if (site.water ? dx + dy !== 1 : Math.max(dx, dy) > 1) return;
    const {item, sites} = plants[site.row];
    const current = sites.findIndex(([x, y]) => site.x === x && site.y === y);
    const next = (current + randomInt(1, sites.length)) % sites.length;
    const qty = (herbs?.[site.id]?.qty || 0) + 1;
    return {...herbs, [site.id]: {qty, next, readyAt: now + item.minutes * 60000}};
}

module.exports = {plants, growing, harvest};
