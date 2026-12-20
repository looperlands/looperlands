const COMBAT_VISUAL_SETTINGS = Object.freeze([
    'mobHealthBarsEnabled', 'hitTargetIndicatorEnabled', 'damageNumbersEnabled',
    'experiencePopupsEnabled', 'comboMessagesEnabled', 'comboPraiseEnabled', 'cameraShakeEnabled', 'effectTimersEnabled',
    'finisherShatterEnabled', 'intenseCombatEffectsEnabled'
]);

const AUDIO_VOLUME_DEFAULTS = Object.freeze({music: 100, sound: 100, ambient: 100, piano: 100});

function normalizeMovementSpeedLimit(value) {
    if (typeof value === 'string') value = value.trim() === '' ? undefined : Number(value);
    return Number.isFinite(value) ? Math.max(50, Math.min(100, Math.round(value / 5) * 5)) : 100;
}

class GameSettings {
    constructor(app) {
        this.app = app;
        this.reducedMotionQuery = typeof window.matchMedia === 'function'
            ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
        // Check if localStorage is available in the browser
        if (typeof localStorage === 'undefined') {
            console.error('LocalStorage is not available in this browser.');
            return;
        }

        // Initialize default settings if they don't exist in localStorage
        if (!localStorage.getItem('musicEnabled')) {
            localStorage.setItem('musicEnabled', 'true');
        }
        if (!localStorage.getItem('streamMusicEnabled')) {
            localStorage.setItem('streamMusicEnabled', 'true');
        }
        if (!localStorage.getItem('centeredCamera')) {
            localStorage.setItem('centeredCamera', 'true');
        }
        if (!localStorage.getItem('animatedTiles')) {
            localStorage.setItem('animatedTiles', 'true');
        }
        if (!localStorage.getItem('highlightTargetTiles')) {
            localStorage.setItem('highlightTargetTiles', 'true');
        }
        if (!localStorage.getItem('fullscreen')) {
            localStorage.setItem('fullscreen', 'true');
        }
        if (!localStorage.getItem('renderText')) {
            localStorage.setItem('renderText', 'true');
        }

        if (!localStorage.getItem('inventorySlots')) {
            localStorage.setItem('inventorySlots', JSON.stringify([]));
        }

        if (!localStorage.getItem('cursor')) {
            localStorage.setItem('cursor', 'true');
        }

        if (!localStorage.getItem('renderShadows')) {
            localStorage.setItem('renderShadows', 'true');
        }
        if (!localStorage.getItem('renderPlayerShadow')) {
            localStorage.setItem('renderPlayerShadow', 'true');
        }
        if (!localStorage.getItem('enableDynamicLights')) {
            localStorage.setItem('enableDynamicLights', 'true');
        }

        if (localStorage.getItem('combatEffectsEnabled') === null) {
            localStorage.setItem('combatEffectsEnabled', 'true');
        }

        for (const key of COMBAT_VISUAL_SETTINGS) {
            if (localStorage.getItem(key) === null) {
                localStorage.setItem(key, key === 'intenseCombatEffectsEnabled' ? 'false' : 'true');
            }
            document.getElementById(key).checked = key === 'intenseCombatEffectsEnabled'
                ? this.getIntenseCombatEffectsEnabled() : this.getCombatVisualEnabled(key);
        }
        this.refreshHitFeelOptions();

        const comboMessages = document.getElementById('comboMessagesEnabled');
        const syncPraiseControl = () => {
            document.getElementById('comboPraiseEnabled').disabled = !comboMessages.checked;
        };
        comboMessages.addEventListener('change', syncPraiseControl);
        syncPraiseControl();

        // Initialize checkbox states based on localStorage
        document.getElementById('combatEffectsEnabled').checked = this.getCombatEffectsEnabled();
        document.getElementById('fishCatchCardsEnabled').checked = this.getFishCatchCardsEnabled();
        document.getElementById('musicEnabled').checked = this.getMusicEnabled();
        document.getElementById('playerJoinAlertsEnabled').checked = this.getPlayerJoinAlertsEnabled();
        document.getElementById('streamMusicEnabled').checked = this.getStreamMusicEnabled();
        document.getElementById('showMusicPlayer').checked = this.getShowMusicPlayer();
        document.getElementById('centeredCamera').checked = this.getCenteredCamera();
        document.getElementById('animatedTiles').checked = this.getAnimatedTiles();
        document.getElementById('highlightTargetTiles').checked = this.getHighlightTargetTiles();
        document.getElementById('fullscreen').checked = this.getFullscreen();
        document.getElementById('renderText').checked = this.getRenderText();
        document.getElementById('renderMyText').checked = this.getRenderMyText();
        document.getElementById('cursor').checked = this.getCursor();
        document.getElementById('renderShadows').checked = this.getRenderShadows();
        document.getElementById('renderPlayerShadow').checked = this.getRenderPlayerShadow();
        document.getElementById('enableDynamicLights').checked = this.getEnableDynamicLights();
        document.getElementById('emissiveGlowEnabled').checked = this.getEmissiveGlowEnabled();
        document.getElementById('enhancedLighting').checked = this.getEnhancedLighting();

        const movementSpeedLimit = document.getElementById('movementSpeedLimit');
        movementSpeedLimit.value = this.getMovementSpeedLimit();
        const updateMovementSpeedLabel = () => {
            document.getElementById('movementSpeedLimitValue').textContent = normalizeMovementSpeedLimit(movementSpeedLimit.value) + '%';
        };
        movementSpeedLimit.addEventListener('input', updateMovementSpeedLabel);
        updateMovementSpeedLabel();

        for (const key of Object.keys(AUDIO_VOLUME_DEFAULTS)) {
            const input = document.getElementById(key + 'Volume');
            input.value = this.getAudioVolumes()[key] * 100;
            const update = () => {
                const value = Math.max(0, Math.min(100, Number(input.value)));
                localStorage.setItem(key + 'Volume', String(value));
                document.getElementById(key + 'VolumeValue').textContent = value + '%';
                this.app.game?.audioManager?.setVolumes?.(this.getAudioVolumes());
            };
            input.addEventListener('input', update);
            update();
        }
        this.bindSections();
        const supplies = document.getElementById('companionSupplies');
        supplies.addEventListener('toggle', () => {
            if (supplies.open) this.showCompanionSupplies();
        });

        // Add event listener to save settings when the form is submitted
        const form = document.getElementById('settingsForm');
        form.addEventListener('submit', (event) => {
            event.preventDefault();
            this.setSettings({savePreview: true});
            app.toggleSettings();
        });
    }

