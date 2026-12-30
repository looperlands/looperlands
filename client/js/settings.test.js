const fs = require('fs');
const path = require('path');
const vm = require('vm');

function setup(saved = {}) {
    const values = new Map(Object.entries(saved));
    const localStorage = {
        getItem: key => values.has(key) ? values.get(key) : null,
        setItem: (key, value) => values.set(key, value),
    };
    const elements = new Map();
    const document = {getElementById: id => {
        if (!elements.has(id)) elements.set(id, {checked: false, attributes: {}, dataset: {}, focus: jest.fn(),
            setAttribute(key,value){this.attributes[key]=value;},addEventListener: jest.fn()});
        return elements.get(id);
    }};
    const sections=['combat','display','interface','audio'];
    const tabs=sections.map(key=>{const tab=document.getElementById('settings-tab-'+key);tab.dataset.settingsTab=key;return tab;});
    const panels=sections.map(key=>{const panel=document.getElementById('settings-panel-'+key);panel.dataset.settingsPanel=key;return panel;});
    const options={scrollTop:0};
    document.querySelectorAll=selector=>selector==='[data-settings-tab]'?tabs:panels;
    document.querySelector=()=>options;
    const reducedMotion = {matches: false};
    const window = {matchMedia: jest.fn(() => reducedMotion)};
    const app = {toggleSettings: jest.fn(), fitGameToViewport: jest.fn(), usesMobileLayout: () => false, game: {combatFeedback: {clear: jest.fn()}, audioManager: {enable: jest.fn(), disable: jest.fn()}}};
    const $ = () => ({css: jest.fn(), width: () => 600, height: () => 400});
    const GameSettings = vm.runInNewContext(fs.readFileSync(path.join(__dirname, 'settings.js'), 'utf8') + '\nGameSettings;', {
        localStorage, document, window, $, console,
    });
    return {settings: new GameSettings(app), values, elements, reducedMotion, app, tabs, panels, options};
}

test('companion healing requires Save and follows only the same wallet and avatar on supported servers', () => {
    const {app, settings, elements, values} = setup();
    const sendCompanionHealing = jest.fn();
    app.game.client = {sendCompanionHealing};
    app.storage = {walletId: 'owner', nftId: 'first'};
    settings.loadCompanionHealing(true);
    const toggle = elements.get('companionHealing');
    expect(toggle.checked).toBe(false);
    toggle.checked = true;
    settings.setSettings();
    expect(sendCompanionHealing).not.toHaveBeenCalled();
    settings.resetCompanionHealing();
    expect(toggle.checked).toBe(false);
    toggle.checked = true;
    settings.setSettings({savePreview: true});
    expect(sendCompanionHealing).toHaveBeenLastCalledWith(true);
    app.storage.nftId = 'second';
    settings.loadCompanionHealing(true);
    expect(toggle.checked).toBe(false);
    app.storage = {walletId: 'other', nftId: 'first'};
    settings.loadCompanionHealing(true);
    expect(toggle.checked).toBe(false);

    const next = setup(Object.fromEntries(values));
    next.app.game.client = {sendCompanionHealing};
    next.app.storage = {walletId: 'owner', nftId: 'first'};
    next.settings.loadCompanionHealing(false);
    expect(next.elements.get('companionHealing').disabled).toBe(true);
    expect(sendCompanionHealing).toHaveBeenCalledTimes(1);
    next.settings.loadCompanionHealing(true);
    expect(next.elements.get('companionHealing').checked).toBe(true);
    expect(sendCompanionHealing).toHaveBeenCalledTimes(2);
    next.elements.get('companionHealing').checked = false;
    next.settings.setSettings({savePreview: true});
    expect(sendCompanionHealing).toHaveBeenLastCalledWith(false);
});

test('on-screen controls default on and only Save persists opting out or back in', () => {
    const {settings, elements, values} = setup();
    const toggle = elements.get('onScreenControls');
    expect(toggle.checked).toBe(true);
    toggle.checked = false;
    settings.setSettings(); // audio startup
    expect(values.has('onScreenControls')).toBe(false);
    expect(settings.getOnScreenControls()).toBe(true);
    listener(elements.get('settingsForm'), 'submit')({preventDefault: jest.fn()});
    const reopened = setup(Object.fromEntries(values));
    expect(reopened.elements.get('onScreenControls').checked).toBe(false);
    reopened.elements.get('onScreenControls').checked = true;
    listener(reopened.elements.get('settingsForm'), 'submit')({preventDefault: jest.fn()});
    expect(reopened.settings.getOnScreenControls()).toBe(true);
});

