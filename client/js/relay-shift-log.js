define(['relay-story', 'relay-radio', 'relay-objectives-worker'], function ({Story, entries, tapes}, RelayRadio, objectives) {
    function element(tag, className, text) {
        const node = document.createElement(tag);
        node.className = className;
        if (text) node.textContent = text;
        return node;
    }

    function button(className, text, action) {
        const node = element('button', className, text);
        node.type = 'button';
        node.onclick = action;
        return node;
    }

    function readLog(key) {
        try {
            const saved = key && JSON.parse(localStorage.getItem(key));
            if (Array.isArray(saved)) return saved;
        } catch { /* Storage may be disabled. */ }
        return [];
    }

    function transcript(id, timed = false) {
        const {from, title, text, continuation, note} = entries[id];
        const copy = element('div', 'relay-copy');
        const byline = element('div', 'relay-byline', from);
        byline.append(element('span', '', title));
        copy.append(byline, element('p', '', !timed && continuation ? text + ' ' + continuation : text));
        if (note) copy.append(element('p', 'relay-note', note));
        return copy;
    }

    // One instance per active Relay floor. The server owns gameplay progress and
    // the local log keeps copies of the messages this character has received.
    return class ShiftLog {
        constructor(game) {
            this.game = game;
            const {walletId, nftId} = game.storage;
            this.key = walletId && nftId && 'looperlands.relay.log.' + JSON.stringify([walletId, nftId]);
            this.story = new Story(readLog(this.key));
            this.radio = new RelayRadio(game, () => this.updateButtons());
            this.pending = [];
            this.launcher = button('relay-log-button', 'Shift Log', () => this.open());
            this.launcher.append(element('kbd', '', 'L'));
            this.launcher.setAttribute('aria-haspopup', 'dialog');
            this.launcher.setAttribute('aria-keyshortcuts', 'L');
            this.caption = element('div', 'relay-caption');
            this.caption.setAttribute('role', 'status');
            this.caption.hidden = true;
            for (const type of ['pointerdown', 'mousedown', 'touchstart', 'click']) {
                this.launcher.addEventListener(type, event => event.stopPropagation());
            }
            // The map captures touch clicks, so keep the button beside it like the camera.
            const canvas = document.getElementById('canvas');
            canvas.after(this.launcher);
            canvas.append(this.caption);
            this.shortcut = event => {
                if (event.code !== 'KeyL' || event.repeat || event.isComposing || event.defaultPrevented ||
                    event.ctrlKey || event.metaKey || event.altKey || game.keyboardHandler?.inputHasFocus()) return;
                this.open();
            };
            document.addEventListener('keydown', this.shortcut);
        }

        update(scene, journal, time) {
            if (this.time > time) return;
            this.time = time;
            this.scene = scene;
            this.journal = journal;
            this.step();
        }

        get guideData() {
            return this.story.guideData;
        }

        step() {
            if (!this.scene) return;
            const count = this.story.recovered.size;
            const notices = this.story.update(this.scene, this.journal, this.game.player);
            if (count !== this.story.recovered.size) {
                try {
                    if (this.key) localStorage.setItem(this.key, JSON.stringify([...this.story.recovered]));
                } catch { /* Keep the log in memory for the rest of the visit. */ }
                if (this.dialog) this.populate();
            }
            if (this.dialog) {
                this.updateObjective();
                return;
            }
            if (this.game.player) this.placeCaption();
            if (!notices.length) return;
            for (const id of notices) {
                if (id !== this.current && !this.pending.includes(id)) this.pending.push(id);
            }
            if (!this.timer && !this.frame) this.present();
        }

        placeCaption() {
            const {gridX, gridY} = this.game.player;
            this.caption.classList.toggle('relay-beside-guide', !!objectives.guideAtBottom(this.scene.data, gridX, gridY));
        }

        present() {
            this.frame = null;
            this.timer = null;
            this.caption.hidden = true;
            if (this.current) this.radio.stop();
            this.current = null;
            if (!this.pending.length) return;
            // The first world packet can precede both the player and the audio listener.
            if (!this.game.started || !this.game.playerPositionReady || !this.game.map?.isLoaded) {
                this.frame = requestAnimationFrame(() => this.present());
                return;
            }
            const id = this.pending.shift();
            const entry = entries[id];
            const portrait = element('div', 'relay-portrait');
            portrait.dataset.actor = entry.from;
            this.current = id;
            const copy = transcript(id, true);
            this.caption.replaceChildren(portrait, copy);
            if (entry.continuation) {
                this.cue = setTimeout(() => {
                    copy.querySelector('p').textContent = entry.continuation;
                }, entry.cueAt);
            }
            this.caption.hidden = false;
            if (entry.voice) this.play(id);
            this.timer = setTimeout(() => this.present(), entry.duration ?? (entry.voice ? 12000 : 8500));
        }

        clearCaptions() {
            cancelAnimationFrame(this.frame);
            clearTimeout(this.timer);
            clearTimeout(this.cue);
            this.current = null;
            this.frame = this.timer = null;
            this.pending.length = 0;
            this.caption.hidden = true;
        }

        async play(id) {
            if (this.radio.playing === id) {
                this.playback = null;
                this.radio.stop();
                this.updateButtons();
                return;
            }
            const playback = this.playback = this.radio.play(id);
            this.updateButtons();
            const started = await playback;
            if (this.dialog && this.playback === playback && !started) {
                this.updateButtons();
                this.feedback.textContent = this.radio.audible() ?
                    'Recording unavailable. The transcript is below.' : 'Turn on game sound and effects for playback.';
            }
        }

        updateButtons() {
            if (!this.dialog) return;
            this.feedback.textContent = '';
            for (const control of this.list.querySelectorAll('button')) {
                const playing = control.dataset.clip === this.radio.playing;
                control.textContent = playing ? 'Stop' : 'Play';
                control.setAttribute('aria-label', control.textContent + ' ' + entries[control.dataset.clip].title);
                control.classList.toggle('playing', playing);
            }
        }

        updateObjective() {
            const {gridX, gridY} = this.game.player;
            const objective = this.scene.id === 'relay-factory' ? objectives.factory : objectives.labs;
            const {goal} = objective(this.guideData, gridX, gridY);
            if (this.goal.textContent !== goal) this.goal.textContent = goal;
            const tip = this.guideData.archivePending ?
                'The crew opened the archive. Step on PLAY in the labs to read the transmission.' :
                'Walk up to gold tapes to recover calls. Find replies at Dead Letters, east of the line.';
            if (this.footer.textContent !== tip) this.footer.textContent = tip;
        }

        populate() {
            const recovered = [...this.story.recovered];
            this.count.textContent = recovered.filter(id => tapes.includes(id)).length + ' / ' + tapes.length + ' tapes saved';
            this.list.replaceChildren();
            for (const id of recovered.reverse()) {
                const row = element('div', 'relay-entry');
                row.append(transcript(id));
                if (entries[id].voice) {
                    const replay = button('relay-play', 'Play', () => this.play(id));
                    replay.dataset.clip = id;
                    row.append(replay);
                }
                this.list.append(row);
            }
            this.updateButtons();
        }

        open() {
            const {keyboardHandler: keys, started, player} = this.game;
            if (this.dialog || !started || !keys || player.isDead || keys.hasOpenPanel() ||
                document.querySelector('dialog[open], #dialogue-popup.active')) return;
            keys.handleBlur();
            this.clearCaptions();
            const dialog = this.dialog = element('dialog', 'relay-log');
            dialog.setAttribute('aria-label', 'Shift Log');
            const header = element('header', '');
            this.count = element('span', 'relay-count');
            const close = button('relay-close', '×', () => dialog.close());
            close.setAttribute('aria-label', 'Close shift log');
            header.append(element('h2', '', 'Shift Log'), this.count, close);
            const task = element('section', 'relay-task');
            this.goal = element('p', '');
            task.append(element('div', '', 'Current objective'), this.goal, element('kbd', '', 'H for directions'));
            this.feedback = element('div', 'relay-feedback');
            this.feedback.setAttribute('role', 'status');
            this.list = element('section', 'relay-entries');
            this.footer = element('div', 'relay-tip');
            dialog.append(header, task, this.feedback, this.list, this.footer);
            this.populate();
            this.updateObjective();
            for (const type of ['keyup', 'pointerdown', 'pointerup', 'click', 'touchstart', 'touchend']) {
                dialog.addEventListener(type, event => event.stopPropagation());
            }
            dialog.addEventListener('keydown', event => {
                const shortcut = !event.repeat && !event.ctrlKey && !event.metaKey && !event.altKey;
                // Let the existing map shortcut toggle directions after dismissing the log.
                if (shortcut && event.code === 'KeyH') return dialog.close();
                event.stopPropagation();
                if (shortcut && event.code === 'KeyL') dialog.close();
            });
            dialog.onclose = () => {
                this.playback = null;
                this.radio.stop();
                dialog.remove();
                this.dialog = null;
                this.launcher.blur();
            };
            document.body.append(dialog);
            dialog.showModal();
        }

        dispose() {
            document.removeEventListener('keydown', this.shortcut);
            this.clearCaptions();
            this.radio.stop();
            this.dialog?.close();
            this.launcher.remove();
            this.caption.remove();
        }
    };
});
