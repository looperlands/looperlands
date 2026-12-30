const Types = require('../../../shared/js/gametypes');
const names = require('../../../shared/js/altnames');

const id = 'BURR_FIELD_GUIDE';
const portraitId = 'BURR_PORTRAITS';
const iris = 1800000081;
const books = new Set(['BURR_PHOTOS', id, portraitId,
    require('../../../client/js/burrwoodsky-worker').id, require('../../../client/js/burrwood-moments-worker').id]);
const frames = new Map([
    ['BURR_PHOTOS', 1800000100], [id, 1800000101], [portraitId, 1800000102]
]);
function activeBook(data) {
    return (data?.quests?.IN_PROGRESS || []).some(quest => books.has(quest.questKey || quest.id));
}
const pausePrefix = 'iris-book:';
const status = (row) => row.questKey || row.id;
function applyBookChoices(data) {
    for (const id of books) {
        const markers = (data.choices || []).filter(choice => choice.startsWith(pausePrefix + id + ':'));
        const latest = markers.reduce((last, marker) => {
            const [, , number, state] = marker.split(':');
            return Number(number) > last.number ? {number:Number(number), state} : last;
        }, {number:0, state:'active'});
        const from = latest.state === 'paused' ? 'IN_PROGRESS' : 'IRIS_PAUSED';
        const to = latest.state === 'paused' ? 'IRIS_PAUSED' : 'IN_PROGRESS';
        const rows = data.quests[from] || [], row = rows.find(q => status(q) === id);
        if (!row) continue;
        data.quests[from] = rows.filter(q => status(q) !== id);
        const destination = data.quests[to] || [];
        if (!destination.some(q => status(q) === id)) data.quests[to] = [...destination, {...row, status:to}];
    }
}
const paused = (data, id) => (data?.quests?.IRIS_PAUSED || []).some(row => status(row) === id);
const isActive = (data, id) => (data?.quests?.IN_PROGRESS || []).some(row => status(row) === id);
const pending = new Set();
async function setBookPaused(cache, sessionId, id, pause, persist) {
    const session = cache.get(sessionId), data = session?.gameData;
    if (session?.mapId !== 'burrwood' || !books.has(id) || pending.has(session.nftId) ||
        (pause ? !isActive(data, id) : !paused(data, id) || activeBook(data))) return false;
    pending.add(session.nftId);
    try {
        const prefix = pausePrefix + id + ':';
        const next = 1 + Math.max(0, ...(data.choices || []).filter(key => key.startsWith(prefix))
            .map(key => Number(key.split(':')[2])).filter(Number.isSafeInteger));
        const flag = prefix + next + ':' + (pause ? 'paused' : 'active');
        const result = await persist(session.nftId, flag);
        if (!result || result.success === false || result.status === false) return false;
        const latest = cache.get(sessionId);
        if (latest?.nftId !== session.nftId) return false;
        latest.gameData.choices = [...new Set([...(latest.gameData.choices || []), flag])];
        applyBookChoices(latest.gameData);
        cache.set(sessionId, latest);
        return true;
    } catch {
        return false;
    } finally {
        pending.delete(session.nftId);
    }
}
const targetForMob = kind => 'mob:' + Types.getKindAsString(kind);
const contains = (area, x, y) => x >= area.x && x < area.x + area.w && y >= area.y && y < area.y + area.h;

function publicFloor(map, entrance) {
    const {width, height} = map;
    const valid = (x, y) => Number.isInteger(x) && Number.isInteger(y) && x >= 0 && x < width && y >= 0 && y < height;
    const blocked = new Set(map.collisions);
    const publicLinks = new Map();
    for (const door of map.doors || []) {
        // Ordinary quest, level and time gates can be completed without a collectible.
        if ((door.tmap && door.tmap !== 'burrwood') ||
            ['tnft', 'ttid', 'tcollection', 'tevent', 'thttp_redirect'].some(key => door[key] !== undefined) ||
            !valid(door.x, door.y) || !valid(door.tx, door.ty)) continue;
        publicLinks.set(door.y * width + door.x, [door.tx, door.ty]);
    }
    const seen = new Set(), pending = [];
    function add(x, y) {
        if (!valid(x, y)) return;
        const tile = y * width + x;
        if (blocked.has(tile) || seen.has(tile)) return;
        seen.add(tile); pending.push(tile);
    }
    add(...entrance);
    for (const tile of pending) {
        const x = tile % width, y = Math.floor(tile / width);
        const link = publicLinks.get(tile);
        if (link) {
            add(...link);
            continue;
        }
        add(x + 1, y); add(x - 1, y); add(x, y + 1); add(x, y - 1);
    }
    return seen;
}

