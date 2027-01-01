define(['burrwood-brewing'], function (Brewing) {
    function ingredientIcon(item) {
        const image = document.createElement('img');
        image.src = 'img/1/' + (item.source === 'catch' ? '' : 'item-burrwood_') + item.item + '.png';
        image.alt = item.name;
        return image;
    }

    function needsMore(item) {
        return item.collected < item.required;
    }

    const gathering = {
        catch: ['Go fishing', 'Bobbin has a free Willow Rod at the Stump Square pier.'],
        forage: ['Go foraging', 'Pick the plants marked in Hints.'],
        loot: ['Gather drops', 'Pick up the drops from the listed mobs.']
    };

    function layout() {
        const dialog = document.createElement('dialog');
        dialog.className = 'midnight-kitchen';
        dialog.setAttribute('aria-label', 'Morel’s Midnight Kitchen');
        dialog.innerHTML = `
            <header>
                <span class="cook"></span>
                <div><small></small><h2>Morel’s Midnight Kitchen</h2></div>
                <button class="open-kettle">Brew potions</button>
                <button class="exit" aria-label="Close kitchen">×</button>
            </header>
            <main>
                <section class="hearth">
                    <div class="score"></div>
                    <div class="simmer"><img src="img/1/burrwood-midnight-kitchen.png" alt=""></div>
                    <strong class="points"></strong>
                    <div class="upcoming"></div>
                </section>
                <section class="ticket">
                    <h3></h3>
                    <small class="effort" hidden></small>
                    <div class="ingredients"></div>
                    <div class="recipe" hidden></div>
                    <p class="feedback" aria-live="polite">Checking the orders…</p>
                    <button class="action" disabled>One moment…</button>
                </section>
            </main>
            <p class="reset-time">Only a successful serve uses ingredients from your bag. Kitchen points reset at midnight UTC.</p>`;
        return dialog;
    }

    return class MidnightKitchen {
        constructor(game) {
            this.game = game;
            this.mix = new Set();
            this.dialog = layout();
            this.dialog.gamepadSession = this;
            this.find = selector => this.dialog.querySelector(selector);
            this.action = this.find('.action');
            this.recipe = this.find('.recipe');
            this.dialog.addEventListener('keydown', event => {
                if (!this.heat || event.repeat || event.ctrlKey || event.altKey || event.metaKey) return;
                if (/^[1-5]$/.test(event.key)) {
                    event.preventDefault();
                    this.hit(Number(event.key) - 1);
                }
            });
            this.feedback = this.find('.feedback');
            this.find('.exit').onclick = () => this.close();
            this.find('.open-kettle').onclick = () => {
                if (this.heat || this.pending || !this.nearby()) return;
                this.close(false);
                Brewing.open(this.game, this.tile);
            };
            this.dialog.oncancel = event => {event.preventDefault(); this.close();};
            for (const type of ['click', 'mousemove', 'touchstart', 'touchmove', 'keydown', 'keyup']) {
                this.dialog.addEventListener(type, event => event.stopPropagation());
            }
        }

        handleGamepad(button, down) {
            if (!down) return;
            if (button === 'b') this.close();
            else if (!this.pending) this.game.app.menuNavigation.navigateDialog(this.dialog, button);
        }

        nearby() {
            return this.game.mapId === 'burrwood' && !this.game.mapTransition?.active && !this.game.disconnected &&
                this.game.sessionId === this.sessionId && this.game.player === this.player &&
                this.player && !this.player.isDead && this.game.isNearTileAction(this.tile);
        }

        open(tile) {
            if (this.dialog.open) return;
            if (this.player !== this.game.player || this.sessionId !== this.game.sessionId) this.mix.clear();
            this.tile = tile;
            this.player = this.game.player;
            this.sessionId = this.game.sessionId;
            if (!this.nearby()) return;
            this.find('header small').textContent = this.player.getScene?.()?.name || 'Daily orders';
            this.find('.simmer').classList.toggle('still', this.game.app.settings.getReducedMotion());
            this.game.keyboardHandler?.handleBlur();
            this.draw();
            document.body.append(this.dialog);
            this.dialog.showModal();
            this.watch = setInterval(() => {if (!this.nearby()) this.close(false);}, 200);
            return this.request();
        }

        close(rearm = true) {
            if (!this.dialog.open) return;
            clearInterval(this.watch);
            this.stopHeat();
            this.pending = null;
            this.dialog.close();
            this.dialog.remove();
            if (rearm && this.nearby()) this.game.showTileActionBubble(this.tile, this.tile.inspection);
        }

        async request(action, input = {}) {
            if (this.pending || !this.dialog.open || !this.nearby()) return;
            const key = this.order?.key;
            const url = '/session/' + encodeURIComponent(this.sessionId) + '/midnight-kitchen';
            const token = this.pending = {};
            this.action.disabled = true;
            this.find('.open-kettle').disabled = true;
            const options = {timeout: 8000};
            const sent = performance.now();
            try {
                if (action === 'cook') input = {items: [...this.mix]};
                const result = action ? await axios.post(url, {
                    key, action, ...input
                }, options) : await axios.get(url, options);
                if (token !== this.pending || !this.nearby()) return;
                const order = result.data;
                if (order.miss) this.missed(order.miss);
                else if (order.heat) this.advance(order.heat, sent);
                else {
                    if (order.servedGuest) {
                        this.game.tileActions?.refreshInventory?.();
                        this.game.audioManager?.playSound('toast-clink');
                    }
                    this.draw(order);
                }
            } catch (error) {
                if (token !== this.pending || !this.nearby()) return;
                const latest = error.response?.data;
                if (error.response?.status === 409 && Array.isArray(latest?.ingredients)) {
                    this.draw(latest, 'Your bag or order changed. Check the updated amounts.');
                } else {
                    this.draw(null, 'Could not confirm the ticket. Check again at the pot.');
                    this.button('Check orders', () => this.request());
                }
            } finally {
                if (token === this.pending) {
                    this.pending = null;
                    this.find('.open-kettle').disabled = !!this.heat;
                    if (!this.heat && this.game.gamepadListener?.isActive()) {
                        (this.find('.ingredients button:enabled') || this.action).focus();
                    }
                }
            }
        }

        button(label, fn) {
            this.action.textContent = label;
            this.action.disabled = !fn;
            this.action.onclick = fn || null;
        }

        showNextDishes(dishes) {
            const list = this.find('.upcoming');
            list.replaceChildren();
            list.hidden = !dishes.length;
            if (!dishes.length) return;
            const heading = document.createElement('strong');
            heading.textContent = 'Up next';
            list.append(heading);
            for (const dish of dishes) {
                const title = document.createElement('small');
                title.textContent = dish.dish;
                const row = document.createElement('div');
                for (const item of dish.ingredients) {
                    const stack = document.createElement('span');
                    const icon = ingredientIcon(item);
                    icon.title = item.name;
                    const amount = document.createElement('b');
                    amount.textContent = '×' + item.required;
                    stack.append(icon, amount);
                    row.append(stack);
                }
                list.append(title, row);
            }
        }

        ingredientSlot(item, order, ready) {
            const slot = document.createElement('button');
            const image = ingredientIcon(item);
            image.alt = '';
            const text = document.createElement('span');
            const label = document.createElement('strong');
            const amount = document.createElement('span');
            const hint = document.createElement('small');
            label.textContent = item.name;
            amount.className = 'amount';
            amount.textContent = item.collected + ' / ' + item.required;
            text.append(label, amount, hint);
            slot.append(image, text);
            slot.disabled = !order.active || needsMore(item);
            if (needsMore(item)) {
                hint.textContent = item.source === 'loot' ? item.enemy + ' · ' + item.directions : item.directions;
                return slot;
            }
            const update = () => {
                const added = this.mix.has(item.item);
                slot.setAttribute('aria-pressed', String(added));
                const action = added ? 'Prepped' : order.active ? 'Add ×' + item.required : 'Ready';
                hint.textContent = action + ' · ' + item.available + ' in bag';
            };
            update();
            slot.onclick = () => {
                if (slot.disabled || this.pending) return;
                if (this.mix.has(item.item)) this.mix.delete(item.item);
                else this.mix.add(item.item);
                update();
                this.game.audioManager?.playSound('chess-tap');
                if (ready) this.action.disabled = this.mix.size !== order.ingredients.length;
            };
            return slot;
        }

        draw(order, message) {
            this.stopHeat();
            this.order = order;
            if (message) this.mix.clear();
            this.find('.ingredients').replaceChildren();
            this.showNextDishes(order?.upcoming || []);
            this.find('.score').textContent = order ? order.served + ' / ' + order.total + ' served' : '';
            this.find('.points').textContent = order ? order.points + ' / ' + (order.total * order.pointsPerDish) + ' points' : '';
            this.find('.effort').hidden = !order?.ingredients.length;
            this.find('h3').textContent = order?.dish || (order ? 'The last bowl' : 'Today’s orders');
            if (!order) {
                this.feedback.textContent = message || 'Checking the orders…';
                this.button('One moment…');
                return;
            }
            const thanks = order.servedGuest ? order.servedGuest + ' loved it! +' + order.pointsPerDish + ' kitchen points. ' : '';
            if (!order.ingredients.length) {
                this.feedback.textContent = thanks + 'Everyone’s fed. Come back after midnight UTC for a new menu.';
                this.button('Finish shift', () => this.close());
                return;
            }
            const next = order.ingredients.find(needsMore);
            const ready = !next;
            // Staging is local to this order. Recheck the bag when returning from gathering.
            if (!order.active || order.key !== this.mixKey) this.mix.clear();
            this.mixKey = order.key;
            this.mix = new Set(order.ingredients.filter(item => this.mix.has(item.item) && !needsMore(item)).map(item => item.item));
            const collected = order.ingredients.reduce((sum, item) => sum + item.collected, 0);
            const required = order.ingredients.reduce((sum, item) => sum + item.required, 0);
            this.find('.effort').textContent = order.effort + ' route · ' + collected + ' / ' + required + ' in bag';
            this.find('h3').textContent = order.guest + ' · ' + order.dish;
            for (const item of order.ingredients) {
                this.find('.ingredients').append(this.ingredientSlot(item, order, ready));
            }
            if (!order.active) {
                this.feedback.textContent = message || 'Stock up anytime. Drops, fish and plants already in your bag count. Earn ' +
                    order.pointsPerDish + ' points per bowl.';
                this.button('Take today’s shift', () => this.request('accept'));
            } else if (!ready) {
                const [label, tip] = gathering[next.source];
                this.feedback.textContent = message || thanks + 'Choose Midnight Kitchen in Hints [H]. ' + tip;
                this.button(label, () => this.close());
            } else {
                this.feedback.textContent = message || thanks + 'Tap each stack to prep it. Read the recipe before the timers start.';
                this.button('Cook', () => this.showRecipe());
                this.action.disabled = this.mix.size !== order.ingredients.length;
            }
        }

        showRecipe() {
            const {ingredients, recipe} = this.order;
            this.dialog.classList.add('cooking');
            this.find('.ingredients').hidden = true;
            this.find('.upcoming').hidden = true;
            this.recipe.hidden = false;
            this.recipe.replaceChildren();
            this.find('.effort').textContent = recipe.length + ' steps · Read the recipe before you start';
            this.feedback.textContent = 'Tap each row in order when it turns green, or use keys 1–' + recipe.length + '.';
            this.button('Start cooking', () => this.request('cook'));
            this.action.focus();
            this.dialog.scrollTop = 0;
            const still = this.game.app.settings.getReducedMotion();
            const duration = recipe.at(-1).closes + 350;
            this.rows = recipe.map((step, index) => {
                const row = document.createElement('button');
                row.className = 'step';
                row.disabled = true;
                row.onclick = () => this.hit(index);
                const number = document.createElement('b');
                number.textContent = index + 1;
                const icons = document.createElement('span');
                icons.className = 'foods';
                for (const id of step.items) {
                    const image = ingredientIcon(ingredients.find(food => food.item === id));
                    image.title = image.alt;
                    icons.append(image);
                }
                const label = document.createElement('strong');
                label.textContent = step.label;
                const status = document.createElement('small');
                status.textContent = (step.opens / 1000).toFixed(1) + 's';
                const gauge = document.createElement('span');
                gauge.className = 'gauge';
                const band = document.createElement('span');
                band.style.left = (step.opens / duration * 100) + '%';
                band.style.width = ((step.closes - step.opens) / duration * 100) + '%';
                const marker = document.createElement('i');
                marker.hidden = still;
                gauge.append(band, marker);
                row.append(number, icons, label, status, gauge);
                this.recipe.append(row);
                return {row, status, marker, step};
            });
            this.duration = duration;
        }

        hit(index) {
            if (!this.heat || this.pending || index < this.heat.next || !this.rows[index]) return;
            return this.request('step', {step: this.rows[index].step.id, attempt: this.heat.attempt});
        }

        advance(heat, sent) {
            this.heat = heat;
            const {next} = heat;
            const count = this.rows.length;
            this.find('.effort').textContent = 'Step ' + (next + 1) + ' / ' + count + ' · ' + this.rows[next].step.label;
            if (next) {
                this.game.audioManager?.playSound('chess-tap');
                const {row, status} = this.rows[next - 1];
                row.disabled = true;
                row.classList.remove('ready');
                row.classList.add('done');
                status.textContent = 'Done';
                this.rows[next].row.focus({preventScroll: true});
                return;
            }
            this.action.hidden = true;
            this.feedback.textContent = this.game.gamepadListener?.isActive() ?
                'Press A on “Now!” A miss restarts the recipe.' :
                'Tap on “Now” or press the row number. A miss restarts the recipe.';
            for (const {row} of this.rows) row.disabled = false;
            this.rows[0].row.focus({preventScroll: true});
            // Estimate the server start at the midpoint of the cook round trip.
            // Every row keeps running while the server checks the previous tap.
            const start = (sent + performance.now()) / 2;
            const animate = now => {
                if (!this.heat) return;
                const elapsed = Math.max(0, now - start);
                const current = this.heat.next;
                const active = this.rows[current].step;
                if (!this.pending && elapsed > active.closes) {
                    this.missed('Too late · ' + active.label);
                    return;
                }
                const position = Math.min(1, elapsed / this.duration) * 100 + '%';
                for (let i = current; i < count; i++) {
                    const {row, marker, status, step} = this.rows[i];
                    if (!marker.hidden) marker.style.left = position;
                    const ready = i === current && elapsed >= step.opens && elapsed <= step.closes;
                    row.classList.toggle('ready', ready);
                    const text = i === current && this.pending ? '…' : ready ? 'Now!' :
                        (Math.max(0, step.opens - elapsed) / 1000).toFixed(1) + 's';
                    if (text !== status.textContent) status.textContent = text;
                }
                this.frame = requestAnimationFrame(animate);
            };
            this.frame = requestAnimationFrame(animate);
        }

        missed(reason) {
            this.stopHeat();
            this.showRecipe();
            this.feedback.textContent = reason + '. Your ingredients are safe.';
            this.button('Try again', () => this.request('cook'));
            this.game.audioManager?.playSound('chess-tap');
        }

        stopHeat() {
            cancelAnimationFrame(this.frame);
            this.heat = null;
            this.rows = [];
            this.recipe.hidden = true;
            this.find('.open-kettle').disabled = !!this.pending;
            this.dialog.classList.remove('cooking');
            this.find('.ingredients').hidden = false;
            this.action.hidden = false;
        }
    };
});
