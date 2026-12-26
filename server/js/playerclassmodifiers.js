class PlayerClassModifiers {
    constructor(platformClient, nftId, playerClass) {
        this.platformClient = platformClient;
        this.nftId = nftId;
        this._playerClass = playerClass;

        // set default modifiers
        this._meleeDamageDealt = 1;
        this._meleeDamageTaken = 1;
        this._moveSpeed = 1;
        this.movementSpeedMultiplier = 1;
        this._rangedDamageDealt = 1;
        this._hpRegen = 1;
        this._maxHp = 1;
        this._hate = 1;
        this._attackRate = 1;
        this._stealth = 1;
        this._xp = 1;
        this._fishing = 1

        this._temporaryModifiers = new Map();
        this.loadModifierData();
    }

    async loadModifierData() {
        const modifiers = await this.platformClient.getLooperModifierData(this.nftId);
        this._meleeDamageDealt = modifiers.meleeDamageDealt;
        this._meleeDamageTaken = modifiers.meleeDamageTaken;
        this._moveSpeed = modifiers.moveSpeed;
        this._rangedDamageDealt = modifiers.rangedDamageDealt;
        this._hpRegen = modifiers.hpRegen;
        this._maxHp = modifiers.maxHp;
        this._hate = modifiers.hate;
        this._attackRate = modifiers.attackRate;
        this._stealth = modifiers.stealth;
        this._xp = modifiers.xp;
        this._fishing = modifiers.fishing;
    }

    async reloadClass(playerClass) {
        await this.loadModifierData();
        this._playerClass = playerClass;
    }

    get playerClass() {
        return this._playerClass;
    }

    set playerClass(playerClass) {
        if (!this._playerClass) {
            this._playerClass = playerClass;
        }
    }

    get meleeDamageDealt() {
        return this._applyTemporaryModifier(this._meleeDamageDealt, 'meleeDamageDealt');
    }

    get meleeDamageTaken() {
        return this._applyTemporaryModifier(this._meleeDamageTaken, 'meleeDamageTaken');
    }

    get moveSpeed() {
        return this._applyTemporaryModifier(this._moveSpeed, 'moveSpeed');
    }

    get rangedDamageDealt() {
        return this._applyTemporaryModifier(this._rangedDamageDealt, 'rangedDamageDealt');
    }

    get hpRegen() {
        return this._applyTemporaryModifier(this._hpRegen, 'hpRegen');
    }

    get maxHp() {
        return this._applyTemporaryModifier(this._maxHp, 'maxHp');
    }

    get hate() {
        return this._applyTemporaryModifier(this._hate, 'hate');
    }

    get attackRate() {
        return this._applyTemporaryModifier(this._attackRate, 'attackRate');
    }

    get stealth() {
        return this._applyTemporaryModifier(this._stealth, 'stealth');
    }

    get xp() {
        return this._applyTemporaryModifier(this._xp, 'xp');
    }

    get fishing() {
        return  this._applyTemporaryModifier(this._fishing, 'fishing');
    }

    get emoji() {
        switch(this.playerClass) {
            case 'fighter':
                return '🗡️';
            case 'ranger':
                return '🏹';
            case 'tank':
                return '🛡️';
            case 'rogue':
                return '🥷';
            default:
                return undefined;
        }
    }

    pvpDamageDealt(ranged) {
        return ranged ? this._applyTemporaryModifier(this._rangedDamageDealt, 'rangedDamageDealt', 'pvp')
            : this._applyTemporaryModifier(this._meleeDamageDealt, 'meleeDamageDealt', 'pvp');
    }

    get pvpDamageTaken() {
        return this._applyTemporaryModifier(this._meleeDamageTaken, 'meleeDamageTaken', 'pvp');
    }

    _applyTemporaryModifier(baseValue, modifierName, context) {
        const modifier = this._temporaryModifiers.get(modifierName);
        return modifier && (!modifier.enabled || modifier.enabled(context)) ? baseValue * modifier.value : baseValue;
    }

    isModiferActive(modifierName) {
        return this._temporaryModifiers.has(modifierName);
    }

    async getAllModifiers() {
        await this.loadModifierData();
        return {
            playerClass: this._playerClass,
            meleeDamageDealt: this.meleeDamageDealt,
            meleeDamageTaken: this.meleeDamageTaken,
            moveSpeed: this.movementSpeedMultiplier === 1 ? this.moveSpeed
                : Number((this.moveSpeed * this.movementSpeedMultiplier).toFixed(6)),
            rangedDamageDealt: this.rangedDamageDealt,
            hpRegen: this.hpRegen,
            maxHp: this.maxHp,
            hate: this.hate,
            attackRate: this.attackRate,
            stealth: this.stealth,
            emoji: this.emoji,
            xp: this.xp,
            fishing: this.fishing
        };
    }

    applyTemporaryModifierWithTimeout(name, value, duration, enabled) {
        this._setModifier(name, value, Date.now() + duration, {enabled});
    }

    applyItemModifier(sourceItem, name, value, duration) {
        this._setModifier(name, value, Date.now() + duration, {sourceItem});
    }

    applyExtendableModifiers(item, effects, timing) {
        const expiresAt = Date.now() + effects[0].duration;
        const extension = {item: String(item), ...timing};
        for (const effect of effects) this._setModifier(effect.stat, effect.multiplier, expiresAt, {extension});
    }

    _setModifier(name, value, expiresAt, {extension, enabled, sourceItem} = {}) {
        const previous = this._temporaryModifiers.get(name);
        if (previous) {
            clearTimeout(previous.timer);
            // Replacing even one downside invalidates the entire item's extension.
            if (previous.extension) this._clearExtension(previous.extension);
        }
        const timer = setTimeout(() => this._temporaryModifiers.delete(name), expiresAt - Date.now());
        this._temporaryModifiers.set(name, {value, expiresAt, timer, extension, enabled, sourceItem});
    }

    _clearExtension(extension) {
        for (const modifier of this._temporaryModifiers.values()) {
            if (modifier.extension === extension) delete modifier.extension;
        }
    }

    extendOnce(item) {
        const now = Date.now();
        const active = [...this._temporaryModifiers].filter(([, mod]) => mod.extension?.item === String(item));
        if (!active.length) return null;
        const {expiresAt, extension} = active[0][1];
        if (now < expiresAt - extension.bonusMs || now >= expiresAt) return null;
        for (const [name, mod] of active) this._setModifier(name, mod.value, expiresAt + extension.bonusMs);
        return extension;
    }

    getActiveTemporaryModifiers(now = Date.now()) {
        const active = [];
        for (const [name, {value, expiresAt, extension, enabled, sourceItem}] of this._temporaryModifiers) {
            if (expiresAt > now && (!enabled || enabled())) active.push({name, value, expiresAt,
                ...(extension && {extension}), ...(sourceItem != null && {sourceItem})});
        }
        return active;
    }
}

module.exports.PlayerClassModifiers = PlayerClassModifiers;
