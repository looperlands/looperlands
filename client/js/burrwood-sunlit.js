define(['burrwood-sunlit-views', 'living-world'], function (views, world) {
    function start(game, toolbar, preview) {
        const renderer = game.renderer;
        const sheet = document.createElement('link');
        sheet.rel = 'stylesheet';
        sheet.href = 'css/burrwood-sunlit.css';
        document.head.append(sheet);
        const get = id => document.getElementById(id);
        const clock = get('shadow-preview-clock'), slider = get('shadow-preview-time');
        const weather = get('shadow-preview-weather'), backend = get('renderer-preview');
        const hour = preview.get('hour');
        if (/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(hour)) {
            const [h, m] = hour.split(':').map(Number);
            game.localPreviewHour = h + m / 60;
        }
        renderer.registerExtension('burrwood-meadow-worker.js');
        renderer.registerExtension('burrwood-sunlit-worker.js');

        const panel = document.createElement('div');
        panel.innerHTML = `
            <div class="sunlit-modes" role="group" aria-label="Burrwood rendering">
                <button data-mode="original">Original</button>
                <button data-mode="split">Split</button>
                <button data-mode="sunlit">Sunlit</button>
                <button id="sunlit-menu" aria-label="Playtest settings" aria-controls="sunlit-options" aria-expanded="false">
                    <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" aria-hidden="true">
                        <path d="M2 6h4m5 0h7M2 14h8m5 0h3"/><circle cx="8.5" cy="6" r="2.3"/><circle cx="12.5" cy="14" r="2.3"/>
                    </svg>
                </button>
            </div>
            <div id="sunlit-options" hidden>
                <div class="sunlit-title">Burrwood</div>
                <select id="sunlit-view" aria-label="Start at viewpoint"></select>
                <div class="sunlit-row" id="sunlit-sky"></div>
                <div class="sunlit-row" id="sunlit-effects" role="group" aria-label="Sunlit effects">
                    <button data-effect="light">Light</button>
                    <button data-effect="meadow">Meadow</button>
                </div>
                <div class="sunlit-row">
                    <span id="sunlit-water-label">Water tint</span>
                    <input type="range" id="sunlit-water" aria-labelledby="sunlit-water-label" min="0" max="100" step="5" value="0">
                    <output for="sunlit-water" id="sunlit-strength"></output>
                </div>
            </div>`;
        toolbar.append(panel);
        toolbar.classList.add('sunlit');
        toolbar.setAttribute('aria-label', 'Burrwood playtest');
        document.body.append(toolbar);
        const picker = get('sunlit-view'), menu = get('sunlit-menu'), options = get('sunlit-options');
        const water = get('sunlit-water'), strength = get('sunlit-strength');
        water.value = preview.get('waterTint') || '0';
        world.showFrameRate(renderer.worker, panel.querySelector('.sunlit-title'));
        options.insertBefore(clock, get('sunlit-sky'));
        get('sunlit-sky').append(weather, backend);
        weather.setAttribute('aria-label', 'Weather');
        clock.prepend(get('time'));
        for (const [id, point] of Object.entries(views)) picker.add(new Option(point.label, id));
        picker.value = preview.get('sunlit');
        picker.onchange = () => {
            const params = new URLSearchParams({weather: weather.value, renderer: renderer.previewEnhancedLighting ? 'webgl2' : 'canvas'});
            if (water.valueAsNumber) params.set('waterTint', water.value);
            if (game.localPreviewHour !== undefined) {
                const minute = slider.valueAsNumber;
                params.set('time', [Math.floor(minute / 60), minute % 60].map(n => String(n).padStart(2, '0')).join(':'));
            }
            location.assign('/parallax/play/' + picker.value + '?' + params);
        };
        menu.onclick = () => {
            options.hidden = !options.hidden;
            menu.setAttribute('aria-expanded', String(!options.hidden));
        };

        // Keep the handle separate from the playfield's pointer events. Only its grip consumes input.
        const rule = document.createElement('div');
        rule.id = 'sunlit-divider';
        rule.innerHTML = '<div role="slider" tabindex="0" aria-label="Original portion" aria-valuemin="5" aria-valuemax="95">‹ ›</div>';
        get('canvas').append(rule);
        const grip = rule.firstChild;
        const modes = panel.querySelectorAll('[data-mode]'), effects = panel.querySelectorAll('[data-effect]');
        let mode = 'sunlit', split = 50;
        const mix = {light: true, meadow: true};
        function update() {
            const on = mode !== 'original';
            water.disabled = !on;
            strength.value = water.value + '%';
            renderer.setExtensionData('burrwood-sunlit', on ? {
                ...mix, water: water.valueAsNumber / 100, split: mode === 'split' ? split / 100 : 0
            } : null);
            renderer.setExtensionData('burrwood-meadow', on && mix.meadow ? {} : null);
            for (const button of modes) button.setAttribute('aria-pressed', String(mode === button.dataset.mode));
            for (const button of effects) {
                button.disabled = !on;
                button.setAttribute('aria-pressed', String(mix[button.dataset.effect]));
            }
            rule.hidden = mode !== 'split';
            rule.style.left = split + '%';
            grip.setAttribute('aria-valuenow', String(split));
        }
        water.oninput = update;
        water.onpointerup = () => water.blur();
        water.onkeydown = event => event.stopPropagation();
        for (const button of modes) button.onclick = () => {mode = button.dataset.mode; update();};
        for (const button of effects) button.onclick = () => {
            const key = button.dataset.effect;
            mix[key] = !mix[key];
            update();
        };

        function move(value) {
            split = Math.max(5, Math.min(95, Math.round(value)));
            update();
        }
        grip.onpointerdown = event => {
            // Keep game input active after a drag. Tab still focuses the accessible slider.
            event.preventDefault();
            event.stopPropagation();
            grip.setPointerCapture(event.pointerId);
        };
        grip.onlostpointercapture = () => grip.blur();
        grip.onpointermove = event => {
            if (!grip.hasPointerCapture(event.pointerId)) return;
            const rect = renderer.background.getBoundingClientRect();
            move(100 * (event.clientX - rect.left) / rect.width);
        };
        grip.onkeydown = event => {
            if (!['ArrowLeft', 'ArrowRight'].includes(event.key)) return;
            event.preventDefault();
            move(split + (event.key === 'ArrowLeft' ? -2 : 2));
        };
        for (const type of ['mousedown', 'mousemove', 'mouseup', 'click', 'touchstart', 'touchmove', 'touchend', 'keydown']) {
            grip.addEventListener(type, event => event.stopPropagation());
        }
        for (const type of ['mousedown', 'touchmove', 'touchend']) toolbar.addEventListener(type, event => event.stopPropagation());
        toolbar.addEventListener('click', event => {
            if (event.detail) event.target.closest('button')?.blur();
        });
        slider.addEventListener('pointerup', () => slider.blur());
        weather.addEventListener('change', () => weather.blur());
        function fit() {
            const viewport = window.visualViewport;
            const scale = Math.min(1, viewport?.scale || 1);
            toolbar.style.zoom = String(1 / scale);
            toolbar.style.setProperty('--room', Math.round((viewport?.height || innerHeight) * scale) + 'px');
        }
        (window.visualViewport || window).addEventListener('resize', fit);
        fit();
        update();
        // A winter event can have already left snow on the ground by the time the
        // local clock arrives. Give both sides the same dry start in clear weather.
        const living = game.worldFx.livingWorld;
        let currentScene, currentWeather;
        function refresh() {
            if (!game.localWorldTimeOverride || !game.map?.isLoaded || !game.player) return;
            toolbar.classList.add('ready');
            const scene = game.getViewScene();
            if (scene === currentScene && weather.value === currentWeather) return;
            currentScene = scene;
            currentWeather = weather.value;
            living.preview(renderer, {mapId: game.map.mapId, sceneId: scene?.id, snowCover: !currentWeather || ['snow', 'blizzard'].includes(currentWeather)});
        }
        living.refreshPreview = refresh;
        refresh();
        return {refresh};
    }
    return {start};
});