function publicSubjects(map, entrance = [86, 121]) {
    const reachable = publicFloor(map, entrance), habitats = new Map();
    function add(type, x, y) {
        const kind = Types.getKindFromString(type);
        if (kind === undefined || !Types.isMob(kind)) return;
        const scene = (map.scenes || []).find(area => contains(area, x, y));
        if (!scene?.name) return;
        if (!habitats.has(type)) habitats.set(type, new Set());
        habitats.get(type).add(scene.name.replace(/ · Lv.*$/, ''));
    }
    for (const area of map.roamingAreas || []) {
        if (!(area.nb > 0)) continue;
        for (let y = area.y; y < area.y + area.height; y++) {
            for (let x = area.x; x < area.x + area.width; x++) {
                if (reachable.has(y * map.width + x)) add(area.type, x, y);
            }
        }
    }
    for (const [tile, type] of Object.entries(map.staticEntities || {})) {
        const x = Number(tile) % map.width, y = Math.floor(Number(tile) / map.width);
        if (reachable.has(Number(tile))) add(type, x, y);
    }
    return [...habitats].map(([type, regions]) => {
        const photoName = names.getName(type);
        return {id: type, eventType: 'PHOTO_TAKEN', target: 'mob:' + type, amount: 1, photoName,
            label: photoName + ': look around ' + [...regions].slice(0, 3).join(', ') + '.'};
    }).sort((a, b) => a.photoName.localeCompare(b.photoName));
}

function questFor(map) {
    const objectives = publicSubjects(map);
    if (!objectives.length) throw new Error('Burrwood field guide has no public subjects');
    return {id, mapId: 'burrwood', name: 'A Traveller’s Guide to Burrwood',
        npc: iris, returnToNpc: iris, requiredLevel: 1, level: 1,
        localBuilder: true, dialogueOnly: true, ordered: false, objectives,
        startText: '“The little ones have their picture book. This one’s for travellers. A drawing can get the teeth wrong.”\n\n“Bring me a photograph of each dangerous creature you meet on Burrwood’s public paths. No need to fight them. Just come back with the camera. The Journal has a few hints.”',
        inProgressText: '“We have {{done}} of {{amount}} entries for the handbook. Open the Journal for the places to look. Some paths only open after you’ve helped the locals.”',
        endText: '“That’ll do it. Now when someone writes ‘harmless little thing’ in the margins, we can point to the teeth.”\n\n“Take these three jars of Lantern Honey. The first copies go by the post road.”',
        returnHint: 'Take the finished field guide back to Iris on the north bank of the pond behind Oak Hall.',
        reward: {item: 1800000068, amount: 3}};
}

function villagePortraits(map, wildlife) {
    const reachable = publicFloor(map, [86, 121]);
    const animals = new Set(wildlife.objectives.map(o => o.target));
    const residents = new Map();
    for (const [tile, type] of Object.entries(map.staticEntities || {})) {
        const kind = Types.getKindFromString(type), target = 'npc:' + kind;
        if (kind === undefined || !Types.isNpc(kind) || animals.has(target) || !reachable.has(Number(tile)) || residents.has(kind)) continue;
        const x = Number(tile) % map.width, y = Math.floor(Number(tile) / map.width);
        const area = (map.scenes || []).find(scene => contains(scene, x, y));
        if (!area?.name) continue;
        const photoName = names.getName(type);
        residents.set(kind, {id: String(kind), eventType: 'PHOTO_TAKEN', target: 'portrait:' + kind,
            amount: 1, photoName, label: photoName + ': look around ' + area.name + '. Some neighbours move with the time of day.'});
    }
    const objectives = [...residents.values()].sort((a, b) => a.photoName.localeCompare(b.photoName));
    if (!objectives.length) throw new Error('Burrwood portrait book has no public residents');
    return {id: portraitId, mapId: 'burrwood', name: 'Faces of Burrwood', npc: iris, returnToNpc: iris,
        requiredLevel: 1, level: 1, localBuilder: true, dialogueOnly: true, ordered: false, objectives,
        startText: '“I want a village book with room for visitors, too. Stand beside each neighbour and take a picture with both of you in the frame. Start here with me if you like. I promise not to blink more than twice.”',
        inProgressText: '“We have {{done}} of {{amount}} neighbours. Step into the picture yourself and check the Journal for anyone still missing.”',
        endText: '“There we all are. I’ll leave a few pages at the back. We don’t know who’ll turn up next.”',
        returnHint: 'Bring the portrait book back to Iris by the pond behind Oak Hall.',
        reward: {item: 1800000068, amount: 3}};
}

