define(['../../shared/js/rye-pie', 'rye-pie-art'], function ({levels, divide, partition, chord, cutLimit, radius, wrap, scoreBoard, maxScore, maxGameScore, gameScore}, {board, trim}) {
    const guests = ['Burr', 'Clove', 'Pip', 'Tansy', 'Fenn', 'Bobbin'];
    const storageKey = 'burrwood.rye.ranked-cuts.best';
    const legacyStorageKey = 'burrwood.rye.whole-cuts.best';
    const gameBestKey = 'burrwood.rye.' + scoreBoard + '.best';
    const legacyCutBonus = 100;
    const scoreKey = (level, i) => i + '-' + level.orders.length;
    const names = {blue: 'blueberries', red: 'raspberries', total: 'berries'};

    function orderText(level, kind, target) {
        const all = level.berries.filter(b => b.kind === kind).length;
        if (target === 1) return '1 ' + names[kind].replace(/ies$/, 'y');
        return (target === 0 ? 'No' : target === all ? 'All' : target) + ' ' + names[kind];
    }

    function reaction(part, ideal, i) {
        if (!part.happy) return ['My berries!', 'Oh dear…', 'Wrong order!', 'Oh crumbs!', 'Try again?', 'Fishy…'][i];
        if (part.size < ideal * .875) return ['Just a nibble?', 'So little!', 'Still hungry…', 'A crumb?', 'That’s all?', 'So tiny!'][i];
        if (part.size > ideal * 1.125) return ['A feast!', 'For me alone?', 'I’ll share!', 'For two!', 'Too much!', 'Big catch!'][i];
        return ['Just right!', 'Lovely!', 'Yum!', 'Perfect!', 'Delicious!', 'A keeper!'][i];
    }

    // Rough steel sliding over the tin, then a porcelain tap per plate.
    function serveSound(context, count) {
        const rate = 22050;
        const buffer = context.createBuffer(1, rate, rate);
        const pcm = buffer.getChannelData(0);
        let low = 0;
        for (let i = 0; i < pcm.length; i++) {
            const t = i / rate, noise = Math.random() * 2 - 1;
            low += .24 * (noise - low);
            if (t < .45) {
                pcm[i] = Math.sin(Math.PI * t / .45) * (.2 * (noise-low) * (.65 + .35*Math.sin(115*t))
                    + .08 * Math.sin(2*Math.PI*t*(590+320*t)));
            } else {
                const gap = .45 / count, n = Math.floor((t-.45)/gap), age = t-.45-gap*n;
                if (n < count) pcm[i] = Math.sin(2*Math.PI*age*[784,988,1175,1319,1568,1976][n]) * .36 * Math.exp(-32*age);
            }
        }
        return buffer;
    }

    function readScores(key) {
        try {
            return JSON.parse(localStorage.getItem(key));
        } catch { /* Storage is optional. */ }
        return null;
    }

    function validScore(score, limit) {
        return Number.isInteger(score) && score > 0 && score <= limit ? score : 0;
    }

    function bestScores() {
        const saved = readScores(storageKey);
        const legacy = readScores(legacyStorageKey);
        return levels.map((level, i) => {
            const key = scoreKey(level, i);
            const currentBest = validScore(saved?.[key], maxScore);
            const oldBest = validScore(legacy?.[key], maxScore - legacyCutBonus);
            // The old game required minimum cuts, but did not award their bonus.
            return Math.max(currentBest, oldBest ? oldBest + legacyCutBonus : 0);
        });
    }

    function layout() {
        const dialog = document.createElement('dialog');
        dialog.className = 'rye';
        dialog.setAttribute('aria-label', 'Rye Bakery • A Fair Slice');
        dialog.innerHTML = `
            <header>
                <img src="img/1/item-burrwood_tart.png" alt="">
                <div class="identity"><small>Rye Bakery</small><h2>A Fair Slice</h2></div>
                <div class="tally" aria-live="polite"><b></b><small></small></div>
                <nav>
                    <button class="prev" aria-label="Previous pie">‹</button>
                    <b></b>
                    <button class="next" aria-label="Next pie">›</button>
                </nav>
                <button class="help" aria-label="How to play">?</button>
                <button class="exit" aria-label="Close bakery">×</button>
            </header>
            <main>
                <canvas width="256" height="256" tabindex="0" aria-label="Pie. Drag across and release to cut. Space previews a cut, arrows aim, Enter cuts."></canvas>
                <section>
                    <div class="orderbook">
                        <h3>Today's guests</h3>
                        ${guests.map((name,i) => `<article>
                            <div class="portrait" style="background-image:url('img/1/burrwood_${name.toLowerCase()}.png')"></div>
                            <div class="order"><strong><i style="background:${trim[i]}">${i+1}</i> ${name}</strong><div></div></div>
                            <canvas width="48" height="48" hidden></canvas>
                        </article>`).join('')}
                    </div>
                    <div class="report" aria-live="polite"></div>
                    <div class="rye-controls">
                        <button class="reset">New pie</button>
                        <button class="scores" aria-label="Global highscores for A Fair Slice" hidden>Scores</button>
                        <button class="serve">Serve</button>
                    </div>
                </section>
            </main>
            <aside class="instructions" hidden>
                <h3>A Fair Slice</h3>
                <p>Serve all ${levels.length} pies in one game. Your total is your score. Play in any order. Serving a pie again replaces its score, even if you score less. Closing the bakery ends the game.</p>
                <p>Drag anywhere across the pie. Your knife cuts all the way from crust to crust. Aim while holding, then release to cut. Each cut is permanent. New pie restarts this pie.</p>
                <p>Make one piece per guest using the fewest cuts. Aim for two cuts for three or four pieces and three cuts for five or six. For four or more guests, you get one spare cut. Using it costs your efficiency bonus.</p>
                <p>Each pie earns up to 1,000 points for even slices, 300 for wishes and 100 for using the fewest cuts. Rye matches slices to the guests. Open Scores to compare your best full game with other Loopers.</p>
                <p>Press Space to preview a line. Left and right rotate it, up and down move it. Hold Shift for bigger steps. Enter cuts. Escape cancels a preview.</p>
                <p>Controller · A previews, cuts or serves. Steer with the stick or D-pad. Hold for larger steps. B cancels or leaves. Y resets, X opens scores and LB / RB switch pies.</p>
                <h4></h4><p class="story"></p>
                <button>Back to the pie</button>
            </aside>
            <aside class="leave-warning" aria-label="Leave this game?" hidden>
                <h3>Leave this game?</h3>
                <p aria-live="polite"></p>
                <div>
                    <button class="keep-playing">Keep playing</button>
                    <button class="leave-game">Leave game</button>
                </div>
            </aside>`;
        return dialog;
    }

    return class RyeBakery {
        constructor(game) {
            this.game = game;
            this.best = bestScores();
            this.gameBest = validScore(readScores(gameBestKey), maxGameScore);
            this.dialog = layout();
            this.dialog.gamepadSession = this;
            const find = selector => this.dialog.querySelector(selector);
            this.canvas = find('main > canvas');
            this.art = board(this.canvas);
            this.report = find('.report');
            this.seats = Array.from(this.dialog.querySelectorAll('article'));
            this.serve = find('.serve');
            this.reset = find('.reset');
            this.scores = find('.scores');
            this.prev = find('.prev');
            this.next = find('.next');
            this.label = find('nav b');
            this.total = find('.tally b');
            this.count = find('.tally small');
            this.help = find('.instructions');
            this.leaveWarning = find('.leave-warning');
            this.leaveWarning.hidden = true;
            this.keepPlaying = find('.keep-playing');

            for (const type of ['click', 'mousemove', 'touchstart', 'touchmove', 'keyup', 'keydown']) {
                this.dialog.addEventListener(type, event => event.stopPropagation());
            }
            this.dialog.oncancel = event => {event.preventDefault(); this.back();};
            find('.exit').onclick = () => this.requestClose();
            this.keepPlaying.onclick = () => this.showExitWarning(false);
            find('.leave-game').onclick = () => this.close();
            find('.help').onclick = () => this.instructions(this.help.hidden);
            find('.instructions button').onclick = () => this.instructions(false);
            this.prev.onclick = () => this.start(this.index - 1);
            this.next.onclick = () => this.start(this.index + 1);
            this.reset.onclick = () => this.retrySave ? this.newGame() : this.start(this.index);
            this.scores.onclick = () => window.LooperHighscores?.open(scoreBoard);
            this.serve.onclick = () => {
                if (!this.served) return this.finish();
                if (this.retrySave) return this.confirmServing(this.recordServing());
                if (this.complete) return this.newGame();
                this.start(this.nextIndex);
            };
            this.canvas.onpointerdown = event => {
                if (!event.isPrimary || event.button !== 0 || !this.canCut()) return;
                const origin = this.position(event);
                if (Math.hypot(origin.x, origin.y) > radius + 12) return;
                this.resetGamepad();
                this.canvas.setPointerCapture(event.pointerId);
                this.origin = origin;
                this.preview = null;
                this.update();
            };
            this.canvas.onpointermove = event => {
                if (!event.isPrimary || !this.origin) return;
                this.preview = chord(this.origin, this.position(event));
                this.update();
            };
            this.canvas.onpointerup = event => {
                if (!event.isPrimary || !this.origin) return;
                this.preview = chord(this.origin, this.position(event));
                this.commit();
            };
            this.canvas.onlostpointercapture = () => {
                if (this.origin) this.cancelPreview();
            };
            this.canvas.onkeydown = event => this.keyboard(event);
        }

        newGame() {
            this.runId = undefined;
            this.pieScores = levels.map(() => null);
            this.start(0);
        }

        get complete() {
            return !this.pieScores.includes(null);
        }

        open(tile) {
            if (this.dialog.open) return;
            this.tile = tile;
            this.help.querySelector('h4').textContent = tile.inspection.readingTitle;
            this.help.querySelector('.story').textContent = tile.inspection.message;
            this.game.keyboardHandler?.handleBlur();
            document.body.append(this.dialog);
            this.dialog.showModal();
            this.newGame();
            this.watch = setInterval(() => {
                if (this.game.disconnected || this.game.player?.isDead || !this.game.isNearTileAction(tile)) this.close(false);
            }, 200);
        }

        back() {
            if (!this.leaveWarning.hidden) this.showExitWarning(false);
            else if (!this.help.hidden) this.instructions(false);
            else if (this.preview || this.origin) this.cancelPreview();
            else this.requestClose();
        }

        requestClose() {
            if (!this.dialog.open || !this.leaveWarning.hidden) return;
            const count = this.pieScores.filter(score => score !== null).length;
            if (this.retrySave || (!this.complete && (count || this.cuts.length || this.served))) {
                this.leaveWarning.querySelector('p').textContent = this.retrySave ?
                    'Your latest serving or global score is not confirmed. Leaving ends this game and discards the chance to retry.' :
                    count + '/' + levels.length + ' pies served. Leaving ends this game. You will need to start a new one next time.';
                this.showExitWarning(true);
            } else {
                this.close();
            }
        }

        showExitWarning(open, focus = true) {
            this.resetGamepad();
            this.leaveWarning.hidden = !open;
            this.dialog.querySelector('header').inert = open;
            this.dialog.querySelector('main').inert = open || !this.help.hidden;
            this.help.inert = open;
            if (focus) {
                (open ? this.keepPlaying : !this.help.hidden ? this.help.querySelector('button') : this.canvas).focus({preventScroll:true});
            }
        }

        close(rearm = true) {
            if (!this.dialog.open) return;
            this.resetGamepad();
            if (!this.leaveWarning.hidden) this.showExitWarning(false, false);
            window.LooperHighscores?.close(scoreBoard);
            clearInterval(this.watch);
            cancelAnimationFrame(this.frame);
            this.dialog.close();
            this.dialog.remove();
            if (rearm && this.game.isNearTileAction(this.tile)) {
                this.game.showTileActionBubble(this.tile, this.tile.inspection);
            }
        }

        instructions(open) {
            this.resetGamepad();
            this.help.hidden = !open;
            this.dialog.querySelector('main').inert = open;
            this.dialog.querySelector('nav').inert = open;
            (open ? this.help.querySelector('button') : this.canvas).focus({preventScroll:true});
        }

        start(index) {
            cancelAnimationFrame(this.frame);
            this.index = index;
            this.level = levels[index];
            this.seats.forEach((seat, i) => { seat.hidden = i >= this.level.orders.length; });
            this.rows = this.seats.slice(0, this.level.orders.length);
            this.dialog.dataset.guests = this.rows.length;
            this.origin = null;
            this.preview = null;
            this.cuts = [];
            this.limit = cutLimit(this.level);
            this.result = null;
            this.summary = null;
            this.served = false;
            this.retrySave = false;
            this.updateTally();
            this.prev.disabled = index === 0;
            this.next.disabled = index === levels.length - 1;
            this.reset.textContent = 'New pie';
            this.reset.hidden = false;
            this.scores.disabled = false;
            this.scores.hidden = this.game.mapId !== 'burrwood' || !window.LooperHighscores;
            this.serve.textContent = 'Serve';
            this.dialog.classList.remove('served');
            this.dialog.classList.toggle('still', this.game.app.settings.getReducedMotion());
            this.instructions(false);
            this.rows.forEach((row, i) => {
                row.querySelector('canvas').hidden = true;
                const description = row.querySelector('.order div');
                description.replaceChildren();
                const order = Object.entries(this.level.orders[i]);
                if (!order.length) description.textContent = 'Just a fair slice';
                for (const [kind, target] of order) {
                    const wish = document.createElement('span');
                    wish.dataset.kind = kind;
                    wish.textContent = orderText(this.level, kind, target);
                    description.append(wish);
                }
            });
            this.update();
        }

        updateTally() {
            const served = this.pieScores.filter(score => score !== null).length;
            this.count.textContent = served + '/' + levels.length + ' served';
            this.total.textContent = 'Total ' + gameScore(this.pieScores).toLocaleString();
            this.label.textContent = 'Pie ' + (this.index + 1) + ' / ' + levels.length;
        }

        position(event) {
            const rect = this.canvas.getBoundingClientRect();
            const x = (event.clientX - rect.left) / rect.width - .5;
            const y = (event.clientY - rect.top) / rect.height - .5;
            return {x: x * this.canvas.width, y: y * this.canvas.height};
        }

        canCut() {
            return !this.served && this.cuts.length < this.limit;
        }

        cancelPreview() {
            this.resetGamepad();
            this.origin = this.preview = null;
            this.update();
        }

        commit() {
            if (!this.canCut()) return;
            if (this.preview && partition(this.level, [...this.cuts, this.preview])) {
                this.cuts.push(this.preview);
                this.result = divide(this.level, this.cuts);
            }
            this.cancelPreview();
        }

        resetGamepad() {
            clearInterval(this.repeat);
            this.steering = null;
        }

        handleGamepad(button, down) {
            if (!down) {
                if (button === this.steering) this.resetGamepad();
                return;
            }
            if (button === 'b') return this.back();
            if (!this.leaveWarning.hidden) return this.game.app.menuNavigation.navigateDialog(this.leaveWarning, button);
            if (!this.help.hidden) {
                if (button === 'a' || button === 'start') this.instructions(false);
                else if (button === 'up' || button === 'down') this.help.scrollTop += button === 'up' ? -80 : 80;
                return;
            }
            if (this.origin) return;
            if (button === 'start') this.instructions(true);
            else if (button === 'x' && !this.scores.hidden) this.scores.click();
            else if (button === 'y' && !this.reset.hidden) this.reset.click();
            else if (button === 'lb') this.prev.click();
            else if (button === 'rb') this.next.click();
            else if (button === 'a') {
                if (this.preview) this.commit();
                else if (this.result) this.serve.click();
                else if (this.canCut()) this.previewCut();
            } else if (this.preview && ['up', 'down', 'left', 'right'].includes(button)) {
                this.resetGamepad();
                this.steering = button;
                this.adjust(button, 1);
                this.repeat = setInterval(() => this.adjust(button, 5), 120);
            }
        }

        previewCut() {
            this.preview ||= [90, 270];
            this.update();
        }

        adjust(direction, step) {
            const [a, b] = this.preview;
            const delta = direction === 'up' || direction === 'left' ? -step : step;
            const rotate = direction === 'left' || direction === 'right';
            const next = [wrap(a + delta), wrap(b + (rotate ? delta : -delta))];
            if (partition(this.level, [next])) this.preview = next;
            this.update();
        }

        keyboard(event) {
            if (!this.canCut() || this.origin) return;
            if (event.key === ' ') {
                this.previewCut();
            } else if (this.preview && event.key === 'Enter') {
                this.commit();
            } else if (this.preview && event.key.startsWith('Arrow')) {
                this.adjust(event.key.slice(5).toLowerCase(), event.shiftKey ? 5 : 1);
            } else return;
            event.preventDefault();
        }

        update() {
            const {level, cuts, preview, result, limit} = this;
            const target = level.orders.length;
            const trial = preview && partition(level, [...cuts, preview]);
            const count = (trial || partition(level, cuts)).length;
            const remaining = limit - cuts.length - Number(!!trial);
            const warning = count > target || (remaining === 0 && count !== target);
            this.art.draw(level, cuts, result, {preview, warning: warning || !trial});
            this.reset.disabled = !cuts.length && !preview;
            this.serve.disabled = !result;
            const gamepad = this.game.gamepadListener?.isActive();
            let hint = gamepad ? 'A Preview · Start Help · B Leave' : 'Drag across the pie. Release to cut.';
            const previous = this.pieScores[this.index];
            if (previous !== null) hint = 'Serving replaces this pie’s ' + previous + ' points.';
            if (preview && !trial) hint = 'Choose a different line.';
            else if (warning) hint = remaining || trial ? 'Aim for ' + target + ' pieces.' : gamepad ? 'Press Y for a new pie.' : 'Try again with a new pie.';
            else if (result && previous === null) hint = gamepad ? 'A Serve · Y New pie' : 'Rye matched each piece to a guest.';
            else if (trial) hint = this.origin ? 'Release to make this cut.' : gamepad ? '← → Rotate · ↑ ↓ Move · A Cut' : 'Press Enter to make this cut.';
            const summary = '<b>' + count + ' / ' + target + ' pieces</b> <small>' + cuts.length + ' / ' + limit + ' cuts</small><p>' + hint + '</p>';
            if (summary !== this.summary) {
                this.summary = summary;
                this.report.innerHTML = summary;
            }
            if (!result) return;
            this.rows.forEach((row, i) => {
                row.querySelectorAll('span').forEach(wish => {
                    const kind = wish.dataset.kind;
                    const count = result.slices[i].counts[kind];
                    wish.classList.toggle('met', count === level.orders[i][kind]);
                    wish.dataset.count = count;
                });
            });
        }

        finish() {
            const {result} = this;
            if (!result || this.served) return;
            this.resetGamepad();
            this.served = true;
            this.prev.disabled = this.next.disabled = this.scores.disabled = this.reset.disabled = this.serve.disabled = true;
            this.best[this.index] = Math.max(this.best[this.index], result.score);
            try { localStorage.setItem(storageKey, JSON.stringify(Object.fromEntries(levels.map((level, i) => [scoreKey(level, i), this.best[i]])))); } catch { /* Session only. */ }
            const audio = this.game.audioManager;
            if (audio?.enabled && audio.volumes.sound) audio.soundscape?.playCue(ctx => serveSound(ctx, result.slices.length), {gain:.65, pan:0});
            const progress = this.recordServing();
            const start = performance.now();
            const animate = now => {
                const t = this.dialog.classList.contains('still') ? 1 : Math.min(1, Math.max(0, (now-start)/650));
                this.art.draw(this.level, this.cuts, result, {progress: t});
                if (t < 1) this.frame = requestAnimationFrame(animate);
                else {
                    this.showResult(result);
                    this.confirmServing(progress);
                }
            };
            this.frame = requestAnimationFrame(animate);
        }

        async recordServing() {
            if (this.game.mapId !== 'burrwood') return;
            try {
                const body = {level: this.index + 1, cuts: this.cuts};
                if (this.runId) body.runId = this.runId;
                const response = await axios.post('/session/' + this.game.sessionId + '/rye-pie', body, {timeout: 11000});
                if (response.status !== 204) return response.data;
            } catch {
                return {failed: true};
            }
        }

        async confirmServing(progress) {
            const cuts = this.cuts;
            this.reset.disabled = this.serve.disabled = this.scores.disabled = true;
            const note = this.report.querySelector('.score-status');
            note.textContent = 'Saving…';
            const status = await progress;
            if (!this.dialog.open || this.cuts !== cuts) return;
            this.reset.disabled = this.serve.disabled = this.scores.disabled = false;
            this.retrySave = status?.failed || status?.scoreStatus === 'unavailable';
            this.reset.textContent = this.retrySave ? 'New game' : 'Retry';
            this.serve.textContent = this.retrySave ? 'Retry save' : 'Next pie';
            if (status?.failed) {
                note.textContent = 'Serving not confirmed. Retry to keep playing.';
                return;
            }
            if (status?.runId) {
                this.runId = status.runId;
                this.pieScores = status.scores;
            } else {
                this.pieScores[this.index] = this.result.score;
            }
            this.updateTally();
            note.textContent = '';
            if (this.complete) return this.showGameResult(status?.scoreStatus);
            this.prev.disabled = this.index === 0;
            this.next.disabled = this.index === levels.length - 1;
            this.nextIndex = this.pieScores.indexOf(null, this.index + 1);
            if (this.nextIndex < 0) this.nextIndex = this.pieScores.indexOf(null);
            if (Number.isInteger(status?.total)) this.showQuest(status);
        }

        showGameResult(scoreStatus) {
            const score = gameScore(this.pieScores);
            this.gameBest = Math.max(this.gameBest, score);
            try { localStorage.setItem(gameBestKey, JSON.stringify(this.gameBest)); } catch { /* Session only. */ }
            this.reset.hidden = !this.retrySave;
            if (!this.retrySave) this.serve.textContent = 'New game';
            this.report.querySelector('b').textContent = score.toLocaleString() + ' points';
            this.report.querySelector('small').textContent = 'Local best ' + this.gameBest.toLocaleString();
            this.report.querySelector('p').textContent = 'All pies served! Last pie +' + this.result.score;
            const note = this.report.querySelector('.score-status');
            if (scoreStatus === 'saved') note.textContent = 'Global score saved.';
            else if (this.retrySave) note.textContent = 'Global score not confirmed.';
            else note.textContent = 'Local score only.';
        }

        showQuest(status) {
            const note = this.report.querySelector('small');
            note.textContent = status.done + '/' + status.total + ' tables';
            if (!status.nextTable) {
                note.textContent = 'Return to Rye';
            } else if (status.served) {
                this.nextIndex = levels.findIndex(level => level.orders.length === status.nextTable);
                this.serve.textContent = status.nextTable + ' guests';
            } else {
                note.textContent = 'Fill one order';
            }
        }

        showResult(result) {
            this.dialog.classList.add('served');
            this.rows.forEach((row, i) => {
                const part = result.slices[i];
                const plate = row.querySelector('canvas');
                plate.hidden = false;
                this.art.plate(plate, part);
                const description = row.querySelector('.order div');
                description.textContent = reaction(part, result.ideal, i);
                const size = document.createElement('span');
                size.textContent = (part.size * 100).toFixed(1) + '%';
                description.append(size);
            });
            this.report.innerHTML = '<b>' + result.score + ' points</b> <small>Pie best ' + this.best[this.index] +
                '</small><p>Fair ' + result.fair + ' · Wishes +' + result.bonus + ' · Few cuts +' +
                result.efficiency + '</p><p class="score-status"></p>';
        }
    };
});
