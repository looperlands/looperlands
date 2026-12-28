define(['living-world-presets', 'sceneenvironment'], function (locations, environment) {
    const beach = locations['crystal-beach'].effects;
    const forest = locations['enchanted-forest'].effects;
    const town = locations['stormy-town'].effects;

    function loadStyles() {
        const sheet = document.createElement('link');
        sheet.rel = 'stylesheet';
        sheet.href = 'css/living-world.css';
        document.head.append(sheet);
    }

    function showWebGLStatus(worker) {
        loadStyles();
        const meter = document.createElement('div');
        meter.id = 'webgl-status';
        meter.hidden = true;
        meter.textContent = 'WebGL2 · ';
        const error = document.createElement('dialog');
        error.id = 'webgl-unavailable';
        error.setAttribute('aria-label', 'WebGL2 unavailable');
        error.textContent = 'WebGL2 unavailable. This playtest requires hardware acceleration. Play will resume when WebGL2 is available.';
        error.addEventListener('cancel', event => event.preventDefault());
        document.body.append(meter, error);
        const blockGameKeys = event => event.stopPropagation();
        worker.addEventListener('message', ({data}) => {
            if (data.type !== 'renderBackend') return;
            meter.hidden = data.backend !== 'webgl2';
            if (meter.hidden && !error.open) {
                window.addEventListener('keydown', blockGameKeys, true);
                error.showModal();
            } else if (!meter.hidden && error.open) {
                window.removeEventListener('keydown', blockGameKeys, true);
                error.close();
            }
        });
        showFrameRate(worker, meter);
    }

    function showFrameRate(worker, toolbar) {
        const counter = document.createElement('span');
        counter.id = 'preview-fps';
        counter.title = 'World frames drawn per second';
        toolbar.append(counter);
        function reset() {
            counter.textContent = '– FPS';
            worker.postMessage({type: 'measureFrameRate', enabled: !document.hidden});
        }
        worker.addEventListener('message', ({data}) => {
            if (data.type === 'rendered' && Number.isFinite(data.fps)) counter.textContent = data.fps + ' FPS';
        });
        document.addEventListener('visibilitychange', reset);
        reset();
    }

    // Scene numbers and terrain tiles are local to an atlas. Other maps can still
    // use water, light and weather effects, without inheriting Main's geometry.
    function profile(map, scene, weather) {
        const id = map.mapId === 'main' && Object.keys(locations).find(key => locations[key].sceneId === Number(scene?.id));
        const effects = {...locations[id]?.effects};
        // The blank picker follows the map cycle, including all precipitation effects.
        delete effects.rain;
        const exposed = scene?.weatherExposure !== 'indoor';
        const allowed = environment.typesForMap(map.mapId);
        if (exposed && allowed.includes('rain') && (!weather || weather === 'rain' || weather === 'storm')) {
            effects.puddles = town.puddles;
            effects.splashes = 'Rain splashes';
            if (weather !== 'rain' || id === 'stormy-town') effects.lightning = town.lightning;
        } else {
            delete effects.puddles;
            delete effects.lightning;
        }
        if (exposed && allowed.includes('snow') && (!weather || weather === 'snow' || weather === 'blizzard')) effects.snowCover = 'Settled snow';
        if (weather && weather !== 'clear') delete effects.rays;
        if (!id) {
            effects.fireflies = forest.fireflies;
            effects.windows = 'Light glow';
        }
        const wet = map.waterSurfaces?.wet.filter(area => !scene ||
            (area.x < scene.x + scene.width && area.y < scene.y + scene.height &&
             area.x + area.width > scene.x && area.y + area.height > scene.y)) || [];
        if (wet.length) Object.assign(effects, beach);
        if (!wet.some(area => area.edges?.length)) delete effects.tide;
        return {id: id || 'explore', effects, mapId: map.mapId, sceneId: scene?.id};
    }

    function playtest(game, toolbar) {
        const panel = createPanel(game);
        const toggle = document.createElement('button');
        toggle.textContent = 'Living World';
        toggle.setAttribute('aria-controls', 'living-world');
        toggle.setAttribute('aria-expanded', 'true');
        toggle.onclick = () => {
            panel.element.hidden = !panel.element.hidden;
            toggle.setAttribute('aria-expanded', String(!panel.element.hidden));
            toggle.blur();
        };
        toolbar.append(toggle);
        showFrameRate(game.renderer.worker, toolbar);
        let lastMap, lastScene, lastWeather;
        function refresh() {
            if (!game.started || !game.player || !game.localWorldTimeOverride || !game.map?.isLoaded) return;
            const scene = game.getViewScene();
            if (game.map !== lastMap) {
                const picker = document.getElementById('shadow-preview-weather');
                const allowed = environment.typesForMap(game.map.mapId);
                for (const option of picker.options) option.hidden = !!option.value && !allowed.includes(option.value);
                if (game.localPreviewWeather && !allowed.includes(game.localPreviewWeather)) {
                    game.localPreviewWeather = picker.value = '';
                }
            }
            const weather = game.localPreviewWeather;
            if (game.map !== lastMap || scene !== lastScene || weather !== lastWeather) {
                lastMap = game.map;
                lastScene = scene;
                lastWeather = weather;
                panel.show(profile(game.map, scene, weather));
            }
        }
        // Match the active scene before its first draw, even while the clock is paused.
        game.worldFx.livingWorld.refreshPreview = refresh;
        refresh();
        return {refresh};
    }

    function start(game, preview) {
        const id = preview.get('living');
        if (!Object.hasOwn(locations, id)) return false;
        const {effects, sceneId, timeOfDay} = locations[id];
        game.localPreviewHour = Number(timeOfDay.split(':')[0]);
        game.localPreviewWeather = 'clear';
        game.renderer.previewEnhancedLighting = preview.get('renderer') !== 'canvas';
        createPanel(game, id).show({effects, id, sceneId, mapId: 'main'});
        return true;
    }

    function createPanel(game, showcase) {
        const renderer = game.renderer, settings = game.app.settings;
        loadStyles();

        const panel = document.createElement('section');
        panel.id = 'living-world';
        panel.setAttribute('aria-label', 'Living World');
        const controls = document.createElement('footer');
        controls.setAttribute('aria-label', 'Effects');
        const compare = document.createElement('button');
        compare.className = 'compare';
        if (showcase) {
            panel.innerHTML = '<header><strong>Living World</strong><nav aria-label="Locations"></nav></header>';
            for (const [slug, place] of Object.entries(locations)) {
                const link = document.createElement('a');
                link.textContent = place.label;
                link.href = '/parallax/play/' + slug;
                if (slug === showcase) link.setAttribute('aria-current', 'page');
                panel.querySelector('nav').append(link);
            }
            panel.querySelector('header').append(compare);
            showFrameRate(renderer.worker, panel.querySelector('header'));
        }
        panel.append(controls);
        // Keep the user's mix across an A/B comparison without writing any game preferences.
        const enabled = new Map(), buttons = new Map();
        enabled.set('windows', Boolean(showcase) || settings.getEmissiveGlowEnabled());
        let bypass = false, current, gpu = renderer.previewEnhancedLighting !== false;
        function update() {
            if (!current) return;
            const state = {};
            for (const [key, button] of buttons) {
                button.disabled = !gpu && (key === 'heat' || key === 'currents');
                button.title = button.disabled ? 'Requires WebGL2' : '';
                state[key] = !bypass && !button.disabled && enabled.get(key);
                button.setAttribute('aria-pressed', String(state[key]));
            }
            const active = Object.values(state).some(Boolean);
            compare.textContent = active ? 'FX on' : 'FX off';
            compare.setAttribute('aria-pressed', String(active));
            renderer.waterEffects = buttons.has('autoSkip') ? state : undefined;
            if (bypass) game.stoneSkipping.cancel();
            if ('rain' in state) game.localPreviewWeather = state.rain ? 'storm' : 'clear';
            // Keep ground effects as the sky clears, including their individual toggles.
            for (const key of ['puddles', 'snowCover', 'lightning', 'splashes']) {
                state[key] ??= !bypass && enabled.get(key) !== false;
            }
            if ('windows' in state && settings.getEmissiveGlowEnabled() !== state.windows) {
                settings.setEmissiveGlowPreview(state.windows);
            }
            // Extra reflections are painted at the cottage. Elsewhere only toggle the map's own lights.
            if (current.id !== 'stormy-town') delete state.windows;
            game.worldFx.livingWorld.preview(renderer, {...state, mapId: current.mapId, sceneId: current.sceneId});
        }
        compare.onclick = () => {
            if (![...buttons.keys()].some(key => enabled.get(key))) {
                for (const key of buttons.keys()) enabled.set(key, true);
                bypass = false;
            } else bypass = !bypass;
            update();
        };
        function show(place) {
            if (current?.id !== place.id) enabled.set('fireflies', place.id === 'enchanted-forest');
            current = place;
            panel.dataset.location = place.id;
            controls.replaceChildren();
            if (!showcase) controls.append(compare);
            buttons.clear();
            for (const [key, label] of Object.entries(place.effects)) {
                const button = document.createElement('button');
                button.textContent = label;
                if (!enabled.has(key)) enabled.set(key, true);
                button.onclick = () => {
                    if (bypass) for (const other of buttons.keys()) enabled.set(other, false);
                    bypass = false;
                    enabled.set(key, !enabled.get(key));
                    update();
                };
                buttons.set(key, button);
                controls.append(button);
            }
            if (buttons.has('autoSkip')) controls.append(launch);
            update();
        }
        renderer.worker.addEventListener('message', ({data}) => {
            if (data.type !== 'renderBackend') return;
            gpu = data.backend === 'webgl2';
            if (buttons.has('heat')) update();
        });
        const launch = document.createElement('button');
        launch.className = 'skip';
        launch.textContent = 'Skip stone';
        launch.title = 'Shift-click the water to aim the first bounce';
        function cast(target) {
            if (!game.started || !game.player) return;
            if (!game.stoneSkipping.cast(target)) return game.showNotification('Aim at nearby water');
            bypass = false;
            update();
        }
        launch.onclick = () => cast();
        const canvas = renderer.forecanvas;
        for (const type of ['mousedown', 'mouseup', 'click']) {
            window.addEventListener(type, event => {
                if (!buttons.has('autoSkip') || event.target !== canvas || !event.shiftKey || event.button !== 0) return;
                event.stopImmediatePropagation();
                event.preventDefault();
                if (type !== 'click') return;
                const rect = canvas.getBoundingClientRect();
                cast({
                    x: renderer.camera.x + (event.clientX - rect.left) * canvas.width / rect.width / renderer.scale,
                    y: renderer.camera.y + (event.clientY - rect.top) * canvas.height / rect.height / renderer.scale
                });
            }, true);
        }
        for (const type of ['click', 'mousemove', 'touchstart', 'keydown']) {
            panel.addEventListener(type, event => {
                event.stopPropagation();
                if (event.type === 'click' && event.detail) event.target.blur();
            });
        }
        document.body.append(panel);
        return {element: panel, show};
    }
    return {start, playtest, profile, showWebGLStatus, showFrameRate};
});
