define(['jquery', 'sprites', 'fieldguidereveals', 'sky-notebook', 'courier-journal', 'burrwood-notebook', 'burrwood-moments-worker'], function ($, sprites, MonsterReveals, SkyNotebook, CourierJournal, BrewBook, Moments) {
    const categories = {items: ['Items', 'collected', 'parcel'], fish: ['Fish', 'caught', 'fish'], monsters: ['Monsters', 'defeated', 'sword']};
    // The scene numbers follow the rows of art/journal/burrwood.pxa.
    const questArt = {
        FISHERMAN_QUEST_1: {emblem: 'fish'},
        BURR_MAIL: {emblem: 'letter', scene: 0},
        BURR_SKY: {emblem: 'parcel', scene: 1},
        BURR_LOCKS: {emblem: 'gear', scene: 2},
        BURR_RUN: {emblem: 'water', scene: 3},
        BURR_PIE: {emblem: 'pie', scene: 4},
        BURR_BOOT: {emblem: 'boot', scene: 5},
        BURR_FLIGHT: {emblem: 'feather', scene: 6},
        BURR_PLUM: {emblem: 'boot', scene: 'dormice'},
        BURR_CHOIR: {emblem: 'crystal', scene: 'quartz-choir'},
        BURR_STITCH: {emblem: 'yarn', scene: 'yarn'},
        BURR_SHIFT: {emblem: 'lantern', scene: 7},
        BURR_STAMP: {emblem: 'stamp', scene: 8},
        BURR_HUNT: {emblem: 'sword', scene: 9},
        BURR_FISH: {emblem: 'fish', scene: 10},
        BURR_MORNING: {emblem: 'fish', scene: 'morning'},
        BURR_PHOTOS: {emblem: 'camera', scene: 11},
        BURR_MOMENTS: {emblem: 'camera', scene: 'moments'},
        BURR_LIGHTS: {emblem: 'camera', scene: 'lights'},
        BURR_BELL: {emblem: 'sword', scene: 'lunchbox'},
        BURR_SKY_PIECES: {emblem: 'camera', scene: 'sky'},
        BURR_COURIERS: {emblem: 'boot', scene: 'couriers'},
        BURR_MILL: {emblem: 'gear', scene: 12},
        BURR_SLICES: {emblem: 'pie', scene: 13},
        BURR_FIELD_GUIDE: {emblem: 'book', scene: 14},
        BURR_PORTRAITS: {emblem: 'camera', scene: 15},
        BURR_DOCK: {emblem: 'water', scene: 16}
    };
    function node(tag, className, text) {
        const element = document.createElement(tag);
        if (className) element.className = className;
        if (text != null) element.textContent = String(text);
        return element;
    }
    function button(text, action, className = 'fg-button') {
        const element = node('button', className, text);
        element.type = 'button'; element.addEventListener('click', action); return element;
    }
    function status(entry) {
        if (entry.state === 'completed') return {obtain: 'Collected', loot: 'Looted', catch: 'Caught', defeat: 'Defeated'}[entry.completion];
        if (entry.state === 'unknown') return 'Undiscovered';
        return entry.category === 'monsters' ? 'Encountered' : entry.category === 'fish' ? 'Obtained · Not caught' : 'Discovered';
    }
    function remaining(entry) {
        return entry.state === 'unknown' ? entry.hint : {obtain: 'Collect this item', loot: 'Loot from a defeated monster', catch: 'Catch one yourself', defeat: 'Defeat this monster'}[entry.completion];
    }
    function mysteryList(mysteries) {
        const viewport = node('div', 'fg-mysteries');
        viewport.dataset.fgScroll = 'mysteries';
        const list = node('ol');
        list.setAttribute('aria-label', 'Mysteries & Secrets');
        for (const [index, {title, hint, answer}] of mysteries.entries()) {
            const row = node('li');
            // Menu navigation follows focusable rows, even before any answers are unlocked.
            row.tabIndex = 0;
            row.dataset.fgFocus = 'mystery-' + index;
            const mark = node('span', 'fg-mystery-mark');
            mark.setAttribute('role', 'img');
            mark.setAttribute('aria-label', answer ? 'Solved' : 'Unsolved');
            row.append(mark, node(answer ? 's' : 'span', '', title));
            const description = answer || hint;
            if (description) row.append(node('p', answer ? '' : 'fg-mystery-hint', description));
            list.append(row);
        }
        viewport.append(list);
        return viewport;
    }
    function progressLine(complete, total, verb) {
        const progress = node('span', 'fg-progress', complete + ' / ' + total + ' ' + verb);
        progress.style.setProperty('--progress', (total ? 100 * complete / total : 0) + '%');
        return progress;
    }
    function filterQuests(quests, filter, map) {
        return quests.filter(quest => filter === 'current-map' ? quest.mapIds?.includes(map) : filter === 'all' || quest.status === filter);
    }
    function questIcon(quest) {
        const emblem = questArt[quest.id]?.emblem;
        const award = !emblem && medal(quest);
        if (award) return award;
        const icon = node('span', 'journal-icon');
        icon.dataset.emblem = emblem || 'scroll';
        icon.setAttribute('aria-hidden', 'true');
        return icon;
    }
    function questStatusLine(quest) {
        if (quest.status === 'COMPLETED') return node('span', 'journal-complete', 'Completed');
        return node('span', 'journal-progress', quest.readyToReport ? 'Ready to report' : 'In progress');
    }
    function portraitArt(book, id) {
        // Wildlife portraits use sprite names. Resident portraits use numeric kinds.
        const mob = book === 'BURR_FIELD_GUIDE' || book === 'BURR_LIGHTS';
        if (mob || book === 'BURR_PORTRAITS') {
            const name = mob ? id : Types.getKindAsString(id);
            const sprite = node('span', mob ? 'fg-sprite journal-mob' : 'fg-sprite');
            Object.assign(sprite.style, spriteStyle(name, mob ? 96 : 64));
            sprite.setAttribute('aria-hidden', 'true');
            return sprite;
        }
        const image = node('img');
        image.alt = '';
        image.addEventListener('error', () => {image.hidden = true;}, {once: true});
        image.src = 'img/quest-photos/' + encodeURIComponent(book) + '/' + encodeURIComponent(id) + '.png';
        return image;
    }
    function watchTimes(journal, photos, cards) {
        const watches = [];
        for (const [index, step] of photos.entries()) {
            if (step.done) continue;
            const spot = Moments.scenes.find(site => site.id === step.id);
            if (!spot) continue;
            const label = node('small', 'journal-watch');
            cards[index].append(label);
            const schedule = spot.windows?.join(' / ').replaceAll('-', '–') || 'Any time';
            watches.push({spot, card: cards[index], label, schedule});
        }
        // The Journal already polls the world clock. Keep the chosen clue
        // and scroll position when a sighting opens or closes.
        function update() {
            const now = journal.app.game.getWorldTime();
            for (const {spot, card, label, schedule} of watches) {
                const open = spot.windows && Moments.ready(spot.id, now);
                label.dataset.open = String(!!open);
                const requirement = spot.watchRequirement ? ' · ' + spot.watchRequirement : '';
                label.textContent = (open ? 'Watch now' : schedule) + requirement;
                card.setAttribute('aria-label', spot.photoName + ' · To find · ' + label.textContent);
            }
        }
        update();
        return {update};
    }

    function portraitGrid(quest, detail, journal) {
        // Completed books can predate new arrivals. Only include the photos credited to that book.
        const photos = quest.objectives.filter(step => step.done || quest.status === 'IN_PROGRESS');
        const next = photos.findIndex(step => !step.done);
        const moments = quest.id === 'BURR_MOMENTS';
        const prompt = moments ? 'Choose a photo for directions' : 'Choose a portrait for directions';
        if (next < 0) detail.append(description(quest.desc));
        else if (moments) detail.append(description('Use the camera or press P. Follow the in-game clock.'));
        else if (quest.id === 'BURR_LIGHTS') detail.append(description(quest.longDesc));
        if (!photos.length) return;

        const grid = node('div', 'journal-portraits');
        if (moments) grid.dataset.book = 'moments';
        const hint = node('p', 'journal-portrait-hint');
        hint.setAttribute('aria-live', 'polite');
        const cards = [];
        function choose(index) {
            cards.forEach((card, i) => card.setAttribute('aria-pressed', String(index === i)));
            hint.textContent = photos[index]?.label || prompt;
        }
        for (const [index, step] of photos.entries()) {
            const card = button('', () => choose(index), 'journal-portrait' + (step.done ? ' taken' : ''));
            card.dataset.fgFocus = 'portrait-' + quest.id + '-' + step.id;
            card.setAttribute('aria-label', step.photoName + (step.done ? ' · Taken' : ' · To find'));
            const name = step.photoName.split(' · ')[0];
            card.append(portraitArt(quest.id, step.id), node('strong', step.done ? 'journal-complete' : '', name));
            grid.append(card);
            cards.push(card);
        }
        const done = photos.filter(step => step.done).length;
        if (moments && next >= 0) journal.notebook = watchTimes(journal, photos, cards);
        const progress = done + ' / ' + photos.length + (next >= 0 ? ' · ' + prompt : moments ? ' photos' : ' portraits');
        detail.append(node('p', 'journal-step', progress), hint, grid);
        choose(next);
    }

    function spriteStyle(name, maxSize = 40, maxScale = 2) {
        const definition = sprites[name];
        if (!definition) return null;
        const scale = Math.min(maxScale, maxSize / Math.max(definition.width, definition.height));
        return {width: definition.width + 'px', height: definition.height + 'px',
            backgroundImage: 'url("img/1/' + name + '.png")',
            backgroundPosition: '0px ' + (-(definition.animations?.idle_down?.row || 0) * definition.height) + 'px',
            transform: 'scale(' + scale + ')'};
    }
    function animateIdle(sprite, definition) {
        const frames = definition.animations?.idle_down?.length;
        if (!(frames > 1)) return;
        sprite.classList.add('journal-target-animated');
        sprite.style.setProperty('--quest-frames', frames);
        sprite.style.setProperty('--quest-duration', frames * 180 + 'ms');
        sprite.style.setProperty('--quest-frame-end', -(definition.width * frames) + 'px');
    }
    function popoverPosition(anchor, popup, viewport) {
        const margin = 12, gap = 8;
        const clamp = (value, size, extent) => Math.max(margin, Math.min(value, extent - size - margin));
        let left, top = anchor.top;
        if (anchor.right + gap + popup.width <= viewport.width - margin) left = anchor.right + gap;
        else if (anchor.left - gap - popup.width >= margin) left = anchor.left - gap - popup.width;
        else {
            left = anchor.left + (anchor.width - popup.width) / 2;
            top = anchor.top - popup.height - gap >= margin ? anchor.top - popup.height - gap : anchor.bottom + gap;
        }
        return {left: clamp(left, popup.width, viewport.width), top: clamp(top, popup.height, viewport.height)};
    }
    function medalStyle(value) {
        if (!Number.isInteger(value) || value < 1 || value > 20) return null;
        return {backgroundPosition: -(value <= 17 ? value - 1 : value - 9) * 24 + 'px ' + (value <= 17 ? -222 : -274) + 'px'};
    }
    function medal(quest) {
        const style = medalStyle(quest.medal);
        if (!style) return null;
        const frame = node('span', 'journal-medal' + (quest.status === 'COMPLETED' ? ' journal-medal-earned' : ''));
        frame.setAttribute('aria-hidden', 'true');
        const art = node('span', 'journal-medal-art'); Object.assign(art.style, style); frame.append(art); return frame;
    }

    // Each fish contributes a pigment wherever it appears in the postcard.
    const morningColours = {
        alderdace:      {name: 'Pearl',    paint: 0xe7f5e7, sketch: 0xfff0cf},
        briarbarb:      {name: 'Rose',     paint: 0xee5663, sketch: 0xb39a7e},
        kingfisherdart: {name: 'Sky blue', paint: 0x619ae8, sketch: 0xcfb899},
        sundewgoby:     {name: 'Coral',    paint: 0xff8c6b, sketch: 0xddc6a5},
        lanternbelly:   {name: 'Gold',     paint: 0xffce53, sketch: 0xf1ddba},
        echoeel:        {name: 'Indigo',   paint: 0x313061, sketch: 0x8b7059},
        spraywing:      {name: 'Teal',     paint: 0x219ea3, sketch: 0xc2ab8c}
    };

    function morningPostcard(canvas, objectives) {
        const pending = new Map();
        for (const [id, colour] of Object.entries(morningColours)) {
            if (!objectives?.some(step => step.id === id && step.done)) pending.set(colour.paint, colour.sketch);
        }
        const image = node('img');
        image.onload = () => {
            canvas.width = image.naturalWidth;
            canvas.height = image.naturalHeight;
            const ctx = canvas.getContext('2d');
            ctx.drawImage(image, 0, 0);
            if (!pending.size) return;
            const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height);
            const {data} = pixels;
            for (let i = 0; i < data.length; i += 4) {
                const rgb = (data[i] << 16) | (data[i + 1] << 8) | data[i + 2];
                const sketch = pending.get(rgb);
                if (sketch === undefined) continue;
                data[i] = sketch >> 16;
                data[i + 1] = (sketch >> 8) & 255;
                data[i + 2] = sketch & 255;
            }
            ctx.putImageData(pixels, 0, 0);
        };
        image.src = 'img/journal/morning.png';
    }

    function chapterIllustration(scene, objectives) {
        const illustration = node(scene === 'morning' ? 'canvas' : 'div', 'journal-illustration');
        illustration.setAttribute('aria-hidden', 'true');
        if (typeof scene === 'string') {
            illustration.dataset.scene = scene;
            if (scene === 'morning') morningPostcard(illustration, objectives);
            return illustration;
        }
        const columns = ['0%', '33.333333%', '66.666667%', '100%'];
        const rows = ['0%', '25%', '50%', '75%', '100%'];
        illustration.style.backgroundPosition = columns[scene % columns.length] + ' ' + rows[Math.floor(scene / columns.length)];
        return illustration;
    }

    function questHeading(quest, scene) {
        const heading = node('header', scene == null ? 'journal-heading' : 'journal-chapter');
        const title = node('div', 'journal-title');
        const status = questStatusLine(quest);
        title.append(node('h2', '', quest.name), status);
        if (quest.level) title.append(node('span', 'journal-level', 'Level ' + quest.level));
        heading.append(title);

        const award = medal(quest);
        if (scene != null) {
            if (award && quest.status === 'COMPLETED') status.append(award);
            heading.append(chapterIllustration(scene, quest.objectives));
            return heading;
        }

        if (award) heading.append(award);
        const target = typeof Types !== 'undefined' ? Types.getKindAsString(quest.target) || quest.target : quest.target;
        const spriteName = sprites['item-' + target] ? 'item-' + target : target;
        const style = spriteStyle(spriteName, 64);
        if (style) {
            const viewport = node('span', 'journal-target'), sprite = node('span', 'fg-sprite');
            Object.assign(sprite.style, style);
            animateIdle(sprite, sprites[spriteName]);
            viewport.setAttribute('aria-hidden', 'true');
            viewport.append(sprite);
            heading.append(viewport);
        }
        return heading;
    }

    function description(value) {
        const text = Array.isArray(value) ? value.join('\n') : String(value || '');
        return node('p', 'journal-description', text.replace(/<br\s*\/?\s*>/gi, '\n').replace(/<[^>]*>/g, ''));
    }

    function questDetails(quest, journal) {
        const detail = node('aside', 'journal-quest-detail');
        detail.setAttribute('aria-label', 'Quest details');
        detail.dataset.fgScroll = 'detail-' + quest.id;
        const art = questArt[quest.id];
        if (art?.scene === 'couriers' && quest.objectives?.length) {
            CourierJournal.open(journal, detail, quest);
            return detail;
        }
        if (art?.scene === 'sky' && quest.objectives?.length) {
            journal.notebook = SkyNotebook.open(journal, detail, quest);
            return detail;
        }
        detail.append(questHeading(quest, art?.scene));
        const active = quest.status === 'IN_PROGRESS';
        if (!quest.objectives?.length) {
            detail.append(description(quest.longDesc || quest.desc));
        } else if (art?.scene === 'dormice' && active) {
            const {game} = journal.app;
            const inForest = game.mapId === 'burrwood' && game.player?.getScene()?.id === 991;
            const desc = inForest || quest.readyToReport ? quest.desc : quest.longDesc;
            appendObjectives(detail, {...quest, desc, longDesc: null}, active);
        } else if (art?.scene === 'morning') {
            morningCatches(quest, detail);
        } else if (quest.objectives.every(step => step.photoName && step.amount === 1)) {
            portraitGrid(quest, detail, journal);
            return detail;
        } else appendObjectives(detail, quest, active);

        if (art?.scene == null) {
            const landscape = node('div', 'journal-landscape');
            if (art?.emblem === 'fish' || quest.type === 'CATCH_FISH') landscape.dataset.scene = 'pond';
            detail.append(landscape);
        }
        return detail;
    }

    function morningCatches(quest, detail) {
        const colours = quest.objectives.filter(step => step.done).length;
        const progress = colours + ' / ' + quest.objectives.length + ' colours for Minnow';
        const directions = quest.status === 'IN_PROGRESS' && !quest.readyToReport ? quest.longDesc : quest.desc;
        detail.append(node('p', 'journal-step', progress), description(directions));
        const list = node('ul', 'journal-catches');
        for (const step of quest.objectives) {
            const row = node('li', step.done ? 'journal-complete' : 'journal-pending');
            const fish = node('img');
            fish.alt = '';
            fish.src = 'img/1/' + encodeURIComponent(step.id) + '.png';
            const colour = morningColours[step.id];
            const swatch = node('span', 'journal-swatch');
            swatch.style.backgroundColor = '#' + colour.paint.toString(16).padStart(6, '0');
            swatch.title = colour.name;
            swatch.setAttribute('role', 'img');
            swatch.setAttribute('aria-label', colour.name);
            row.append(fish, swatch, node('span', '', step.label), objectiveCount(step));
            list.append(row);
        }
        detail.append(list);
    }

    function appendObjectives(detail, quest, active) {
        const next = active && quest.objectives.find(step => !step.done);
        const highlighted = next && next.label === quest.desc ? next : null;
        if (next) {
            const step = node('p', 'journal-step', 'Next step');
            if (highlighted?.amount > 1) step.append(objectiveCount(highlighted));
            detail.append(step);
        }
        detail.append(description(quest.desc || quest.longDesc));

        const objectives = node('ul', 'journal-objectives');
        for (const objective of quest.objectives) {
            // Older saves can predate steps added to a completed quest.
            if (!active && !objective.done) continue;
            if (highlighted === objective) continue;
            const item = node('li', objective.done ? 'journal-complete' : 'journal-pending');
            item.append(node('span', '', objective.label), objectiveCount(objective));
            objectives.append(item);
        }
        if (objectives.children.length) detail.append(objectives);
        if (active && quest.longDesc && quest.longDesc !== quest.desc) detail.append(description(quest.longDesc));
    }
    function objectiveCount(objective) {
        return node('span', 'journal-count', objective.count + ' / ' + objective.amount);
    }

    class Journal {
        constructor(app) {
            this.app = app; this.opened = false; this.request = 0; this.data = null;
            this.selected = null;
            this.view = 'quests'; this.quests = null; this.questFilter = 'IN_PROGRESS'; this.selectedQuest = null;
            this.root = node('div', 'field-guide'); this.root.hidden = true;
            this.root.setAttribute('role', 'dialog'); this.root.setAttribute('aria-modal', 'true'); this.root.setAttribute('aria-label', 'Journal');
            for (const type of ['click', 'mousedown', 'touchstart', 'touchend', 'wheel']) this.root.addEventListener(type, event => event.stopPropagation());
            this.secrets = [];
            this.secretStatus = node('div', 'fg-secret-status');
            this.secretStatus.setAttribute('role', 'status');
            this.secretStatus.setAttribute('aria-atomic', 'true');
            document.body.append(this.root);
            document.getElementById('canvasborder').append(this.secretStatus);
            this.onKeyboard = event => this.keyboard(event);
            document.addEventListener('keydown', this.onKeyboard, true);
            this.onDetailsPosition = () => this.positionDetails();
            this.root.addEventListener('scroll', this.onDetailsPosition, true);
            window.addEventListener('resize', this.onDetailsPosition);
            this.timer = setInterval(() => {
                if (this.opened && (!app.game.started || app.game.player?.isDead)) this.close();
                else if (this.opened && this.mapId !== app.game.mapId) {this.mapId = app.game.mapId; this.data = null; this.selected = null; this.render('Opening this map…'); this.load();}
                else if (this.opened) {
                    this.notebook?.update();
                    this.load(true);
                }
            }, 5000);
        }
        async open(view = 'field-guide', page) {
            if (!this.app.game.started || this.app.game.player?.isDead) return;
            this.returnFocus = document.activeElement;
            this.app.hideWindows(); this.app.hideChat(); this.app.eventBoard?.close();
            this.app.game.keyboardHandler?.handleBlur();
            this.opened = true; this.root.hidden = false; document.body.classList.add('field-guide-open');
            this.view = view;
            this.brewPage = page;
            this.guidePage = 'collection';
            $('#achievementsbutton').addClass('active');
            this.mapId = this.app.game.mapId; this.data = null; this.selected = null;
            this.render('Opening your Journal…');
            this.root.querySelector('.journal-tab[aria-pressed=true]')?.focus();
            await this.load();
        }
        close() {
            if (!this.opened) return;
            this.notebook?.close?.();
            this.notebook = null;
            this.revealObserver?.disconnect();
            this.opened = false; this.request++; this.root.hidden = true;
            document.body.classList.remove('field-guide-open');
            $('#achievementsbutton').removeClass('active');
            this.returnFocus?.focus?.();
            this.returnFocus = null;
        }
        async load(quiet = false) {
            if (!this.opened || this.view === 'brewing' || quiet && this.loadingRequest) return;
            const map = this.app.game.mapId, view = this.view;
            if (this.mapId !== map) {this.mapId = map; this.data = null; this.selected = null;}
            const request = ++this.request;
            this.loadingRequest = request;
            try {
                const response = await axios.get('/session/' + encodeURIComponent(this.app.sessionId) + (view === 'quests' ? '/quests' : '/field-guide'));
                if (!this.opened || request !== this.request || map !== this.mapId || map !== this.app.game.mapId || view !== this.view) return;
                if (view === 'quests') {
                    if (!Array.isArray(response.data)) throw new Error('Invalid quest log response');
                    const unchanged = JSON.stringify(this.quests) === JSON.stringify(response.data);
                    this.quests = response.data;
                    if (!quiet || !unchanged || this.error) this.render();
                    this.error = false; return;
                }
                const unchanged = JSON.stringify(this.data) === JSON.stringify(response.data);
                this.data = response.data;
                if (!this.data.mysteries?.length) this.guidePage = 'collection';
                if (!quiet || !unchanged || this.error || this.newMonsterProgress) this.render();
                this.newMonsterProgress = false;
                this.error = false;
            } catch (error) {
                if (!this.opened || request !== this.request || map !== this.app.game.mapId) return;
                this.error = true;
                this.render(error.response?.data?.error || 'Your Journal could not refresh. Please retry.', true);
            } finally {if (this.loadingRequest === request) this.loadingRequest = null;}
        }
        keyboard(event) {
            if (!this.opened) return;
            event.stopImmediatePropagation();
            if (event.key === 'Escape') {event.preventDefault(); this.close(); return;}
            if (!event.ctrlKey && !event.metaKey && !event.altKey && !event.target?.matches?.('input, textarea, select, [contenteditable="true"]') && ['x', 'j'].includes(event.key.toLowerCase())) {
                event.preventDefault();
                const view = event.key.toLowerCase() === 'x' ? 'quests' : 'field-guide';
                if (this.view === view) this.close(); else this.switchView(view);
                return;
            }
            if (event.key !== 'Tab') return;
            const controls = [...this.root.querySelectorAll('button, input, select, [tabindex="0"]')].filter(element => !element.disabled);
            const first = controls[0], last = controls[controls.length - 1];
            if (!this.root.contains(document.activeElement)) {event.preventDefault(); first?.focus();}
            else if (event.shiftKey && document.activeElement === first) {event.preventDefault(); last?.focus();}
            else if (!event.shiftKey && document.activeElement === last) {event.preventDefault(); first?.focus();}
        }
        switchView(view) {
            this.request++;
            this.view = view;
            this.error = false;
            this.render();
            this.root.querySelector('.journal-tab[aria-pressed=true]')?.focus();
            this.load();
        }
        revealSecret(title, label = 'Secret uncovered') {
            this.secrets.push({title, label});
            if (this.secrets.length === 1) this.showNextSecret();
        }
        showNextSecret() {
            this.secretStatus.replaceChildren();
            if (!this.secrets.length) return;
            const {title, label} = this.secrets[0];
            const card = node('div', 'fg-secret');
            if (!this.app.settings.getReducedMotion()) card.classList.add('fg-secret-animated');
            const mark = node('span', 'fg-mystery-mark');
            mark.setAttribute('aria-hidden', 'true');
            card.append(node('span', 'fg-secret-label', label), node('strong', 'fg-secret-title', title), mark);
            this.secretStatus.append(card);
            this.secretTimer = setTimeout(() => {
                this.secrets.shift();
                this.showNextSecret();
            }, 4500);
        }
        monsterReveals() {
            const avatar = !this.app.storage?.f2p && this.app.storage?.nftId;
            const key = 'field-guide:reveals:' + (avatar ? 'avatar:' + avatar : 'session:' + this.app.sessionId);
            if (this.reveals?.key !== key) this.reveals = new MonsterReveals(() => avatar ? window.localStorage : window.sessionStorage, key);
            return this.reveals;
        }
        recordMonsters(receipts) {
            this.monsterReveals().record(receipts);
            if (this.opened && this.view === 'field-guide') {
                this.newMonsterProgress = true;
                this.load(true);
            }
        }
        showVisibleReveals() {
            const slots = this.root.querySelectorAll('.fg-reveal-pending');
            if (!slots.length) return;
            const show = slot => {
                if (!this.opened || !this.root.contains(slot) || !slot.classList.contains('fg-reveal-pending')) return;
                slot.classList.replace('fg-reveal-pending', 'fg-reveal-playing');
                this.reveals.seen(slot.dataset.fgFocus, {
                    discovered: slot.classList.contains('fg-first-encounter'),
                    completed: slot.classList.contains('fg-first-defeat')
                });
            };
            if (!window.IntersectionObserver) {slots.forEach(show); return;}
            this.revealObserver = new window.IntersectionObserver((entries, observer) => {
                for (const entry of entries) if (entry.isIntersecting && entry.intersectionRatio >= 0.5) {
                    show(entry.target);
                    observer.unobserve(entry.target);
                }
            }, {root: this.root, threshold: 0.5});
            slots.forEach(slot => this.revealObserver.observe(slot));
        }
        render(message, failure = false) {
            this.notebook?.close?.();
            this.notebook = null;
            this.revealObserver?.disconnect();
            const active = document.activeElement, focus = active?.dataset?.fgFocus;
            const wasInside = this.root.contains(active);
            const scroll = new Map([...this.root.querySelectorAll('[data-fg-scroll]')].map(element => [element.dataset.fgScroll, element.scrollTop]));
            this.root.replaceChildren();
            const panel = node('section', 'fg-panel');
            panel.dataset.map = this.mapId;
            panel.append(node('h1', 'fg-title', 'Journal'));
            const close = button('', () => this.close(), 'fg-close'); close.dataset.fgFocus = 'close'; close.setAttribute('aria-label', 'Close Journal');
            close.append(node('span', 'fg-close-sprite')); panel.append(close);
            const tabs = node('nav', 'journal-tabs'); tabs.setAttribute('aria-label', 'Journal sections');
            const sections = [['quests', 'Quests'], ['field-guide', 'Field Guide']];
            if (this.mapId === 'burrwood') sections.push(['brewing', 'Notebook']);
            else if (this.view === 'brewing') this.view = 'quests';
            for (const [view, title] of sections) {
                const tab = button(title, () => this.switchView(view), 'journal-tab');
                tab.dataset.emblem = view === 'quests' ? 'scroll' : view === 'brewing' ? 'feather' : 'book';
                tab.setAttribute('aria-pressed', String(this.view === view)); tab.dataset.fgFocus = 'tab-' + view; tabs.append(tab);
            }
            panel.append(tabs);
            if (this.view === 'brewing') {
                this.root.append(panel);
                this.notebook = BrewBook.open(this, panel, {node, button});
                this.restoreFocus(focus, wasInside, scroll);
                return;
            }
            if (this.view === 'quests') {
                this.renderQuests(panel, message, failure);
                this.root.append(panel); this.restoreFocus(focus, wasInside, scroll); return;
            }
            if (message) {
                const notice = node('div', 'fg-notice', message); notice.setAttribute('role', failure ? 'alert' : 'status');
                if (failure) notice.append(button('Retry', () => this.load()));
                panel.append(notice);
            }
            if (this.data) this.renderGuide(panel);
            this.root.append(panel);
            const selected = this.data?.entries.find(entry => entry.id === this.selected);
            if (selected) this.root.append(this.entryDetails(selected));
            this.restoreFocus(focus, wasInside, scroll);
            this.positionDetails();
            this.showVisibleReveals();
        }
        guideHeader(showMysteries) {
            const {mysteries, totals} = this.data;
            const header = node('div', 'fg-guide-header');
            if (mysteries?.length) {
                const solved = mysteries.filter(entry => entry.answer).length;
                const progress = progressLine(solved, mysteries.length, 'solved');
                const pages = node('nav', 'fg-pages');
                pages.setAttribute('aria-label', 'Field Guide pages');
                for (const [key, title] of [['collection', 'Collection'], ['mysteries', 'Mysteries & Secrets']]) {
                    const page = button(title, () => {
                        this.guidePage = key;
                        this.selected = null;
                        this.render();
                    });
                    page.dataset.fgFocus = 'page-' + key;
                    page.setAttribute('aria-pressed', String(this.guidePage === key));
                    if (key === 'mysteries' && !showMysteries) page.append(progress);
                    pages.append(page);
                }
                header.append(pages);
                if (showMysteries) {
                    const summary = node('div', 'fg-mystery-progress');
                    summary.append(progress);
                    header.append(summary);
                    return header;
                }
            }
            const summary = node('div', 'fg-summary');
            summary.append(node('span', '', totals.discovered + ' / ' + totals.total + ' discovered'), node('span', '', totals.completed + ' / ' + totals.total + ' completed'));
            header.append(summary);
            return header;
        }
        renderGuide(panel) {
            const {mysteries, temporary} = this.data;
            const showMysteries = mysteries?.length && this.guidePage === 'mysteries';
            panel.append(this.guideHeader(showMysteries));
            const legend = node('footer', 'fg-legend');
            if (showMysteries) {
                panel.append(mysteryList(mysteries));
            } else {
                const sections = node('div', 'fg-sections');
                sections.dataset.fgScroll = 'sections';
                for (const category of Object.keys(categories)) sections.append(this.section(category));
                panel.append(sections);
                legend.append(node('span', 'journal-complete', 'Complete'), node('span', '', '• Discovered'), node('span', '', '? Undiscovered'));
                if (this.data.bonusDiscoveries) legend.append(node('span', '', 'Bonus discoveries: ' + this.data.bonusDiscoveries));
                if (!this.data.totals.total) legend.append(node('span', '', 'No standard entries published for this map.'));
            }
            if (temporary) legend.append(node('span', '', 'Free-to-play: progress lasts for this session.'));
            if (legend.hasChildNodes()) panel.append(legend);
        }
        restoreFocus(focus, wasInside, scroll) {
            const next = [...this.root.querySelectorAll('[data-fg-focus]')].find(element => element.dataset.fgFocus === focus);
            (next || (wasInside ? this.root.querySelector('button') : null))?.focus({preventScroll: true});
            for (const element of this.root.querySelectorAll('[data-fg-scroll]')) {
                const top = scroll.get(element.dataset.fgScroll);
                if (top !== undefined) element.scrollTop = top;
                else if (element.classList.contains('journal-quest-list')) {
                    element.querySelector('[aria-pressed=true]')?.scrollIntoView({block: 'nearest'});
                }
            }
        }
        renderQuests(panel, message, failure) {
            const content = node('div', 'journal-quests');
            const index = node('div', 'journal-index');
            content.append(index);
            const tools = node('div', 'journal-quest-tools');
            for (const [value, title] of [['IN_PROGRESS', 'In progress'], ['COMPLETED', 'Completed'], ['current-map', 'Current map'], ['all', 'All quests']]) {
                const filter = button(title, () => {this.questFilter = value; this.render();});
                filter.dataset.fgFocus = 'quest-filter-' + value;
                filter.setAttribute('aria-pressed', String(value === this.questFilter)); tools.append(filter);
            }
            index.append(tools);
            if (message) {
                const notice = node('div', 'fg-notice', message); notice.setAttribute('role', failure ? 'alert' : 'status');
                if (failure) notice.append(button('Retry', () => this.load()));
                index.append(notice);
            }
            const entries = filterQuests(this.quests || [], this.questFilter, this.app.game.mapId);
            if (!entries.length) {
                const hasHistory = this.questFilter === 'IN_PROGRESS' && this.quests?.some(quest =>
                    quest.status === 'COMPLETED' && quest.objectives?.length && quest.mapIds?.includes(this.app.game.mapId));
                const empty = {
                    'current-map': 'No quests for this map yet. Talk to the people you meet.',
                    COMPLETED: 'No completed quests yet.',
                    IN_PROGRESS: hasHistory ? 'No active quests. Check Completed for the last directions you received.' : null
                };
                if (!message) {
                    const text = empty[this.questFilter] || 'No quests here yet. Talk to the people you meet.';
                    index.append(node('p', 'fg-empty', this.quests ? text : 'Loading quests…'));
                }
                content.append(node('div', 'journal-landscape'));
                panel.append(content);
                return;
            }
            const list = node('div', 'journal-quest-list'); list.setAttribute('aria-label', 'Quest log');
            list.dataset.fgScroll = 'list-' + this.questFilter;
            const selected = entries.find(quest => quest.id === this.selectedQuest) || entries[0];
            const listKey = this.questFilter + ':' + entries.map(quest => quest.id + quest.status).join(',');
            if (listKey !== this.questListKey) list.classList.add('journal-enter');
            this.questListKey = listKey;
            for (const quest of entries) {
                const row = button('', () => {this.selectedQuest = quest.id; this.render();}, 'journal-quest');
                row.dataset.fgFocus = 'quest-' + quest.id; row.setAttribute('aria-pressed', String(quest === selected));
                row.style.setProperty('--quest-delay', Math.min(list.children.length * 40, 200) + 'ms');
                const text = node('div', 'journal-quest-label');
                text.append(node('strong', '', quest.name), questStatusLine(quest));
                if (quest.status !== 'COMPLETED' && Number.isFinite(quest.amount) && quest.amount > 0) {
                    text.append(node('small', '', (quest.progressCount || 0) + ' / ' + quest.amount));
                }
                row.append(questIcon(quest), text);
                list.append(row);
            }
            index.append(list);
            content.append(questDetails(selected, this));
            panel.append(content);
        }
        section(category) {
            const [title, verb, emblem] = categories[category], section = node('section', 'fg-section'); section.setAttribute('aria-label', title);
            section.dataset.fgScroll = category;
            const required = this.data.entries.filter(entry => entry.category === category && !entry.bonus);
            const heading = node('h2', '', title);
            heading.dataset.emblem = emblem;
            const complete = required.filter(entry => entry.state === 'completed').length;
            section.append(heading, progressLine(complete, required.length, verb));
            const entries = this.data.entries.filter(entry => entry.category === category), slots = node('div', 'fg-slots');
            const reveals = category === 'monsters' && this.monsterReveals();
            for (const entry of entries) {
                const slot = button('', () => {this.selected = this.selected === entry.id ? null : entry.id; this.render();}, 'fg-slot' + (this.selected === entry.id ? ' fg-selected' : ''));
                slot.dataset.fgFocus = entry.id; slot.setAttribute('aria-pressed', String(entry.id === this.selected));
                if (entry.id === this.selected) slot.setAttribute('aria-controls', 'fg-entry-details');
                slot.setAttribute('aria-label', (entry.name || 'Undiscovered entry') + ' · ' + status(entry)); slot.title = (entry.name || 'Undiscovered') + ' · ' + status(entry);
                const cue = reveals && reveals.forEntry(entry);
                if (cue) {
                    slot.classList.add('fg-reveal-pending');
                    if (cue.discovered) slot.classList.add('fg-first-encounter');
                    if (cue.completed) slot.classList.add('fg-first-defeat');
                }
                const style = entry.sprite && spriteStyle(entry.sprite);
                if (style) {
                    const viewport = node('span', 'fg-sprite-viewport'), sprite = node('span', 'fg-sprite');
                    Object.assign(sprite.style, style);
                    if (cue?.discovered) animateIdle(sprite, sprites[entry.sprite]);
                    viewport.append(sprite); slot.append(viewport);
                }
                else slot.append(node('span', 'fg-unknown', '?'));
                if (entry.state === 'completed') slot.append(node('span', 'fg-badge fg-complete'));
                else if (entry.state !== 'unknown') slot.append(node('span', 'fg-badge', entry.bonus ? '✧' : '•'));
                slots.append(slot);
            }
            section.append(slots);
            if (!entries.length) section.append(node('p', 'fg-empty', 'No entries published.'));
            return section;
        }
        entryDetails(selected) {
            const details = node('aside', 'fg-entry-popover');
            details.id = 'fg-entry-details'; details.setAttribute('aria-label', 'Entry details');
            const header = node('div', 'fg-detail-header');
            const style = selected.state !== 'unknown' && selected.sprite && spriteStyle(selected.sprite, 64, 4);
            if (style) {
                const preview = node('div', 'fg-detail-preview'), sprite = node('span', 'fg-sprite');
                preview.setAttribute('aria-hidden', 'true'); Object.assign(sprite.style, style); preview.append(sprite); header.append(preview);
            }
            const heading = node('div', 'fg-detail-heading');
            heading.append(node('h3', '', selected.name || 'Undiscovered'));
            if (selected.state !== 'unknown') heading.append(node('p', 'fg-detail-status' + (selected.state === 'completed' ? ' journal-complete' : ''), status(selected)));
            header.append(heading); details.append(header);
            const body = node('div', 'fg-detail-body');
            if (selected.state === 'discovered') body.append(node('p', 'fg-detail-requirement', remaining(selected)));
            body.append(node('p', 'fg-detail-hint', selected.hint));
            if (selected.bonus) body.append(node('p', 'fg-detail-bonus', 'Bonus discovery · Outside standard completion.'));
            details.append(body);
            return details;
        }
        positionDetails() {
            const anchor = this.root.querySelector('.fg-selected'), details = this.root.querySelector('.fg-entry-popover');
            if (!anchor || !details || !this.opened) return;
            const rect = anchor.getBoundingClientRect();
            const viewport = {width: document.documentElement.clientWidth, height: window.innerHeight};
            const visible = {left: Math.max(0, rect.left), right: Math.min(viewport.width, rect.right), top: Math.max(0, rect.top), bottom: Math.min(viewport.height, rect.bottom)};
            for (let parent = anchor.parentElement; parent && parent !== this.root; parent = parent.parentElement) {
                const style = getComputedStyle(parent), bounds = parent.getBoundingClientRect();
                if (/auto|scroll|hidden|clip/.test(style.overflowX)) {visible.left = Math.max(visible.left, bounds.left); visible.right = Math.min(visible.right, bounds.right);}
                if (/auto|scroll|hidden|clip/.test(style.overflowY)) {visible.top = Math.max(visible.top, bounds.top); visible.bottom = Math.min(visible.bottom, bounds.bottom);}
            }
            details.hidden = visible.right <= visible.left || visible.bottom <= visible.top;
            if (details.hidden) return;
            const position = popoverPosition(rect, details.getBoundingClientRect(), viewport);
            Object.assign(details.style, {left: position.left + 'px', top: position.top + 'px'});
        }
        destroy() {
            this.skyOverlay?.remove();
            this.close(); clearInterval(this.timer); this.request++;
            clearTimeout(this.secretTimer);
            this.secretStatus.remove();
            document.removeEventListener('keydown', this.onKeyboard, true);
            window.removeEventListener('resize', this.onDetailsPosition);
            this.root.remove();
        }
    }
    Journal.status = status; Journal.spriteStyle = spriteStyle; Journal.medalStyle = medalStyle; Journal.popoverPosition = popoverPosition; Journal.filterQuests = filterQuests;
    return Journal;
});
