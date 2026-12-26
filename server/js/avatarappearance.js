// Appearance is derived from creator configuration and this asset's earned level.
// It never changes the NFT identity, equipment, combat level or XP ownership.
const storageKey = value => typeof value === 'string' && /^[a-zA-Z0-9_-]{1,240}$/.test(value);

function validDefinition(avatar) {
    return typeof avatar?.nftId === 'string' && avatar.nftId.length > 0 &&
        (avatar.assetType === 'companion' || (avatar.assetType === 'looper' && storageKey(avatar.tokenHash)));
}

function validEvolutions(avatar) {
    const forms = avatar.options?.evolutions;
    return Array.isArray(forms) ? forms.filter(form => Number.isInteger(form?.level) &&
        form.level >= 2 && form.level <= 9999 && storageKey(form.sprite)) : [];
}

function evolutionProgress(avatar, level) {
    if (!validDefinition(avatar) || !Number.isInteger(level) || level < 0) return;
    const levels = [...new Set(validEvolutions(avatar).map(form => form.level))].sort((a, b) => a - b);
    if (levels.length) return {levels, level};
}

function resolveAvatarAppearance(avatar, level) {
    if (!validDefinition(avatar)) return null;
    const companion = avatar.assetType === 'companion';

    const appearance = {
        nftId: avatar.nftId,
        tokenHash: avatar.tokenHash,
        assetType: avatar.assetType,
        canHoldWeapon: !companion && avatar.options?.canHoldWeapon !== false,
        evolutionLevel: 1
    };
    const evolutions = Number.isFinite(level) ? validEvolutions(avatar) : [];
    for (const evolution of evolutions) {
        if (evolution.level > level || evolution.level <= appearance.evolutionLevel) continue;
        appearance.tokenHash = evolution.sprite;
        appearance.canHoldWeapon = !companion && evolution.canHoldWeapon !== false;
        appearance.evolutionLevel = evolution.level;
    }
    // Keep the normal companion sprite (including bundled artwork) until the first unlock.
    return companion && appearance.evolutionLevel === 1 ? null : appearance;
}

function companionPortrait(avatar, level, dynamic) {
    if (avatar?.assetType !== 'companion' || !validDefinition(avatar)) return;
    return resolveAvatarAppearance(avatar, level)?.tokenHash ??
        (dynamic && storageKey(avatar.tokenHash) ? avatar.tokenHash : undefined);
}

module.exports = {resolveAvatarAppearance, evolutionProgress, companionPortrait};