test.each([undefined, 'motion', 'constructor'])('camera style defaults to smooth for %j without changing storage', saved => {
    const {settings, elements, values} = setup(saved === undefined ? {} : {cameraMode: saved});
    expect(settings.getCameraMode()).toBe('smooth');
    expect(elements.get('cameraMode').value).toBe('smooth');
    expect(values.get('cameraMode')).toBe(saved);
});

test('only Save persists the camera style and only toggling wide resizes the game', () => {
    const {app, settings, elements, values} = setup();
    const camera = elements.get('cameraMode');
    const save = listener(elements.get('settingsForm'), 'submit');
    const resized = [];
    app.resizeUi = () => resized.push(settings.getCameraMode());
    camera.value = 'wide';
    settings.setSettings(); // audio startup
    expect(settings.getCameraMode()).toBe('smooth');
    expect(values.has('cameraMode')).toBe(false);
    settings.resetCameraMode();
    expect(camera.value).toBe('smooth');
    for (const mode of ['standard', 'ahead', 'wide', 'wide', 'smooth']) {
        camera.value = mode;
        save({preventDefault: jest.fn()});
        expect(settings.getCameraMode()).toBe(mode);
        expect(setup(Object.fromEntries(values)).elements.get('cameraMode').value).toBe(mode);
    }
    expect(resized).toEqual(['wide', 'smooth']);
});

test('saving on a mobile viewport preserves the desktop camera style', () => {
    const {settings, elements, app} = setup({cameraMode: 'wide'});
    app.game.renderer = {mobile: true};
    elements.get('cameraMode').value = 'standard';
    listener(elements.get('settingsForm'), 'submit')({preventDefault: jest.fn()});
    expect(settings.getCameraMode()).toBe('wide');
});

test('camera hints explain paused movement without changing the saved style or centered camera', () => {
    const {settings, elements, reducedMotion} = setup({cameraMode: 'ahead', centeredCamera: 'false'});
    const hint = elements.get('cameraModeHint');
    expect(hint.textContent).toMatch(/Centered camera/);
    reducedMotion.matches = true;
    elements.get('centeredCamera').checked = true;
    listener(elements.get('centeredCamera'), 'change')();
    expect(hint.textContent).toMatch(/Reduced motion/);
    elements.get('cameraMode').value = 'wide';
    listener(elements.get('cameraMode'), 'change')();
    expect(hint.textContent).not.toMatch(/Reduced motion/);
    expect(settings.getCameraMode()).toBe('ahead');
    expect(settings.getCenteredCamera()).toBe(false);
});

test('movement speed limit defaults to the full game ceiling without changing stored preferences', () => {
    const {settings, elements, values} = setup();
    expect(settings.getMovementSpeedLimit()).toBe(100);
    expect(elements.get('movementSpeedLimit').value).toBe(100);
    expect(elements.get('movementSpeedLimitValue').textContent).toBe('100%');
    expect(values.has('movementSpeedLimit')).toBe(false);
});

test('movement slider updates its label and applies the saved limit through the game', () => {
    const {settings, elements, values, app} = setup();
    app.game.setMovementSpeedLimit = jest.fn();
    const slider = elements.get('movementSpeedLimit');
    slider.value = '75';
    listener(slider, 'input')();
    expect(elements.get('movementSpeedLimitValue').textContent).toBe('75%');
    expect(settings.getMovementSpeedLimit()).toBe(100);
    expect(app.game.setMovementSpeedLimit).not.toHaveBeenCalled();
    settings.setSettings(); // Audio startup must not commit an unsaved slider choice.
    expect(settings.getMovementSpeedLimit()).toBe(100);
    expect(elements.get('movementSpeedLimitValue').textContent).toBe('75%');
    expect(app.game.setMovementSpeedLimit).toHaveBeenLastCalledWith(100);
    listener(elements.get('settingsForm'), 'submit')({preventDefault: jest.fn()});
    expect(values.get('movementSpeedLimit')).toBe('75');
    expect(app.game.setMovementSpeedLimit).toHaveBeenLastCalledWith(75);

    const reopened = setup(Object.fromEntries(values));
    expect(reopened.settings.getMovementSpeedLimit()).toBe(75);
    expect(reopened.elements.get('movementSpeedLimit').value).toBe(75);
    expect(reopened.elements.get('movementSpeedLimitValue').textContent).toBe('75%');

    slider.value = '100';
    listener(elements.get('settingsForm'), 'submit')({preventDefault: jest.fn()});
    expect(settings.getMovementSpeedLimit()).toBe(100);
    expect(app.game.setMovementSpeedLimit).toHaveBeenLastCalledWith(100);
});

