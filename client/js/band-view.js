define(['../../shared/js/taiko-stage', '../../shared/js/band-songs', 'band-art', 'band-performance', 'music-feedback'],
function ({instruments}, songs, art, BandPerformance, effects) {
    const jamKeys = 'ASDFGHJK', lanes = 'DFJK';
    const gamepadLanes = ['lb', 'x', 'a', 'rb'];
    const ahead = 1900;
    const drums = ['Kick','Snare','Hat','Crash','Low','High','Clap','Open'];
    const markup = `
        <header><span class="tb-wave" aria-hidden="true"></span><h2>Taiko Live</h2>
            <span class="tb-town">Taiko Town stage</span>
            <button type="button" data-action="exit">Leave <kbd>Esc</kbd></button></header>
        <div class="tb-body">
            <div class="tb-slots" role="group" aria-label="Pick an instrument"></div>
            <div class="tb-strip"><span class="tb-status" role="status"></span>
                <button type="button" data-action="auto" hidden>Auto-play</button></div>
            <section class="tb-set">
                <div class="tb-pads" role="group" aria-label="Free jam" hidden></div>
                <div class="tb-collections" role="group" aria-label="Set list"></div>
                <div class="tb-tracks"></div>
                <button type="button" class="tb-start" data-action="start">Play song</button>
            </section>
            <section class="tb-song" hidden>
                <div class="tb-title"><strong></strong><time></time>
                    <button type="button" data-action="stop">Stop song</button></div>
                <div class="tb-part">
                    <div class="tb-progress" aria-hidden="true"><i></i></div>
                    <div class="tb-rail" aria-hidden="true">
                        <div class="tb-roll"></div><div class="tb-targets"></div><b class="tb-count"></b>
                    </div>
                    <div class="tb-lanes" role="group" aria-label="Play along"></div>
                    <div class="tb-meter"><span></span><strong></strong><span></span></div>
                </div>
            </section>
        </div>`;

    function button(container, label, action, index) {
        const node = document.createElement('button');
        node.type = 'button';
        node.dataset.action = action;
        node.dataset.index = index;
        node.textContent = label;
        container.append(node);
        return node;
    }
    function clock(ms) {
        const seconds = Math.max(0, Math.ceil(ms / 1000));
        return Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0');
    }

    class BandView {
        constructor(band, options) {
            this.band = band;
            this.options = options;
            this.blocksWorldGamepad = true;
            this.dialog = document.createElement('dialog');
            this.dialog.className = 'taiko-band';
            this.dialog.setAttribute('aria-label', 'Taiko Live');
            this.dialog.innerHTML = markup;
            this.find = selector => this.dialog.querySelector(selector);
            this.controls = new AbortController();
            this.roll = this.find('.tb-roll');
            this.progress = this.find('.tb-progress i');
            this.time = this.find('time');
            this.count = this.find('.tb-count');
            this.meter = this.find('.tb-meter');
            this.targets = art.colors.map(color => {
                const target = document.createElement('i');
                target.style.setProperty('--tone', color);
                this.find('.tb-targets').append(target);
                return target;
            });
            this.slots = instruments.map(({name}, slot) => {
                const b = button(this.find('.tb-slots'), name, 'join', slot);
                const canvas = document.createElement('canvas');
                canvas.width = canvas.height = 32;
                art.draw(canvas.getContext('2d'), slot);
                b.prepend(canvas);
                b.append(document.createElement('small'));
                b.style.setProperty('--tone', art.colors[slot]);
                return b;
            });
            this.collections = [...new Set(songs.map(s => s.category))].map((name, i) =>
                button(this.find('.tb-collections'), name, 'collection', i));
            this.tracks = songs.map(({title, duration, bpm}, i) => {
                const b = button(this.find('.tb-tracks'), title, 'track', i);
                const info = document.createElement('small');
                info.textContent = bpm + ' BPM  ·  ' + clock(duration);
                b.append(info);
                return b;
            });
            this.select(0);
        }

        open() {
            const d = this.dialog;
            const on = (type, fn) => d.addEventListener(type, fn, {signal: this.controls.signal});
            this.previousFocus = document.activeElement;
            on('cancel', e => { e.preventDefault(); this.close(); });
            on('close', () => this.close());
            on('keydown', e => {
                e.stopPropagation();
                if (e.key === 'Escape') { e.preventDefault(); this.close(); return; }
                if (e.altKey || e.ctrlKey || e.metaKey) return;
                const keys = this.band.state.song < 0 ? jamKeys : lanes;
                const key = e.code.startsWith('Key') ? keys.indexOf(e.code.slice(3)) : -1;
                if (key < 0) return;
                e.preventDefault();
                if (!e.repeat) this.press(key);
            });
            on('pointerdown', e => {
                const b = e.target.closest('[data-action="pad"]');
                if (!b || e.button !== 0 || b.disabled) return;
                e.preventDefault();
                this.press(Number(b.dataset.index));
            });
            on('click', e => {
                e.stopPropagation();
                const b = e.target.closest('button');
                if (!b || b.disabled) return;
                const index = Number(b.dataset.index);
                switch (b.dataset.action) {
                case 'exit': this.close(); break;
                case 'join': this.band.command('join', index); break;
                case 'auto': this.band.command('auto', this.auto ? 0 : 1); break;
                case 'collection': {
                    const category = b.textContent;
                    const requested = this.requests.find(i => songs[i].category === category);
                    this.select(requested ?? songs.findIndex(s => s.category === category));
                    break;
                }
                case 'track': this.select(index); break;
                case 'start': this.band.command('start', this.selection); break;
                case 'request': this.band.command('request', this.requested === this.selection ? -1 : this.selection); break;
                case 'stop': this.band.command('stop'); break;
                case 'pad': if (e.detail === 0) this.press(index); break;
                }
            });
            for (const type of ['keyup','mousedown','mouseup','touchstart','touchend']) on(type, e => e.stopPropagation());
            this.sync();
            document.body.append(d);
            try { d.showModal(); } catch (error) { this.controls.abort(); d.remove(); throw error; }
            this.slots.find(b => !b.disabled)?.focus({preventScroll: true});
        }

        handleGamepad(button, down) {
            if (!down) return;
            const {own, leader} = this.band.state;
            if (button === 'b') {
                if (this.track && own >= 0 && own === leader) return this.band.command('stop');
                return this.close();
            }
            if (this.track && own >= 0) {
                if (button === 'y') return this.find('[data-action="auto"]').click();
                const lane = gamepadLanes.indexOf(button);
                if (lane >= 0) this.press(lane);
                return;
            }
            this.band.game.app.menuNavigation.navigateDialog(this.dialog, button);
        }

        select(index) {
            this.selection = index;
            const {category} = songs[index];
            for (const b of this.collections) b.setAttribute('aria-pressed', b.textContent === category);
            this.tracks.forEach((b, i) => {
                b.hidden = songs[i].category !== category;
                b.setAttribute('aria-pressed', index === i);
            });
            this.revealSelection();
            this.updateAction();
        }

        revealSelection() {
            const track = this.tracks[this.selection];
            const list = track.parentElement;
            // A short landscape viewport may show only one row. Keep the chosen
            // song visible without scrolling the instrument controls out of view.
            if (track.offsetTop < list.scrollTop) list.scrollTop = track.offsetTop;
            else if (track.offsetTop + track.offsetHeight > list.scrollTop + list.clientHeight) {
                list.scrollTop = track.offsetTop + track.offsetHeight - list.clientHeight;
            }
        }

        updateAction() {
            const {own, leader} = this.band.state;
            const action = this.find('.tb-start');
            action.hidden = own < 0;
            action.dataset.action = own === leader ? 'start' : 'request';
            const withdraw = this.requested === this.selection;
            action.textContent = own === leader ? 'Play song' : withdraw ? 'Withdraw request' : 'Request song';
        }

        updateRequests(members) {
            this.requested = members[this.slot]?.request;
            const requests = members.filter(m => songs[m?.request]);
            this.requests = requests.map(m => m.request);
            function badge(b, voters, label) {
                if (voters.length) {
                    const names = voters.map(m => m.name).join(', ');
                    b.dataset.votes = voters.length;
                    b.title = 'Requested by ' + names;
                    b.setAttribute('aria-label', label + ' · ' + b.title);
                } else {
                    delete b.dataset.votes;
                    b.removeAttribute('title');
                    b.removeAttribute('aria-label');
                }
            }
            this.collections.forEach(b => badge(b, requests.filter(m => songs[m.request].category === b.textContent), b.textContent));
            this.tracks.forEach((b, i) => badge(b, requests.filter(m => m.request === i), songs[i].title + ' · ' + b.lastChild.textContent));
            this.updateAction();
        }

        status(text) { this.find('.tb-status').textContent = text; }

        sync() {
            const {own, members, song, leader} = this.band.state;
            const track = songs[song];
            const joined = own >= 0;
            const leads = joined && own === leader;
            this.auto = !!members[own]?.auto;
            this.slots.forEach((b, i) => {
                const member = members[i];
                b.disabled = !!member && i !== own;
                b.setAttribute('aria-pressed', i === own);
                const who = i === own ? 'You' : member?.name;
                b.lastChild.textContent = member ? (i === leader ? '★ ' : '') + who : track ? 'Backing' : 'Open';
            });
            const auto = this.find('[data-action="auto"]');
            auto.hidden = !joined;
            auto.setAttribute('aria-pressed', this.auto);
            auto.textContent = 'Auto-play ' + (this.auto ? 'on' : 'off');
            auto.title = 'Let the band play your part during songs';
            this.find('.tb-set').hidden = !!track;
            this.find('.tb-song').hidden = !track;
            this.dialog.classList.toggle('tb-live', !!track);
            this.find('[data-action="stop"]').hidden = !leads;
            this.find('.tb-pads').hidden = !joined;
            const roleChanged = this.slot !== own || track !== this.track;
            if (track && track !== this.track) {
                this.take = new BandPerformance();
                this.roll.style.setProperty('--beat', track.countIn / 4 / ahead * 100 + '%');
                this.recap = '';
            } else if (this.track && !track && this.take.hits + this.take.misses) {
                const {hits, misses, perfect, best} = this.take;
                this.recap = hits + '/' + (hits + misses) + ' notes · ' + perfect + ' perfect · Best streak ' + best;
            }
            this.track = track;
            this.slot = own;
            if (roleChanged) this.buildPads();
            if (!track) {
                this.updateRequests(members);
                if (roleChanged) this.revealSelection();
            }
            const gamepad = this.band.game.gamepadListener?.isActive();
            this.find('header kbd').textContent = gamepad && !(leads && track) ? 'B' : 'Esc';
            if (!joined) this.status(members.every(Boolean) ? 'All four spots are taken. Stay and listen!' :
                gamepad ? 'D-pad to choose · A to join · B to leave' : 'Pick an instrument to join the band.');
            else if (track && gamepad) this.status((this.auto ? 'Auto-play on' : 'LB X A RB at the targets') +
                ' · Y auto-play · B ' + (leads ? 'stop' : 'leave'));
            else if (track) this.status(this.auto ? 'Your part is playing automatically.' : 'Tap when the notes reach the targets.');
            else if (leads && this.requests.length) this.status('♥ Song requests from your band');
            else if (this.requested != null) this.status('Requested · ' + songs[this.requested].title);
            else if (gamepad) this.status(this.recap || 'D-pad to choose a pad or song · A to play or select');
            else this.status(this.recap || (leads ? 'Jam on the pads or start a song.' : 'Jam or request a song from ' + members[leader].name + '.'));
            if (track) {
                this.find('.tb-title strong').textContent = track.title;
                this.find('.tb-part').hidden = !joined;
                this.take.follow(joined && !this.auto ? track.parts[own] : null, this.band.audio.elapsed);
                this.meter.hidden = this.auto;
                this.feedback();
                for (const b of this.pads) b.disabled = this.auto;
                if (roleChanged) this.frame();
            }
            // Starting or finishing a song hides the focused button. Keep play keys
            // inside the dialog so they cannot move the avatar or open the journal.
            if (this.dialog.open && (roleChanged || !this.dialog.contains(document.activeElement))) {
                (this.slots[own] || this.find('[data-action="exit"]')).focus({preventScroll: true});
            }
        }

        pulse(slot, delay) {
            if (this.band.game.app.settings.getReducedMotion()) return;
            this.slots[slot].firstChild.animate([
                {transform: 'translateY(-3px)', filter: 'brightness(1.45)'}, {transform: 'none', filter: 'none'}
            ], {duration: 165, delay});
        }

        buildPads() {
            cancelAnimationFrame(this.raf);
            this.roll.replaceChildren();
            this.markers = new Map();
            this.nextMarker = 0;
            this.pads = [];
            const container = this.find(this.track ? '.tb-lanes' : '.tb-pads');
            container.replaceChildren();
            if (this.slot < 0) return;
            const keys = this.track && this.band.game.gamepadListener?.isActive()
                ? gamepadLanes.map(key => key.toUpperCase()) : this.track ? lanes : jamKeys;
            this.pads = [...keys].map((key, i) => {
                const b = button(container, key, 'pad', i);
                b.style.setProperty('--tone', art.colors[i % 4]);
                if (!this.track || this.slot === 2) {
                    const label = document.createElement('small');
                    label.textContent = this.slot === 2 ? drums[i] : 'CDEFGABC'[i];
                    b.append(label);
                }
                return b;
            });
        }

        press(key) {
            const note = this.band.strike(key);
            if (!note) return;
            this.pads[key].animate([{background: art.colors[key % 4], color: '#111124'}, {}], 180);
            const reduced = this.band.game.app.settings.getReducedMotion();
            if (!this.track) {
                effects.hit(this.pads[key], art.colors[key % 4], reduced);
                return;
            }
            const result = this.take.tap(note, this.band.audio.elapsed);
            if (!result) return;
            this.markers.get(note)?.classList.add('hit');
            this.targets[key].animate([{background: art.colors[key]}, {}], 180);
            effects.hit(this.targets[key], art.colors[key], reduced, result === 'Perfect!');
            this.feedback(result);
            effects.streak(this.meter.lastElementChild, this.take.streak, reduced);
        }

        feedback(result = '') {
            const [notes, timing, streak] = this.meter.children;
            notes.textContent = this.take.hits + (this.take.hits === 1 ? ' note' : ' notes');
            streak.textContent = 'Streak ' + this.take.streak;
            timing.textContent = result;
            timing.dataset.timing = result;
            if (result && result !== 'Miss' && !this.band.game.app.settings.getReducedMotion()) {
                timing.animate([{transform:'scale(1.25)', textShadow:'0 0 9px currentColor'}, {}], 240);
            }
            if (result) this.feedbackUntil = this.band.audio.elapsed + 650;
        }

        frame() {
            const time = this.band.audio.elapsed;
            const remaining = clock(this.track.duration - Math.max(time, 0));
            if (this.time.textContent !== remaining) this.time.textContent = remaining;
            if (this.slot >= 0) this.drawPart(time);
            this.raf = requestAnimationFrame(() => this.frame());
        }

        drawPart(time) {
            const part = this.track.parts[this.slot];
            const beat = this.track.countIn / 4;
            const count = time < 0 ? String(Math.ceil(-time / beat)) : '';
            if (this.count.textContent !== count) this.count.textContent = count;
            this.progress.style.transform = 'scaleX(' + Math.max(0, time / this.track.duration) + ')';
            this.roll.style.setProperty('--phase', (time % beat) / ahead * 100 + '%');
            if (this.take.advance(time)) this.feedback('Miss');
            else if (time > this.feedbackUntil) {
                this.meter.children[1].textContent = '';
                this.feedbackUntil = undefined;
            }
            while (part[this.nextMarker]?.at <= time + ahead) {
                const note = part[this.nextMarker++];
                if (note.at < time - BandPerformance.windowMs) continue;
                const marker = document.createElement('i');
                marker.style.left = (note.lane * 25 + 12.5) + '%';
                marker.style.backgroundColor = art.colors[note.lane];
                this.roll.append(marker);
                this.markers.set(note, marker);
            }
            for (const [note, marker] of this.markers) {
                const until = note.at - time;
                if (until < -BandPerformance.windowMs) {
                    marker.remove();
                    this.markers.delete(note);
                    continue;
                }
                if (this.auto && until <= 0 && !marker.classList.contains('hit')) {
                    marker.classList.add('hit');
                    this.targets[note.lane].animate([{background: art.colors[note.lane]}, {}], 180);
                    effects.hit(this.targets[note.lane], art.colors[note.lane], this.band.game.app.settings.getReducedMotion());
                }
                marker.style.bottom = until / ahead * 100 + '%';
            }
        }

        close(settings = {}) {
            const game = this.band.game;
            if (game.arcadeSession !== this) return;
            cancelAnimationFrame(this.raf);
            this.controls.abort();
            this.band.close();
            game.arcadeSession = null;
            game.minigameLoaded = false;
            this.dialog.close();
            this.dialog.remove();
            game.touchListener?.reset();
            this.previousFocus?.focus?.({preventScroll: true});
            if (settings.rearm !== false) this.options.onClose?.();
        }
    }
    return BandView;
});
