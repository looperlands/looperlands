const catalog = require('../fixtures/points-store.json');
const questState = require('./quests/queststate');
const {selectedHitForPreview} = require('./holidaypreview');

// Quest completion is avatar-bound. Record the earning wallet at the moment of completion.
const badges = new Map([
    ['WINTER_SILENT_LANDING', 'badge:quiet-landing'],
    ['NEW_YEAR_PIPS_TOAST', 'badge:pips-toast']
]);

const cosmetics = ['hit:first-snow', 'emote:midnightfirework'];
const seasonalIds = new Set([...badges.values(), ...cosmetics]);
const definitions = catalog.rewards.filter(reward => seasonalIds.has(reward.id));

function unlockCosmetics(owned) {
    if ([...badges.values()].every(id => owned.has(id))) {
        for (const cosmetic of cosmetics) owned.add(cosmetic);
    }
}

// Older platform catalogs omit these rows. Definitions make them visible, while ownership still comes from the platform.
function withSeasonalCatalog(profile) {
    const missing = definitions.filter(reward => !profile.rewards.some(row => row.id === reward.id));
    return missing.length ? {...profile, rewards: [...profile.rewards, ...missing]} : profile;
}

function previewRewards(profile, preview) {
    if (!preview?.session) return profile;
    const owned = new Set(profile.unlocks);
    for (const [quest, badge] of badges) {
        if (questState.completed(preview.session.gameData, quest)) owned.add(badge);
    }
    unlockCosmetics(owned);
    const unlocks = [...owned];
    return {...profile, unlocks, holidayPreview: true,
        previewUnlocks: unlocks.filter(id => !profile.unlocks.includes(id)),
        selectedHit: selectedHitForPreview(preview.session, profile.selectedHit)};
}

module.exports = {badges, cosmetics, unlockCosmetics, withSeasonalCatalog, previewRewards};
