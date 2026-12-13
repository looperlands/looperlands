const {isAvailable} = require('./contentavailability');
const christmas = require('../../tools/seasons/duckville.json').events.find(event => event.id === 'christmas');

// Only a verified, nearby live Pip can award a platform rental. The platform serializes claims across game servers.
async function visitChristmasPip(player, npcKey, platform, notify) {
    if (npcKey !== 'christmas:pip' || player.mapId !== 'duckville' || player.holidayPreview || player.isBot?.() ||
        !player.walletId || process.env.NODE_ENV !== 'production' || !platform.platformDefined ||
        !christmas?.enabled || !isAvailable(christmas.availability, Date.now())) return;

    const year = new Date().getUTCFullYear();
    if (player.snowballVisitYear === year || player.snowballClaimPending || Date.now() < player.snowballRetryAfter) return;
    player.snowballClaimPending = true;
    try {
        const receipt = await platform.claimChristmasSnowball(player.walletId);
        if (receipt.status === 'unavailable') {
            player.snowballRetryAfter = Date.now() + 60000;
            return;
        }
        if (!['already_claimed', 'granted'].includes(receipt.status)) throw new Error('Invalid rental receipt');
        player.snowballVisitYear = year;
        notify(receipt.status === 'granted'
            ? 'A gift from Pip! Your snowball weapon is in your inventory until Christmas opens next December.'
            : 'Your Christmas snowball weapon is waiting in your inventory.');
    } catch (error) {
        player.snowballRetryAfter = Date.now() + 10000;
        console.warn('Christmas snowball rental unavailable', error.response?.status || error.code || 'request_failed');
        notify('Pip could not deliver your snowball rental. Talk to Pip again in a moment.');
    } finally {
        player.snowballClaimPending = false;
    }
}

module.exports = {visitChristmasPip};
