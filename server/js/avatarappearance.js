// Appearance is derived from creator configuration and this asset's earned level.
// It never changes the NFT identity, equipment, combat level or XP ownership.
const storageKey = value => typeof value === 'string' && /^[a-zA-Z0-9_-]{1,240}$/.test(value);

function resolveAvatarAppearance(avatar, level) {
    const companion = avatar?.assetType === 'companion';
    if (!avatar || typeof avatar.nftId !== 'string' || !avatar.nftId) return null;
    if (!companion && (avatar.assetType !== 'looper' || !storageKey(avatar.tokenHash))) return null;

    const appearance = {
        nftId: avatar.nftId,
        tokenHash: avatar.tokenHash,
        assetType: avatar.assetType,
        canHoldWeapon: !companion && avatar.options?.canHoldWeapon !== false,
        evolutionLevel: 1
    };
    const evolutions = Number.isFinite(level) && Array.isArray(avatar.options?.evolutions) ? avatar.options.evolutions : [];
    for (const evolution of evolutions) {
        if (!Number.isInteger(evolution?.level) || evolution.level < 2 || evolution.level > 9999 ||
            evolution.level > level || evolution.level <= appearance.evolutionLevel || !storageKey(evolution.sprite)) continue;
        appearance.tokenHash = evolution.sprite;
        appearance.canHoldWeapon = !companion && evolution.canHoldWeapon !== false;
        appearance.evolutionLevel = evolution.level;
    }
    // Keep the normal companion sprite (including bundled artwork) until the first unlock.
    return companion && appearance.evolutionLevel === 1 ? null : appearance;
}

module.exports = {resolveAvatarAppearance};
