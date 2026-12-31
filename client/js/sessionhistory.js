define(function () {
    class SessionHistory {
        constructor(browser) {
            this.browser = browser;
        }

        replaceSessionId(sessionId) {
            const {location, history} = this.browser;
            const url = new URL(location.href);
            if (url.searchParams.get('sessionId') === sessionId) return;
            url.searchParams.set('sessionId', sessionId);
            history.replaceState(history.state, '', url.href);
        }

        bindMobileBack(game) {
            const browser = this.browser;
            if (browser.top !== browser || !browser.history?.pushState) return;
            this.game = game;
            const arm = event => {
                if (event.isTrusted && game.started && !game.disconnected && !this.reloading) this.arm();
            };
            // Embedded browsers may deliver only one of these for a tap.
            browser.addEventListener('pointerup', arm, true);
            browser.addEventListener('touchend', arm, {capture: true, passive: true});
            browser.addEventListener('click', arm, true);
            browser.addEventListener('popstate', event => this.onNavigation(event.state?.looperlands));
        }

        // Keep one extra entry after a real interaction. Never push on Back:
        // a second Back must remain ordinary browser navigation.
        arm() {
            const {history} = this.browser;
            if (history.state?.looperlands === 'playing') return;
            try {
                if (history.state?.looperlands !== 'back') {
                    history.replaceState({...history.state, looperlands: 'back'}, '');
                }
                history.pushState({...history.state, looperlands: 'playing'}, '');
            } catch {
                // Some embedded browsers restrict writes to the history stack.
                return;
            }
            this.clearHint();
        }

        clearHint() {
            this.dismissHint?.();
            this.dismissHint = null;
        }

        onNavigation(entry) {
            if (entry !== 'back' && entry !== 'playing') return;
            if (this.reloading) return this.finishUpdate?.();
            const game = this.game;
            // Travelling replaces only the current entry. Repair the other
            // entry's ticket on traversal without reloading the map.
            try {
                this.replaceSessionId(game.sessionId);
            } catch { /* Still release input if the WebView blocks URL changes. */ }
            this.clearHint();
            if (entry !== 'back' || !game.started || game.disconnected) return;
            game.touchListener.reset();
            game.keyboardHandler.handleBlur();
            this.dismissHint = game.app.showMessage('Back again to leave. Tap to keep playing.');
        }

        replaceClient(url) {
            const {location, history} = this.browser;
            this.reloading = true;
            if (!this.game || history.state?.looperlands !== 'playing') return location.replace(url);

            // Replace the original entry so Back after an automatic update
            // cannot reopen a consumed login ticket. Some WebViews ignore back().
            this.finishUpdate = () => {
                clearTimeout(timer);
                this.finishUpdate = null;
                location.replace(url);
            };
            const timer = setTimeout(this.finishUpdate, 500);
            try {
                history.back();
            } catch {
                this.finishUpdate();
            }
        }
    }

    return SessionHistory;
});
