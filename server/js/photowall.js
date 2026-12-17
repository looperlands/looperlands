const {createHmac} = require('node:crypto');
const {isLocalPlaytest} = require('./localplaytest');
const {tile, enabled, inRoom} = require('./photowallroom');
const {frames} = require('./quests/burrwood-bestiary');
const local = require('./localphotowall');

function certify(platform, player, book, digest) {
    if (!frames.has(book) || typeof digest !== 'string' || !/^[a-f0-9]{64}$/.test(digest)) return;
    if (platform.localPlaytest) return local.certify(platform, player, book, digest);
    if (!player.hasWallGrant || !platform.apiKey) return;
    const payload = JSON.stringify(['woodland-print-v1', player.walletId.toLowerCase(), player.nftId, book, digest]);
    return {book, proof: createHmac('sha256', platform.apiKey).update(payload).digest('hex')};
}

function canVisit(player, session, house, display) {
    return session?.mapId === 'burrwood' && session.gameData && player.hasEnteredGame && !player.isDead &&
        !player.disconnected && !player.isBot() && player.nftId === session.nftId && player.walletId === session.walletId &&
        inRoom(player, house) &&
        (display || Math.abs(player.x - tile.x) + Math.abs(player.y - tile.y) <= 1);
}

const wallErrors = {
    invalid: 'invalid', active: 'active', full: 'full', used: 'used', access: 'access',
    wall_queue_full: 'full', already_submitted: 'active', frame_spent: 'used',
    invalid_submission: 'invalid', unfinished_book: 'invalid', missing_frame: 'invalid',
    woodland_folk_required: 'access', invalid_session: 'reconnect'
};
const isPrint = pixels => typeof pixels === 'string' && pixels.length === 73600 && /^[A-Za-z0-9+/]+$/.test(pixels);

function wallRequest(action, data) {
    const payload = {action};
    if (action === 'submit') {
        const [book, proof, pixels, consent] = data;
        if (data.length !== 4 || !frames.has(book) || consent !== true || !isPrint(pixels) ||
            typeof proof !== 'string' || !/^[a-f0-9]{64}$/.test(proof)) return null;
        Object.assign(payload, {book, proof, pixels, consentToDisplay: true});
    } else if (action === 'withdraw') {
        if (data.length !== 1 || !Number.isSafeInteger(data[0]) || data[0] < 1) return null;
        payload.entryId = data[0];
    } else if (!['display', 'view'].includes(action) || data.length) return null;

    return payload;
}

function readResult(result, action) {
    if (result?.error) return {error: Object.hasOwn(wallErrors, result.error) ? wallErrors[result.error] : 'unavailable'};
    if (action === 'display') {
        return Array.isArray(result?.prints) && result.prints.length <= 6 && result.prints.every(isPrint)
            ? {prints: result.prints} : {error: 'unavailable'};
    }
    const {slots, books, waitingCount, capacity, mine, balances} = result;
    if (!Array.isArray(slots) || slots.length > 6 || !slots.every(s => isPrint(s.pixels) && typeof s.label === 'string') ||
        !Number.isSafeInteger(waitingCount) || !Number.isSafeInteger(capacity)) return {error: 'unavailable'};
    const gallery = {slots: slots.map(({label, pixels}) => ({label, pixels})), waitingCount, capacity};
    if (result.readOnly === true && action === 'view') return {...gallery, readOnly: true};
    if (!Array.isArray(books) || !books.every(book => frames.has(book)) ||
        (mine && (!Number.isSafeInteger(mine.position) || !Number.isSafeInteger(mine.id))) ||
        ![...frames.keys()].every(id => Number.isSafeInteger(balances?.[id]) && balances[id] >= 0)) return {error: 'unavailable'};
    return {
        ...gallery, balances,
        mine: mine && {id: mine.id, position: mine.position},
        books: books.map(book => ({book, name: require('./quests/quests').questsByID[book].name}))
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
        if (!result.error && ['submit', 'withdraw'].includes(action)) house.photoWallRevision = (house.photoWallRevision || 0) + 1;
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

module.exports = {tile, enabled, certify, command};
