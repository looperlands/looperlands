define(function () {
    const cardActions = {character: 'avatar', weapon: 'weapon', companion: 'companion'};
    // The bottom strip and the menu invoke the same game actions. Only a choice
    // made inside the menu should return there when backing out of a window.
    class FieldMenu {
        constructor(app) {
            this.app = app;
            this.root = document.getElementById('field-menu');
            this.trigger = document.getElementById('field-menu-toggle');
            this.keys = [...this.root.querySelectorAll('kbd')].map(key => ({key, label: key.textContent}));
            const bar = document.getElementById('bar-container');
            const activate = event => {
                const button = event.target.closest('button[data-action]');
                if (button) this.activate(button, event);
            };
            bar.addEventListener('click', activate);
            this.root.addEventListener('click', activate);
            this.root.addEventListener('pointermove', event => {
                const button = event.target.closest('button');
                if (button && button !== document.activeElement) button.focus({preventScroll: true});
            });
            this.camera = this.root.querySelector('[data-action="camera"]');
            this.album = this.root.querySelector('[data-action="album"]');
        }

        isOpen() { return !this.root.hidden; }

        setController(active) {
            this.trigger.title = active ? 'Menu (Start)' : 'Menu (Esc)';
            for (const {key, label} of this.keys) key.textContent = active ? key.dataset.pad || '' : label;
        }

        open(button) {
            if (this.app.menuNavigation.isSuspended()) return;
            this.app.hideWindows();
            this.app.hideChat();
            this.app.progressionCards.closeAll();
            this.root.querySelector('[data-action="companion"]').hidden = document.getElementById('companion').hidden;
            this.album.hidden = this.camera.hidden = !this.app.christmasPostcards?.available;
            const fullscreen = this.root.querySelector('[data-action="fullscreen"]');
            fullscreen.hidden = !this.app.browserFullscreenAvailable();
            if (!fullscreen.hidden) fullscreen.textContent = this.app.isBrowserFullscreen() ? 'Exit full screen' : 'Full screen';
            const hints = this.root.querySelector('[data-action="hints"]');
            const guide = this.app.game?.objectiveGuide;
            hints.hidden = !guide?.available();
            if (!hints.hidden) {
                hints.querySelector('span').textContent = guide.locating ? 'Stop locating' : guide.enabled ? 'Hide hints' : 'Show hints';
                hints.setAttribute('aria-pressed', String(!!guide.locating || guide.enabled));
            }
            this.root.hidden = false;
            this.trigger.setAttribute('aria-expanded', 'true');
            const selected = button || this.root.querySelector('button');
            selected.focus({preventScroll: true});
            selected.scrollIntoView({block: 'nearest'});
        }

        close() {
            if (!this.isOpen()) return;
            this.root.hidden = true;
            this.trigger.setAttribute('aria-expanded', 'false');
        }

        toggle() {
            if (this.isOpen()) this.close();
            else this.open();
        }

        forget() { this.previous = null; }

        back(panel) {
            const previous = this.previous;
            this.previous = null;
            if (!previous) return false;
            const changingCard = previous.panel?.classList.contains('lc-card') && panel.classList.contains('lc-card');
            if (previous.panel !== panel && !changingCard) return false;
            this.open(previous.button);
            return true;
        }

        activate(button, event) {
            const app = this.app;
            const action = button.dataset.action;
            this.previous = null;
            if (app.menuNavigation.isSuspended() || document.getElementById('dialogue-popup').classList.contains('active')) return;
            if (action === 'menu') return this.toggle();
            if (action === 'camera') return app.christmasPostcards.takePhoto(button);
            if (action === 'album') return app.christmasPostcards.openAlbum(button);

            const fromMenu = this.root.contains(button);
            this.close();
            if (action === 'fullscreen') return app.setBrowserFullscreen(!app.isBrowserFullscreen());
            if (action !== 'chat') app.hideChat();
            const card = cardActions[action];
            if (card) {
                app.hideWindows();
                for (const type of Object.values(cardActions)) {
                    if (type !== card) app.progressionCards.close(type);
                }
                app.progressionCards.toggle(card, event);
            } else app.progressionCards.closeAll();
            if (action === 'hints') return app.game.objectiveGuide.toggle();
            switch (action) {
                case 'players': {
                    const population = document.getElementById('population');
                    const opening = population.hidden;
                    app.hideWindows();
                    population.hidden = !opening;
                    button.setAttribute('aria-expanded', String(opening));
                    break;
                }
                case 'inventory':
                    app.toggleInventory();
                    break;
                case 'journal':
                    app.toggleAchievements();
                    clearInterval(app.blinkInterval);
                    document.getElementById('achievementsbutton').classList.remove('blink');
                    break;
                case 'map':
                    app.toggleMiniMap();
                    break;
                case 'chat':
                    app.hideWindows();
                    if (document.getElementById('chatbox').classList.contains('active')) app.hideChat();
                    else app.showChat();
                    break;
                case 'settings':
                    app.toggleSettings();
                    break;
                case 'controls':
                    app.toggleInstructions();
                    break;
            }
            if (fromMenu) this.previous = {button, panel: app.menuNavigation.activePanel()};
        }
    }

    return FieldMenu;
});
