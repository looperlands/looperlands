// GetLoopersByWallet can return free avatars, rentals and assets on other chains.
// Match the Woodland registration and the holder of that same token.
const woodlandKey = 'Burrwood · Woodland Folk';
const base = 8453;
const {contract: woodlandContract} = require('../../shared/js/woodland-folk');

function holdsLooper(data, key, wallet) {
    if (!Array.isArray(data?.loopers)) throw new Error('Missing wallet inventory');
    if (key !== woodlandKey || typeof wallet !== 'string' || !/^0x[0-9a-f]{40}$/i.test(wallet)) return false;
    return data.loopers.some(asset => asset?.collection === key && asset.assetType === 'looper' &&
        asset.token?.chainId === base && asset.token.type === 'erc721' &&
        typeof asset.token.contractAddress === 'string' && asset.token.contractAddress.toLowerCase() === woodlandContract &&
        Array.isArray(asset.holders) && asset.holders.some(row =>
            Number.isSafeInteger(row?.balance) && row.balance > 0 && row.wallet?.chainId === base &&
            typeof row.wallet.walletAddress === 'string' &&
            row.wallet.walletAddress.toLowerCase() === wallet.toLowerCase()));
}

function inventoryPath(wallet) {
    return '/api/game/wallet/' + encodeURIComponent(wallet) + '/loopers';
}

module.exports = {holdsLooper, inventoryPath, woodlandKey};
