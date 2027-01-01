define(['../../shared/js/piano', '../../shared/js/piano-performance', '../../shared/js/piano-difficulty', 'infomanager', 'piano-chord', 'music-feedback'],
function ({songs, pitchName, scoreBoard}, Performance, Difficulty, InfoManager, chordName, effects) {
    const freeCodes = ['KeyA','KeyW','KeyS','KeyE','KeyD','KeyF','KeyT','KeyG','KeyY','KeyH','KeyU','KeyJ','KeyK'];
    const gamepadLanes = {2: ['x','a'], 4: ['lb','x','a','rb'], 6: ['lt','lb','x','a','rb','rt']};
    const natural = [0,2,4,5,7,9,11];
    const colors = ['#b2dcbe','#edc47f','#aacae9','#d9afcd','#bfdae3','#e5b7a2'];
    const levels = ['Easy', 'Intermediate', 'Advanced'];
    const setList = [...songs].sort((a,b) => levels.indexOf(a.level) - levels.indexOf(b.level));
    const collections = [
        {name: 'Games', tracks: setList.filter(song => song.collection === 'games')},
        {name: 'Classics & film', tracks: setList.filter(song => song.collection === 'classics')},
        {name: 'Originals', tracks: setList.filter(song => song.collection === 'originals')},
        {name: 'World themes', tracks: setList.filter(song => song.collection === 'worlds')}
    ];
    const numberFormat = new Intl.NumberFormat();
    const format = n => numberFormat.format(n);
    const practiceSpeed = Math.round(Difficulty.practiceRate * 100) + '%';
    const horizon = 3200;
    function clock(ms) {
        const seconds = Math.ceil(Math.max(0, ms) / 1000);
        return Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0');
    }
    const markup = `
        <header class="ng-mast"><span class="ng-mark" aria-hidden="true">♬</span><b>Nexus Grand</b><span><i>/</i> Bowling lounge</span>
            <button type="button" class="ng-exit" data-act="exit" aria-label="Leave piano">Leave bench <kbd>Esc</kbd></button></header>
        <section class="ng-menu">
            <div class="ng-cover"><div class="ng-poster"></div>
                <div class="ng-picked"><small>Selected song</small><h2></h2><p></p><div class="ng-fingering"></div></div>
            </div>
            <div class="ng-book"><div class="ng-heading"><small>Tonight’s set</small><span>${songs.length} arrangements</span></div>
                <div class="ng-collections" role="group" aria-label="Song collection"></div>
                <div class="ng-tracks" role="group" aria-label="Song selection"></div>
                <label class="ng-difficulty" hidden>Difficulty <select data-act="difficulty" aria-label="Song difficulty">
                    <option value="beginner">Beginner · 2 keys</option><option value="normal" selected>Normal · original chart</option>
                    <option value="expert">Expert · 6 keys</option></select></label>
                <div class="ng-actions"><button type="button" data-act="song" class="ng-primary">Play this song</button>
                    <button type="button" data-act="practice" hidden>Practice · ${practiceSpeed}</button>
                    <button type="button" data-act="free">Free play</button>
                    <button type="button" data-act="track-scores" hidden>Global highscores</button></div>
                <details class="ng-bind"><summary>Song keys &amp; credits</summary><div role="group" aria-label="Lane bindings"></div>
                    <p>Grand piano recordings by <a href="https://github.com/Tonejs/audio/blob/master/salamander/README" target="_blank" rel="noopener">Alexander Holm</a> · <a href="https://creativecommons.org/licenses/by/3.0/" target="_blank" rel="noopener">CC BY 3.0</a></p></details></div>
        </section>
        <section class="ng-playing" hidden>
            <div class="ng-title"><div><small class="ng-eyebrow"></small><h2 class="ng-name"></h2></div>
                <div class="ng-judgement"><div class="ng-combat" aria-hidden="true"></div></div><button type="button" data-act="stop">Set list</button></div>
            <div class="ng-chart" hidden>
                <div class="ng-stats"><span>Score <b data-stat="score">0</b></span><span>Streak <b data-stat="streak">0</b></span>
                    <span>Boost <b data-stat="mult">1×</b></span><time class="ng-progress"></time></div>
                <div class="ng-timeline" aria-hidden="true"><i></i></div>
                <div class="ng-roll"><div class="ng-columns" aria-hidden="true"></div><div class="ng-strike"></div>
                    <strong class="ng-count"></strong></div>
                <div class="ng-lanekeys" aria-label="Song keys"></div>
            </div>
            <div class="ng-free" hidden>
                <div class="ng-harmony"><strong></strong><span></span></div>
                <div class="ng-keybed" role="group" aria-label="Piano keyboard"></div>
                <div class="ng-pedals"><button type="button" data-act="lower" aria-label="Lower octave">− Octave <kbd>Z</kbd></button>
                <button type="button" data-act="upper" aria-label="Raise octave">+ Octave <kbd>X</kbd></button>
                <button type="button" data-act="pedal" aria-pressed="false">Sustain <kbd>Space</kbd></button></div></div>
        </section>
        <section class="ng-recap" hidden><small>End of set</small><h2></h2><p class="ng-summary"></p>
            <div class="ng-grades" hidden><span>Perfect <b></b></span><span>Good <b></b></span><span>Missed <b></b></span></div>
            <p class="ng-ranking" role="status"></p><div class="ng-actions">
            <button type="button" class="ng-primary" data-act="retry">Play again</button>
            <button type="button" data-act="menu">Back to set list</button>
            <button type="button" data-act="result-scores" hidden>Global highscores</button></div></section>
        <footer class="ng-foot"><span class="ng-lamp"></span><span class="ng-status" role="status"></span></footer>`;

    function button(text, label) {
        const node = document.createElement('button');
        node.type = 'button'; node.textContent = text; node.setAttribute('aria-label', label);
        return node;
    }
    class PianoView {
        constructor(piano, options = {}) {
            this.piano = piano; this.game = piano.game; this.options = options;
            this.blocksWorldGamepad = true;
            this.dialog = document.createElement('dialog');
            this.dialog.className = 'nexus-grand'; this.dialog.setAttribute('aria-label', 'Nexus Grand piano');
            this.dialog.innerHTML = markup; this.find = selector => this.dialog.querySelector(selector);
            this.controls = new AbortController();
            this.base = 60; this.inputs = new Map(); this.tiles = new Map();
            this.bindings = ['KeyD','KeyF','KeyJ','KeyK'];
            try {
                const saved = JSON.parse(localStorage.getItem('nexusPianoKeys'));
                if (Array.isArray(saved) && saved.length === 4 && new Set(saved).size === 4 && saved.every(code => /^Key[A-Z]$/.test(code))) this.bindings = saved;
            } catch (_) { /* Default keys also work with storage disabled. */ }
            this.info = new InfoManager(this.game);
            this.roll = this.find('.ng-roll');
            this.remaining = this.find('.ng-progress');
            this.timeline = this.find('.ng-timeline i');
            this.selections = new Map();
            this.frame = this.frame.bind(this);
        }
        open() {
            const d = this.dialog;
            this.previousFocus = document.activeElement;
            collections.forEach(({name},i) => {
                const b = button(name, name);
                b.dataset.collection = i;
                this.find('.ng-collections').append(b);
            });
            this.showCollection(0);
            for (let i=0; i<4; i++) {
                const binding = button(this.bindings[i].slice(3), 'Change normal key for lane '+(i+1));
                binding.dataset.bind = i;
                this.find('.ng-bind div').append(binding);
            }
            this.buildLanes('normal');
            this.enableMenu(false);
            this.status('Taking the bench…');
            this.listen(d, 'click', e => this.click(e));
            this.listen(this.find('[data-act="difficulty"]'), 'change', () => this.describeSelection());
            this.listen(d, 'keydown', e => this.key(e, true));
            this.listen(d, 'keyup', e => this.key(e, false));
            this.listen(d, 'pointerdown', e => {
                const key = e.target.closest('[data-pitch],[data-lane]');
                if (!key || e.button !== 0) return;
                e.preventDefault(); key.setPointerCapture(e.pointerId);
                this.press(e.pointerId, key);
            });
            this.listen(d, 'pointermove', e => {
                if (this.mode !== 'free' || !e.target.hasPointerCapture(e.pointerId)) return;
                const next = document.elementFromPoint(e.clientX, e.clientY)?.closest('[data-pitch]');
                if (this.inputs.get(e.pointerId)?.key === next) return;
                this.lift(e.pointerId);
                if (next) this.press(e.pointerId, next);
            });
            for (const type of ['pointerup','pointercancel','lostpointercapture']) this.listen(d, type, e => this.lift(e.pointerId));
            for (const type of ['click','mousedown','mouseup','touchstart','touchend']) this.listen(d, type, e => e.stopPropagation());
            this.listen(d, 'cancel', e => { e.preventDefault(); this.close(); });
            this.listen(d, 'close', () => this.close());
            this.listen(window, 'blur', () => this.pause());
            this.listen(window, 'resize', () => {
                if (!this.find('.ng-menu').hidden) this.revealSelection();
            });
            this.listen(document, 'visibilitychange', () => { if (document.hidden) this.pause(); });
            document.body.append(d);
            try { d.showModal(); } catch (error) { this.controls.abort(); d.remove(); throw error; }
            d.querySelector('[data-song]').focus({preventScroll: true});
        }
        listen(node, type, fn) { node.addEventListener(type, fn, {signal: this.controls.signal}); }
        status(message) { this.find('.ng-status').textContent = message; }
        laneLabels(bindings) {
            return this.game.gamepadListener?.isActive()
                ? gamepadLanes[bindings.length].map(key => key.toUpperCase())
                : bindings.map(code => code.slice(3));
        }
        handleGamepad(button, down) {
            if (!down) return this.lift(button);
            if (button === 'b') return this.mode === 'song' || this.mode === 'free' ? this.pause() : this.close();
            if (this.mode === 'song') {
                const lane = gamepadLanes[this.songBindings.length].indexOf(button);
                if (lane >= 0) this.press(button, this.find('[data-lane="'+lane+'"]'));
                return;
            }
            if (this.mode === 'free' && button === 'a' && document.activeElement?.dataset.pitch !== undefined) {
                return this.press(button, document.activeElement);
            }
            this.game.app.menuNavigation.navigateDialog(this.dialog, button);
        }
        resetGamepad() {
            for (const button of gamepadLanes[6]) this.lift(button);
        }
        showCollection(index) {
            this.collection = index;
            const {tracks} = collections[index];
            for (const b of this.dialog.querySelectorAll('[data-collection]')) {
                b.setAttribute('aria-pressed', Number(b.dataset.collection) === index);
            }
            const list = this.find('.ng-tracks');
            list.replaceChildren();
            tracks.forEach((song,i) => {
                const b = button('', song.title + ', ' + song.level);
                b.dataset.song = songs.indexOf(song);
                const details = [song.source, song.level, clock(song.duration)].filter(Boolean);
                b.innerHTML = '<i>' + String(i+1).padStart(2,'0') + '</i><span><b>' + song.title + '</b><small>' + details.join(' · ') + '</small></span><em>♪</em>';
                list.append(b);
            });
            list.scrollTop = 0;
            this.select(this.selections.get(index) ?? songs.indexOf(tracks[0]));
        }
        select(index) {
            this.selection = index;
            this.selections.set(this.collection, index);
            for (const b of this.dialog.querySelectorAll('[data-song]')) b.setAttribute('aria-pressed', Number(b.dataset.song) === index);
            this.revealSelection();
            if (this.inQueue) return;
            const {composer, description} = songs[index];
            this.find('.ng-difficulty').hidden = !(this.seated && (this.canRank || this.canPractice) && this.chartVariants && Difficulty.allowsVariants(songs[index]));
            this.describeSelection();
            this.status(composer ? composer + ' · ' + description : description);
        }
        get difficulty() {
            return this.find('.ng-difficulty').hidden ? 'normal' : this.find('[data-act="difficulty"]').value;
        }
        revealSelection() {
            const current = this.find('[data-song="' + this.selection + '"]');
            const list = current.parentNode;
            if (current.offsetTop < list.scrollTop) list.scrollTop = current.offsetTop;
            else if (current.offsetTop + current.offsetHeight > list.scrollTop + list.clientHeight) {
                list.scrollTop = current.offsetTop + current.offsetHeight - list.clientHeight;
            }
        }
        describeSelection() {
            if (this.inQueue) return;
            const chart = Difficulty.chartFor(songs[this.selection], this.difficulty);
            this.find('.ng-picked small').textContent = 'Selected song';
            this.find('.ng-picked h2').textContent = chart.title;
            this.find('.ng-picked p').textContent = chart.bpm + ' BPM · ' + clock(chart.duration) + ' · ' + chart.notes.length + ' notes';
            const keys = this.find('.ng-fingering');
            keys.replaceChildren();
            const lanes = new Set(chart.notes.map(n => n.lane));
            this.laneLabels(Difficulty.bindingsFor(this.bindings, this.difficulty)).forEach((label, i) => {
                if (!lanes.has(i)) return;
                const key = document.createElement('kbd');
                key.textContent = label;
                key.style.setProperty('--lane', colors[i]);
                keys.append(key);
            });
        }
        enableMenu(enabled) {
            for (const act of ['song','free','difficulty','practice','retry']) this.find('[data-act="'+act+'"]').disabled = !enabled;
        }
        seat(canRank, chartVariants, practice) {
            this.inQueue = false;
            this.canPractice = !!practice;
            this.find('[data-act="practice"]').hidden = !this.canPractice;
            this.seated = true; this.canRank = !!canRank; this.chartVariants = !!chartVariants;
            this.find('[data-act="track-scores"]').hidden = !this.canRank;
            this.find('[data-act="song"]').textContent = this.canRank ? 'Play ranked song' : 'Play this song';
            this.enableMenu(true); this.show('menu'); this.select(this.selection);
        }
        queued() {
            this.inQueue = true;
            this.status('You’re in the queue. Pick a song for your turn.');
        }
        nowPlaying(mode, index, practice) {
            if (!this.inQueue) return;
            this.find('.ng-picked small').textContent = mode === 'idle' ? 'Piano bench' : 'Now playing';
            this.find('.ng-picked h2').textContent = mode === 'song' ? songs[index].title : mode === 'free' ? 'Free play' : 'Choosing a song';
            this.find('.ng-picked p').textContent = practice ? 'Practice · ' + practiceSpeed : 'Live at the lounge';
            this.find('.ng-fingering').replaceChildren();
        }
        waiting(remaining) {
            if (!remaining) { this.deadline = 0; this.status('The bench is yours.'); return; }
            this.deadline = performance.now() + remaining;
            this.status(this.mode === 'song' ? 'Another player is waiting. The bench changes hands after this song.' : 'Another player is waiting. Up to 90 seconds remain at the bench.');
        }
        released(reason) {
            this.seated = false; this.enableMenu(false);
            if (reason === 'next' && !this.find('.ng-recap').hidden) {
                this.find('[data-act="menu"]').hidden = true;
                this.find('[data-act="retry"]').hidden = true;
                this.find('[data-act="exit"]').focus({preventScroll: true});
                this.status('The next pianist has the bench.');
            } else this.close();
        }
        show(which) {
            if (which !== 'recap') window.LooperRecords?.dismiss(this.dialog);
            this.find('.ng-exit kbd').textContent = which !== 'playing' && this.game.gamepadListener?.isActive() ? 'B' : 'Esc';
            for (const name of ['menu','playing','recap']) this.find('.ng-'+name).hidden = name !== which;
            if (which === 'menu') this.find('[data-song="' + this.selection + '"]').focus({preventScroll: true});
        }
        click(e) {
            const b = e.target.closest('button');
            if (!b || b.disabled) return;
            if (b.dataset.bind !== undefined) {
                this.changeKey = Number(b.dataset.bind);
                this.status('Press a letter for lane '+(this.changeKey+1)+'.'); return;
            }
            if (b.dataset.collection !== undefined) {
                if (b.getAttribute('aria-pressed') !== 'true') this.showCollection(Number(b.dataset.collection));
                return;
            }
            if (b.dataset.song !== undefined) { this.select(Number(b.dataset.song)); return; }
            if (e.detail === 0 && (b.dataset.pitch !== undefined || b.dataset.lane !== undefined)) {
                this.press('activate', b); this.lift('activate'); return;
            }
            switch (b.dataset.act) {
            case 'exit': this.close(); break;
            case 'song': case 'practice': case 'free': this.start(b.dataset.act); break;
            case 'retry': this.start(this.lastMode); break;
            case 'track-scores': this.openScores(scoreBoard(this.selection)); break;
            case 'result-scores': if (this.resultBoard) this.openScores(this.resultBoard); break;
            case 'stop': this.pause(); break;
            case 'menu': this.show('menu'); this.select(this.selection); this.enableMenu(this.seated); break;
            case 'pedal': this.latch = !this.latch; this.pedal(); break;
            case 'lower': this.shift(-12); break;
            case 'upper': this.shift(12); break;
            }
        }
        start(mode) {
            if (!this.seated) return;
            let action = mode;
            if (mode === 'practice') {
                if (!this.canPractice) return;
                action = this.difficulty === 'normal' ? 'practice' : 'practice-' + this.difficulty;
            } else if (mode === 'song' && this.canRank) {
                action = this.difficulty === 'normal' ? 'ranked-song' : 'ranked-' + this.difficulty;
            }
            this.lastMode = mode;
            this.enableMenu(false);
            this.piano.command(action, this.selection);
        }
        sync(mode, index, ranked, difficulty = 'normal', practice = false) {
            this.changeKey = null; this.resetInputs(); this.clearChart(); this.mode = mode;
            if (mode === 'idle') {
                if (this.find('.ng-recap').hidden) { this.show('menu'); this.select(this.selection); }
                this.enableMenu(true); return;
            }
            this.show('playing');
            this.find('[data-act="stop"]').textContent = this.game.gamepadListener?.isActive() ? 'Set list · B' : 'Set list';
            this.resultId = null;
            this.practice = practice;
            this.find('.ng-chart').hidden = mode !== 'song';
            this.find('.ng-free').hidden = mode !== 'free';
            if (mode === 'song') {
                const source = songs[index];
                this.scoreScale = ranked ? Difficulty.scoreScale(source, difficulty) : 1;
                this.buildLanes(difficulty);
                const song = Difficulty.chartFor(source, difficulty, practice);
                this.performance = new Performance(song, event => this.feedback(event), ranked || practice);
                this.find('.ng-name').textContent = song.title;
                const level = Difficulty.allowsVariants(source) && (ranked || practice) ? Difficulty.modes[difficulty].label : song.level;
                this.find('.ng-eyebrow').textContent = [practice ? 'Practice ' + practiceSpeed : song.source, level, Math.round(song.bpm)+' BPM'].filter(Boolean).join('  /  ');
                const lanes = new Set(song.notes.map(note => note.lane));
                this.columns = this.find('.ng-columns').children;
                for (const key of this.dialog.querySelectorAll('[data-lane]')) {
                    const lane = Number(key.dataset.lane);
                    key.disabled = !lanes.has(lane);
                    this.columns[lane].classList.toggle('ng-active', !key.disabled);
                }
                this.roll.style.setProperty('--beat', song.beat / horizon * 89 + '%');
                const letters = this.laneLabels(this.songBindings).filter((_,lane) => lanes.has(lane));
                this.status(letters.length === 2 ? 'Use '+letters.join(' and ')+' or tap the two lit keys at the brass line.' : 'Play '+letters.join(' ')+' at the brass line. Hold notes with tails.');
                if (practice) this.status('Unranked · Play ' + letters.join(' ') + ' at the line. Hold notes with tails.');
                this.stats();
            } else {
                this.base = 60; this.buildKeys(); this.find('.ng-name').textContent = 'Free play';
                this.harmony();
                this.find('.ng-eyebrow').textContent = 'Open keyboard';
                this.status(this.game.gamepadListener?.isActive()
                    ? 'D-pad or LB / RB to choose a key or pedal. Hold A to play. B for set list.'
                    : 'Play A through K. W E T Y U are the black keys. Hold Space to sustain.');
            }
            this.find('.ng-playing').tabIndex = -1;
            const focus = mode === 'free' && this.game.gamepadListener?.isActive() ? '[data-pitch]' : '.ng-playing';
            this.find(focus).focus({preventScroll: true});
            this.frame();
        }
        pause() {
            if (!this.seated || !['free','song'].includes(this.mode)) return;
            this.resetInputs(); this.piano.audio.quiet(); this.piano.command('stop');
        }
        clearChart() {
            cancelAnimationFrame(this.raf); this.performance = null;
            this.tiles.forEach(tile => tile.remove()); this.tiles.clear();
            this.info.clear(); this.find('.ng-combat').replaceChildren(); this.find('.ng-count').textContent = '';
        }
        buildLanes(difficulty) {
            this.songBindings = Difficulty.bindingsFor(this.bindings, difficulty);
            this.dialog.style.setProperty('--ng-lanes', this.songBindings.length);
            const columns = this.find('.ng-columns'), keys = this.find('.ng-lanekeys');
            columns.replaceChildren(); keys.replaceChildren();
            this.laneLabels(this.songBindings).forEach((label, i) => {
                const col = document.createElement('div'), key = button(label, 'Play lane ' + (i+1));
                col.append(document.createElement('i'));
                col.style.setProperty('--lane', colors[i]); key.style.setProperty('--lane', colors[i]); key.dataset.lane = i;
                columns.append(col); keys.append(key);
            });
        }
        buildKeys() {
            const bed = this.find('.ng-keybed'); bed.replaceChildren();
            for (let i=0; i<24; i++) {
                const pitch = this.base+i, white = natural.indexOf(i%12), name = pitchName(pitch);
                const key = button('', name), code = freeCodes[i]?.slice(3) || '';
                key.dataset.pitch = pitch;
                const prev = white < 0 ? natural.indexOf(i%12-1) : white;
                key.className = white < 0 ? 'ng-black' : 'ng-white';
                key.style.setProperty('--key', prev + (i>=12 ? 7 : 0) + (white < 0 ? .67 : 0));
                key.innerHTML = '<b>'+code+'</b><small>'+name+'</small>'; bed.append(key);
            }
            this.find('[data-act="lower"]').disabled = this.base <= 36;
            this.find('[data-act="upper"]').disabled = this.base >= 72;
        }
        shift(step) {
            this.resetInputs(); this.base = Math.max(36, Math.min(72, this.base + step)); this.buildKeys(); this.harmony();
        }
        key(e, down) {
            e.stopPropagation();
            if (e.ctrlKey || e.metaKey || e.altKey) return;
            if (down && this.changeKey != null && /^Key[A-Z]$/.test(e.code)) {
                e.preventDefault();
                const i = this.changeKey, other = this.bindings.indexOf(e.code);
                if (other !== -1) this.bindings[other] = this.bindings[i];
                this.bindings[i] = e.code; this.changeKey = null;
                this.bindings.forEach((code,lane) => {
                    this.find('[data-bind="'+lane+'"]').textContent = code.slice(3);
                });
                this.buildLanes('normal');
                try { localStorage.setItem('nexusPianoKeys', JSON.stringify(this.bindings)); } catch (_) { /* Session binding still applies. */ }
                this.select(this.selection); return;
            }
            if (!['song','free'].includes(this.mode)) return;
            if (e.code === 'Space' && e.target.tagName === 'BUTTON' && e.target.dataset.act) return;
            const lane = this.songBindings.indexOf(e.code), offset = freeCodes.indexOf(e.code);
            if (this.mode === 'song' ? lane < 0 : offset < 0 && !['KeyZ','KeyX','Space'].includes(e.code)) return;
            e.preventDefault();
            if (e.repeat) return;
            if (this.mode === 'free' && e.code === 'Space') { this.space = down; this.pedal(); return; }
            if (!down) { this.lift(e.code); return; }
            if (this.mode === 'free' && (e.code === 'KeyZ' || e.code === 'KeyX')) { this.shift(e.code === 'KeyZ' ? -12 : 12); return; }
            const key = this.mode === 'song' ? this.find('[data-lane="'+lane+'"]') : this.find('[data-pitch="'+(this.base+offset)+'"]');
            if (key) this.press(e.code, key);
        }
        pedal() {
            const down = !!(this.space || this.latch);
            this.find('[data-act="pedal"]').setAttribute('aria-pressed', down);
            this.piano.played('pedal', Number(down));
            this.harmony();
        }
        harmony() {
            if (this.mode !== 'free') return;
            const notes = this.piano.keys.notes;
            const pitches = [...notes.keys()].sort((a, b) => a - b);
            this.find('.ng-harmony strong').textContent = chordName(pitches) || (pitches.length ? 'Playing' : 'Play a chord');
            this.find('.ng-harmony span').textContent = pitches.length ? pitches.map(pitchName).join('  ') : pitchName(this.base) + ' – ' + pitchName(this.base + 23);
            for (const key of this.dialog.querySelectorAll('[data-pitch]')) {
                key.classList.toggle('ng-sustained', notes.get(Number(key.dataset.pitch))?.held === false);
            }
        }
        press(id, key) {
            if (this.inputs.has(id) || !this.seated || !['song','free'].includes(this.mode)) return;
            if ([...this.inputs.values()].some(input => input.key === key)) return;
            const strike = this.mode === 'song' ? this.performance?.strike(Number(key.dataset.lane), this.piano.audio.elapsed) : null;
            if (this.mode === 'song' && !strike) return;
            const pitch = strike?.pitch ?? Number(key.dataset.pitch);
            const lane = this.mode === 'song' ? Number(key.dataset.lane) : undefined;
            this.inputs.set(id, {key, pitch, lane, heldNote: strike?.heldNote}); key.classList.add('ng-down');
            this.piano.played('down', pitch, lane);
            const reduced = this.game.app.settings.getReducedMotion();
            if (this.mode === 'free') {
                this.harmony();
                effects.hit(key, '#efbc67', reduced);
            } else {
                const column = this.columns[lane];
                column.classList.add('ng-lit');
                if (strike.rating) effects.hit(column.firstChild, colors[lane], reduced, strike.rating === 'perfect');
            }
        }
        lift(id) {
            const input = this.inputs.get(id); if (!input) return;
            this.inputs.delete(id); input.key.classList.remove('ng-down');
            this.performance?.lift(input.heldNote, this.piano.audio.elapsed);
            const otherOwnsPitch = [...this.inputs.values()].some(other => other.pitch === input.pitch);
            // Ranked scoring tracks each lane, but the local piano has one damper per pitch.
            if (!otherOwnsPitch) this.piano.played('up', input.pitch, input.lane);
            else if (this.piano.ranked) this.piano.command('lane-up', input.lane);
            if (input.lane === undefined) this.harmony();
            else this.columns[input.lane].classList.remove('ng-lit');
        }
        resetInputs() {
            for (const id of this.inputs.keys()) this.lift(id);
            if (this.space || this.latch) { this.space = this.latch = false; this.pedal(); }
        }
        stats() {
            const p = this.performance;
            for (const [key,value] of [['score',format(Math.round(p.score * this.scoreScale))],['streak',p.streak],['mult',p.multiplier+'×']]) {
                this.find('[data-stat="'+key+'"]').textContent = value;
            }
        }
        feedback({grade, points, streak, score}) {
            points = Math.round(score * this.scoreScale) - Math.round((score - points) * this.scoreScale);
            this.stats();
            if (grade === 'Perfect' || grade === 'Good') {
                effects.streak(this.find('[data-stat="streak"]').parentElement, streak, this.game.app.settings.getReducedMotion());
            }
            const color = points ? (grade === 'Perfect' ? '#ffe4a8' : '#c6e8cd') : '#e5aea6';
            this.info.addDamageInfo(grade + (points ? '  +' + points : ''), 0, 0, 'combo', 'keyboard', false,
                {color, praise: streak >= 2 ? 'Streak ×' + streak : undefined});
        }
        drawCombat() {
            this.info.update(this.game.currentTime);
            const layer = this.find('.ng-combat'), live = new Set();
            this.info.forEachInfo(info => {
                const id = 'p'+info.id; live.add(id);
                let node = layer.querySelector('[data-info="'+id+'"]');
                if (!node) {
                    node = document.createElement('b'); node.dataset.info = id; node.textContent = info.value;
                    node.className = info.type; node.style.color = info.fillColor; layer.append(node);
                }
                node.style.opacity = info.opacity;
                node.style.transform = 'translate(calc(-50% + '+info.x+'px), '+info.y+'px) scale('+info.textScale+')';
            });
            for (const node of [...layer.children]) if (!live.has(node.dataset.info)) node.remove();
        }
        drawRoll(time) {
            const p = this.performance, song = p.song;
            const count = time < -song.good ? String(Math.ceil(-time/song.beat)) : '';
            const countdown = this.find('.ng-count');
            if (countdown.textContent !== count) countdown.textContent = count;
            const remaining = clock(song.duration - Math.max(time, 0));
            if (this.remaining.textContent !== remaining) this.remaining.textContent = remaining;
            this.timeline.style.transform = 'scaleX(' + Math.max(0, Math.min(1, time / song.duration)) + ')';
            this.roll.style.setProperty('--phase', (time % song.beat) / horizon * 89 + '%');
            for (const n of p.notes) {
                const delta = n.at - time;
                const visible = delta <= horizon && (n.grade === null || n.holding) && delta+n.hold >= -song.good;
                let el = this.tiles.get(n);
                if (!visible) { if (el) { el.remove(); this.tiles.delete(n); } continue; }
                if (!el) {
                    el = document.createElement('span'); el.className = 'ng-note'; el.textContent = pitchName(n.pitch);
                    this.columns[n.lane].append(el); this.tiles.set(n,el);
                }
                const head = n.holding ? Math.max(0, delta) : delta;
                el.style.bottom = Math.max(-6, head / horizon * 89 + 9) + '%';
                if (n.hold) el.style.setProperty('--tail', Math.max(0, Math.min(n.hold, delta+n.hold)) / horizon * 89 + 'cqh');
            }
        }
        frame() {
            if (this.performance) {
                const time = this.piano.audio.elapsed;
                this.performance.advance(time); this.drawRoll(time); this.drawCombat();
            }
            if (this.deadline && this.mode !== 'song') {
                const seconds = Math.ceil((this.deadline - performance.now())/1000);
                if (seconds > 0 && seconds <= 15) this.status('Next pianist in '+seconds+' seconds.');
            }
            this.raf = requestAnimationFrame(this.frame);
        }
        finish(result) {
            const p = this.performance; if (!p) return;
            p.advance(p.song.duration + p.song.good);
            const {score, accuracy, best} = result.id ? result : p;
            this.resultId = result.id; this.resultBoard = result.board; this.resultDifficulty = result.difficulty;
            this.resultTitle = p.song.title;
            this.find('.ng-recap h2').textContent = this.resultTitle;
            this.find('.ng-recap>small').textContent = this.practice ? 'Practice · ' + practiceSpeed : 'End of set';
            const difficulty = (result.id || this.practice) && Difficulty.allowsVariants(p.song) ? Difficulty.modes[result.difficulty ?? this.difficulty].label + ' · ' : '';
            this.find('.ng-summary').textContent = difficulty + format(score) + ' points · ' + accuracy + '% accuracy · ' + best + ' best streak';
            const grades = result.id ? result.grades : p.grades;
            this.find('.ng-grades').hidden = !grades;
            if (grades) this.dialog.querySelectorAll('.ng-grades b').forEach((el, i) => {
                el.textContent = format([grades.perfect, grades.good, grades.missed][i]);
            });
            this.find('[data-act="retry"]').textContent = this.practice ? 'Practice again' : 'Play again';
            this.find('.ng-ranking').textContent = this.resultId ? 'Saving your ranked score…' : '';
            const scores = this.find('[data-act="result-scores"]');
            scores.hidden = !this.resultBoard; scores.disabled = !!this.resultId;
            this.show('recap');
            const perfect = result.id ? result.perfect : p.earned === p.maximum;
            const fullCombo = result.id ? result.fullCombo : p.streak === p.groups.size;
            this.status(perfect ? 'Perfect performance. Take a bow!' : fullCombo ? 'Full combo! Take a bow.' : 'Thanks for playing.');
            this.mode = 'idle';
            this.resetInputs();
            this.clearChart();
            this.find('[data-act="retry"]').disabled = false;
            this.find('[data-act="retry"]').focus({preventScroll: true});
        }
        openScores(board) {
            this.openBoard = board;
            window.LooperHighscores?.open(board);
        }
        receiveRecord(receipt) {
            if (this.find('.ng-recap').hidden || receipt?.runId !== this.resultId || receipt.boardId !== this.resultBoard) return;
            const label = Difficulty.modes[this.resultDifficulty]?.label;
            const title = 'Nexus Grand · ' + this.resultTitle + (label ? ' · ' + label : '');
            window.LooperRecords?.show(receipt, {...receipt, scope:this.dialog, title,
                reduced:this.game.app.settings.getReducedMotion()});
        }
        scoreResult({id, status}) {
            if (id !== this.resultId) return;
            this.find('.ng-ranking').textContent = status === 'saved' ? 'Saved to global highscores.'
                : status === 'empty' ? 'No points to rank.' : 'Could not save your score.';
            this.find('[data-act="result-scores"]').disabled = false;
        }
        close(settings = {}) {
            if (this.game.arcadeSession !== this) return;
            this.resetInputs(); this.clearChart(); this.controls.abort(); this.piano.close();
            this.game.arcadeSession = null; this.game.minigameLoaded = false;
            if (this.openBoard) window.LooperHighscores?.close(this.openBoard);
            window.LooperRecords?.dismiss(this.dialog);
            this.dialog.close(); this.dialog.remove(); this.game.touchListener?.reset();
            this.previousFocus?.focus?.({preventScroll: true});
            if (settings.rearm !== false) this.options.onClose?.();
        }
    }
    return PianoView;
});
