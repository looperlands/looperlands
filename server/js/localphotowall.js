// Offline counterpart of Woodland PhotoWallStore (#65). Keep receipts, inventory and
// accepted prints in one LocalPlatformClient.change, including across restarts.
const {createHash, createHmac, randomBytes} = require('node:crypto');
const {frames} = require('./quests/burrwood-bestiary');
const {completed} = require('./quests/queststate');
const visible = 6, capacity = 30;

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
        books: [...frames.keys()].filter(book => available(asset, book) &&
            !state.wall?.some(entry => entry.avatar === session.nftId && entry.book === book)),
        balances: Object.fromEntries([...frames].map(([book, item]) => [book, asset.items[item] || 0]))
    };
}

function submit(platform, session, {book, proof, pixels, consentToDisplay}) {
    if (consentToDisplay !== true || !frames.has(book) || !platform.state.wallKey) return 'invalid';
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

function perform(platform, session, request) {
    const asset = platform.state.assets[session.nftId];
    if (asset?.wallet !== session.walletId.toLowerCase()) return {error: 'access'};
    if (request.action === 'display') return {prints: activePrints(platform.state).slice(0, visible).map(entry => entry.pixels)};
    let error;
    if (request.action === 'submit') error = submit(platform, session, request);
    else if (request.action === 'withdraw') error = withdraw(platform, session, request.entryId);
    else if (request.action !== 'view') error = 'invalid';
    return error ? {error} : snapshot(platform.state, session);
}

module.exports = {certify, perform};
