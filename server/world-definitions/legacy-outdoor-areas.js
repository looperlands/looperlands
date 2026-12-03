// Exposed tile bounds for older layouts without authored weather exposure.
// Explicit indoor scenes remain sheltered. Sheltered locations on mixed sheets
// are outside the listed regions. Maps with authored exposure need no entries.
const areas = (...rectangles) => rectangles.map(([x, y, width, height]) => ({x, y, width, height}));
const browserQuest = areas([0, 0, 114, 61], [0, 61, 93, 251]);

module.exports = {
    fhf: {areas: browserQuest},
    wk: {areas: browserQuest},
    crimsonspace: {areas: browserQuest},
    kbb: {areas: [...browserQuest, ...areas([5, 429, 94, 49])]},
    oa: {areas: areas([0, 69, 118, 65], [10, 134, 102, 72], [0, 209, 172, 81], [0, 300, 172, 115])},
    oadungeon: {areas: areas([8, 41, 83, 30], [92, 52, 80, 38], [0, 246, 172, 114])},
    oaoverworld: {areas: areas([0, 64, 86, 124], [0, 188, 172, 165], [0, 384, 172, 116])},
    oacity: {areas: areas([0, 0, 172, 288])},
    cobsfarm: {areas: areas([0, 440, 52, 54])},
    cobsfarmcity: {areas: areas([0, 100, 172, 394])},
    taikotown: {areas: areas([0, 125, 172, 212])},
    bitcorn: {areas: areas([64, 222, 51, 34])},
    shortdestroyers: {areas: areas([0, 0, 106, 142])},
    robits: {areas: areas([0, 230, 139, 161])},
    rl: {areas: areas([66, 402, 44, 49], [68, 452, 49, 35])},
    duckville: {outdoorSceneIds: ['740', '742', '743', '876', '970', '1246', '1247', '1248', '1249']},
    m88n2: {
        outdoorSceneIds: ['1971', '1983', '2031', '2066'],
        areas: areas([0, 237, 172, 263])
    }
};
