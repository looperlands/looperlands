define(function () {
    const byId = id => document.getElementById(id);
    const editable = 'textarea, select, [contenteditable="true"], input:not([type=checkbox],[type=radio],[type=range],[type=button],[type=submit])';
    const controls = 'button, a[href], input, select, textarea, summary, [role=button], [tabindex="0"]:not([role=tabpanel])';
    const directions = {up: 'ArrowUp', down: 'ArrowDown', left: 'ArrowLeft', right: 'ArrowRight'};
    const displayPanels = ['miniMap', 'playerClassSelection', 'announcement'];
    const walkAwayPanels = new Set(['field-menu', 'inventory', 'settings', 'miniMap', 'instructions', 'population', 'emoteMenu']);
    const shortcuts = {z: 'inventory', c: 'settings', m: 'miniMap', b: 'avatar', v: 'weapon'};
    const menuShortcuts = {z: 'inventory', c: 'settings', m: 'map', b: 'character', x: 'journal', h: 'hints'};

    function available(panel) {
        return Array.from(panel.querySelectorAll(controls)).filter(el =>
            !el.disabled && el.getAttribute('aria-disabled') !== 'true' && !el.closest('[inert]') && el.getClientRects().length);
    }

    function focus(control) {
        if (!control) return;
        control.focus({preventScroll: true});
        control.scrollIntoView({block: 'nearest', inline: 'nearest'});
    }

    function step(items, current, forward) {
        const index = items.indexOf(current);
        if (index < 0) return forward ? items[0] : items.at(-1);
        return items[(index + (forward ? 1 : -1) + items.length) % items.length];
    }

    // Use rendered positions so changes in column count, zoom and scroll stay in sync.
    function neighbor(items, origin, horizontal, forward) {
        const center = el => {
            const rect = el.getBoundingClientRect();
            const x = rect.left + rect.width / 2, y = rect.top + rect.height / 2;
            return horizontal ? [x, y] : [y, x];
        };
        const [start, line] = center(origin);
        let best, score = Infinity;
        for (const candidate of items) {
            const [end, across] = center(candidate);
            const distance = (end - start) * (forward ? 1 : -1);
            if (distance < 2) continue;
            const cost = distance + 2 * Math.abs(line - across);
            if (cost < score) {best = candidate; score = cost;}
        }
        return best;
    }

    class MenuNavigation {
        constructor(app, game) {
            this.app = app;
            this.game = game;
            this.setInput('mouse');
            this.heldKeys = new Set();
            window.addEventListener('keyup', event => this.heldKeys.delete(event.code), true);
            window.addEventListener('blur', () => this.heldKeys.clear());
            // Journal, events and NPC conversations also listen on document capture.
            window.addEventListener('keydown', event => this.handleKey(event), true);
            for (const type of ['pointermove', 'pointerdown']) {
                window.addEventListener(type, () => this.setInput('mouse'), true);
            }

            // Existing panels open from clicks, shortcuts and server events. Observe
            // only the visibility flags on their roots, never the animated game DOM.
            const observer = new MutationObserver(() => this.panelChanged());
            const roots = ['field-menu', 'instructions', 'selection-popup', 'population', 'emoteMenu', 'shop-popup',
                'shop-confirmation', 'new-achievement-popup', 'chatbox', 'chat-profile', 'dialogue-popup'];
            for (const root of [document.body, app.fieldGuide.root, app.pointsStore.root, app.eventBoard.root, ...roots.map(byId)]) {
                if (root) observer.observe(root, {attributeFilter: ['class', 'hidden']});
            }
            for (const id of displayPanels) {
                observer.observe(byId(id), {attributeFilter: ['style', 'hidden']});
            }
            observer.observe(app.progressionCards.deck, {subtree: true, attributeFilter: ['hidden']});
            this.panelChanged();
        }

        setInput(type) {
            if (this.input === type) return;
            this.input = document.body.dataset.menuInput = type;
            this.app.fieldMenu.setController(type === 'gamepad');
        }

        isSuspended(input) {
            const game = this.game;
            if (document.hidden || byId('container').inert || this.app.isMapTransitionVisible()) return true;
            const dialog = document.activeElement?.closest('dialog[open]');
            // The camera is a native dialog. Its keyboard controls already work,
            // but the controller needs this menu's focus and activation logic.
            if (this.app.christmasPostcards?.isOpen() && (!dialog || dialog.id === 'christmas-postcard')) {
                return input !== 'gamepad';
            }
            return !!(dialog || !game.started || game.player?.isDead || game.disconnected || game.minigameLoaded ||
                game.arcadeSession || game.penguinCrossing?.active || game.scriptedSequence?.locked ||
                byId('minigame')?.classList.contains('active'));
        }

        activePanel() {
            const app = this.app;
            if (app.christmasPostcards?.isOpen()) return byId('christmas-postcard');
            if (app.fieldMenu.isOpen()) return byId('field-menu');
            if (app.pointsStore.opened) return app.pointsStore.board;
            if (app.eventBoard.opened) return app.eventBoard.board;
            if (app.fieldGuide.opened) return app.fieldGuide.root;
            if (byId('emoteMenu').classList.contains('active')) return byId('emoteMenu');
            if (!byId('population').hidden) return byId('population');
            if (byId('chatbox').classList.contains('active')) return byId('chat-profile').hidden ? byId('chatbox') : byId('chat-profile');
            if (byId('selection-popup').classList.contains('active')) return byId('selection-popup');
            for (const id of ['shop-confirmation', 'shop-popup', 'new-achievement-popup']) {
                if (!byId(id).classList.contains('hidden')) return byId(id);
            }
            for (const id of ['inventory', 'settings']) {
                if (document.body.classList.contains(id)) return byId(id);
            }
            if (byId('instructions').classList.contains('active')) return byId('instructions');
            for (const id of displayPanels) {
                if (byId(id).style.display !== 'none' && !byId(id).hidden) return byId(id);
            }
            // Automatic level-up cards are passive. Only a manually opened card owns focus.
            const cards = app.progressionCards;
            for (const type of cards.opened) {
                if (!cards.temporary.has(type)) return cards.cards[type].el;
            }
            return null;
        }

        panelChanged() {
            const panel = this.activePanel();
            if (panel === this.panel) return;
            if (this.panel?.contains(document.activeElement) && !panel?.contains(document.activeElement)) {
                document.activeElement.blur();
            }
            this.panel = panel;
            if (!panel) {
                this.app.fieldMenu.forget();
                return;
            }
            if (this.isSuspended()) return;
            this.game.keyboardHandler?.handleBlur();
            this.game.touchListener?.reset();
            if (panel.contains(document.activeElement)) return;
            const items = available(panel);
            // Focusing the footer would scroll a long evolution timeline past its portrait and Close button.
            if (panel.classList.contains('lc-card') && panel.scrollHeight > panel.clientHeight) return focus(items[0]);
            const preferred = items.find(item => item.matches(
                'button[data-action], .item, .lc-flip, .panelContent[tabindex="0"], [role=tab][aria-selected=true]'
            ));
            focus(preferred || items[0]);
        }

        back({toWorld = false} = {}) {
            const app = this.app, panel = this.activePanel();
            if (!panel) return false;
            if (toWorld) app.fieldMenu.forget();
            else if (panel.id === 'inventory' && app.inventoryView?.back()) return true;
            if (panel.id === 'christmas-postcard') panel.close();
            else if (panel.id === 'field-menu') app.fieldMenu.close();
            else if (panel.id === 'chat-profile') app.socialChat.closeProfile();
            else if (panel.id === 'chatbox' && app.socialChat?.rosterCoversChat()) app.socialChat.closeRoster();
            else if (panel.id === 'emoteMenu') {
                app.setEmotesOpen(false);
                if (byId('chatbox').classList.contains('active')) focus(byId('chat-emotes'));
            } else if (panel.id === 'shop-confirmation') {
                const previous = byId('shop-popup').querySelector('.item.selected');
                byId('cancel-shop-purchase').click();
                focus(previous);
            } else {
                if (panel.id === 'chatbox') app.hideChat();
                else if (panel.id === 'inventory') app.hideInventory();
                else if (panel.id === 'settings') app.closeSettings();
                else if (panel.id === 'selection-popup') app.closeSelectionPopup();
                else if (panel === app.fieldGuide.root) app.fieldGuide.close();
                else if (panel === app.pointsStore.board) app.pointsStore.close();
                else if (panel === app.eventBoard.board) app.eventBoard.close();
                else if (panel.classList.contains('lc-card')) panel.querySelector('.lc-close').click();
                else app.hideWindows();
                if (!toWorld) app.fieldMenu.back(panel);
            }
            // Release focus before this same keydown reaches the movement handler.
            if (toWorld) this.panelChanged();
            return true;
        }

        handleKey(event) {
            if (event.fromGamepad || event.isComposing || event.ctrlKey || event.altKey || event.metaKey) return;
            this.setInput('keyboard');
            if (this.isSuspended() || byId('dialogue-popup').classList.contains('active')) return;
            const panel = this.activePanel(), key = event.key, current = document.activeElement;
            // Do not turn a held selection into chat, movement or an attack after dismissal.
            const heldSelection = this.heldKeys.has(event.code) && (!panel || !key.startsWith('Arrow'));
            const journalShortcut = panel === this.app.fieldGuide.root && ['x', 'j'].includes(key);
            if (event.repeat && (heldSelection || journalShortcut)) {
                event.preventDefault();
                event.stopImmediatePropagation();
                return;
            }
            if (key === 'Escape') {
                if (!panel && current?.matches(editable)) return;
                if (!event.repeat && !this.back()) this.app.fieldMenu.open();
            } else if (!panel) return;
            else if (key === 'Tab') this.tab(panel, !event.shiftKey);
            else if (current?.matches(editable)) return;
            else if (/^[wasd]$/i.test(key) && !event.repeat && !event.defaultPrevented &&
                (walkAwayPanels.has(panel.id) || panel.classList.contains('lc-card') || panel === this.app.fieldGuide.root)) {
                this.back({toWorld: true});
                return;
            } else if (key.startsWith('Arrow')) {
                if (current?.type === 'range' && ['ArrowLeft', 'ArrowRight'].includes(key)) return;
                this.move(panel, key);
            } else if (key === 'Enter' || key === ' ') {
                if (!event.repeat) this.select(panel);
            } else if (panel.id === 'inventory' && /^[1234q]$/i.test(key)) {
                if (!event.repeat) this.assign(Number(key) || 0);
            } else if (panel.id === 'field-menu' && menuShortcuts[key]) {
                if (!event.repeat) this.shortcut(panel, key);
            } else if (shortcuts[key] && (panel.id === shortcuts[key] || this.app.progressionCards.cards[shortcuts[key]]?.el === panel)) {
                if (!event.repeat) this.back();
            } else return;
            this.heldKeys.add(event.code);
            event.preventDefault();
            event.stopImmediatePropagation();
        }

        shortcut(panel, key) {
            panel.querySelector('[data-action="' + menuShortcuts[key] + '"]:not([hidden])')?.click();
        }

        assign(slot) {
            const item = document.activeElement;
            if (item?.matches('.item.consumable')) {
                item.dispatchEvent(new CustomEvent('bag-assign', {bubbles: true, detail: slot}));
            }
        }

        navigateDialog(panel, button) {
            if (directions[button]) this.move(panel, directions[button]);
            else if (button === 'a') this.select(panel);
            else if (button === 'lb' || button === 'rb') this.tab(panel, button === 'rb');
        }

        select(panel) {
            const items = available(panel), current = document.activeElement;
            if (!items.includes(current)) focus(items[0]);
            else if ((panel.tagName === 'DIALOG' || panel.id === 'settings') && current.tagName === 'SELECT') {
                // A cycles the options without opening a native picker that
                // would require a keyboard or mouse to dismiss.
                current.selectedIndex = (current.selectedIndex + 1) % current.options.length;
                current.dispatchEvent(new Event('change', {bubbles: true}));
            } else if (!current.matches(editable) && current.type !== 'range') current.click();
        }

        tab(panel, forward) {
            focus(step(available(panel).filter(el => el.tabIndex >= 0), document.activeElement, forward));
        }

        move(panel, key) {
            const forward = key === 'ArrowDown' || key === 'ArrowRight';
            const horizontal = key === 'ArrowRight' || key === 'ArrowLeft';
            const current = document.activeElement, sign = forward ? 1 : -1;
            if (panel.id === 'instructions' || panel.id === 'miniMap' || panel.id === 'announcement') {
                const content = panel.querySelector('.panelContent');
                if (content.tabIndex >= 0) focus(content);
                content[horizontal ? 'scrollLeft' : 'scrollTop'] += sign * 64;
                return;
            }
            if (horizontal && panel.contains(current) && (current.type === 'range' || current.type === 'number')) {
                if (forward) current.stepUp(); else current.stepDown();
                current.dispatchEvent(new Event('input', {bubbles: true}));
                return;
            }
            const items = available(panel);
            if (!items.includes(current)) return focus(items[0]);
            if (horizontal && current.matches('[role=tab]')) {
                const next = step(items.filter(el => el.matches('[role=tab]')), current, forward);
                next.click();
                focus(next);
            } else if (panel.id === 'field-menu') {
                focus(step(items, current, forward));
            } else {
                // A partially scrolled row can line up with a fixed footer. Prefer
                // the next item in the same grid until we reach an actual edge.
                const group = current.closest('.bag-grid, .fg-slots, .journal-quest-list, .settings-list');
                const local = group && neighbor(items.filter(item => group.contains(item)), current, horizontal, forward);
                focus(local || neighbor(items, current, horizontal, forward));
            }
        }
    }

    return MenuNavigation;
});