test.each([
    ['', 100], ['  ', 100], ['fast', 100], ['NaN', 100], ['Infinity', 100],
    ['0', 50], ['125', 100], ['73', 75],
])('saved movement limit %j is normalized to a usable slider value %i', (saved, expected) => {
    const {settings, elements, app, values} = setup({movementSpeedLimit: saved});
    expect(settings.getMovementSpeedLimit()).toBe(expected);
    expect(elements.get('movementSpeedLimit').value).toBe(expected);
    expect(elements.get('movementSpeedLimitValue').textContent).toBe(expected + '%');
    app.game.setMovementSpeedLimit = jest.fn();
    settings.setSettings();
    expect(values.get('movementSpeedLimit')).toBe(String(expected));
    expect(app.game.setMovementSpeedLimit).toHaveBeenLastCalledWith(expected);
});

test('combat effects default on and retain a saved disabled preference', () => {
    expect(setup().settings.getCombatEffectsEnabled()).toBe(true);
    const disabled = setup({combatEffectsEnabled: 'false'});
    expect(disabled.settings.getCombatEffectsEnabled()).toBe(false);
    expect(disabled.elements.get('combatEffectsEnabled').checked).toBe(false);
});

test('light-source glow defaults on and persists independently of light animation', () => {
    const {settings, elements, values} = setup({enableDynamicLights: 'false'});
    expect(settings.getEmissiveGlowEnabled()).toBe(true);
    expect(elements.get('emissiveGlowEnabled').checked).toBe(true);
    elements.get('emissiveGlowEnabled').checked = false;
    settings.setSettings();
    const reopened = setup(Object.fromEntries(values));
    expect(reopened.settings.getEmissiveGlowEnabled()).toBe(false);
    expect(reopened.elements.get('emissiveGlowEnabled').checked).toBe(false);
    reopened.elements.get('emissiveGlowEnabled').checked = true;
    reopened.settings.setSettings();
    expect(reopened.settings.getEmissiveGlowEnabled()).toBe(true);
    expect(reopened.settings.getEnableDynamicLights()).toBe(false);
});

test('local glow comparisons are temporary until the player saves settings', () => {
    const {settings, elements, values} = setup({emissiveGlowEnabled: 'false'});
    settings.setEmissiveGlowPreview(true);
    expect(settings.getEmissiveGlowEnabled()).toBe(true);
    expect(elements.get('emissiveGlowEnabled').checked).toBe(true);
    expect(values.get('emissiveGlowEnabled')).toBe('false');
    expect(setup(Object.fromEntries(values)).settings.getEmissiveGlowEnabled()).toBe(false);
    // The game applies settings when its audio manager starts or restarts.
    settings.setSettings();
    expect(values.get('emissiveGlowEnabled')).toBe('false');
    expect(settings.getEmissiveGlowEnabled()).toBe(true);
    listener(elements.get('settingsForm'), 'submit')({preventDefault: jest.fn()});
    expect(values.get('emissiveGlowEnabled')).toBe('true');
    settings.setEmissiveGlowPreview(false);
    expect(settings.getEmissiveGlowEnabled()).toBe(false);
    expect(values.get('emissiveGlowEnabled')).toBe('true');
    elements.get('emissiveGlowEnabled').checked = true;
    listener(elements.get('settingsForm'), 'submit')({preventDefault: jest.fn()});
    expect(settings.getEmissiveGlowEnabled()).toBe(true);
});

