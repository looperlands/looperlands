global.Types = {};
global.quests = [];
jest.mock('./dao', () => ({}));
jest.mock('./formulas', () => ({level: () => 1}));
jest.mock('./discord', () => ({}));
jest.mock('./message', () => ({}));
jest.mock('./looperlandsplatformclient', () => ({LooperLandsPlatformClient: class {}}));

const Types = require('../../shared/js/gametypes');
const NpcTalk = require('../../shared/js/npctalk');
const DialogueController = require('./dialoguecontroller');
const {definitions} = require('./worlddefinitions');
const {loadCatalog} = require('./fieldguidecatalog');
const Lakes = require('./lakes');
let maps;

beforeAll(() => {
    require('../world-definitions/main').register(definitions);
    require('./localworldauthoring').registerDialogues(process.cwd(), definitions);
    maps = loadCatalog(Types, Lakes).maps;
});

function visit(map, kind, ...replies) {
    const npc = Types.getKindFromString(kind);
    const gameData = {quests: {}, choices: [], items: {}};
    const cache = new Map([['player', {mapId: map, gameData}]]);
    const dialogue = new DialogueController(cache);
    const key = map === 'main' ? 'placed:1' : kind.replace('_', '-');
    const talk = () => dialogue.processDialogueTree(map, npc, cache, 'player', key);
    let node = talk();
    for (const reply of replies) {
        expect(node.options.map(option => option.goto)).toContain(reply);
        expect(dialogue.goto(map, npc, reply, cache, 'player', key)).toBe(true);
        node = talk();
    }
    expect(gameData).toEqual({quests: {}, choices: [], items: {}});
    return node;
}

test.each(['agent', 'wildwill', 'nyan', 'miner'])('%s keeps the original lines and links on Main', kind => {
    const greeting = visit('main', kind);
    expect([greeting.text, ...visit('main', kind, 'usual').text]).toEqual(NpcTalk[kind]);
    expect(visit('wk', kind)).toBeNull();
});

test.each([
    ['main', 'mainCoast', 'agent', 'wildwill', /dock/i],
    ['main', 'mainLava', 'nyan', 'miner', /lava/i],
    ['burrwood', 'burrwoodBrook', 'burrwood_rill', 'burrwood_mothkin', /Kingfisher/i],
    ['burrwood', 'burrwoodReeds', 'burrwood_moss', 'burrwood_purl', /reeds/i],
    ['burrwood', 'burrwoodMillpool', 'burrwood_fernwick', 'burrwood_sloe', /dock/i],
    ['burrwood', 'burrwoodSpring', 'burrwood_kip', 'burrwood_oona', /spray/i]
])('%s splits the %s legendary between two locals and keeps the spot out of the guide', (map, lake, first, second, spot) => {
    const {staticEntities, fishingTiles} = require('../maps/world_server_' + map + '.json');
    expect(Object.values(staticEntities)).toEqual(expect.arrayContaining([first, second]));
    expect(Object.values(fishingTiles)).toContain(lake);
    const {fish, level} = Lakes[lake];
    const entry = maps[map].entries.find(row => fish[row.target] === 'legendary');
    expect(entry.hint).not.toMatch(spot);

    const path = map === 'main' ? ['fishing'] : ['story', 'fishing'];
    const lead = visit(map, first, ...path).text;
    const location = visit(map, second, ...path).text;
    expect(lead).toContain(level === 1 ? 'Willow Rod' : 'level ' + level);
    expect(location).toMatch(spot);
    expect((lead + ' ' + location).toLowerCase()).toContain(entry.name.toLowerCase());
});
