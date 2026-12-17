// Offline counterpart of Woodland PhotoWallStore (#65). Keep receipts, inventory and
// accepted prints in one LocalPlatformClient.change, including across restarts.
const {frames} = require('./quests/burrwood-bestiary');
const visible = 6, capacity = 30;

function owns(entry, session) {
    return entry.wallet === session.walletId.toLowerCase() && entry.avatar === session.nftId;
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
        books: [...frames.keys()].filter(book => asset.items[frames.get(book)] > 0),
        balances: Object.fromEntries([...frames].map(([book, item]) => [book, asset.items[item] || 0]))
    };
}

function hang(platform, session, {book, requestId, pixels}) {
    const receipt = platform.state.wall?.find(entry => entry.requestId === requestId && owns(entry, session));
    if (receipt) return;
    const active = activePrints(platform.state);
    if (active.some(entry => entry.avatar === session.nftId)) return 'active';
    if (active.length >= capacity) return 'full';
    if (!(platform.state.assets[session.nftId].items[frames.get(book)] > 0)) return 'missing';

    platform.change(state => {
        platform.applyItems(state.assets[session.nftId], [{item: frames.get(book), amount: -1}]);
        state.wall ||= [];
        state.wall.push({id: state.wall.length + 1, wallet: session.walletId.toLowerCase(), avatar: session.nftId,
            book, requestId, pixels, label: session.title?.trim().replace(/0x[a-f0-9]{40,}/gi, '').slice(0, 24) || 'Woodland visitor'});
    });
}

function replace(platform, session, {entryId, pixels}) {
    const current = activePrints(platform.state).find(entry => entry.id === entryId && owns(entry, session));
    if (!current) return 'invalid';
    platform.change(state => {
        state.wall.find(entry => entry.id === entryId).pixels = pixels;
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
    if (request.action === 'hang') error = hang(platform, session, request);
    else if (request.action === 'replace') error = replace(platform, session, request);
    else if (request.action === 'withdraw') error = withdraw(platform, session, request.entryId);
    else if (request.action !== 'view') error = 'invalid';
    return error ? {error} : snapshot(platform.state, session);
}

module.exports = {perform};