test('join alerts default on, save independently of game audio and dismiss an active notice', () => {
    const {settings, elements, values, app} = setup();
    app.socialChat = {clearJoinAlert: jest.fn()};
    const checkbox = elements.get('playerJoinAlertsEnabled');
    expect(checkbox.checked).toBe(true);
    checkbox.checked = false;
    settings.setSettings();
    expect(settings.getPlayerJoinAlertsEnabled()).toBe(true);
    listener(elements.get('settingsForm'), 'submit')({preventDefault: jest.fn()});
    expect(app.socialChat.clearJoinAlert).toHaveBeenCalledTimes(1);
    const reopened = setup(Object.fromEntries(values));
    expect(reopened.settings.getPlayerJoinAlertsEnabled()).toBe(false);
    expect(reopened.elements.get('playerJoinAlertsEnabled').checked).toBe(false);
    expect(reopened.settings.getMusicEnabled()).toBe(true);
    reopened.elements.get('playerJoinAlertsEnabled').checked = true;
    listener(reopened.elements.get('settingsForm'), 'submit')({preventDefault: jest.fn()});
    expect(reopened.settings.getPlayerJoinAlertsEnabled()).toBe(true);
});

test('each player can disable fish cards, retain the preference and dismiss an active reveal', () => {
    const {settings,elements,values,app}=setup();
    expect(settings.getFishCatchCardsEnabled()).toBe(true);
    expect(elements.get('fishCatchCardsEnabled').checked).toBe(true);
    app.fishingCatch={clear:jest.fn()};
    elements.get('fishCatchCardsEnabled').checked=false;settings.setSettings();
    expect(app.fishingCatch.clear).toHaveBeenCalledTimes(1);
    expect(values.get('fishCatchCardsEnabled')).toBe('false');
    const reopened=setup(Object.fromEntries(values));
    expect(reopened.settings.getFishCatchCardsEnabled()).toBe(false);
    expect(reopened.elements.get('fishCatchCardsEnabled').checked).toBe(false);
    reopened.elements.get('fishCatchCardsEnabled').checked=true;reopened.settings.setSettings();
    expect(reopened.settings.getFishCatchCardsEnabled()).toBe(true);
});

test('build information shows the actual timestamp in local time with release details available', () => {
    const {settings, elements} = setup();
    const builtAt = '2026-10-20T23:30:00Z', revision = 'a'.repeat(40);
    settings.setBuildInfo({builtAt, revision});
    const element = elements.get('settings-build-date');
    expect(element.textContent).toBe(new Intl.DateTimeFormat(undefined, {dateStyle: 'medium', timeStyle: 'short'}).format(new Date(builtAt)));
    expect(element.dateTime).toBe('2026-10-20T23:30:00.000Z');
    expect(element.title).toContain(revision);
});

test.each([undefined, {}, {builtAt: 'invalid'}])('missing or invalid build information keeps the fallback text', info => {
    const {settings, elements} = setup();
    settings.setBuildInfo(info);
    expect(elements.get('settings-build-date').textContent).toBeUndefined();
});

const subtleHitFeelOptions = [
    ['hitFlashEnabled','flash'],['hitSquashEnabled','squash'],['slashArcsEnabled','slash'],['hitRecoilEnabled','recoil'],
    ['hitStopEnabled','freeze'],['hitSparksEnabled','particles'],['layeredHitAudioEnabled','audio']
];
test('balanced hit effects default on while Arcade intensity defaults off',()=>{
    const {settings,elements}=setup();
    for(const [key,option] of subtleHitFeelOptions){expect(settings.getHitFeelOptions()[option]).toBe(true);expect(elements.has(key)).toBe(false);}
    expect(settings.getHitFeelOptions().shatter).toBe(true);expect(elements.get('finisherShatterEnabled').checked).toBe(true);
    expect(settings.getIntenseCombatEffectsEnabled()).toBe(false);expect(elements.get('intenseCombatEffectsEnabled').checked).toBe(false);
    expect(settings.getHitFeelOptions().intense).toBe(false);
});
test('subtle effects have no controls and obsolete per-effect preferences cannot silently disable them',()=>{
    const obsolete=Object.fromEntries(subtleHitFeelOptions.map(([key])=>[key,'false']));
    const {settings,elements}=setup(obsolete);settings.setSettings();
    for(const [key,option] of subtleHitFeelOptions){expect(settings.getHitFeelOptions()[option]).toBe(true);expect(elements.has(key)).toBe(false);}
});
test('finisher shatter remains optional and preserves its saved preference',()=>{
    const {settings,elements,values}=setup();elements.get('finisherShatterEnabled').checked=false;settings.setSettings();
    const reopened=setup(Object.fromEntries(values));expect(reopened.settings.getHitFeelOptions().shatter).toBe(false);
    expect(reopened.elements.get('finisherShatterEnabled').checked).toBe(false);
});
test('Arcade intensity is an explicit persisted opt-in and never overrides effect opt-outs',()=>{
    const {settings,elements,values}=setup({finisherShatterEnabled:'false'});
    elements.get('intenseCombatEffectsEnabled').checked=true;settings.setSettings();
    expect(settings.getHitFeelOptions()).toMatchObject({intense:true,shatter:false});
    const reopened=setup(Object.fromEntries(values));expect(reopened.settings.getIntenseCombatEffectsEnabled()).toBe(true);
    expect(reopened.settings.getHitFeelOptions()).toMatchObject({intense:true,shatter:false});
});

