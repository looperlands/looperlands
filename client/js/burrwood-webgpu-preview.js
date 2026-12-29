// Local playtest only. All controls are transient and leave player settings untouched.
define(function () {
    const places = {
        heron: 'The Heron Steps', trail: 'Trout Run', mere: 'Sundew Mere', square: 'Stump Square',
        falls: 'Seven Falls', orchard: 'Cinder Orchard', grove: 'Glowcap Basin'
    };

    function start(game, query) {
        const {renderer} = game, worker = renderer.worker;
        game.localPreviewWeather = 'clear';
        game.localPreviewHour = 12;
        renderer.previewEnhancedLighting = true;
        const state = {enabled: true, cast: 0, target: null, aim: null, elements: 0};
        const root = document.createElement('section');
        root.id = 'burrwood-gpu';
        root.setAttribute('aria-label', 'Burrwood graphics playtest');
        const style = document.createElement('link');
        style.rel = 'stylesheet';
        style.href = 'css/burrwood-webgpu.css';
        document.head.append(style);
        root.innerHTML = `
            <div class="gpu-controls">
              <button type="button" class="gpu-power" aria-pressed="true" title="Compare with the standard game (G)">
                <span class="gpu-gem"></span><span class="gpu-name">Starting GPU</span><kbd>G</kbd>
              </button>
              <span class="gpu-rate" title="Completed world draws per second"></span>
              <select aria-label="Start a fresh local session" class="gpu-spot" title="Start a fresh local game here"></select>
              <select aria-label="Light and weather" class="gpu-sky">
                <option value="night">Moonlight</option><option value="dawn">Sunrise</option>
                <option value="day">Daylight</option><option value="storm">Storm</option>
              </select>
              <select aria-label="Summon spirit" class="gpu-palette">
                <option value="0">Moonmoth</option><option value="1">Firebird</option>
                <option value="2">Lotus</option>
              </select>
              <button type="button" class="gpu-cast" disabled title="Aim with your pointer and press Q"><span>✦</span> Starfall <kbd>Q</kbd></button>
            </div>
            <button type="button" class="gpu-fold" aria-label="Collapse controls" aria-expanded="true">−</button>
            <div class="gpu-notice" hidden role="status"></div>`;
        document.body.append(root);
        const get = name => root.querySelector('.gpu-' + name);
        const power = get('power'), cast = get('cast'), spot = get('spot'), sky = get('sky');
        const fold = get('fold'), rate = get('rate'), palette = get('palette');
        let status, registered, currentMap, lastScene;
        sky.value = ['grove', 'orchard', 'lamps', 'kite'].includes(query.get('spot')) ? 'night' : 'day';
        if (query.get('spot') === 'orchard') state.elements = 1;
        if (query.get('spot') === 'mere') state.elements = 2;
        palette.value = String(state.elements);
        const sync = () => renderer.setExtensionData('burrwood-webgpu', state);
        if (query.get('landscape') === '1') Object.assign(places, {
            woodland: 'Stump Woods', brook: 'Heron Brook', pads: 'Lily Pond'
        });
        const stops = query.get('stops')?.split(',');
        if (stops) Object.assign(places, {
            dam: 'Toothmark Dam', lamps: 'Oak Lanterns', dock: 'Heron Dock', kite: 'Kite Crossing'
        });
        for (const [id, label] of Object.entries(places)) {
            if (!stops || stops.includes(id)) spot.add(new Option(label, id));
        }
        spot.value = query.get('spot') || 'falls';
        spot.onchange = () => { if (Object.hasOwn(places, spot.value)) location.assign('/gpu/' + spot.value); };
        function updateWeather() {
            game.localPreviewHour = {night: 21.5, dawn: 6.25, day: 12, storm: 20}[sky.value];
            game.localPreviewWeather = sky.value === 'storm' ? 'storm' : 'clear';
            const gpuGround = state.enabled && status?.phase === 'active' && game.map.mapId === 'burrwood';
            game.worldFx.livingWorld.preview(renderer, {
                mapId: game.map.mapId, sceneId: lastScene, snowCover: false, puddles: !gpuGround
            });
            game.app.updateClockDisplay();
        }
        sky.onchange = () => { updateWeather(); sky.blur(); };
        palette.onchange = () => { state.elements = Number(palette.value); strike(); palette.blur(); };
        fold.onclick = () => {
            const closed = root.classList.toggle('collapsed');
            fold.textContent = closed ? '✦' : '−';
            fold.setAttribute('aria-expanded', String(!closed));
            fold.setAttribute('aria-label', closed ? 'Show WebGPU controls' : 'Collapse controls');
        };
        function updateStatus() {
            const ready = status?.phase === 'active', off = !state.enabled;
            power.setAttribute('aria-pressed', String(!off && ready));
            get('name').textContent = off ? 'Original' : ready ? 'WebGPU' :
                status?.phase === 'failed' ? 'Unavailable' : 'Starting GPU';
            cast.disabled = !ready || off || !game.started || game.map?.mapId !== 'burrwood' || game.app.settings.getReducedMotion();
            palette.disabled = off || !ready;
            power.title = ready ? 'Switch terrain renderer (G) · ' + status.adapter + ' · ' +
                status.trees.toLocaleString() + ' trees across Burrwood' : 'Switch terrain renderer (G)';
            const notice = get('notice');
            notice.textContent = off ? '' : status?.phase === 'failed' ? status.reason + ' · Standard rendering is active.' :
                game.app.settings.getReducedMotion() ? 'Reduced motion is on. Starfall is paused.' :
                game.started && game.map?.mapId !== 'burrwood' ? 'Return to Burrwood for WebGPU effects.' : '';
            notice.hidden = !notice.textContent;
        }
        power.onclick = () => {
            state.enabled = !state.enabled;
            sync();
            if (currentMap) updateWeather();
            updateStatus();
        };
        function strike(point) {
            if (cast.disabled || !game.player || game.player.isDead) return;
            state.target = point || {x: game.player.x + 8, y: game.player.y + 11};
            state.cast++;
            sync();
        }
        cast.onclick = () => strike();
        for (const kind of ['pointerdown', 'mousedown', 'click', 'mousemove', 'touchstart', 'touchend', 'keydown']) {
            root.addEventListener(kind, e => e.stopPropagation());
        }
        root.addEventListener('click', e => { if (e.target.closest('button')) e.target.closest('button').blur(); });
        const canvas = renderer.canvas;
        document.addEventListener('pointermove', event => {
            if (event.pointerType === 'touch' || !game.started) return;
            const bounds = canvas.getBoundingClientRect();
            const x = (event.clientX - bounds.left) / bounds.width, y = (event.clientY - bounds.top) / bounds.height;
            if (x >= 0 && x < 1 && y >= 0 && y < 1) state.aim = {x, y};
            else state.aim = null;
        }, {passive: true});
        document.addEventListener('keydown', e => {
            if (e.repeat || e.altKey || e.ctrlKey || e.metaKey || e.defaultPrevented || !game.started ||
                e.target.closest('textarea,input,button,select,[contenteditable="true"]') ||
                game.app.menuNavigation?.activePanel() || game.app.menuNavigation?.isSuspended() ||
                document.querySelector('#dialogue-popup.active,#minigame.active')) return;
            if (e.code === 'KeyG') power.click();
            if (e.code !== 'KeyQ') return;
            const p = state.aim;
            strike(p && {x: renderer.camera.x + p.x * canvas.width / renderer.scale,
                y: renderer.camera.y + p.y * canvas.height / renderer.scale});
        });
        worker.addEventListener('message', ({data}) => {
            if (data.type === 'rendered' && Number.isFinite(data.fps)) rate.textContent = data.fps + ' fps';
            if (data.type !== 'burrwoodGPU') return;
            status = data;
            if (currentMap) updateWeather();
            updateStatus();
        });
        function measure() {worker.postMessage({type: 'measureFrameRate', enabled: !document.hidden});}
        document.addEventListener('visibilitychange', measure);
        measure();
        function follow() {
            if (game.started && game.map?.isLoaded && game.player) {
                if (!registered) {
                    registered = true;
                    // Register last so we receive the garden, moving river and terrain props.
                    renderer.registerExtension('burrwood-webgpu-worker.js');
                    sync();
                }
                const scene = game.getViewScene()?.id;
                if (game.map !== currentMap || scene !== lastScene) {
                    if (currentMap !== game.map && game.map.mapId === 'burrwood') {
                        const {width, height, renderedWater, data, high} = game.map;
                        // Keep the ordered runs so narrow currents can override a larger lake.
                        const channels = renderedWater.wet.map(({x, y, width, rows, flow}) => ({x, y, width, rows, flow}));
                        const {x, y, width: w, height: h} = game.map.scenes[4];
                        // The square's middle street runs between the two wooded approaches.
                        const village = [x + 8, y + 32, x + w - 8, y + h - 36];
                        const basin = game.map.scenes[405];
                        worker.postMessage({type: 'burrwoodGPULandscape', width, height, data, high, channels,
                            village, basin: {x: basin.x, y: basin.y, width: basin.width, height: basin.height}});
                    }
                    currentMap = game.map;
                    lastScene = scene;
                    updateWeather();
                    updateStatus();
                }
                if (cast.disabled !== (!state.enabled || status?.phase !== 'active' || game.map.mapId !== 'burrwood' ||
                    game.app.settings.getReducedMotion())) updateStatus();
            }
            setTimeout(follow, 250);
        }
        follow();
    }
    return {start};
});