    loadCompanionHealing(supported, supportsSupplies = false) {
        const {walletId, nftId} = this.app.storage;
        const input = document.getElementById('companionHealing');
        // Spending inventory is opt-in for each wallet and avatar on this device.
        this.companionHealingKey = supported && walletId && nftId
            ? 'looperlands.companionHealing.' + JSON.stringify([walletId, nftId]) : null;
        input.disabled = !this.companionHealingKey;
        this.companionSuppliesKey = this.companionHealingKey && supportsSupplies ? this.companionHealingKey + '.supplies' : null;
        document.getElementById('companionBuffOption').hidden = !this.companionSuppliesKey;
        document.getElementById('companionSupplies').hidden = !this.companionSuppliesKey;
        const hint = document.getElementById('companionHealingHint');
        this.potionHint ??= hint.textContent;
        hint.textContent = this.companionSuppliesKey
            ? 'Auto-heal uses potions and selected healing items. Auto-buff uses selected buffs only.' : this.potionHint;
        this.resetCompanionHealing();
        if (input.checked || document.getElementById('companionBuffs').checked) this.sendCompanionSettings();
    }

    resetCompanionHealing() {
        document.getElementById('companionHealing').checked = !!this.companionHealingKey &&
            localStorage.getItem(this.companionHealingKey) === 'true';
        document.getElementById('companionSupplies').open = false;
        let saved;
        if (this.companionSuppliesKey) {
            try { saved = JSON.parse(localStorage.getItem(this.companionSuppliesKey)); }
            catch { /* Leave all extra items off when the stored selection is invalid. */ }
        }
        document.getElementById('companionBuffs').checked = saved?.buffs === true;
        const choices = Array.isArray(saved?.items) ? saved.items : [];
        this.companionItems = new Map(choices.filter(pair => Array.isArray(pair) &&
            typeof pair[0] === 'string' && pair[0] && typeof pair[1] === 'string'));
        this.updateSupplyCount();
    }