test('saving settings persists the checkbox and removes active bursts', () => {
    const {settings, values, elements, app} = setup();
    elements.get('combatEffectsEnabled').checked = false;
    settings.setSettings();
    expect(values.get('combatEffectsEnabled')).toBe('false');
    expect(app.game.combatFeedback.clear).toHaveBeenCalledTimes(1);
});

test('reduced motion follows OS preference changes during the session', () => {
    const {settings, reducedMotion} = setup();
    expect(settings.getReducedMotion()).toBe(false);
    reducedMotion.matches = true;
    expect(settings.getReducedMotion()).toBe(true);
});

test('saving the stream setting refreshes playback immediately without changing game audio', () => {
    const {settings, values, app} = setup();
    app.game.map = {updateStreamMusic: jest.fn()};
    settings.setStreamMusicEnabled(false);
    expect(values.get('streamMusicEnabled')).toBe('false');
    expect(app.game.map.updateStreamMusic).toHaveBeenCalledTimes(1);
    expect(app.game.audioManager.disable).not.toHaveBeenCalled();
    settings.setStreamMusicEnabled(true);
    expect(app.game.map.updateStreamMusic).toHaveBeenCalledTimes(2);
});

const visualOptions = [
    ['mobHealthBarsEnabled', 'getMobHealthBarsEnabled'], ['hitTargetIndicatorEnabled', 'getHitTargetIndicatorEnabled'],
    ['damageNumbersEnabled', 'getDamageNumbersEnabled'], ['experiencePopupsEnabled', 'getExperiencePopupsEnabled'],
    ['comboMessagesEnabled', 'getComboMessagesEnabled'], ['comboPraiseEnabled', 'getComboPraiseEnabled'],
    ['cameraShakeEnabled', 'getCameraShakeEnabled'], ['effectTimersEnabled', 'getEffectTimersEnabled']
];
test.each(visualOptions)('%s defaults on, persists off through Save Settings and restores after reopening', (key,getter) => {
    const first = setup();
    expect(first.settings[getter]()).toBe(true);
    first.elements.get(key).checked = false;
    first.settings.setSettings();
    const reopened = setup(Object.fromEntries(first.values));
    expect(reopened.settings[getter]()).toBe(false);
    expect(reopened.elements.get(key).checked).toBe(false);
    for (const [other,otherGetter] of visualOptions) if (other !== key) expect(reopened.settings[otherGetter]()).toBe(true);
});
test('new visual options default on independently of older settings and preserve saved choices', () => {
    const existing = setup({combatEffectsEnabled: 'false'});
    for (const [key, getter] of visualOptions) {
        expect(existing.settings[getter]()).toBe(true);
        expect(existing.elements.get(key).checked).toBe(true);
    }
    expect(existing.settings.getCombatEffectsEnabled()).toBe(false);
    const explicit = setup({combatEffectsEnabled: 'false', cameraShakeEnabled: 'false'});
    expect(explicit.settings.getCameraShakeEnabled()).toBe(false);
    expect(explicit.settings.getCombatEffectsEnabled()).toBe(false);
});
test('combat text preferences separate rewards, hit numbers, messages and praise from emotes and fishing', () => {
    const {settings,values,elements} = setup({comboMessagesEnabled:'false'});
    expect(elements.get('comboPraiseEnabled').disabled).toBe(true);
    expect(settings.isCombatInfoVisible('combo')).toBe(false);
    expect(settings.isCombatInfoVisible('comboPraise')).toBe(false);
    for (const type of ['xp','inflicted','received','healed','emote','fishTrait']) expect(settings.isCombatInfoVisible(type)).toBe(true);
    values.set('comboMessagesEnabled','true');values.set('comboPraiseEnabled','false');
    expect(settings.isCombatInfoVisible('combo')).toBe(true);expect(settings.isCombatInfoVisible('comboPraise')).toBe(false);
    values.set('damageNumbersEnabled','false');values.set('experiencePopupsEnabled','false');
    for (const type of ['xp','inflicted','received','healed']) expect(settings.isCombatInfoVisible(type)).toBe(false);
    for (const type of ['combo','emote','fishTrait']) expect(settings.isCombatInfoVisible(type)).toBe(true);
});

