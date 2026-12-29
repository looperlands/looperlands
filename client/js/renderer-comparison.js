// Local playtest tools. The badge follows the backend that actually presented.
define(function () {
    const places = {
        square: 'Stump Square', lamps: 'Village lights', campfire: 'Campfire', woodland: 'Woodland', heron: 'The Heron Steps',
        dam: 'Pike’s Dam', dock: 'The docks', brook: 'Brook', kite: 'Kite field', pads: 'Lily pads',
        mere: 'Sundew Mere', falls: 'Seven Falls', trail: 'Trout Run', orchard: 'Cinder Orchard', grove: 'Glowcap Basin'
    };
    const skies = {day: 12, dawn: 6.25, dusk: 17.5, night: 21.5, rain: 14, storm: 20, snow: 11};
    const original = backend => backend === 'webgl2' ? 'Original · WebGL2' : 'Original · 2D';
    function metrics(samples) {
        const times = samples.map(s => s[1]).sort((a,b) => a - b);
        const intervals = samples.slice(1).map((s, i) => s[0] - samples[i][0]).sort((a,b) => a - b);
        const p95 = values => values[Math.ceil(values.length * .95) - 1].toFixed(1);
        return [(intervals.length * 1000 / (samples.at(-1)[0] - samples[0][0])).toFixed(1),
            (times.reduce((a,b) => a + b, 0) / times.length).toFixed(2), p95(times), p95(intervals)];
    }

    function start(game, query) {
        const {webgpu: comparison, worker} = game.renderer;
        const landscape = game.worldFx.burrwoodGPU;
        const state = {enabled: !comparison.error && query.get('art') !== 'original', cast: 0, elements: 0};
        landscape.preview = state;
        if (landscape.map) game.renderer.setExtensionData('burrwood-webgpu', state);
        const style = document.createElement('link');
        style.rel = 'stylesheet';
        style.href = 'css/burrwood-webgpu.css';
        document.head.append(style);
        const root = document.createElement('section');
        root.id = 'burrwood-gpu';
        root.setAttribute('aria-label', 'Burrwood renderer comparison');
        root.innerHTML = `
            <div class="gpu-controls">
              <button class="gpu-power" title="Switch renderer without moving (G)">
                <span class="gpu-gem"></span><span class="gpu-name">Loading</span><kbd>G</kbd>
              </button>
              <span class="gpu-rate" title="Live frame rate and mean worker time"></span>
              <select class="gpu-art" aria-label="Artwork on both renderers">
                <option value="main">Main artwork</option><option value="original">Original art</option>
              </select>
              <select aria-label="Start at a location in a fresh session" class="gpu-spot"></select>
              <select aria-label="Time and weather" class="gpu-sky">
                <option value="day">Day</option><option value="dawn">Dawn</option>
                <option value="dusk">Dusk</option><option value="night">Moonlight</option>
                <option value="rain">Rain</option><option value="storm">Storm</option><option value="snow">Snow</option>
              </select>
              <button class="gpu-test">Benchmark</button>
              <div class="gpu-notice" role="status" hidden></div>
            </div>
            <button class="gpu-fold" aria-expanded="true" aria-label="Collapse controls">−</button>`;
        document.body.append(root);
        const get = name => root.querySelector('.gpu-' + name);
        const power = get('power'), sky = get('sky'), spot = get('spot'), fold = get('fold');
        const test = get('test'), notice = get('notice'), art = get('art');
        art.value = state.enabled ? 'main' : 'original';
        get('rate').style.minWidth = '124px';
        for (const [id, label] of Object.entries(places)) spot.add(new Option(label, id));
        spot.value = query.get('spot');
        sky.value = Object.hasOwn(skies, query.get('sky')) ? query.get('sky') : ['lamps', 'campfire'].includes(spot.value) ? 'night' : 'day';
        spot.onchange = () => location.assign('/native/' + spot.value + '?sky=' + sky.value + '&art=' + art.value);
        function remember() {
            query.set('sky', sky.value);
            query.set('art', art.value);
            history.replaceState(history.state, '', '?' + query);
        }
        function weather() {
            game.localPreviewHour = skies[sky.value];
            game.localPreviewWeather = ['rain', 'storm', 'snow'].includes(sky.value) ? sky.value : 'clear';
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
            get('name').textContent = native ? 'WebGPU' : backend ? original(backend) : 'Loading';
            power.setAttribute('aria-pressed', String(native));
            power.disabled = !comparison.ready || !!run || !backend;
            test.disabled = !comparison.ready || !backend || state.enabled !== activeArt;
            sky.disabled = spot.disabled = !!run;
            art.disabled = !!run || !!error || !!landscapeError;
            test.textContent = run ? 'Stop' : 'Benchmark';
            if (error) message('Using the original renderer. ' + error);
            else if (landscapeError) message('Using original art. ' + landscapeError);
            else if (state.enabled && activeArt === false) message('Original art while the main landscape loads or is unavailable here.');
        }
        function end() {
            if (run) comparison.enabled = run.initial && !comparison.error;
            run = null;
            message('');
            show();
        }
        function measure(backend, samples) {
            if (!run || run.native !== (backend === 'webgpu')) return;
            run.start ??= samples[0][0];
            const elapsed = samples.at(-1)[0] - run.start;
            const data = samples.filter(([t]) => t - run.start >= 1000);
            run.frames.push(...data);
            message('Keep still for matching views · ' + (run.native ? 'WebGPU' : 'Original') +
                ' · ' + (elapsed < 1000 ? 'Warming up' : Math.max(0, Math.ceil(5 - elapsed / 1000)) + ' s'));
            if (elapsed < 5000 || run.frames.length < 2) return;
            const row = [run.native ? 'WebGPU' : original(backend), ...metrics(run.frames)];
            if (!run.native) {
                run = {initial: run.initial, native: true, frames: [], row};
                comparison.enabled = true;
                return;
            }
            const rows = [run.row, row];
            end();
            const table = document.createElement('table');
            table.style.cssText = 'width:100%;margin-bottom:6px;line-height:1.55';
            for (const values of [['Renderer','FPS','Worker','Worker p95','Frame p95'], ...rows]) {
                const tr = table.insertRow();
                values.forEach(value => {tr.insertCell().textContent = value;});
            }
            message('Times in ms · 4 seconds per renderer · 60 FPS cap');
            const close = document.createElement('button');
            close.textContent = 'Close';
            close.onclick = () => message('');
            notice.prepend(table);
            notice.append(' ', close);
        }
        test.onclick = () => {
            if (run) return end();
            run = {initial: comparison.enabled, native: false, frames: []};
            comparison.enabled = false;
            show();
        };
        art.onchange = () => {
            state.enabled = art.value === 'main';
            remember();
            art.blur();
            message('');
            show();
        };
        weather();
        sky.onchange = () => {message(''); weather(); remember(); sky.blur();};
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
            if (event.code !== 'KeyG' || event.altKey || event.ctrlKey || event.metaKey ||
                event.defaultPrevented || !game.started || event.target.closest('textarea,input,button,select,[contenteditable="true"]') ||
                game.app.menuNavigation?.activePanel() || document.querySelector('#minigame.active')) return;
            event.stopImmediatePropagation();
            event.preventDefault();
            if (!event.repeat) power.click();
        }, true);
        document.addEventListener('visibilitychange', () => {if (document.hidden && run) end();});
        worker.addEventListener('message', ({data}) => {
            if (data.type === 'comparisonArtwork') {
                activeArt = data.landscape;
                live = [];
                if (run && state.enabled !== activeArt) end();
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
                const away = game.map.mapId !== 'burrwood';
                if (away && run) end();
                if (root.hidden !== away) {
                    root.hidden = away;
                    root.style.display = away ? 'none' : '';
                }
            }
            if (data.type === 'renderBackend') {
                live = [];
                get('rate').textContent = '';
                show();
            }
            if (data.type !== 'rendererSamples' || data.backend !== comparison.backend) return;
            live.push(...data.samples);
            live = live.slice(-60);
            const [fps, workerTime] = metrics(live);
            get('rate').textContent = fps + ' fps · ' + workerTime + ' ms';
            measure(data.backend, data.samples);
        });
        show();
    }
    return {start, metrics};
});
