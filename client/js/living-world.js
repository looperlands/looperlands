define(['living-world-presets'], function (locations) {
    function start(game, preview) {
        const id = preview.get('living');
        if (!Object.hasOwn(locations, id)) return false;
        const {effects, sceneId, timeOfDay} = locations[id];
        const renderer = game.renderer, settings = game.app.settings;
        const beach = id === 'crystal-beach';
        game.localPreviewHour = Number(timeOfDay.split(':')[0]);
        game.localPreviewWeather = 'clear';
        renderer.previewEnhancedLighting = preview.get('renderer') !== 'canvas';
        const sheet = document.createElement('link');
        sheet.rel = 'stylesheet';
        sheet.href = 'css/living-world.css';
        document.head.append(sheet);

        const panel = document.createElement('section');
        panel.id = 'living-world';
        panel.dataset.location = id;
        panel.setAttribute('aria-label', 'Living World');
        panel.innerHTML = `
            <header><strong>Living World</strong><nav aria-label="Locations"></nav>
                <button class="compare" aria-pressed="false">FX on</button></header>
            <footer aria-label="Effects"></footer>`;
        const controls = panel.querySelector('footer');
        const compare = panel.querySelector('.compare');
        for (const [slug, place] of Object.entries(locations)) {
            const link = document.createElement('a');
            link.textContent = place.label;
            link.href = '/parallax/play/' + slug;
            if (slug === id) link.setAttribute('aria-current', 'page');
            panel.querySelector('nav').append(link);
        }
        // Keep the user's mix across an A/B comparison without writing any game preferences.
        const enabled = new Set(Object.keys(effects)), buttons = new Map();
        let bypass = false;
        if (!beach) renderer.registerExtension('living-world-worker.js');
        function update() {
            const state = {};
            for (const [key, button] of buttons) {
                state[key] = !bypass && !button.disabled && enabled.has(key);
                button.setAttribute('aria-pressed', String(state[key]));
            }
            const active = Object.values(state).some(Boolean);
            compare.textContent = active ? 'FX on' : 'FX off';
            compare.setAttribute('aria-pressed', String(active));
            if (beach) {
                renderer.waterEffects = state;
                if (bypass) game.stoneSkipping.cancel();
            } else {
                if ('rain' in state) game.localPreviewWeather = state.rain ? 'rain' : 'clear';
                if ('windows' in state) settings.setEmissiveGlowPreview(state.windows);
                const data = bypass ? null : {...state, sceneId};
                renderer.setExtensionData('living-ground', data);
                renderer.setExtensionData('living-air', data);
                if ('heat' in state) renderer.setExtensionData('living-magma', data);
            }
        }
        compare.onclick = () => {
            if (!enabled.size) {
                for (const key of buttons.keys()) enabled.add(key);
                bypass = false;
            } else bypass = !bypass;
            update();
        };
        for (const [key, label] of Object.entries(effects)) {
            const button = document.createElement('button');
            button.textContent = label;
            button.onclick = () => {
                if (bypass) enabled.clear();
                bypass = false;
                if (enabled.has(key)) enabled.delete(key);
                else enabled.add(key);
                update();
            };
            buttons.set(key, button);
            controls.append(button);
        }
        if (buttons.has('heat')) renderer.worker.addEventListener('message', ({data}) => {
            if (data.type !== 'renderBackend') return;
            for (const key of ['heat', 'currents']) {
                const button = buttons.get(key);
                button.disabled = data.backend !== 'webgl2';
                button.title = button.disabled ? 'Requires WebGL2' : '';
            }
            update();
        });
        if (beach) {
            const launch = document.createElement('button');
            launch.className = 'skip';
            launch.textContent = 'Skip stone';
            launch.title = 'Shift-click the water to aim the first bounce';
            controls.append(launch);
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
                    if (event.target !== canvas || !event.shiftKey || event.button !== 0) return;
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
        }
        for (const type of ['click', 'mousemove', 'touchstart', 'keydown']) {
            panel.addEventListener(type, event => {
                event.stopPropagation();
                if (event.type === 'click' && event.detail) event.target.blur();
            });
        }
        document.body.append(panel);
        update();
        return true;
    }
    return {start};
});
