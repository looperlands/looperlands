define(['../../shared/js/burrwood-crystals'], function ({voices}) {
    const colours = ['#dca2ff', '#64ffda', '#70c8ff', '#ffc358', '#ff92b4'];

    function layout() {
        const dialog = document.createElement('dialog');
        dialog.className = 'quartz-choir';
        dialog.setAttribute('aria-label', 'The Missing Chord');
        dialog.innerHTML = `
            <header>
                <div><h2>The Missing Chord</h2><strong></strong></div>
                <div class="kits" aria-hidden="true"></div>
                <button class="leave" aria-label="Close">×</button>
            </header>
            <div class="cavern">
                <p class="instruction"></p>
                <div class="stones" role="group" aria-label="Choose the crystals that lit up"></div>
            </div>
            <p class="answer"></p>
            <output aria-live="polite"></output>
            <div class="controls">
                <button class="echo">Replay</button>
                <span class="count"></span>
                <button class="check">Call back</button>
            </div>`;
        return dialog;
    }

    return class QuartzChoir {
        constructor(game) {
            this.game = game;
            this.dialog = layout();
            this.dialog.gamepadSession = this;
            const find = selector => this.dialog.querySelector(selector);
            this.heading = find('strong');
            this.output = find('output');
            this.echo = find('.echo');
            this.check = find('.check');
            this.cavern = find('.cavern');
            this.instruction = find('.instruction');
            this.answer = find('.answer');
            this.count = find('.count');
            this.kits = find('.kits');
            this.keys = voices.map(({colour}, i) => {
                const key = document.createElement('button');
                key.innerHTML = '<i aria-hidden="true"></i><span><kbd>' + (i + 1) + '</kbd>' + colour + '</span>';
                key.style.setProperty('--facet', colours[i]);
                key.style.setProperty('--offset', i * 25 + '%');
                key.setAttribute('aria-keyshortcuts', i + 1);
                key.onclick = () => this.toggle(i);
                find('.stones').append(key);
                return key;
            });
            this.echo.onclick = () => this.replay();
            this.check.onclick = () => this.submit();
            find('.leave').onclick = () => this.close();
            this.dialog.oncancel = event => {event.preventDefault(); this.close();};
            for (const event of ['click', 'mousemove', 'touchstart', 'touchmove', 'keydown', 'keyup']) {
                this.dialog.addEventListener(event, e => e.stopPropagation());
            }
            this.dialog.onkeydown = event => {
                if (event.repeat || event.altKey || event.metaKey || event.ctrlKey) return;
                if (/^[1-5]$/.test(event.key)) this.keys[Number(event.key) - 1].click();
            };
        }

        handleGamepad(button, down) {
            if (!down) return;
            if (button === 'b') this.close();
            else if (button === 'x') this.echo.click();
            else this.game.app.menuNavigation.navigateDialog(this.dialog, button);
        }

        open(tile) {
            const {game} = this;
            if (tile.inspection?.view !== 'quartz-choir' || this.dialog.open || game.player?.isDead || !game.isNearTileAction(tile)) return;
            this.visit = {tile, session: game.sessionId, player: game.player, map: game.mapId};
            this.chosen = [];
            this.state = null;
            this.solved = false;
            game.keyboardHandler?.handleBlur();
            game.audioManager.setCrystalPuzzleOpen(true);
            document.body.append(this.dialog);
            this.dialog.showModal();
            this.watch = setInterval(() => {
                if (!this.nearby()) this.close(false);
            }, 200);
            return this.sync(false);
        }

        nearby() {
            const {tile, session, player, map} = this.visit;
            const {game} = this;
            return !game.disconnected && game.mapId === map && game.sessionId === session &&
                game.player === player && !player.isDead && game.isNearTileAction(tile);
        }

        close(rearm = true) {
            if (!this.visit) return;
            clearInterval(this.watch);
            this.endFlash();
            this.game.audioManager.setCrystalPuzzleOpen(false);
            this.dialog.close();
            this.dialog.remove();
            const {tile} = this.visit;
            if (rearm && this.nearby()) this.game.showTileActionBubble(tile, tile.inspection);
            this.visit = null;
        }

        endFlash() {
            clearTimeout(this.flash);
            this.keys.forEach(key => key.classList.remove('lit'));
        }

        replay() {
            this.endFlash();
            const {notes} = this.state;
            this.game.audioManager.playCrystalChord(notes);
            for (const note of notes) this.keys[note].classList.add('lit');
            this.output.textContent = 'Watch for ' + notes.map(i => voices[i].colour).join(' · ');
            this.flash = setTimeout(() => {
                this.endFlash();
                this.draw();
            }, 2200);
        }

        toggle(i) {
            this.endFlash();
            const index = this.chosen.indexOf(i);
            if (index >= 0) this.chosen.splice(index, 1);
            else if (this.chosen.length < this.state.notes.length) this.chosen.push(i);
            else return this.draw('Tap a chosen crystal to let it go first.');
            this.game.audioManager.playCrystalChord(this.chosen);
            this.draw();
        }

        draw(message) {
            const {state, chosen, busy} = this;
            const size = state?.notes.length || 0;
            const playing = size > 0 && !this.solved;
            const place = this.visit.tile.inspection.readingTitle;
            this.heading.textContent = place + (state?.active ? ' · ' + state.found + ' of ' + state.total + ' kits home' :
                state?.rescued ? ' · Practice' : '');
            this.kits.replaceChildren();
            if (state?.active) {
                for (let i = 0; i < state.total; i++) {
                    const kit = document.createElement('i');
                    if (i < state.found) kit.classList.add('home');
                    this.kits.append(kit);
                }
            }
            this.cavern.hidden = this.echo.hidden = this.count.hidden = !playing;
            this.answer.hidden = playing || !state?.answer;
            this.answer.textContent = state?.answer || '';
            this.instruction.textContent = 'Tap the ' + size + ' crystals that light up. Any order works.';
            this.keys.forEach((key, i) => {
                key.disabled = busy || !playing;
                key.setAttribute('aria-pressed', chosen.includes(i));
            });
            this.echo.disabled = busy || !playing;
            this.count.textContent = chosen.length + ' / ' + size;
            this.check.disabled = busy || (playing && chosen.length !== size);
            this.check.textContent = !state ? busy ? 'Listening…' : 'Retry' : playing ? 'Call back' : 'Close';
            if (message) this.output.textContent = message;
            else if (!playing) this.output.textContent = state.hint || 'The kits are home. Come back any time to play.';
            else if (chosen.length === size) this.output.textContent = 'Ready? Call back to the kit.';
            else this.output.textContent = chosen.length ? 'Tap again to undo a pick.' : 'Missed the lights? Replay the echo.';
        }

        submit() {
            if (!this.state) return this.sync(false);
            if (this.solved || !this.state.notes.length) return this.close();
            this.endFlash();
            const {notes} = this.state;
            const keep = this.chosen.filter(note => notes.includes(note));
            this.game.audioManager.playCrystalChord(this.chosen);
            if (keep.length !== notes.length) {
                this.chosen = keep;
                return this.draw(keep.length ? 'The matching crystals stayed lit. Fill the gaps.' : 'Try again. Watch which crystals glow.');
            }
            if (this.state.active) return this.sync(true);
            this.solved = true;
            this.draw('You matched the echo!');
        }

        async sync(save) {
            const visit = this.visit;
            this.busy = true;
            this.draw(save ? 'Listening for a reply…' : 'Listening at the crystal…');
            const url = '/session/' + visit.session + '/quartz-choir/' + visit.tile.action;
            const options = {timeout: 10000};
            try {
                const response = save ? await axios.post(url, {notes: this.chosen}, options) : await axios.get(url, options);
                if (this.visit !== visit) return;
                if (!this.nearby()) return this.close(false);
                this.state = response.data;
                this.busy = false;
                this.solved = save;
                this.draw();
                if (this.game.gamepadListener?.isActive()) (this.cavern.hidden ? this.check : this.keys[0]).focus();
                if (!save && this.state.notes.length) this.replay();
            } catch {
                if (this.visit !== visit) return;
                this.busy = false;
                this.draw(save ? 'Couldn’t save. Press Call back to retry.' : 'No echo yet. Try again.');
            }
        }
    };
});