    sendCompanionSettings() {
        const healing = document.getElementById('companionHealing').checked;
        if (!this.companionSuppliesKey) return this.app.game.client.sendCompanionHealing(healing);
        this.app.game.client.sendCompanionSupplies(healing, document.getElementById('companionBuffs').checked, [...this.companionItems.keys()]);
    }

    updateSupplyCount() {
        document.getElementById('companionSupplyCount').textContent = '(' + this.companionItems.size + ' selected)';
    }

    showCompanionSupplies() {
        const list = document.getElementById('companionSupplyList');
        list.replaceChildren();
        const items = this.app.consumableHud?.items || {};
        // Keep saved items visible even after the last one is spent so players can revoke access.
        const ids = new Set([...Object.keys(items), ...this.companionItems.keys()]);
        for (const id of ids) {
            const item = items[id];
            const option = item?.companion;
            if (!(item?.qty > 0 && option) && !this.companionItems.has(id)) continue;
            const name = option?.name || this.companionItems.get(id);
            const row = document.createElement('li');
            const input = document.createElement('input');
            input.type = 'checkbox';
            input.id = 'companionSupply-' + list.childElementCount;
            input.checked = this.companionItems.has(id);
            input.addEventListener('change', () => {
                if (input.checked) this.companionItems.set(id, name);
                else this.companionItems.delete(id);
                this.updateSupplyCount();
            });
            const label = document.createElement('label');
            label.htmlFor = input.id;
            if (item?.image) {
                const image = document.createElement('img');
                image.src = 'img/3/' + item.image + '.png';
                image.alt = '';
                label.append(image);
            }
            const copy = document.createElement('span');
            copy.textContent = name + ' × ' + (item?.qty || 0);
            const detail = document.createElement('small');
            const trigger = option?.type === 'heal' ? 'Below 25% HP' : 'On hit';
            detail.textContent = option ? trigger + ' · ' + item.effect : 'Out of stock';
            copy.append(detail);
            label.append(copy);
            row.append(input, label);
            list.append(row);
        }
        document.getElementById('companionSupplyEmpty').hidden = !!list.childElementCount;
    }

    setBuildInfo(info) {
        const element = document.getElementById('settings-build-date');
        const date = info?.builtAt && new Date(info.builtAt);
        if (!element || !date || !Number.isFinite(date.getTime())) return;
        element.textContent = new Intl.DateTimeFormat(undefined, {dateStyle: 'medium', timeStyle: 'short'}).format(date);
        element.dateTime = date.toISOString();
        element.title = date.toISOString() + (info.revision ? ' · ' + info.revision : '');
    }

    bindSections() {
        this.sectionTabs = Array.from(document.querySelectorAll('[data-settings-tab]'));
        this.sectionPanels = Array.from(document.querySelectorAll('[data-settings-panel]'));
        for (const [index, tab] of this.sectionTabs.entries()) {
            tab.addEventListener('click', () => this.selectSection(tab.dataset.settingsTab));
            tab.addEventListener('keydown', event => {
                let next;
                if (event.key === 'ArrowRight') next = (index + 1) % this.sectionTabs.length;
                else if (event.key === 'ArrowLeft') next = (index + this.sectionTabs.length - 1) % this.sectionTabs.length;
                else if (event.key === 'Home') next = 0;
                else if (event.key === 'End') next = this.sectionTabs.length - 1;
                else return;
                event.preventDefault();
                event.stopPropagation();
                this.selectSection(this.sectionTabs[next].dataset.settingsTab);
                this.sectionTabs[next].focus();
            });
        }
        this.selectSection('combat');
    }

