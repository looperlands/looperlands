define(['cardartwork'], function (CardArtwork) {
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

    // The slot and its tag have independent image lifetimes but share one asset lookup.
    function gearArtwork(app, item, category) {
        const data = item.dynamicNFTData;
        if (category === 'Companions') {
            const sprite = item.evolutionSprite || data?.tokenHash;
            const url = sprite ? CardArtwork.companionSource(sprite).url : 'img/1/' + item.nftId + '.png';
            return () => icon(url);
        }
        let sprite = item.nftId;
        let url = 'img/3/item-' + sprite + '.png';
        if (data) {
            sprite = loadAssetSprites(data, app.game);
            app.dynamicNFTData[sprite] = data;
            url = setDynamicNFTIconURL(data, app, sprite);
        }
        if (category === 'Tools') return () => icon(url);
        return () => weaponIcon(app.game, sprite, url, data);
    }

    function weaponIcon(game, sprite, url, data) {
        // Ranged weapons use a frame of the gameplay sheet instead of a separate icon.
        const image = node('img', '');
        image.draggable = false;
        image.alt = '';
        const useFrame = async () => {
            image.onerror = null;
            const sheet = data ? url.replace('/3/', '/1/').replace('_icon.png', '.png') : 'img/1/' + sprite + '.png';
            const art = node('span', 'bag-art');
            if (await CardArtwork.renderSpriteSlot(art, game, sprite, sheet)) {
                image.replaceWith(art);
                return;
            }
            // A remote image can still be displayed when canvas access is denied.
            image.className = 'bag-frame';
            image.src = sheet;
        };
        if (data?.assetType === 'ranged_weapon') useFrame();
        else {
            image.onerror = useFrame;
            image.src = url.replace('/3/', '/2/');
        }
        return image;
    }

    // These are hints about the equipped trait. Combat and fishing resolve it on the server.
    const traitHints = new Map([
        ['speed', 'Shortens the delay between attacks as the weapon levels up.'],
        ['crit', 'Critical hits deal triple damage.'],
        ['aoe', 'Can hit nearby enemies and heal you from the extra damage.'],
        ['upper_hand', 'Can double the width of the fishing target and its bullseye.'],
        ['lucky', 'Can roll a second catch and keep the rarer fish.'],
        ['double_catch', 'Can land two fish in a single cast.']
    ]);

    function traitLabel(trait) {
        if (!trait || trait === 'null') return '';
        const label = trait === 'aoe' ? 'Area of Effect' : trait === 'crit' ? 'Critical' :
            trait.replace(/_/g, ' ').replace(/\b\w/g, letter => letter.toUpperCase());
        return 'Trait · ' + label;
    }

    class InventoryView {
        constructor(app) {
            this.app = app;
            this.content = document.getElementById('inventorycontent');
            this.content.dataset.map = app.game.mapId;
            this.entries = [];
            this.itemNames = new Map(Types.mapmakerEntities?.filter(entry => entry.type === 'item')
                .map(entry => [String(entry.kind), entry.name]));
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
            for (const item of inventory) this.addGear(item, 'Weapons');
            for (const item of special) this.addGear(item, 'Tools');
            for (const [id, item] of Object.entries(items)) {
                if (item.qty <= 0 || (Types.isResource(Number(id)) && !item.consumable)) continue;
                this.addItem(id, item);
            }
            for (const bot of bots) if (bot) this.addGear(bot, 'Companions');
            if (!this.entries.length) {
                this.content.replaceChildren(this.message('Your bag is empty.'));
                return;
            }

            const sections = node('div', 'bag-sections');
            this.groups = [];
            for (const category of ['Weapons', 'Tools', 'Items', 'Companions']) {
                const entries = this.entries.filter(entry => entry.category === category);
                const section = node('section', 'bag-section');
                section.dataset.category = category;
                const heading = button('bag-heading', category, () => {
                    this.expanded = this.expanded === category ? null : category;
                    this.filter();
                });
                heading.textContent = category;
                if (entries.length) heading.title = 'Expand ' + category.toLowerCase();
                heading.setAttribute('aria-pressed', 'false');
                heading.disabled = !entries.length;
                const total = node('span', 'bag-total', entries.length);
                heading.append(total);
                const grid = node('div', 'bag-grid');
                grid.id = 'inventory-' + category.toLowerCase();
                heading.setAttribute('aria-controls', grid.id);
                grid.setAttribute('role', 'group');
                grid.setAttribute('aria-label', category);
                if (entries.length) grid.append(...entries.map(entry => entry.button));
                else grid.append(node('span', 'bag-empty', 'Empty'));
                section.append(heading, grid);
                sections.append(section);
                this.groups.push({section, heading, grid, total, entries, category});
            }
            this.search = node('input', 'bag-search');
            this.search.type = 'search';
            this.search.placeholder = 'Find item';
            this.search.setAttribute('aria-label', 'Find item');
            this.search.addEventListener('input', () => this.filter());
            this.search.addEventListener('keydown', event => {
                if (event.isComposing || !['Enter', 'ArrowDown'].includes(event.key)) return;
                event.preventDefault();
                this.selected?.button.focus();
            });
            this.noMatches = this.message('No matches. Try a different name or effect.');
            this.noMatches.hidden = true;
            sections.append(this.noMatches);

            this.consumables = new Map(this.entries.filter(entry => entry.consumable).map(entry => [entry.id, entry]));
            this.content.replaceChildren(this.search, sections, this.createTag());
            const note = node('p', 'bag-note', 'Built-in attacks hide your weapon. Keep one equipped for damage, traits and weapon XP.');
            note.id = 'weapon-appearance-notice';
            note.setAttribute('role', 'note');
            this.content.append(note);
            this.app.updateWeaponAppearanceNotice();
            sections.querySelector('.item').focus({preventScroll: true});
            if (this.cooling.size) {
                this.timer = setInterval(() => this.updateCooldowns(), 1000);
                this.updateCooldowns();
            }
        }

        createTag() {
            this.picture = node('div', 'bag-picture');
            this.name = node('strong', 'bag-name');
            this.meta = node('span', 'bag-meta');
            this.attribute = node('strong', 'bag-attribute');
            this.details = node('span', 'bag-details');
            this.notes = node('span', 'bag-notes');
            this.cooldown = node('span', 'bag-cooldown');
            this.info = node('div', 'bag-info');
            this.info.setAttribute('role', 'status');
            this.info.append(this.name, this.meta, this.attribute, this.details, this.notes, this.cooldown);
            this.action = node('button', 'bag-action');
            this.action.type = 'button';
            this.action.addEventListener('click', () => this.selected?.button.click());
            this.assignButton = node('button', 'bag-assign');
            this.assignButton.type = 'button';
            this.assignButton.addEventListener('click', () => {
                if (!this.cancelAssignment()) this.chooseSlot(this.selected);
            });
            const tag = node('aside', 'bag-summary');
            tag.setAttribute('aria-label', 'Item details');
            tag.append(this.picture, this.info, this.action, this.assignButton);
            if (this.consumables.size) tag.append(this.createSlots());
            return tag;
        }

        filter() {
            clearTimeout(this.hoverTimer);
            const query = this.search.value.trim().toLowerCase();
            let first;
            for (const {section, heading, grid, total, entries, category} of this.groups) {
                const expanded = category === this.expanded;
                heading.setAttribute('aria-pressed', String(expanded));
                if (entries.length) heading.title = expanded ? 'Show all categories' : 'Expand ' + category.toLowerCase();
                heading.setAttribute('aria-label', expanded ? 'Show all categories' : category);
                let count = 0;
                for (const entry of entries) {
                    entry.button.hidden = Boolean(this.expanded && !expanded) || !entry.searchText.includes(query);
                    if (entry.button.hidden) continue;
                    if (!first) first = entry;
                    count++;
                }
                grid.scrollTop = 0;
                total.textContent = count;
                section.hidden = !expanded && !count && !!(query || this.expanded);
            }
            this.noMatches.hidden = !!first;
            if (first) this.inspect(first);
            else {
                this.selected?.button.classList.remove('selected');
                this.selected = null;
                this.picture.replaceChildren();
                this.name.textContent = 'Nothing found';
                this.meta.textContent = this.attribute.textContent = this.details.textContent = '';
                this.notes.textContent = this.cooldown.textContent = '';
                this.action.hidden = this.assignButton.hidden = true;
            }
        }

        back() {
            if (this.cancelAssignment()) return true;
            if (this.search?.value) this.search.value = '';
            else if (this.expanded) this.expanded = null;
            else return false;
            this.filter();
            this.selected.button.focus();
            return true;
        }

        addGear(item, category) {
            const companion = category === 'Companions';
            const equipped = !companion && item.nftId === this.app.game.player.getWeaponName?.();
            const fallback = category === 'Tools' && Types.isFishingRod(Types.getKindFromString(item.nftId))
                ? 'Fishing rod' : category.slice(0, -1);
            const name = item.name || item.weaponName || fallback;
            const level = Number.isFinite(item.level) && item.level > 0 ? 'Level ' + item.level : '';
            const adjusted = level && Number.isFinite(item.normalLevel) && item.normalLevel > 0 && item.normalLevel !== item.level;
            const meta = adjusted ? level + ' (base ' + item.normalLevel + ')' : level;
            const trait = typeof item.trait === 'string' ? item.trait.trim().toLowerCase() : '';
            const notes = [
                typeof item.class === 'string' && item.class !== 'null' && item.class,
                Number.isFinite(item.xp) && item.xp >= 0 && item.xp.toLocaleString('en-US') + ' XP'
            ].filter(Boolean).join(' · ');
            const action = () => companion ? this.app.summonInventoryCompanion(item) : this.app.equipInventoryItem(item);
            const entry = {id: item.nftId, name, category, meta, attribute: traitLabel(trait), notes,
                details: traitHints.get(trait) || '', equipped, verb: companion ? 'Call' : equipped ? 'Equipped' : 'Equip'};
            this.add(entry, gearArtwork(this.app, item, category), action);
            if (level) entry.button.append(node('span', 'bag-level', item.level));
            if (equipped) entry.button.classList.add('equipped');
        }

        addItem(id, item) {
            const category = Types.isTool(Number(id)) ? 'Tools' : 'Items';
            // Legacy items store "name - effect". Mapmaker supplies a separate name and description.
            const fish = !/^\d+$/.test(id);
            const authoredName = item.name || this.itemNames.get(id);
            const [label, ...legacyEffect] = (item.description || '').split(' - ');
            const name = authoredName || (fish ? AltNames.getName(id) : label || Types.getKindAsString(Number(id))) || 'Item';
            const notes = authoredName && item.description !== name ? item.description : '';
            const details = item.effect || (!authoredName && legacyEffect.join(' - ')) || (fish ? label : '');
            const cooldown = item.consumable && item.maxCooldown ? item.maxCooldown / 1000 + 's cooldown' : '';
            const entry = {id, name, category, details, notes, cooldown, meta: item.qty + ' in your bag',
                attribute: details && item.consumable ? 'Effect' : '',
                consumable: item.consumable, verb: item.consumable ? 'Use' : ''};
            const url = 'img/3/' + item.image + '.png';
            this.add(entry, () => item.art ? this.app.inventorySheetIcon(item.art) : icon(url), () => {
                if (!item.consumable || this.app.game.player?.isDead) return;
                if (this.app.cooldownMap[id] > Date.now() && !this.app.consumableHud.extensionSeconds(id)) return;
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
            entry.button.draggable = true;
            entry.button.addEventListener('dragstart', event => event.dataTransfer.setData('text/plain', id));
            entry.button.addEventListener('bag-assign', ({detail}) => {
                if (detail) this.assign(entry, detail);
                else this.chooseSlot(entry);
            });
        }

        add(entry, artwork, action) {
            const label = [entry.verb, entry.name, entry.meta, entry.attribute, entry.details, entry.notes, entry.cooldown]
                .filter(Boolean).join(' ');
            entry.searchText = (entry.category + ' ' + label).toLowerCase();
            entry.artwork = artwork;
            const control = button(entry.consumable ? 'item consumable' : 'item', label, () => {
                if (this.assigning) return this.cancelAssignment();
                this.inspect(entry);
                if (this.slotNumber) return this.assign(entry, this.slotNumber);
                action();
            });
            control.id = 'item_' + entry.id;
            control.dataset.item = entry.id;
            control.dataset.name = entry.name;
            control.dataset.category = entry.category;
            control.append(artwork());
            control.addEventListener('focus', () => this.inspect(entry));
            // Passing across another slot on the way to the tag should not change its action.
            control.addEventListener('pointerenter', event => {
                if (event.pointerType === 'touch' || event.buttons || this.assigning) return;
                clearTimeout(this.hoverTimer);
                this.hoverTimer = setTimeout(() => {
                    if (this.assigning || control.hidden) return;
                    if (document.activeElement === this.search) this.inspect(entry);
                    else control.focus({preventScroll: true});
                }, 140);
            });
            control.addEventListener('pointerleave', () => clearTimeout(this.hoverTimer));
            entry.button = control;
            this.entries.push(entry);
        }

        inspect(entry) {
            clearTimeout(this.hoverTimer);
            if (this.assigning) entry = this.assigning;
            if (entry !== this.selected) {
                this.picture.replaceChildren(entry.artwork());
                this.picture.dataset.category = entry.category;
            }
            if (this.selected) this.selected.button.classList.remove('selected');
            this.selected = entry;
            entry.button.classList.add('selected');
            this.info.scrollTop = 0;
            this.name.textContent = entry.name;
            this.meta.textContent = entry.meta;
            this.attribute.textContent = entry.attribute || '';
            this.details.textContent = entry.details;
            this.notes.textContent = entry.notes || '';
            this.cooldown.textContent = entry.cooldown || '';
            const cooldown = this.cooling.has(entry) && !entry.bonus;
            const choosing = !!(this.assigning || this.slotNumber);
            this.action.textContent = entry.bonus ? 'Extend +' + entry.bonus + 's' : cooldown ? 'Cooling down' : entry.verb;
            this.action.hidden = choosing || !entry.verb;
            this.action.disabled = cooldown || !!entry.equipped;
            this.assignButton.hidden = !choosing && !entry.consumable;
            this.assignButton.textContent = choosing ? 'Cancel' : 'Assign slot';
            this.assignButton.dataset.choosing = String(choosing);
            if (this.assigning) {
                this.attribute.textContent = '';
                this.details.textContent = 'Choose a quick slot.';
            } else if (this.slotNumber) {
                this.attribute.textContent = '';
                this.details.textContent = entry.consumable ? 'Assign to slot ' + this.slotNumber : 'Choose a consumable.';
            }
        }

        chooseSlot(entry) {
            if (!entry?.consumable) return;
            this.slotNumber = null;
            this.setAssigning(entry);
            this.inspect(entry);
            this.slots[0].button.focus();
        }

        setAssigning(entry) {
            this.assigning = entry;
            this.search.disabled = !!entry;
            for (const group of this.groups) group.heading.disabled = !!entry || !group.entries.length;
        }

        createSlots() {
            const row = node('div', 'bag-slots');
            row.setAttribute('role', 'group');
            row.setAttribute('aria-label', 'Quick slots');
            this.slots = [];
            for (let number = 1; number <= 4; number++) {
                const slot = button('slot', 'Slot ' + number, () => {
                    if (this.assigning) return this.assign(this.assigning, number);
                    // Picking a slot first never spends an item, even with a mixed input sequence.
                    this.slotNumber = number;
                    const match = [...this.consumables.values()].find(entry => !entry.button.hidden);
                    if (!match) {
                        this.search.value = '';
                        this.expanded = null;
                        this.filter();
                    }
                    (match || this.consumables.values().next().value).button.focus();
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
            this.updateSlots();
            return row;
        }

        updateSlots() {
            const assigned = this.app.settings.getInventorySlots() || [];
            this.slots.forEach(({button, container}, index) => {
                const item = this.consumables.get(String(assigned[index]));
                container.replaceChildren();
                if (item) container.append(item.artwork());
                button.setAttribute('aria-label', 'Quick slot ' + (index + 1) + ', ' + (item ? item.name : 'empty'));
            });
        }

        cancelAssignment() {
            if (!this.assigning && !this.slotNumber) return false;
            const entry = this.assigning || this.selected;
            this.setAssigning(null);
            this.slotNumber = null;
            if (!entry) {
                this.search.focus();
                return true;
            }
            this.inspect(entry);
            entry.button.focus();
            return true;
        }

        assign(entry, number) {
            if (!entry?.consumable || !Number.isInteger(number) || number < 1 || number > 4) return;
            const slots = this.app.settings.getInventorySlots() || [];
            slots[number - 1] = /^\d+$/.test(entry.id) ? Number(entry.id) : entry.id;
            this.app.settings.setInventorySlots(slots);
            this.app.consumableHud?.tick(Date.now());
            this.updateSlots();
            this.setAssigning(null);
            this.slotNumber = null;
            this.inspect(entry);
            entry.button.focus();
            this.attribute.textContent = 'Assigned to slot ' + number;
        }

        updateCooldowns() {
            for (const entry of this.cooling) {
                const remaining = this.app.cooldownMap[entry.id] - Date.now();
                const bonus = this.app.consumableHud.extensionSeconds(entry.id);
                if (bonus !== entry.bonus) {
                    entry.bonus = bonus;
                    entry.button.classList.toggle('extendable', Boolean(bonus));
                    if (entry === this.selected) this.inspect(entry);
                }
                if (remaining > 0) {
                    entry.timer.textContent = bonus ? '+' + bonus + 's' : this.app.game.msToTime(remaining);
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
            clearTimeout(this.hoverTimer);
            clearInterval(this.timer);
            this.content.replaceChildren();
        }
    }

    return InventoryView;
});
