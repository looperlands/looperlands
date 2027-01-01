// Local playtest tools. The badge follows the backend that actually presented.
define(function () {
    const places = {
        plumpetal: 'Petal’s dormice', plumgate: 'Blossom trail', plumforest: 'Plum Forest', plumpool: 'Plum Forest pond',
        plum: 'Stump plum', plumpond: 'Briarberry plum', plumrun: 'Trout Run plums', plumfalls: 'Seven Falls plum',
        square: 'Stump Square', toothmark: 'Dam spillway', windows: 'Clubhouse windows', clubhouse: 'The Long Table',
        shrubs: 'Village shrubs', bracken: 'Autumn shrubs',
        lamps: 'Village lights', campfire: 'Campfire', autumn: 'Autumn fire',
        glen: 'Stag clearing', bank: 'Drinking deer', briar: 'Briarberry butterflies', hollow: 'Firefly hollow',
        siphon: 'The Siphon', run: 'Trout Run bend', crown: 'Crown Post', yard: 'Flying Yard',
        lower: 'Lower falls', upside: 'The Upside Down', crossing: 'Sky Trail', pool: 'West puddles',
        log: 'Fallen oak', rookery: 'The Rookery', spring: 'Heron springs', koi: 'Koi shallows',
        woodland: 'Woodland', heron: 'The Heron Steps', jetty: 'Heron jetty',
        dam: 'Pike’s Dam', dock: 'The docks', brook: 'Brook', kite: 'Kite field', pads: 'Lily pads',
        mere: 'Sundew Mere', falls: 'Seven Falls', cascade: 'Upper falls', pier: 'Falls pier', trail: 'Trout Run', orchard: 'Cinder Orchard', grove: 'Glowcap Basin'
    };
    const skies = {day: 12, dawn: 6.25, sunrise: 6.5, morning: 8.5, afternoon: 15.5, dusk: 17.5, night: 21.5, rain: 14, rainnight: 21.5, clearing: 15, storm: 20, snow: 11};
    const surfaceModes = ['Surfaces off', 'Surfaces on', 'Materials', 'Normals'];
    const followModes = ['smooth', 'ahead'];
    const materials = {
        Grass:'#80bd58', Dirt:'#ca8a53', Stone:'#969fbc', Wood:'#ad5f33', Leaves:'#218461', Plants:'#9fe85d',
        Metal:'#b5e9f2', Glass:'#ffe281', Cloth:'#d9689a', Water:'#289adf', Bark:'#693e31', Lava:'#ff6638'
    };
    const original = backend => backend === 'webgl2' ? 'Original · WebGL2' : 'Original · 2D';
    function metrics(samples) {
        const times = samples.map(s => s[1]).sort((a,b) => a - b);
        const intervals = samples.slice(1).map((s, i) => s[0] - samples[i][0]).sort((a,b) => a - b);
        const p95 = values => values[Math.ceil(values.length * .95) - 1].toFixed(1);
        return [(intervals.length * 1000 / (samples.at(-1)[0] - samples[0][0])).toFixed(1),
            (times.reduce((a,b) => a + b, 0) / times.length).toFixed(2), p95(times), p95(intervals)];
    }

    // Each entry is [worker end, worker duration, optional native counters].
    // Readbacks belong to their sampled frame. A missing measurement is not a zero.
    function gpuMetrics(samples) {
        const frames = samples.map(sample => sample[2]).filter(Boolean);
        if (!frames.length) return;
        const mean = values => values.reduce((sum,n) => sum + n, 0) / values.length;
        const counts = ['draws','quads','uploads'].map(key => mean(frames.map(f => f[key])).toFixed(1));
        const values = new Map();
        for (const frame of frames) {
            for (const [label, ms] of Object.entries(frame.passes || {})) {
                if (!values.has(label)) values.set(label, []);
                values.get(label).push(ms);
            }
        }
        const passes = Array.from(values, ([label, times]) => [label, mean(times).toFixed(3), times.length]);
        return {counts, passes};
    }

    function showProfile(notice, name, profile) {
        if (!profile) return;
        const {counts, passes} = profile;
        const details = document.createElement('details');
        const summary = document.createElement('summary');
        summary.textContent = name + ' · mean per frame · ' + counts[0] + ' draws · ' +
            counts[1] + ' quads · ' + counts[2] + ' image uploads';
        details.append(summary);
        if (!passes.length) details.append('GPU timestamps unsupported or no samples returned.');
        else {
            const table = document.createElement('table');
            for (const row of [['GPU pass','Mean ms','Samples'], ...passes]) {
                const tr = table.insertRow();
                for (const value of row) tr.insertCell().textContent = value;
            }
            details.append(table);
        }
        notice.append(details);
    }

    function start(game, query) {
        const {webgpu: comparison, worker} = game.renderer;
        const surfaces = query.get('surfaces') === '1';
        const world = query.has('simulation');
        const general = !query.has('spot') && !surfaces && !world;
        const state = {enabled: !comparison.error && query.get('art') !== 'original', cast: 0, elements: 0};
        if (!general) {
            const landscape = game.worldFx.burrwoodGPU;
            landscape.preview = state;
            if (landscape.map) game.renderer.setExtensionData('burrwood-webgpu', state);
        }
        const style = document.createElement('link');
        style.rel = 'stylesheet';
        style.href = 'css/burrwood-webgpu.css';
        document.head.append(style);
        const root = document.createElement('section');
        root.id = 'burrwood-gpu';
        if (surfaces) root.className = 'surface-preview';
        if (world) root.className = 'world-preview';
        root.setAttribute('aria-label', 'World renderer comparison');
        root.innerHTML = `
            <div class="gpu-controls">
              <button class="gpu-power" title="Switch renderer without moving (G)">
                <span class="gpu-gem"></span><span class="gpu-name">Loading</span><kbd>G</kbd>
              </button>
              <span class="gpu-rate" title="Live frame rate and mean worker time"></span>
              ${world ? `<button class="gpu-world" aria-keyshortcuts="V" title="Toggle the selected effects without moving (V)">
                <span class="gpu-variant"></span><kbd>V</kbd>
              </button>
              <select class="gpu-isolate" aria-label="Simulation to compare">
                <option value="all">All effects</option><option value="weather">Weather only</option>
                <option value="foliage">Wind, trees &amp; foliage</option>
                <option value="lanterns">Lanterns only</option>
                <option value="waves">Waves &amp; waterfalls</option><option value="light">Sunlight &amp; windows</option>
                <option value="fauna">Insects &amp; animals</option>
                <option value="birds">Birds only</option>
              </select>` : ''}
              ${surfaces ? `<button class="gpu-surfaces" aria-keyshortcuts="Y">
                <span class="gpu-surface-label"></span><kbd>Y</kbd>
              </button>
              <select class="gpu-camera" aria-label="Camera" aria-keyshortcuts="L"
                title="Press L to cycle camera modes. Smooth follow eases into movement. Look ahead shows more of the path.">
                <option value="standard">Standard</option>
                <option value="smooth">Smooth follow</option>
                <option value="ahead">Look ahead</option>
                <option value="wide">Wide view</option>
              </select><kbd class="gpu-camera-key">L</kbd>` : ''}
              <select class="gpu-art" aria-label="Artwork on both renderers">
                <option value="main">Main artwork</option><option value="original">Original art</option>
              </select>
              <select aria-label="Start at a location in a fresh session" class="gpu-spot"></select>
              <select aria-label="Time and weather" class="gpu-sky">
                <option value="dawn">Dawn</option><option value="morning">Morning</option>
                <option value="day">Day</option><option value="afternoon">Afternoon</option>
                <option value="dusk">Dusk</option><option value="night">Moonlight</option>
                <option value="rain">Rain</option><option value="storm">Storm</option><option value="snow">Snow</option>
              </select>
              <button class="gpu-test">Benchmark</button>
              <div class="gpu-notice" role="status" hidden></div>
              ${surfaces ? `<div class="gpu-legend" aria-label="Surface materials" hidden>
                ${Object.entries(materials).map(([name, color]) => `<span style="--swatch:${color}">${name}</span>`).join('')}
              </div>` : ''}
            </div>
            <button class="gpu-fold" aria-expanded="true" aria-label="Collapse controls">−</button>`;
        document.body.append(root);
        const get = name => root.querySelector('.gpu-' + name);
        const power = get('power'), sky = get('sky'), spot = get('spot'), fold = get('fold');
        const test = get('test'), notice = get('notice'), art = get('art');
        const surface = get('surfaces'), legend = get('legend'), camera = get('camera');
        const toggle = get('world'), isolate = get('isolate');
        if (general) {
            for (const control of [art, spot, sky]) control.style.display = 'none';
        }
        let baseline = query.get('baseline') === '1';
        function applySimulation() {
            game.renderer.simulation = baseline ? null : {focus:isolate.value, clearing:sky.value === 'clearing'};
            game.renderer.surfaceClick = null;
        }
        if (world) {
            test.title = 'Measure WebGPU with and without the selected effects';
            isolate.value = query.get('simulation');
            if (!isolate.value) isolate.value = 'all';
            sky.add(new Option('Sunrise · 06:30', 'sunrise'));
            sky.add(new Option('After rain', 'clearing'));
            sky.add(new Option('Night rain', 'rainnight'));
            toggle.onclick = () => {baseline = !baseline; applySimulation(); refresh();};
            isolate.onchange = () => {
                isolate.blur();
                baseline = false;
                if (['birds','fauna'].includes(isolate.value) && ['rain','storm','snow','rainnight','night'].includes(sky.value)) {
                    sky.value = 'day';
                }
                weather();
                refresh();
            };
        }
        const cameraHelp = camera?.title;
        let mobileLayout, pausedReason;
        function showCameraStatus() {
            const reason = !followModes.includes(game.renderer.cameraMode) ? '' :
                game.app.settings.getReducedMotion() ? 'Reduced motion is on.' :
                !game.canUseCenteredCamera() ? 'Centered camera is off.' : '';
            if (reason === pausedReason) return;
            pausedReason = reason;
            camera.title = reason || cameraHelp;
            for (const option of camera.options) {
                if (followModes.includes(option.value)) option.label = option.text + (reason ? ' (paused)' : '');
            }
        }
        function applyCamera() {
            const {renderer} = game;
            mobileLayout = renderer.mobile;
            const wasWide = renderer.cameraMode === 'wide';
            renderer.cameraMode = root.hidden || mobileLayout ? undefined : camera.value;
            showCameraStatus();
            if (wasWide !== (renderer.cameraMode === 'wide')) game.app.resizeUi();
        }
        if (surfaces) {
            game.renderer.surfaceMode = ['0', '2', '3'].includes(query.get('mode')) ? Number(query.get('mode')) : 1;
            sky.add(new Option('Night rain', 'rainnight'));
            camera.value = query.get('camera');
            if (!camera.value) camera.value = query.get('wide') === '1' ? 'wide' : 'smooth';
            applyCamera();
            camera.onchange = () => {
                camera.blur();
                applyCamera();
                refresh();
            };
            surface.onclick = () => {
                game.renderer.surfaceMode = (game.renderer.surfaceMode + 1) % surfaceModes.length;
                refresh();
            };
        }
        art.value = state.enabled ? 'main' : 'original';
        get('rate').style.minWidth = '124px';
        for (const [id, label] of Object.entries(places)) spot.add(new Option(label, id));
        spot.value = query.get('spot');
        sky.value = query.get('sky');
        if (!sky.value) sky.value = ['lamps', 'campfire'].includes(spot.value) ? 'night' : 'day';
        function choices(params) {
            params.set('sky', sky.value);
            params.set('art', art.value);
            if (world) {
                params.set('simulation',isolate.value);
                params.set('baseline',baseline ? '1' : '0');
            }
            if (surfaces) {
                params.set('mode', game.renderer.surfaceMode);
                params.set('wide', camera.value === 'wide' ? '1' : '0');
                if (camera.value !== 'wide') params.set('camera', camera.value);
                else params.delete('camera');
            }
            return params;
        }
        spot.onchange = () => {
            const params = choices(new URLSearchParams());
            if (world && isolate.value === 'all') params.delete('sky');
            location.assign((world ? '/world/' : surfaces ? '/surfaces/' : '/native/') + spot.value + '?' + params);
        };
        function refresh() {
            choices(query);
            history.replaceState(history.state, '', '?' + query);
            live = [];
            get('rate').textContent = '';
            message('');
            show();
        }
        function weather() {
            if (world) applySimulation();
            game.localPreviewHour = skies[sky.value];
            game.localPreviewWeather = sky.value === 'rainnight' ? 'rain' :
                ['rain', 'storm', 'snow'].includes(sky.value) ? sky.value : 'clear';
            if (game.started) game.app.updateClockDisplay();
        }
        let live = [], run, activeArt, landscapeError;
        function message(text) {
            notice.textContent = text;
            notice.hidden = !text;
        }
        function show() {
            const {backend, error} = comparison;
            const native = backend === 'webgpu';
            if (world) {
                toggle.disabled = isolate.disabled = !native || !!error || !!run;
                toggle.setAttribute('aria-pressed',String(!baseline && native));
                get('variant').textContent = native ? baseline ? 'Baseline' : 'Effects on' : 'WebGPU only';
            }
            get('name').textContent = native ? 'WebGPU' : backend ? original(backend) : 'Loading';
            power.setAttribute('aria-pressed', String(native));
            power.disabled = !comparison.ready || !!run || !backend;
            if (surfaces) {
                const mode = game.renderer.surfaceMode;
                camera.disabled = !!run;
                surface.disabled = !native || !!error || !!run;
                surface.dataset.mode = mode;
                get('surface-label').textContent = native && !error ? surfaceModes[mode] : 'WebGPU only';
                surface.title = mode === 3 ? 'Colors show which way the surface faces at each pixel. Press Y to turn surfaces off.' :
                    'Move the cursor over water or wet ground for ripples. Press Y to cycle surfaces, materials, normals and off.';
                legend.hidden = surface.disabled || mode !== 2;
            }
            test.disabled = !comparison.ready || !backend || (!general && state.enabled !== activeArt) || (world && !native);
            sky.disabled = spot.disabled = !!run;
            art.disabled = !!run || !!error || !!landscapeError;
            test.textContent = run ? 'Stop' : 'Benchmark';
            if (error) message('Using the original renderer. ' + error);
            else if (landscapeError) message('Using original art. ' + landscapeError);
            else if (!general && state.enabled && activeArt === false) message('Original art while the main landscape loads or is unavailable here.');
        }
        function end() {
            if (run && world) {
                baseline = run.initial;
                applySimulation();
            } else if (run) comparison.enabled = run.initial && !comparison.error;
            run = null;
            message('');
            show();
        }
        function measure(backend, samples, scope, focus) {
            if (!run || (world ? backend !== 'webgpu' : run.second !== (backend === 'webgpu'))) return;
            if (world && focus !== (run.second ? isolate.value : undefined)) return;
            run.scope ??= scope;
            if (run.scope !== scope || (run.backend && run.backend !== backend)) {
                end();
                message('View or renderer changed. Restart the benchmark.');
                return;
            }
            run.backend = backend;
            const name = world ? run.second ? 'Effects on' : 'Baseline' : run.second ? 'WebGPU' : original(backend);
            run.start ??= samples[0][0];
            const elapsed = samples.at(-1)[0] - run.start;
            const data = samples.filter(([t]) => t - run.start >= 1000);
            run.frames.push(...data);
            message('Keep still for matching views · ' + name +
                ' · ' + (elapsed < 1000 ? 'Warming up' : Math.max(0, Math.ceil(5 - elapsed / 1000)) + ' s'));
            if (elapsed < 5000 || run.frames.length < 2) return;
            const row = [name, ...metrics(run.frames)];
            const profile = gpuMetrics(run.frames);
            if (!run.second) {
                run = {initial: run.initial, second: true, frames: [], row, profile, scope};
                if (world) {
                    baseline = false;
                    applySimulation();
                    show();
                } else comparison.enabled = true;
                return;
            }
            const rows = [run.row, row];
            const first = run.profile;
            end();
            const table = document.createElement('table');
            table.style.cssText = 'width:100%;margin-bottom:6px;line-height:1.55';
            for (const values of [['Renderer','FPS','Worker','Worker p95','Frame p95'], ...rows]) {
                const tr = table.insertRow();
                values.forEach(value => {tr.insertCell().textContent = value;});
            }
            message('Times in ms · 4 seconds per pass · 60 FPS cap');
            const close = document.createElement('button');
            close.textContent = 'Close';
            close.onclick = () => message('');
            notice.prepend(table);
            notice.append(' ', close);
            showProfile(notice, rows[0][0], first);
            showProfile(notice, name, profile);
        }
        test.onclick = () => {
            if (run) return end();
            run = {initial: world ? baseline : comparison.enabled, second: false, frames: []};
            if (world) {
                baseline = true;
                applySimulation();
            } else comparison.enabled = false;
            show();
        };
        art.onchange = () => {
            state.enabled = art.value === 'main';
            art.blur();
            refresh();
        };
        if (general) game.localPreviewWeather = query.get('weather') || '';
        else weather();
        sky.onchange = () => {weather(); sky.blur(); refresh();};
        power.onclick = () => {comparison.enabled = !comparison.enabled;};
        fold.onclick = () => {
            const closed = root.classList.toggle('collapsed');
            fold.textContent = closed ? '✦' : '−';
            fold.setAttribute('aria-expanded', String(!closed));
        };
        for (const type of ['pointerdown','mousedown','mousemove','touchstart','touchend','click','keydown']) {
            root.addEventListener(type, event => event.stopPropagation());
        }
        root.addEventListener('click', event => event.target.closest('button')?.blur());
        document.addEventListener('keydown', event => {
            const control = event.code === 'KeyV' ? toggle : event.code === 'KeyG' ? power : event.code === 'KeyY' ? surface :
                event.code === 'KeyL' && !game.renderer.mobile ? camera : null;
            if (!control || control.disabled || root.hidden || event.altKey || event.ctrlKey || event.metaKey ||
                event.defaultPrevented || !game.started || event.target.closest('textarea,input,button,select,[contenteditable="true"]') ||
                game.app.menuNavigation?.activePanel() || game.app.menuNavigation?.isSuspended() ||
                document.querySelector('#dialogue-popup.active,#minigame.active')) return;
            event.stopImmediatePropagation();
            event.preventDefault();
            if (event.repeat) return;
            if (control === camera) {
                camera.selectedIndex = (camera.selectedIndex + 1) % camera.length;
                camera.onchange();
            } else control.click();
        }, true);
        document.addEventListener('visibilitychange', () => {if (document.hidden && run) end();});
        worker.addEventListener('message', ({data}) => {
            if (data.type === 'comparisonArtwork') {
                activeArt = data.landscape;
                live = [];
                if (run && !general && state.enabled !== activeArt) end();
                if (!run) message('');
                show();
            }
            if (data.type === 'gpuUnavailable' || (data.type === 'burrwoodGPU' && data.phase === 'failed')) {
                state.enabled = false;
                art.value = 'original';
                landscapeError = data.reason;
                end();
            }
            if (data.type === 'rendered' && game.map?.mapId) {
                const away = !general && game.map.mapId !== 'burrwood';
                if (away && run) end();
                if (root.hidden !== away || (surfaces && mobileLayout !== game.renderer.mobile)) {
                    root.hidden = away;
                    root.style.display = away ? 'none' : '';
                    if (surfaces) applyCamera();
                }
            }
            if (data.type === 'renderBackend') {
                live = [];
                get('rate').textContent = '';
                show();
            }
            if (data.type !== 'rendererSamples' || data.backend !== comparison.backend) return;
            if (surfaces) showCameraStatus();
            live.push(...data.samples);
            live = live.slice(-60);
            const [fps, workerTime] = metrics(live);
            get('rate').textContent = fps + ' fps · ' + workerTime + ' ms';
            measure(data.backend, data.samples, data.scope, data.focus);
        });
        show();
    }
    return {start, metrics, gpuMetrics};
});
