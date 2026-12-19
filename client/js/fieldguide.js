define(['jquery', 'sprites', 'fieldguidereveals'], function ($, sprites, MonsterReveals) {
    const categories = {items: ['Items', 'collected'], fish: ['Fish', 'caught'], monsters: ['Monsters', 'defeated']};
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
        const list = node('ol');
        list.setAttribute('aria-label', 'Mysteries & Secrets');
        for (const [index, {title, answer}] of mysteries.entries()) {
            const row = node('li');
            // Menu navigation follows focusable rows, even before any answers are unlocked.
            row.tabIndex = 0;
            row.dataset.fgFocus = 'mystery-' + index;
            const mark = node('span', 'fg-mystery-mark', answer ? '✓' : '?');
            mark.setAttribute('role', 'img');
            mark.setAttribute('aria-label', answer ? 'Solved' : 'Unsolved');
            row.append(mark, node(answer ? 's' : 'span', '', title));
            if (answer) row.append(node('p', '', answer));
            list.append(row);
        }
        viewport.append(list);
        return viewport;
    }
    function filterQuests(quests, filter, map) {
        return quests.filter(quest => filter === 'current-map' ? quest.mapIds?.includes(map) : filter === 'all' || quest.status === filter);
    }
    function questStatus(quest) {
        if (quest.status === 'COMPLETED') return '✓ Completed';
        return quest.readyToReport ? 'Ready to report' : 'In progress';
    }
    function portraitGrid(quest, detail) {
        const photos = quest.objectives;
        const done = photos.filter(step => step.done).length;
        const grid = node('div', 'journal-portraits');
        const hint = node('p', 'journal-portrait-hint', quest.desc);
        hint.setAttribute('aria-live', 'polite');
        const cards = [];
        function choose(index) {
            cards.forEach((card, i) => card.setAttribute('aria-pressed', String(index === i)));
            hint.textContent = photos[index]?.label || quest.desc;
        }
        for (const [index, step] of photos.entries()) {
            const card = button('', () => choose(index), 'journal-portrait' + (step.done ? ' taken' : ''));
            card.dataset.fgFocus = 'portrait-' + quest.id + '-' + step.id;
            const image = node('img');
            image.alt = '';
            image.addEventListener('error', () => {image.hidden = true;}, {once: true});
            if (!['BURR_FIELD_GUIDE', 'BURR_PORTRAITS'].includes(quest.id)) {
                image.src = 'img/quest-photos/' + encodeURIComponent(quest.id) + '/' + encodeURIComponent(step.id) + '.png';
                card.append(image);
            }
            card.append(node('strong', '', step.photoName), node('span', '', step.done ? '✓ Taken' : 'To find'));
            cards.push(card);
            grid.append(card);
        }
        const next = photos.findIndex(step => !step.done);
        const status = next < 0 ? questStatus(quest) : 'Choose a portrait for directions';
        detail.append(node('p', 'journal-step', done + ' / ' + photos.length + '  ·  ' + status), hint, grid);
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

    class Journal {
        constructor(app) {
            this.app = app; this.opened = false; this.request = 0; this.data = null;
            this.selected = null;
            this.view = 'quests'; this.quests = null; this.questFilter = 'IN_PROGRESS'; this.selectedQuest = null;
            this.root = node('div', 'field-guide'); this.root.hidden = true;
            this.root.setAttribute('role', 'dialog'); this.root.setAttribute('aria-modal', 'true'); this.root.setAttribute('aria-label', 'Journal');
            for (const type of ['click', 'mousedown', 'touchstart', 'touchend', 'wheel']) this.root.addEventListener(type, event => event.stopPropagation());
            document.body.append(this.root);
            this.onKeyboard = event => this.keyboard(event);
            document.addEventListener('keydown', this.onKeyboard, true);
            this.onDetailsPosition = () => this.positionDetails();
            this.root.addEventListener('scroll', this.onDetailsPosition, true);
            window.addEventListener('resize', this.onDetailsPosition);
            this.timer = setInterval(() => {
                if (this.opened && (!app.game.started || app.game.player?.isDead)) this.close();
                else if (this.opened && this.mapId !== app.game.mapId) {this.mapId = app.game.mapId; this.data = null; this.selected = null; this.render('Opening this map…'); this.load();}
                else if (this.opened) this.load(true);
            }, 5000);
        }
        async open(view = 'field-guide') {
            if (!this.app.game.started || this.app.game.player?.isDead) return;
            this.returnFocus = document.activeElement;
            this.app.hideWindows(); this.app.hideChat(); this.app.eventBoard?.close();
            this.app.game.keyboardHandler?.handleBlur();
            this.opened = true; this.root.hidden = false; document.body.classList.add('field-guide-open');
            this.view = view;
            this.guidePage = 'collection';
            $('#achievementsbutton').addClass('active');
            this.mapId = this.app.game.mapId; this.data = null; this.selected = null;
            this.render('Opening your Journal…');
            this.root.querySelector('.journal-tab[aria-pressed=true]')?.focus();
            await this.load();
        }
        close() {
            if (!this.opened) return;
            this.revealObserver?.disconnect();
            this.opened = false; this.request++; this.root.hidden = true;
            document.body.classList.remove('field-guide-open');
            $('#achievementsbutton').removeClass('active');
            this.returnFocus?.focus?.();
            this.returnFocus = null;
        }
        async load(quiet = false) {
            if (!this.opened || quiet && this.loadingRequest) return;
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
        switchView(view) {this.view = view; this.error = false; this.render(); this.load();}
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
            this.revealObserver?.disconnect();
            const active = document.activeElement, focus = active?.dataset?.fgFocus;
            const wasInside = this.root.contains(active);
            const scroll = {root: this.root.scrollTop, mysteries: this.root.querySelector('.fg-mysteries')?.scrollTop,
                grids: [...this.root.querySelectorAll('.fg-sections, .fg-section')].map(element => element.scrollTop)};
            this.root.replaceChildren();
            const panel = node('section', 'fg-panel');
            panel.append(node('h1', 'fg-title', 'Journal'));
            const close = button('', () => this.close(), 'fg-close'); close.dataset.fgFocus = 'close'; close.setAttribute('aria-label', 'Close Journal');
            close.append(node('span', 'fg-close-sprite')); panel.append(close);
            const tabs = node('nav', 'journal-tabs'); tabs.setAttribute('aria-label', 'Journal sections');
            for (const [view, title] of [['quests', 'Quests'], ['field-guide', 'Field Guide']]) {
                const tab = button(title, () => this.switchView(view), 'journal-tab');
                tab.setAttribute('aria-pressed', String(this.view === view)); tab.dataset.fgFocus = 'tab-' + view; tabs.append(tab);
            }
            if (this.view === 'field-guide' && this.data && this.guidePage !== 'mysteries') {
                const totals = this.data.totals, summary = node('div', 'fg-summary');
                summary.append(node('span', '', totals.discovered + ' / ' + totals.total + ' discovered'), node('span', '', totals.completed + ' / ' + totals.total + ' completed'));
                tabs.append(summary);
            }
            panel.append(tabs);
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
        renderGuide(panel) {
            const {mysteries, temporary} = this.data;
            if (mysteries?.length) {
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
                    if (key === 'mysteries') {
                        const solved = mysteries.filter(entry => entry.answer).length;
                        page.append(node('span', '', solved + ' / ' + mysteries.length + ' solved'));
                    }
                    pages.append(page);
                }
                panel.append(pages);
            }
            const legend = node('footer', 'fg-legend');
            if (mysteries?.length && this.guidePage === 'mysteries') {
                panel.append(mysteryList(mysteries));
            } else {
                const sections = node('div', 'fg-sections');
                for (const category of Object.keys(categories)) sections.append(this.section(category));
                panel.append(sections);
                legend.textContent = '✓ Complete   • Discovered   ? Undiscovered';
                if (this.data.bonusDiscoveries) legend.append(node('span', '', 'Bonus discoveries: ' + this.data.bonusDiscoveries));
                if (!this.data.totals.total) legend.append(node('span', '', 'No standard entries published for this map.'));
            }
            if (temporary) legend.append(node('span', '', 'Free-to-play: progress lasts for this session.'));
            if (legend.hasChildNodes()) panel.append(legend);
        }
        restoreFocus(focus, wasInside, scroll) {
            const next = [...this.root.querySelectorAll('[data-fg-focus]')].find(element => element.dataset.fgFocus === focus);
            (next || (wasInside ? this.root.querySelector('button') : null))?.focus({preventScroll: true});
            this.root.scrollTop = scroll.root;
            if (scroll.mysteries) this.root.querySelector('.fg-mysteries')?.scrollTo(0, scroll.mysteries);
            [...this.root.querySelectorAll('.fg-sections, .fg-section')].forEach((element, index) => {element.scrollTop = scroll.grids[index] || 0;});
        }
        renderQuests(panel, message, failure) {
            const tools = node('div', 'journal-quest-tools');
            for (const [value, title] of [['IN_PROGRESS', 'In progress'], ['COMPLETED', 'Completed'], ['current-map', 'Current map'], ['all', 'All quests']]) {
                const filter = button(title, () => {this.questFilter = value; this.render();});
                filter.dataset.fgFocus = 'quest-filter-' + value;
                filter.setAttribute('aria-pressed', String(value === this.questFilter)); tools.append(filter);
            }
            panel.append(tools);
            if (message) {
                const notice = node('div', 'fg-notice', message); notice.setAttribute('role', failure ? 'alert' : 'status');
                if (failure) notice.append(button('Retry', () => this.load()));
                panel.append(notice);
            }
            const entries = filterQuests(this.quests || [], this.questFilter, this.app.game.mapId);
            const content = node('div', 'journal-quests');
            if (!entries.length) {
                const hasHistory = this.questFilter === 'IN_PROGRESS' && this.quests?.some(quest =>
                    quest.status === 'COMPLETED' && quest.objectives?.length && quest.mapIds?.includes(this.app.game.mapId));
                const empty = {
                    'current-map': 'No quests for this map yet. Talk to the people you meet.',
                    COMPLETED: 'No completed quests yet.',
                    IN_PROGRESS: hasHistory ? 'No active quests. Check Completed for the last directions you received.' : null
                };
                content.append(node('p', 'fg-empty', this.quests ? empty[this.questFilter] || 'No quests here yet. Talk to the people you meet.' : 'Loading quests…'));
            }
            const list = node('div', 'journal-quest-list'); list.setAttribute('aria-label', 'Quest log');
            const selected = entries.find(quest => quest.id === this.selectedQuest) || entries[0];
            const listKey = this.questFilter + ':' + entries.map(quest => quest.id + quest.status).join(',');
            if (listKey !== this.questListKey) list.classList.add('journal-enter');
            this.questListKey = listKey;
            for (const quest of entries) {
                const row = button('', () => {this.selectedQuest = quest.id; this.render();}, 'journal-quest');
                row.dataset.fgFocus = 'quest-' + quest.id; row.setAttribute('aria-pressed', String(quest === selected));
                row.style.setProperty('--quest-delay', Math.min(list.children.length * 40, 200) + 'ms');
                const award = medal(quest); if (award) row.append(award);
                const text = node('div', 'journal-quest-label');
                text.append(node('strong', '', quest.name), node('span', '', questStatus(quest)));
                if (quest.status !== 'COMPLETED' && Number.isFinite(quest.amount) && quest.amount > 0) {
                    text.append(node('small', '', (quest.progressCount || 0) + ' / ' + quest.amount));
                }
                row.append(text);
                list.append(row);
            }
            content.append(list);
            if (selected) {
                const detail = node('aside', 'journal-quest-detail'); detail.setAttribute('aria-label', 'Quest details');
                const artwork = node('div', 'journal-quest-artwork'), award = medal(selected);
                if (award) artwork.append(award);
                const target = typeof Types !== 'undefined' ? Types.getKindAsString(selected.target) || selected.target : selected.target;
                const spriteName = sprites['item-' + target] ? 'item-' + target : target;
                const style = spriteStyle(spriteName), definition = sprites[spriteName];
                if (style) {
                    const viewport = node('span', 'journal-target'), sprite = node('span', 'fg-sprite');
                    Object.assign(sprite.style, style, {transform: 'scale(' + Math.min(2, 80 / Math.max(definition.width, definition.height)) + ')'});
                    animateIdle(sprite, definition);
                    viewport.setAttribute('aria-hidden', 'true'); viewport.append(sprite); artwork.append(viewport);
                }
                const hasSteps = selected.objectives?.length;
                if (!hasSteps && artwork.children.length) detail.append(artwork);
                detail.append(node('h2', '', selected.name));
                const active = selected.status === 'IN_PROGRESS';
                if (hasSteps && selected.objectives.every(step => step.photoName && step.amount === 1 && (active || step.done))) {
                    portraitGrid(selected, detail);
                    content.append(detail);
                    panel.append(content);
                    return;
                }
                const next = hasSteps && active && selected.objectives.find(step => !step.done);
                const label = next ? 'Next step' : questStatus(selected);
                detail.append(node('p', hasSteps && active ? 'journal-step' : '', label));
                const description = value => node('p', 'journal-description',
                    String(value || '').replace(/<br\s*\/?\s*>/gi, '\n').replace(/<[^>]*>/g, ''));
                if (hasSteps) {
                    detail.append(description(selected.desc || selected.longDesc));
                    const objectives = node('ul', 'journal-objectives');
                    for (const objective of selected.objectives) {
                        // Older saves can predate steps added to a completed quest.
                        if (!active && !objective.done) continue;
                        if (next === objective && selected.desc === objective.label) {
                            if (objective.amount > 1) detail.append(node('p', '', objective.count + ' / ' + objective.amount));
                            continue;
                        }
                        objectives.append(node('li', '', (objective.done ? '✓ ' : '') + objective.label + ' · ' + objective.count + ' / ' + objective.amount));
                    }
                    if (objectives.children.length) detail.append(objectives);
                    if (active && selected.longDesc && selected.longDesc !== selected.desc) detail.append(description(selected.longDesc));
                    if (artwork.children.length) detail.append(artwork);
                } else detail.append(description(selected.longDesc || selected.desc));
                if (selected.level) detail.append(node('p', '', 'Level ' + selected.level));
                content.append(detail);
            }
            panel.append(content);
        }
        section(category) {
            const [title, verb] = categories[category], section = node('section', 'fg-section'); section.setAttribute('aria-label', title);
            const required = this.data.entries.filter(entry => entry.category === category && !entry.bonus);
            section.append(node('h2', '', title), node('p', 'fg-category-progress', required.filter(entry => entry.state === 'completed').length + ' / ' + required.length + ' ' + verb));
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
                if (entry.state !== 'unknown') slot.append(node('span', 'fg-badge ' + (entry.state === 'completed' ? 'fg-complete' : ''), entry.state === 'completed' ? '✓' : entry.bonus ? '✧' : '•'));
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
            const style = selected.state !== 'unknown' && selected.sprite && spriteStyle(selected.sprite, 96, 6);
            if (style) {
                const preview = node('div', 'fg-detail-preview'), sprite = node('span', 'fg-sprite');
                preview.setAttribute('aria-hidden', 'true'); Object.assign(sprite.style, style); preview.append(sprite); header.append(preview);
            }
            const heading = node('div', 'fg-detail-heading');
            heading.append(node('h3', '', selected.name || 'Undiscovered'));
            if (selected.state !== 'unknown') heading.append(node('p', 'fg-detail-status' + (selected.state === 'completed' ? ' fg-detail-complete' : ''), status(selected)));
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
            this.close(); clearInterval(this.timer); this.request++;
            document.removeEventListener('keydown', this.onKeyboard, true);
            window.removeEventListener('resize', this.onDetailsPosition);
            this.root.remove();
        }
    }
    Journal.status = status; Journal.spriteStyle = spriteStyle; Journal.medalStyle = medalStyle; Journal.popoverPosition = popoverPosition; Journal.filterQuests = filterQuests;
    return Journal;
});
