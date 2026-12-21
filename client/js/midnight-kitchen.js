define([], function () {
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
                    <div class="gauge" hidden><span></span><i></i></div>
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
            this.find = selector => this.dialog.querySelector(selector);
            this.action = this.find('.action');
            this.gauge = this.find('.gauge');
            this.feedback = this.find('.feedback');
            this.find('.exit').onclick = () => this.close();
            this.dialog.oncancel = event => {event.preventDefault(); this.close();};
            for (const type of ['click', 'mousemove', 'touchstart', 'touchmove', 'keydown', 'keyup']) {
                this.dialog.addEventListener(type, event => event.stopPropagation());
            }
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

        async request(action) {
            if (this.pending || !this.dialog.open || !this.nearby()) return;
            const key = this.order?.key;
            const url = '/session/' + encodeURIComponent(this.sessionId) + '/midnight-kitchen';
            const token = this.pending = {};
            this.action.disabled = true;
            const options = {timeout: 8000};
            try {
                const result = action ? await axios.post(url, {
                    key, action, ...(action === 'cook' && {items: [...this.mix]})
                }, options) : await axios.get(url, options);
                if (token !== this.pending || !this.nearby()) return;
                const order = result.data;
                if (order.miss) {
                    this.feedback.textContent = 'Just missed! Your ingredients are safe. Try again on green.';
                    this.game.audioManager?.playSound('chess-tap');
                    this.action.disabled = false;
                    this.action.focus();
                } else if (order.heat) this.startHeat(order.heat);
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
                if (token === this.pending) this.pending = null;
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
                const action = added ? 'In the pot' : order.active ? 'Add ×' + item.required : 'Ready';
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
                this.feedback.textContent = message || thanks + 'Tap each ingredient to add the amount shown. Serve on green to spend it.';
                this.button('Cook', () => this.request('cook'));
                this.action.disabled = this.mix.size !== order.ingredients.length;
            }
        }

        startHeat({period, opens, closes}) {
            for (const button of this.dialog.querySelectorAll('.ingredients button')) button.disabled = true;
            this.gauge.hidden = false;
            const band = this.find('.gauge span');
            band.style.left = (opens / period * 100) + '%';
            band.style.width = ((closes - opens) / period * 100) + '%';
            const spoon = this.find('.gauge i');
            const still = this.game.app.settings.getReducedMotion();
            spoon.hidden = still;
            this.feedback.textContent = still ? 'Serve when the button says “Serve now”.' : 'Serve as the spoon crosses the green band.';
            this.button('Wait…', () => this.request('serve'));
            this.action.focus();
            const start = performance.now();
            const animate = now => {
                const elapsed = (now - start) % period;
                if (!still) spoon.style.left = (elapsed / period * 100) + '%';
                const ready = elapsed >= opens && elapsed <= closes;
                if (ready !== this.action.classList.contains('ready')) {
                    this.action.classList.toggle('ready', ready);
                    this.action.textContent = ready ? 'Serve now' : 'Wait…';
                }
                this.frame = requestAnimationFrame(animate);
            };
            this.frame = requestAnimationFrame(animate);
        }

        stopHeat() {
            cancelAnimationFrame(this.frame);
            this.action.classList.remove('ready');
            this.gauge.hidden = true;
        }
    };
});