    selectSection(section) {
        if (!this.sectionTabs.some(tab => tab.dataset.settingsTab === section)) return;
        for (const tab of this.sectionTabs) {
            const selected = tab.dataset.settingsTab === section;
            tab.setAttribute('aria-selected', String(selected));
            tab.tabIndex = selected ? 0 : -1;
        }
        for (const panel of this.sectionPanels) panel.hidden = panel.dataset.settingsPanel !== section;
        document.querySelector('#settings .settings-options').scrollTop = 0;
    }

    getAudioVolumes() {
        return Object.fromEntries(Object.entries(AUDIO_VOLUME_DEFAULTS).map(([key, fallback]) => {
            const stored = localStorage.getItem(key + 'Volume'), value = Number(stored);
            return [key, (stored !== null && stored !== '' && Number.isFinite(value) ? Math.max(0, Math.min(100, value)) : fallback) / 100];
        }));
    }

    getMovementSpeedLimit() {
        return normalizeMovementSpeedLimit(localStorage.getItem('movementSpeedLimit'));
    }

    setMovementSpeedLimit(value) {
        const limit = normalizeMovementSpeedLimit(value);
        localStorage.setItem('movementSpeedLimit', String(limit));
        this.app.game?.setMovementSpeedLimit?.(limit);
    }

    // Methods to get and set each setting
    getMusicEnabled() {
        return localStorage.getItem('musicEnabled') === 'true';
    }

    getPlayerJoinAlertsEnabled() {
        return localStorage.getItem('playerJoinAlertsEnabled') !== 'false';
    }

    getStreamMusicEnabled() {
        return localStorage.getItem('streamMusicEnabled') === 'true';
    }

    getShowMusicPlayer() {
        return localStorage.getItem('showMusicPlayer') === 'true';
    }

    setMusicEnabled(enabled) {
        localStorage.setItem('musicEnabled', enabled ? 'true' : 'false');
        if (enabled) {
            this.app.game.audioManager.enable({showMusicPlayer: this.getShowMusicPlayer()});
        } else {
            this.app.game.audioManager.disable();
        }
    }

    getCenteredCamera() {
        return localStorage.getItem('centeredCamera') === 'true';
    }

    setCenteredCamera(enabled) {
        localStorage.setItem('centeredCamera', enabled ? 'true' : 'false');
    }

    getAnimatedTiles() {
        return localStorage.getItem('animatedTiles') === 'true';
    }

    setAnimatedTiles(enabled) {
        localStorage.setItem('animatedTiles', enabled ? 'true' : 'false');
    }

    getHighlightTargetTiles() {
        return localStorage.getItem('highlightTargetTiles') === 'true';
    }

    setHighlightTargetTiles(enabled) {
        localStorage.setItem('highlightTargetTiles', enabled ? 'true' : 'false');
    }

    getCursor() {
        return localStorage.getItem('cursor') === 'true';
    }

    setCursor(enabled) {
        localStorage.setItem('cursor', enabled ? 'true' : 'false');
    }

    setStreamMusicEnabled(enabled) {
        localStorage.setItem('streamMusicEnabled', enabled ? 'true' : 'false');
        if (this.app.game.map) this.app.game.map.updateStreamMusic();
    }

    getFullscreen() {
        return localStorage.getItem('fullscreen') === 'true';
    }

    setFullscreen(enabled) {
        const changed = enabled !== this.getFullscreen();
        localStorage.setItem('fullscreen', enabled ? 'true' : 'false');
        if (changed && this.app.usesMobileLayout()) {
            this.app.setBrowserFullscreen(enabled);
            this.app.resizeUi();
        } else {
            this.app.fitGameToViewport();
        }
    }

    setRenderMyText(enabled) {
        localStorage.setItem('renderMyText', enabled ? 'true' : 'false');
    }