function irisDialogue(books) {
    const nodes = {hello: {text: '“Come and look through my books. What would you like to photograph?”', options: []}};
    for (const book of books) {
        const key = book.id;
        nodes.hello.options.push({text: book.name, goto: key});
        nodes[key] = {text: book.startText, options: [
            {text: 'I’ll take this book.', goto: key + '_accept', conditions: [
                {if_not: 'iris_book_active'}, {if_not: 'quest_open', quest: key}, {if_not: 'quest_completed', quest: key}]},
            {text: 'Resume this book.', goto: key + '_resume', conditions: [{if: 'iris_book_paused', quest:key}, {if_not:'iris_book_active'}]},
            {text: 'Set this book aside for now.', goto: key + '_pause', conditions: [{if: 'iris_this_book_active', quest:key}]},
            {text: 'Can I carry a second book?', goto: 'one_book', conditions: [{if: 'iris_book_active'}, {if_not: 'quest_open', quest: key}]},
            {text: 'Here’s the finished book.', goto: key + '_return', conditions: [
                {if: 'quest_ready', quest: key}]},
            {text: 'What’s still missing?', goto: key + '_hint', conditions: [
                {if: 'quest_open', quest: key}, {if_not: 'quest_completed', quest: key}]},
            {text: 'Show me the books again.', goto: 'hello'}
        ]};
        nodes[key + '_pause'] = {text: '“Set this book aside? I’ll keep its place. Your photos and the entries already credited will be there when you resume.”', options:[
            {text: 'Yes, pause this book.', goto: key + '_pause_confirm', conditions: [{if:'iris_this_book_active',quest:key}]},
            {text: 'No, keep it active.', goto:key}
        ]};
        nodes[key + '_pause_confirm'] = {text: '“I’ve saved your place. You can pick up another book now.”',
            bookTransition:{id:key, pause:true}, options:[{text:'Show me the books.',goto:'hello'}]};
        nodes[key + '_resume'] = {text: '“Here you are. Pick up where you left off.”',
            bookTransition:{id:key, pause:false}, options:[{text:'Back to the books.',goto:'hello'}]};
        nodes[key + '_accept'] = {text: '“It’s yours. The Journal knows what to look for.”',
            actions: [{type: 'handout_quest', quest: key}], options: [{text: 'Show me the other books.', goto: 'hello'}]};
        const frame = frames.has(key) ? '\n\n“Here’s an empty frame, too. Pick a photograph worthy of it someday.”' : '';
        nodes[key + '_return'] = {text: book.endText + frame, actions: [{type: 'complete_quest', quest: key}],
            options: [{text: 'Show me the other books.', goto: 'hello'}]};
        nodes[key + '_hint'] = {text: '“Open your Journal and pick an empty entry. I’ve written where I’d start looking.”',
            options: [{text: 'Back to the books.', goto: 'hello'}]};
    }
    nodes.one_book = {text: '“One book at a time, please. Bring back the one you have and the others will still be here.”', options: [{text: 'Back to the books.', goto: 'hello'}]};
    return {id: 'burrwood_iris_books', name: 'Iris’s photo books', npc: iris, start: 'hello', localBuilder: true, nodes};
}

module.exports = {id, portraitId, books, frames, activeBook, paused, isActive, applyBookChoices, setBookPaused, publicSubjects, questFor, villagePortraits, irisDialogue, targetForMob};