test('saving effect-timer visibility refreshes the active HUD immediately',()=>{
    const {settings,elements,app}=setup();app.consumableHud={tick:jest.fn()};
    elements.get('effectTimersEnabled').checked=false;settings.setSettings();
    expect(settings.getEffectTimersEnabled()).toBe(false);expect(app.consumableHud.tick).toHaveBeenCalledWith(expect.any(Number));
});

function listener(element,event){return element.addEventListener.mock.calls.find(([type])=>type===event)[1];}
test('settings open on Combat with exactly one selected tab and visible panel',()=>{
    const {tabs,panels}=setup();
    expect(tabs.map(tab=>tab.attributes['aria-selected'])).toEqual(['true','false','false','false']);
    expect(tabs.map(tab=>tab.tabIndex)).toEqual([0,-1,-1,-1]);
    expect(panels.map(panel=>panel.hidden)).toEqual([false,true,true,true]);
});
test('switching sections preserves pending choices and Save Settings commits every section together',()=>{
    const {tabs,panels,elements,values,options,app}=setup();
    elements.get('mobHealthBarsEnabled').checked=false;options.scrollTop=200;
    listener(tabs[1],'click')();elements.get('fullscreen').checked=false;
    listener(tabs[2],'click')();elements.get('effectTimersEnabled').checked=false;
    listener(tabs[3],'click')();elements.get('musicEnabled').checked=false;
    expect(panels.map(panel=>panel.hidden)).toEqual([true,true,true,false]);expect(options.scrollTop).toBe(0);
    expect(values.get('mobHealthBarsEnabled')).toBe('true');expect(app.toggleSettings).not.toHaveBeenCalled();
    listener(tabs[0],'click')();expect(elements.get('mobHealthBarsEnabled').checked).toBe(false);
    const event={preventDefault:jest.fn()};listener(elements.get('settingsForm'),'submit')(event);
    for(const key of ['mobHealthBarsEnabled','fullscreen','effectTimersEnabled','musicEnabled']) expect(values.get(key)).toBe('false');
    expect(event.preventDefault).toHaveBeenCalled();expect(app.toggleSettings).toHaveBeenCalledTimes(1);
});
test.each([['ArrowRight',3,0],['ArrowLeft',0,3],['Home',2,0],['End',0,3]])('%s moves section focus without leaking to game controls',(key,from,to)=>{
    const {tabs,panels}=setup(),event={key,preventDefault:jest.fn(),stopPropagation:jest.fn()};
    listener(tabs[from],'keydown')(event);
    expect(tabs[to].focus).toHaveBeenCalledTimes(1);expect(tabs[to].attributes['aria-selected']).toBe('true');
    expect(panels[to].hidden).toBe(false);expect(event.preventDefault).toHaveBeenCalled();expect(event.stopPropagation).toHaveBeenCalled();
});
test('ordinary Tab navigation remains native',()=>{
    const {tabs}=setup(),event={key:'Tab',preventDefault:jest.fn(),stopPropagation:jest.fn()};
    listener(tabs[0],'keydown')(event);expect(event.preventDefault).not.toHaveBeenCalled();
});


test('fullscreen changes persist before refitting through the shared viewport layout', () => {
    const {settings, app, values} = setup();
    const saved = [];
    app.fitGameToViewport.mockImplementation(() => saved.push(values.get('fullscreen')));
    settings.setFullscreen(false);
    settings.setFullscreen(true);
    expect(app.fitGameToViewport).toHaveBeenCalledTimes(2);
    expect(saved).toEqual(['false', 'true']);
});