    setRenderText(enabled) {
        localStorage.setItem('renderText', enabled ? 'true' : 'false');
    }

    getRenderMyText() {
        return localStorage.getItem('renderMyText') === 'true';
    }

    getRenderText() {
        return localStorage.getItem('renderText') === 'true';
    }

    getInventorySlots() {
        return JSON.parse(localStorage.getItem('inventorySlots'));
    }

    setInventorySlots(slots) {
        localStorage.setItem('inventorySlots', JSON.stringify(slots));
    }

    getRenderShadows() {
        return localStorage.getItem('renderShadows') === 'true';
    }

    setRenderShadows(enabled) {
        localStorage.setItem('renderShadows', enabled ? 'true' : 'false');
    }

    getRenderPlayerShadow() {
        return localStorage.getItem('renderPlayerShadow') === 'true';
    }

    setRenderPlayerShadow(enabled) {
        localStorage.setItem('renderPlayerShadow', enabled ? 'true' : 'false');
    }

    getEnableDynamicLights() {
        return localStorage.getItem('enableDynamicLights') === 'true';
    }

    setEnableDynamicLights(enabled) {
        localStorage.setItem('enableDynamicLights', enabled ? 'true' : 'false');
    }

    getEnhancedLighting() {
        return localStorage.getItem('enhancedLighting') !== 'false';
    }

    getEmissiveGlowEnabled() {
        return this.previewEmissiveGlow ?? localStorage.getItem('emissiveGlowEnabled') !== 'false';
    }

    setEmissiveGlowEnabled(enabled) {
        this.previewEmissiveGlow = undefined;
        localStorage.setItem('emissiveGlowEnabled', enabled ? 'true' : 'false');
    }

    setEmissiveGlowPreview(enabled) {
        // Local comparison links must not replace the player's saved preference.
        this.previewEmissiveGlow = enabled;
        document.getElementById('emissiveGlowEnabled').checked = enabled;
    }

    getCombatEffectsEnabled() {
        return localStorage.getItem('combatEffectsEnabled') === 'true';
    }

    getFishCatchCardsEnabled() {
        return localStorage.getItem('fishCatchCardsEnabled') !== 'false';
    }

    setFishCatchCardsEnabled(enabled) {
        localStorage.setItem('fishCatchCardsEnabled', enabled ? 'true' : 'false');
        if (!enabled) this.app.fishingCatch?.clear();
    }

    setCombatEffectsEnabled(enabled) {
        localStorage.setItem('combatEffectsEnabled', enabled ? 'true' : 'false');
        if (!enabled && this.app.game && this.app.game.combatFeedback) {
            this.app.game.combatFeedback.clear();
        }
    }

    getCombatVisualEnabled(key) {
        return localStorage.getItem(key) !== 'false';
    }

    getMobHealthBarsEnabled() { return this.getCombatVisualEnabled('mobHealthBarsEnabled'); }
    getHitTargetIndicatorEnabled() { return this.getCombatVisualEnabled('hitTargetIndicatorEnabled'); }
    getDamageNumbersEnabled() { return this.getCombatVisualEnabled('damageNumbersEnabled'); }
    getExperiencePopupsEnabled() { return this.getCombatVisualEnabled('experiencePopupsEnabled'); }
    getComboMessagesEnabled() { return this.getCombatVisualEnabled('comboMessagesEnabled'); }
    getComboPraiseEnabled() { return this.getCombatVisualEnabled('comboPraiseEnabled'); }
    getCameraShakeEnabled() { return this.getCombatVisualEnabled('cameraShakeEnabled'); }
    getIntenseCombatEffectsEnabled() { return localStorage.getItem('intenseCombatEffectsEnabled') === 'true'; }
    refreshHitFeelOptions() {
        this.hitFeelOptions = Object.freeze({
            flash:true, squash:true, slash:true, recoil:true, freeze:true, particles:true, audio:true,
            shatter:this.getCombatVisualEnabled('finisherShatterEnabled'),
            shake:this.getCameraShakeEnabled(), intense:this.getIntenseCombatEffectsEnabled()
        });
    }
    getHitFeelOptions() { return this.hitFeelOptions; }
    getEffectTimersEnabled() { return this.getCombatVisualEnabled('effectTimersEnabled'); }

