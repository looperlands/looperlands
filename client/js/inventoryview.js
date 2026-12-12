define(function () {
    function node(tag, name, text = '') {
        const element = document.createElement(tag);
        element.className = name;
        element.textContent = text;
        return element;
    }

    function button(name, label, action) {
        const control = node('button', name);
        control.type = 'button';
        control.setAttribute('aria-label', label);
        control.addEventListener('click', action);
        return control;
    }

    function icon(url) {
        const image = node('img', '');
        image.draggable = false;
        image.alt = '';
        image.src = url;
        return image;
    }

    function gearIcon(app, item, category) {
        const data = item.dynamicNFTData;
        if (category === 'Companions') {
            return icon(data ? 'https://looperlands.sfo3.digitaloceanspaces.com/assets/companion/1/' +
                data.tokenHash + '.png' : 'img/1/' + item.nftId + '.png');
        }
        let url = 'img/3/item-' + item.nftId + '.png';
        if (data) {
            const sprite = loadAssetSprites(data, app.game);
            app.dynamicNFTData[sprite] = data;
            url = setDynamicNFTIconURL(data, app, sprite);
        }
        if (category === 'Tools') return icon(url);

        // Ranged weapons use a frame of the gameplay sheet instead of a separate icon.
        const image = node('img', '');
        image.draggable = false;
        image.alt = '';
        const useFrame = () => {
            image.onerror = null;
            image.className = 'bag-frame';
            image.src = url.replace('/3/', '/1/').replace('item-', '');
        };
        if (data?.assetType === 'ranged_weapon') useFrame();
        else {
            image.onerror = useFrame;
            image.src = url.replace('/3/', '/2/');
        }
        return image;
    }

    class InventoryView {
        constructor(app) {
            this.app = app;
            this.content = document.getElementById('inventorycontent');
            this.entries = [];
            this.cooling = new Set();
            this.content.replaceChildren(this.message('Loading inventory…'));
        }

        message(text) {
            const status = node('p', 'bag-message', text);
            status.setAttribute('role', 'status');
            return status;
        }

        showError() {
            const retry = button('bag-retry', 'Retry', () => this.app.showInventory());
            retry.textContent = 'Retry';
            this.content.replaceChildren(this.message('Couldn’t load your inventory.'), retry);
            retry.focus();
        }

        render({inventory = [], special = [], items = {}, bots = []}) {
            for (const [id, item] of Object.entries(items)) {
                if (item.qty <= 0 || (Types.isResource(Number(id)) && !item.consumable)) continue;
                this.addItem(id, item);
            }
            for (const item of inventory) this.addGear(item, 'Weapons');
            for (const item of special) this.addGear(item, 'Tools');
            for (const bot of bots) if (bot) this.addGear(bot, 'Companions');
            const filters = node('div', 'bag-filters');
            for (const name of ['All', 'Weapons', 'Tools', 'Items', 'Companions']) {
                const count = this.entries.filter(entry => name === 'All' || entry.category === name).length;
                const tab = button('', name + ' (' + count + ')', () => this.filter(name));
                tab.dataset.bagFilter = name;
                tab.textContent = name;
                tab.disabled = !count;
                filters.append(tab);
            }
            this.content.replaceChildren(filters);
            if (!this.entries.length) {
                this.content.append(this.message('Your bag is empty.'));
                return;
            }

            this.filters = filters.children;
            this.grid = node('div', 'bag-grid');
            // Keep the filters under the pointer when the visible item count changes.
            const columns = 5;
            this.grid.style.setProperty('--columns', columns);
            this.grid.style.setProperty('--rows', Math.min(4, Math.ceil(this.entries.length / columns)));
            this.grid.append(...this.entries.map(entry => entry.button));
            this.name = node('strong', 'bag-name');
            this.details = node('span', 'bag-details');
            this.action = node('span', 'bag-action');
            this.summary = node('div', 'bag-summary');
            this.summary.setAttribute('role', 'status');
            this.summary.append(this.action, this.name, this.details);
            this.content.append(this.grid, this.summary);

            this.consumables = new Map(this.entries.filter(entry => entry.consumable).map(entry => [entry.id, entry]));
            if (this.consumables.size) this.createSlots();
            const note = node('p', 'bag-note', 'Built-in attacks hide your weapon. Keep one equipped for damage, traits and weapon XP.');
            note.id = 'weapon-appearance-notice';
            note.setAttribute('role', 'note');
            this.content.append(note);
            this.app.updateWeaponAppearanceNotice();
            this.filter('All');
            this.selected.button.focus({preventScroll: true});
            if (this.cooling.size) {
                this.timer = setInterval(() => this.updateCooldowns(), 1000);
                this.updateCooldowns();
            }
        }

        filter(category) {
            for (const tab of this.filters) tab.setAttribute('aria-pressed', String(tab.dataset.bagFilter === category));
            for (const entry of this.entries) entry.button.hidden = category !== 'All' && category !== entry.category;
            this.grid.scrollTop = 0;
            this.assigning = null;
            this.slotNumber = null;
            this.inspect(this.entries.find(entry => !entry.button.hidden));
        }

        addGear(item, category) {
            const companion = category === 'Companions';
            const equipped = !companion && item.nftId === this.app.game.player.getWeaponName?.();
            const fallback = category === 'Tools' && Types.isFishingRod(Types.getKindFromString(item.nftId))
                ? 'Fishing rod' : category.slice(0, -1);
            const name = item.name || item.weaponName || fallback;
            const level = Number.isFinite(item.level) && item.level > 0 ? 'Level ' + item.level : '';
            const adjusted = level && Number.isFinite(item.normalLevel) && item.normalLevel > 0 && item.normalLevel !== item.level;
            const details = [
                adjusted ? level + ' (base ' + item.normalLevel + ')' : level,
                typeof item.class === 'string' && item.class,
                item.trait,
                Number.isFinite(item.xp) && item.xp >= 0 && item.xp.toLocaleString('en-US') + ' XP'
            ].filter(Boolean).join(' · ');
            const action = () => companion ? this.app.summonInventoryCompanion(item) : this.app.equipInventoryItem(item);
            const entry = {id: item.nftId, name, category, details, verb: companion ? 'Call' : equipped ? 'Equipped' : 'Equip'};
            this.add(entry, gearIcon(this.app, item, category), action);
            if (level) entry.button.append(node('span', 'bag-level', 'Lv ' + item.level));
            if (equipped) entry.button.classList.add('equipped');
        }

        addItem(id, item) {
            const category = Types.isTool(Number(id)) ? 'Tools' : 'Items';
            // Older inventory records include the effect in the display name.
            const [name, ...description] = (item.description || Types.getKindAsString(Number(id)) || 'Item').split(' - ');
            const details = [description.join(' - '), item.effect, item.qty + ' in your bag'].filter(Boolean).join(' · ');
            const entry = {id, name, category, details, consumable: item.consumable, verb: item.consumable ? 'Use' : ''};
            const url = 'img/3/' + item.image + '.png';
            this.add(entry, icon(url), () => {
                if (!item.consumable || this.app.game.player?.isDead || this.app.cooldownMap[id] > Date.now()) return;
                this.app.consumeItem(id);
                this.app.hideInventory();
            });
            const count = node('span', 'itemCount', item.qty);
            count.id = 'count_' + id;
            entry.button.append(count);
            if (this.app.cooldownMap[id] > Date.now()) {
                entry.timer = node('span', 'timer');
                entry.duration = item.maxCooldown;
                entry.button.append(entry.timer);
                this.cooling.add(entry);
            }
            if (!item.consumable) return;
            entry.url = url;
            entry.button.draggable = true;
            entry.button.addEventListener('dragstart', event => event.dataTransfer.setData('text/plain', id));
            entry.button.addEventListener('bag-assign', ({detail}) => {
                if (detail) this.assign(entry, detail);
                else {
                    this.slotNumber = null;
                    this.assigning = entry;
                    this.inspect(entry);
                    this.slots[0].button.focus();
                }
            });
        }

        add(entry, image, action) {
            const label = [entry.verb, entry.name, entry.details].filter(Boolean).join(' ');
            const control = button(entry.consumable ? 'item consumable' : 'item', label, () => {
                if (this.assigning) return this.cancelAssignment();
                this.inspect(entry);
                if (this.slotNumber) return this.assign(entry, this.slotNumber);
                action();
            });
            control.id = 'item_' + entry.id;
            control.dataset.item = entry.id;
            control.dataset.category = entry.category;
            control.append(image);
            control.addEventListener('focus', () => this.inspect(entry));
            control.addEventListener('pointermove', event => {
                if (!this.assigning && !event.buttons && control !== document.activeElement) {
                    control.focus({preventScroll: true});
                }
            });
            entry.button = control;
            this.entries.push(entry);
        }

        inspect(entry) {
            if (this.selected) this.selected.button.classList.remove('selected');
            this.selected = entry;
            entry.button.classList.add('selected');
            this.summary.scrollTop = 0;
            this.name.textContent = entry.name;
            this.action.textContent = this.cooling.has(entry) ? 'Cooling down' : entry.verb;
            this.details.textContent = entry.details;
            if (this.assigning) {
                this.name.textContent = this.assigning.name;
                this.action.textContent = '';
                this.details.textContent = 'Choose a quick slot.';
            } else if (this.slotNumber) {
                this.action.textContent = '';
                this.details.textContent = entry.consumable ? 'Assign to slot ' + this.slotNumber : 'Choose a consumable.';
            }
        }

        createSlots() {
            const row = node('div', 'bag-slots');
            const label = node('span', 'bag-slot-label', 'Quick access slots');
            label.append(node('span', 'bag-keyboard', 'Q or 1–4'), node('span', 'bag-pad', 'X to assign'));
            row.append(label);
            this.slots = [];
            for (let number = 1; number <= 4; number++) {
                const slot = button('slot', 'Slot ' + number, () => {
                    if (this.assigning) return this.assign(this.assigning, number);
                    // Picking a slot first never spends an item, even with a mixed input sequence.
                    this.filter('All');
                    this.slotNumber = number;
                    this.consumables.values().next().value.button.focus();
                });
                slot.id = 'consumableSlot' + number;
                const container = node('span', 'itemContainer');
                slot.append(container, node('span', 'shortcut', number));
                slot.addEventListener('dragover', event => {
                    event.preventDefault();
                    slot.classList.add('dragover');
                });
                slot.addEventListener('dragleave', () => slot.classList.remove('dragover'));
                slot.addEventListener('drop', event => {
                    event.preventDefault();
                    slot.classList.remove('dragover');
                    this.assign(this.consumables.get(event.dataTransfer.getData('text/plain')), number);
                });
                this.slots.push({button: slot, container});
                row.append(slot);
            }
            this.content.append(row);
            this.updateSlots();
        }

        updateSlots() {
            const assigned = this.app.settings.getInventorySlots() || [];
            this.slots.forEach(({button, container}, index) => {
                const item = this.consumables.get(String(assigned[index]));
                container.replaceChildren();
                if (item) container.append(icon(item.url));
                button.setAttribute('aria-label', 'Quick slot ' + (index + 1) + ', ' + (item ? item.name : 'empty'));
            });
        }

        cancelAssignment() {
            if (!this.assigning && !this.slotNumber) return false;
            const entry = this.assigning || this.selected;
            this.assigning = null;
            this.slotNumber = null;
            this.inspect(entry);
            entry.button.focus();
            return true;
        }

        assign(entry, number) {
            if (!entry?.consumable || !Number.isInteger(number) || number < 1 || number > 4) return;
            const slots = this.app.settings.getInventorySlots() || [];
            slots[number - 1] = Number(entry.id);
            this.app.settings.setInventorySlots(slots);
            this.app.consumableHud?.tick(Date.now());
            this.updateSlots();
            this.assigning = null;
            this.slotNumber = null;
            this.inspect(entry);
            entry.button.focus();
            this.action.textContent = 'Slot ' + number;
            this.details.textContent = 'Assigned to slot ' + number;
        }

        updateCooldowns() {
            for (const entry of this.cooling) {
                const remaining = this.app.cooldownMap[entry.id] - Date.now();
                if (remaining > 0) {
                    entry.timer.textContent = this.app.game.msToTime(remaining);
                    entry.button.style.setProperty('--remaining', Math.min(100, 100 * remaining / (entry.duration || remaining)) + '%');
                } else {
                    entry.timer.remove();
                    entry.button.style.removeProperty('--remaining');
                    this.cooling.delete(entry);
                    if (entry === this.selected) this.inspect(entry);
                    if (entry.consumable) this.app.markCooldownReady(entry.id);
                }
            }
            if (!this.cooling.size) clearInterval(this.timer);
        }

        destroy() {
            clearInterval(this.timer);
            this.content.replaceChildren();
        }
    }

    return InventoryView;
});
