// Offline counterpart of Woodland PhotoWallStore (#65). Keep receipts, inventory and
// accepted prints in one LocalPlatformClient.change, including across restarts.
const {createHash, createHmac, randomBytes} = require('node:crypto');
const {frames} = require('./quests/burrwood-bestiary');
const {completed} = require('./quests/queststate');
const {isLocalPlaytest} = require('./localplaytest');
const visible = 6, capacity = 30;
// 184 × 100 RGB, encoded as four base64 characters per three bytes.
const printLength = 184 * 100 * 4;
const tile = {x: 39, y: 752};

function enabled(world) {
    return world === 'world_burrwood' && isLocalPlaytest() && process.env.LOOPERLANDS_BIND_ADDRESS === '127.0.0.1' &&
        process.env.WOODLAND_PHOTO_WALL_ENABLED === '1';
}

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

function snapshot(state, session) {
    const active = (state.wall || []).filter(entry => entry.pixels);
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
    const active = entries.filter(entry => entry.pixels);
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

function atWall(player, session) {
    return session?.mapId === 'burrwood' && session.gameData && player.hasEnteredGame && !player.isDead &&
        !player.disconnected && !player.isBot() && player.nftId === session.nftId && player.walletId === session.walletId &&
        Math.abs(player.x - tile.x) + Math.abs(player.y - tile.y) <= 1;
}

async function command(player, platform, requestId, args) {
    if (!enabled(player.server.id) || !platform.localPlaytest || !Number.isSafeInteger(requestId)) return;
    const cache = player.server.server.cache;
    const reply = result => player.send([require('../../shared/js/gametypes').Messages.PHOTO_WALL, requestId, result]);
    try {
        const session = cache.get(player.sessionId);
        const house = player.server.scenes.get('collection-doors');
        if (!atWall(player, session) || !house.room(player.x, player.y) || !await house.owns(session, platform)) {
            return reply({error: 'access'});
        }
        await require('./dao').flushPendingWrites();
        const current = cache.get(player.sessionId);
        const asset = platform.state.assets[player.nftId];
        if (!atWall(player, current) || asset?.wallet !== player.walletId.toLowerCase()) return reply({error: 'access'});
        const [action, ...data] = args;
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
        reply(error ? {error} : snapshot(platform.state, current));
    } catch {
        reply({error: 'unavailable'});
    }
}

module.exports = {tile, enabled, certify, command};