    isCombatInfoVisible(type) {
        if (['inflicted', 'received', 'healed'].includes(type)) return this.getDamageNumbersEnabled();
        if (type === 'xp') return this.getExperiencePopupsEnabled();
        if (type === 'combo') return this.getComboMessagesEnabled();
        if (type === 'comboPraise') return this.getComboMessagesEnabled() && this.getComboPraiseEnabled();
        return true;
    }

    getReducedMotion() {
        return !!(this.reducedMotionQuery && this.reducedMotionQuery.matches);
    }

    setSettings({savePreview = false} = {}) {
        for (const key of COMBAT_VISUAL_SETTINGS) {
            localStorage.setItem(key, document.getElementById(key).checked ? 'true' : 'false');
        }
        this.refreshHitFeelOptions();
        this.setCombatEffectsEnabled(document.getElementById('combatEffectsEnabled').checked);
        this.setFishCatchCardsEnabled(document.getElementById('fishCatchCardsEnabled').checked);
        // Audio startup reapplies settings too; only Save commits a pending slider choice.
        this.setMovementSpeedLimit(savePreview
            ? document.getElementById('movementSpeedLimit').value : this.getMovementSpeedLimit());
        if (this.getCombatEffectsEnabled()) this.app.game?.combatFeedback?.clear();
        this.app.game?.audioManager?.setVolumes?.(this.getAudioVolumes());
        if (savePreview) {
            if (this.companionHealingKey) {
                const enabled = document.getElementById('companionHealing').checked;
                localStorage.setItem(this.companionHealingKey, String(enabled));
                if (this.companionSuppliesKey) {
                    localStorage.setItem(this.companionSuppliesKey, JSON.stringify({
                        buffs: document.getElementById('companionBuffs').checked,
                        items: [...this.companionItems]
                    }));
                }
                this.sendCompanionSettings();
            }
            localStorage.setItem('showMusicPlayer', String(document.getElementById('showMusicPlayer').checked));
            const joinAlerts = document.getElementById('playerJoinAlertsEnabled').checked;
            localStorage.setItem('playerJoinAlertsEnabled', String(joinAlerts));
            if (!joinAlerts) this.app.socialChat?.clearJoinAlert();
        }
        this.setMusicEnabled(document.getElementById('musicEnabled').checked);
        this.setStreamMusicEnabled(document.getElementById('streamMusicEnabled').checked);
        this.setCenteredCamera(document.getElementById('centeredCamera').checked);
        this.setAnimatedTiles(document.getElementById('animatedTiles').checked);
        this.setHighlightTargetTiles(document.getElementById('highlightTargetTiles').checked);
        this.setCursor(document.getElementById('cursor').checked);
        this.setFullscreen(document.getElementById('fullscreen').checked);
        this.setRenderMyText(document.getElementById('renderMyText').checked);
        this.setRenderText(document.getElementById('renderText').checked);
        this.setRenderShadows(document.getElementById('renderShadows').checked);
        this.setRenderPlayerShadow(document.getElementById('renderPlayerShadow').checked);
        this.setEnableDynamicLights(document.getElementById('enableDynamicLights').checked);
        // Audio initialization also applies settings; only a form submission
        // should turn a temporary comparison override into a saved preference.
        if (savePreview) {
            localStorage.setItem('enhancedLighting', String(document.getElementById('enhancedLighting').checked));
            if (this.app.game?.renderer) this.app.game.renderer.previewEnhancedLighting = undefined;
        }
        if (this.previewEmissiveGlow === undefined || savePreview) {
            this.setEmissiveGlowEnabled(document.getElementById('emissiveGlowEnabled').checked);
        }
        this.app.consumableHud?.tick(Date.now());
    }
}
