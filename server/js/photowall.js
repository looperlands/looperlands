const {isLocalPlaytest} = require('./localplaytest');
const {tile, enabled, inRoom} = require('./photowallroom');
const {frames} = require('./quests/burrwood-bestiary');

function canVisit(player, session, house, display) {
    return session?.mapId === 'burrwood' && session.gameData && player.hasEnteredGame && !player.isDead &&
        !player.disconnected && !player.isBot() && player.nftId === session.nftId && player.walletId === session.walletId &&
        inRoom(player, house) &&
        (display || Math.abs(player.x - tile.x) + Math.abs(player.y - tile.y) <= 1);
}

const wallErrors = {
    invalid: 'invalid', active: 'active', full: 'full', missing: 'missing', access: 'access',
    wall_queue_full: 'full', already_submitted: 'active', entry_not_found: 'refresh',
    invalid_submission: 'invalid', missing_frame: 'missing',
    woodland_folk_required: 'access', invalid_session: 'reconnect'
};
const isPrint = pixels => typeof pixels === 'string' && pixels.length === 73600 && /^[A-Za-z0-9+/]+$/.test(pixels);

function wallRequest(action, data) {
    const payload = {action};
    if (action === 'hang') {
        const [book, requestId, pixels, consent] = data;
        if (data.length !== 4 || !frames.has(book) || consent !== true || !isPrint(pixels) ||
            typeof requestId !== 'string' || !/^[a-f0-9]{32}$/.test(requestId)) return null;
        Object.assign(payload, {book, requestId, pixels, consentToDisplay: true});
    } else if (action === 'replace') {
        const [entryId, pixels, consent] = data;
        if (data.length !== 3 || !Number.isSafeInteger(entryId) || entryId < 1 || !isPrint(pixels) || consent !== true) return null;
        Object.assign(payload, {entryId, pixels, consentToDisplay: true});
    } else if (action === 'withdraw') {
        if (data.length !== 1 || !Number.isSafeInteger(data[0]) || data[0] < 1) return null;
        payload.entryId = data[0];
    } else if (!['display', 'view'].includes(action) || data.length) return null;

    return payload;
}

function validEntries(entries, {slots, waitingCount}) {
    return Array.isArray(entries) && entries.every((entry, index) => {
        const previous = entries[index - 1];
        return Number.isSafeInteger(entry?.id) && entry.id > (previous?.id ?? 0) &&
            Number.isSafeInteger(entry.position) && entry.position > (previous?.position ?? 0) &&
            (entry.position <= slots.length || (entry.position > 6 && entry.position <= 6 + waitingCount));
    });
}

function readResult(result, action) {
    if (result?.error) return {error: Object.hasOwn(wallErrors, result.error) ? wallErrors[result.error] : 'unavailable'};
    if (action === 'display') {
        return Array.isArray(result?.prints) && result.prints.length <= 6 && result.prints.every(isPrint)
            ? {prints: result.prints} : {error: 'unavailable'};
    }
    const {slots, books, waitingCount, capacity, balances} = result;
    if (!Array.isArray(slots) || slots.length > 6 || !slots.every(s => isPrint(s.pixels) && typeof s.label === 'string') ||
        !Number.isSafeInteger(waitingCount) || !Number.isSafeInteger(capacity) ||
        waitingCount < 0 || waitingCount > capacity - 6) return {error: 'unavailable'};
    const gallery = {slots: slots.map(({label, pixels}) => ({label, pixels})), waitingCount, capacity};
    if (result.readOnly === true && action === 'view') return {...gallery, readOnly: true};
    // Platform and the game servers can be upgraded independently.
    const {myEntries = result.mine ? [result.mine] : []} = result;
    if (!Array.isArray(books) || !books.every(book => frames.has(book)) ||
        !validEntries(myEntries, gallery) ||
        ![...frames.keys()].every(id => Number.isSafeInteger(balances?.[id]) && balances[id] >= 0)) return {error: 'unavailable'};
    const entries = myEntries.map(({id, position}) => ({id, position}));
    return {
        ...gallery, balances,
        myEntries: entries, mine: entries[0],
        books: books.map(book => ({book, name: require('./quests/quests').questsByID[book].name, quantity: balances[book]}))
    };
}

async function command(player, platform, requestId, args) {
    if (!enabled(player.server.id, player.hasWallGrant) || !Number.isSafeInteger(requestId) ||
        !Array.isArray(args) || !!platform.localPlaytest !== isLocalPlaytest()) return;
    const cache = player.server.server.cache;
    const reply = result => player.send([require('../../shared/js/gametypes').Messages.PHOTO_WALL, requestId, result]);
    const [action, ...data] = args;
    const request = wallRequest(action, data);
    if (!request) return reply({error: 'invalid'});
    const display = action === 'display';
    const pending = display ? 'wallDisplayPending' : 'wallActionPending';
    if (!platform.localPlaytest && player[pending]) return reply({error: 'unavailable'});
    player[pending] = true;
    try {
        const house = player.server.scenes.get('collection-doors');
        const session = cache.get(player.sessionId);
        if (!canVisit(player, session, house, display)) return reply({error: 'access'});
        if (platform.localPlaytest && !await house.owns(session, platform)) return reply({error: 'access'});
        if (!display) await require('./dao').flushPendingWrites();
        const current = cache.get(player.sessionId);
        if (!canVisit(player, current, house, display)) return reply({error: 'access'});
        if (!platform.localPlaytest && (!current.wallGrant || current.wallGrant !== session.wallGrant)) return reply({error: 'access'});
        const {walletId, nftId, title, wallGrant} = current;
        const result = readResult(await platform.photoWall(request, {walletId, nftId, title, wallGrant}), action);
        if (!result.error && ['hang', 'replace', 'withdraw'].includes(action)) house.photoWallRevision = (house.photoWallRevision || 0) + 1;
        const latest = cache.get(player.sessionId);
        if (!latest || latest.wallGrant !== current.wallGrant || latest.nftId !== current.nftId ||
            latest.walletId !== current.walletId || !latest.gameData) return reply({error: 'access'});
        if (result.balances) {
            latest.gameData.items ||= {};
            for (const [book, item] of frames) latest.gameData.items[item] = result.balances[book];
            cache.set(player.sessionId, latest);
            delete result.balances;
        }
        // A confirmed debit still counts if the player walked away during the request.
        reply(canVisit(player, latest, house, display) ? result : {error: 'access'});
    } catch {
        // Do not log request errors containing credentials or print bytes.
        reply({error: 'unavailable'});
    } finally {
        player[pending] = false;
    }
}

module.exports = {tile, enabled, command};
