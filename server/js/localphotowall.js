// Offline counterpart of Woodland PhotoWallStore (#65). Keep receipts, inventory and
// accepted prints in one LocalPlatformClient.change, including across restarts.
const {createHash, createHmac, randomBytes} = require('node:crypto');
const {frames} = require('./quests/burrwood-bestiary');
const {completed} = require('./quests/queststate');
const {tile, enabled, inRoom} = require('./localphotowallroom');
const visible = 6, capacity = 30;
// 184 × 100 RGB, encoded as four base64 characters per three bytes.
const printLength = 184 * 100 * 4;

function signature(key, {walletId, nftId}, book, digest) {
    return createHmac('sha256', key).update(JSON.stringify([walletId.toLowerCase(), nftId, book, digest])).digest('hex');
}

// Only a digest crosses the socket at shutter time. The album keeps both images.
function certify(platform, session, book, digest) {
    if (!frames.has(book) || typeof digest !== 'string' || !/^[a-f0-9]{64}$/.test(digest)) return;
    if (!platform.state.wallKey) platform.change(state => {state.wallKey = randomBytes(32).toString('hex');});
    return {book, proof: signature(platform.state.wallKey, session, book, digest)};
}

function owns(entry, session) {
    return entry.wallet === session.walletId.toLowerCase() && entry.avatar === session.nftId;
}

function available(asset, book) {
    return asset.items[frames.get(book)] > 0 && completed({quests: Object.groupBy(asset.quests, q => q.status)}, book);
}

function activePrints(state) {
    return (state.wall || []).filter(entry => entry.pixels);
}

function snapshot(state, session) {
    const active = activePrints(state);
    const mine = active.find(entry => owns(entry, session));
    const asset = state.assets[session.nftId];
    return {
        slots: active.slice(0, visible).map(({label, pixels}) => ({label, pixels})),
        waitingCount: Math.max(0, active.length - visible), capacity,
        mine: mine && {id: mine.id, position: active.indexOf(mine) + 1},
        books: [...frames.keys()].filter(book => available(asset, book))
            .map(book => ({book, name: require('./quests/quests').questsByID[book].name}))
    };
}

function submit(platform, session, [book, proof, pixels, consent]) {
    if (consent !== true || !frames.has(book) || !platform.state.wallKey ||
        typeof pixels !== 'string' || pixels.length !== printLength || !/^[A-Za-z0-9+/]+$/.test(pixels)) return 'invalid';
    const digest = createHash('sha256').update(pixels).digest('hex');
    if (proof !== signature(platform.state.wallKey, session, book, digest)) return 'invalid';

    const entries = platform.state.wall || [];
    // One non-transferable frame per book. Retrying even after withdrawal must
    // never bring a print back or use another frame.
    const receipt = entries.find(entry => entry.avatar === session.nftId && entry.book === book);
    if (receipt) return owns(receipt, session) && receipt.proof === proof ? null : 'used';
    const active = activePrints(platform.state);
    if (active.some(entry => entry.avatar === session.nftId)) return 'active';
    if (active.length >= capacity) return 'full';
    if (!available(platform.state.assets[session.nftId], book)) return 'invalid';

    platform.change(state => {
        platform.applyItems(state.assets[session.nftId], [{item: frames.get(book), amount: -1}]);
        state.wall ||= [];
        state.wall.push({id: state.wall.length + 1, wallet: session.walletId.toLowerCase(), avatar: session.nftId,
            book, proof, pixels, label: session.title?.trim().replace(/0x[a-f0-9]{40,}/gi, '').slice(0, 24) || 'Woodland visitor'});
    });
}

function withdraw(platform, session, id) {
    const entry = platform.state.wall?.find(row => row.id === id && owns(row, session));
    if (!entry) return 'invalid';
    if (entry.pixels) platform.change(state => {
        const row = state.wall.find(item => item.id === id);
        delete row.pixels;
        delete row.label;
    });
}

function canVisit(player, session, house, display) {
    return session?.mapId === 'burrwood' && session.gameData && player.hasEnteredGame && !player.isDead &&
        !player.disconnected && !player.isBot() && player.nftId === session.nftId && player.walletId === session.walletId &&
        inRoom(player, house) &&
        (display || Math.abs(player.x - tile.x) + Math.abs(player.y - tile.y) <= 1);
}

async function command(player, platform, requestId, args) {
    if (!enabled(player.server.id) || !platform.localPlaytest || !Number.isSafeInteger(requestId)) return;
    const cache = player.server.server.cache;
    const reply = result => player.send([require('../../shared/js/gametypes').Messages.PHOTO_WALL, requestId, result]);
    try {
        const session = cache.get(player.sessionId);
        const house = player.server.scenes.get('collection-doors');
        const [action, ...data] = args;
        const display = action === 'display' && !data.length;
        if (!canVisit(player, session, house, display) || !await house.owns(session, platform)) {
            return reply({error: 'access'});
        }
        if (!display) await require('./dao').flushPendingWrites();
        const current = cache.get(player.sessionId);
        const asset = platform.state.assets[player.nftId];
        if (!canVisit(player, current, house, display) || asset?.wallet !== player.walletId.toLowerCase()) return reply({error: 'access'});
        if (display) {
            const prints = activePrints(platform.state).slice(0, visible);
            return reply({prints: prints.map(entry => entry.pixels)});
        }
        let error;
        if (action === 'submit' && data.length === 4) {
            error = submit(platform, current, data);
            if (!error) {
                const frame = frames.get(data[0]);
                current.gameData.items ||= {};
                current.gameData.items[frame] = platform.state.assets[player.nftId].items[frame];
                cache.set(player.sessionId, current);
            }
        } else if (action === 'withdraw' && data.length === 1) error = withdraw(platform, current, data[0]);
        else if (action !== 'view' || data.length) error = 'invalid';
        if (!error && action !== 'view') house.photoWallRevision = (house.photoWallRevision || 0) + 1;
        reply(error ? {error} : snapshot(platform.state, current));
    } catch {
        reply({error: 'unavailable'});
    }
}

module.exports = {tile, enabled, certify, command};