test('audio defaults are balanced and a saved zero survives reopening and applying settings', () => {
    expect(setup().settings.getAudioVolumes()).toEqual({music: 1, sound: 1, ambient: 1, piano: 1});
    const {settings, elements, values, app} = setup({musicVolume: '0', soundVolume: '45', ambientVolume: '60'});
    app.game.audioManager.setVolumes = jest.fn();
    expect(settings.getAudioVolumes()).toEqual({music: 0, sound: .45, ambient: .6, piano: 1});
    const slider = elements.get('soundVolume'); slider.value = '30';
    slider.addEventListener.mock.calls.find(([event]) => event === 'input')[1]();
    expect(elements.get('soundVolumeValue').textContent).toBe('30%');
    expect(app.game.audioManager.setVolumes).toHaveBeenCalledWith({music: 0, sound: .3, ambient: .6, piano: 1});
    const piano = elements.get('pianoVolume'); piano.value = '0';
    piano.addEventListener.mock.calls.find(([event]) => event === 'input')[1]();
    expect(elements.get('pianoVolumeValue').textContent).toBe('0%');
    expect(setup(Object.fromEntries(values)).settings.getAudioVolumes()).toEqual({music: 0, sound: .3, ambient: .6, piano: 0});
    settings.setSettings(); expect(app.game.audioManager.setVolumes).toHaveBeenLastCalledWith({music: 0, sound: .3, ambient: .6, piano: 0});
});

test('saving Display keeps a local renderer preview and leaves the retired lighting preference alone', () => {
    const {app, settings, elements, values} = setup({enhancedLighting: 'false'});
    app.game.renderer = {previewEnhancedLighting: false};
    elements.get('renderShadows').checked = false;
    settings.setSettings();
    listener(elements.get('settingsForm'), 'submit')({preventDefault: jest.fn()});
    expect(elements.has('enhancedLighting')).toBe(false);
    expect(values.get('enhancedLighting')).toBe('false');
    expect(app.game.renderer.previewEnhancedLighting).toBe(false);
    const reopened = setup(Object.fromEntries(values));
    expect(reopened.settings.getRenderShadows()).toBe(false);
    expect(reopened.settings.getRenderPlayerShadow()).toBe(true);
});

test('the compact music player is opt-in and only Save persists the choice', () => {
    const {settings, app, elements, values} = setup();
    expect(elements.get('showMusicPlayer').checked).toBe(false);
    elements.get('showMusicPlayer').checked = true;
    settings.setSettings();
    expect(app.game.audioManager.enable).toHaveBeenLastCalledWith({showMusicPlayer: false});
    listener(elements.get('settingsForm'), 'submit')({preventDefault: jest.fn()});
    expect(app.game.audioManager.enable).toHaveBeenLastCalledWith({showMusicPlayer: true});
    expect(setup(Object.fromEntries(values)).elements.get('showMusicPlayer').checked).toBe(true);
});

test('reapplying unchanged mobile preferences never re-enters browser fullscreen', () => {
    const {app, settings} = setup();
    Object.assign(app, {usesMobileLayout: () => true, setBrowserFullscreen: jest.fn(), resizeUi: jest.fn()});
    settings.setFullscreen(true);
    settings.setFullscreen(false);
    settings.setFullscreen(true);
    expect(app.setBrowserFullscreen.mock.calls).toEqual([[false], [true]]);
    expect(app.resizeUi).toHaveBeenCalledTimes(2);
});

test('low graphics only changes on Save and preserves personal lighting settings across reloads', () => {
    const {settings, elements, values} = setup({renderShadows: 'true', renderPlayerShadow: 'false'});
    const toggle = elements.get('lowGraphics');
    expect(toggle.checked).toBe(false);
    toggle.checked = true;
    settings.setSettings();
    settings.resetLowGraphics();
    expect(toggle.checked).toBe(false);
    toggle.checked = true;
    settings.setSettings({savePreview: true});
    const next = setup(Object.fromEntries(values));
    expect(next.settings.getLowGraphics()).toBe(true);
    expect(next.elements.get('lowGraphics').checked).toBe(true);
    next.elements.get('lowGraphics').checked = false;
    next.settings.setSettings({savePreview: true});
    expect(next.settings.getLowGraphics()).toBe(false);
    expect(next.settings.getRenderShadows()).toBe(true);
    expect(next.settings.getRenderPlayerShadow()).toBe(false);
});
