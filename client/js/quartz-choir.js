define(['../../shared/js/burrwood-crystals'], function ({actions, voices}) {
    const colours = ['#dca2ff', '#64ffda', '#70c8ff', '#ffc358', '#ff92b4'];

    function layout() {
        const dialog = document.createElement('dialog');
        dialog.className = 'quartz-choir';
        dialog.setAttribute('aria-label', 'The Missing Chord');
        dialog.innerHTML = `
            <header><div><h2>The Missing Chord</h2><strong></strong></div>
                <img src="img/journal/quartz-choir.png" alt="">
                <button class="leave" aria-label="Close">×</button></header>
            <div class="compare">
                <button class="echo">Hear echo<i></i></button>
                <button class="mine">My chord<i></i></button>
            </div>
            <div class="stones" role="group" aria-label="Toggle notes from low to high"></div>
            <output aria-live="polite"></output>
            <div class="controls"><button class="visual">Show pitches</button>
                <button class="clear">Clear</button><button class="check">Match</button></div>`;
        return dialog;
    }

    function plot(button, notes, show) {
        const stave = button.querySelector('i');
        stave.hidden = !show;
        stave.replaceChildren();
        button.removeAttribute('aria-label');
        if (!show) return;
        const chord = notes.slice().sort((a, b) => a - b);
        button.setAttribute('aria-label', button.textContent + ' ' + chord.map(i => voices[i].pitch).join(', '));
        for (const [i, note] of chord.entries()) {
            const dot = document.createElement('b');
            dot.style.left = (i + 1) * 100 / (chord.length + 1) + '%';
            dot.style.bottom = note * 25 + '%';
            stave.append(dot);
        }
    }

    return class QuartzChoir {
        constructor(game) {
            this.game = game;
            this.dialog = layout();
            const find = selector => this.dialog.querySelector(selector);
            this.heading = find('strong');
            this.output = find('output');
            this.echo = find('.echo');
            this.mine = find('.mine');
            this.visual = find('.visual');
            this.clear = find('.clear');
            this.check = find('.check');
            this.keys = voices.map(({colour, pitch}, i) => {
                const key = document.createElement('button');
                key.innerHTML = '<i></i>' + colour + '<small>' + pitch + '</small>';
                key.style.setProperty('--facet', colours[i]);
                key.style.setProperty('--offset', i * 25 + '%');
                key.setAttribute('aria-keyshortcuts', i + 1);
                key.onclick = () => this.toggle(i);
                find('.stones').append(key);
                return key;
            });
            this.echo.onclick = () => this.play(this.state.notes, this.echo);
            this.mine.onclick = () => this.play(this.chosen, this.mine);
            this.visual.onclick = () => {
                this.show = !this.show;
                this.draw();
            };
            this.clear.onclick = () => {
                this.chosen = [];
                this.play([]);
                this.draw();
            };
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

        open(tile) {
            const {game} = this;
            const index = actions.indexOf(tile.action);
            if (index < 0 || this.dialog.open || game.player?.isDead || !game.isNearTileAction(tile)) return;
            this.visit = {tile, index, session: game.sessionId, player: game.player, map: game.mapId};
            this.chosen = [];
            this.state = null;
            this.solved = false;
            this.show = !game.audioManager.enabled || !game.audioManager.volumes.sound;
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
            this.game.audioManager.setCrystalPuzzleOpen(false);
            this.dialog.close();
            this.dialog.remove();
            const {tile} = this.visit;
            if (rearm && this.nearby()) this.game.showTileActionBubble(tile, tile.inspection);
            this.visit = null;
        }

        play(notes, button) {
            this.game.audioManager.playCrystalChord(notes);
            for (const el of [this.echo, this.mine]) el.classList.remove('playing');
            if (button) {
                void button.offsetWidth;
                button.classList.add('playing');
            }
        }

        toggle(i) {
            if (this.chosen.includes(i)) this.chosen = this.chosen.filter(note => note !== i);
            else this.chosen.push(i);
            this.play(this.chosen, this.mine);
            this.draw();
        }

        draw(message) {
            const {state, visit, chosen, busy, show} = this;
            const count = state?.matched.filter(Boolean).length;
            const practice = state && !state.active && count === 0;
            const title = visit.tile.inspection.readingTitle;
            this.heading.style.color = colours[visit.index];
            this.heading.textContent = title + (state ? practice ? ' · Practice' : ' · ' + count + ' of 5' : '');
            this.keys.forEach((key, i) => {
                key.disabled = busy || !state;
                key.setAttribute('aria-pressed', chosen.includes(i));
                key.classList.toggle('matched', !!state?.matched[i]);
            });
            this.echo.disabled = this.visual.disabled = busy || !state;
            this.clear.disabled = this.mine.disabled = busy || !chosen.length;
            this.visual.textContent = show ? 'Hide pitches' : 'Show pitches';
            this.visual.setAttribute('aria-pressed', show);
            plot(this.echo, state?.notes || [], show);
            plot(this.mine, chosen, show);
            this.check.disabled = busy || !!(state && !this.solved && chosen.length !== state.notes.length);
            this.check.textContent = !state && !busy ? 'Retry' : this.solved ? 'Done' : 'Match';
            if (message) this.output.textContent = message;
            else if (this.solved) this.output.textContent = 'Chord matched! ' + (state.hint || 'Play any combination you like.');
            else if (chosen.length > state.notes.length) this.output.textContent = 'Too many notes. Tap a lit stone to remove it.';
            else this.output.textContent = 'Pick ' + state.notes.length + ' stones that sound like the echo. Tap again to remove one.';
        }

        submit() {
            if (!this.state) return this.sync(false);
            if (this.solved) return this.close();
            const correct = this.state.notes.filter(note => this.chosen.includes(note)).length;
            this.play(this.chosen, this.mine);
            if (correct !== this.state.notes.length) {
                return this.draw(correct + (correct === 1 ? ' note fits.' : ' notes fit.') + ' Swap a stone and compare again.');
            }
            if (this.state.active && !this.state.matched[this.visit.index]) return this.sync(true);
            this.solved = true;
            this.draw();
        }

        async sync(save) {
            const visit = this.visit;
            this.busy = true;
            this.draw(save ? 'Listening for an answer…' : 'Listening to the crystal…');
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
                if (!save) this.play(this.state.notes, this.echo);
            } catch {
                if (this.visit !== visit) return;
                this.busy = false;
                this.draw(save ? 'Couldn’t save this chord. Press Match to retry.' : 'No echo yet. Try again.');
            }
        }
    };
});
