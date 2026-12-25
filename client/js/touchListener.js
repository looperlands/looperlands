class TouchListener {
    constructor(game) {
        this.game = game;
        this.pointerId = null;
        this.dragging = false;
        this.moveThreshold = 16;
        this.direction = { dx: 0, dy: 0 };
        this.updateInterval = null;
        this.lastTouchTime = 0;
        const canvas = document.getElementById('canvas');
        this.canvas = canvas;

        canvas.addEventListener('pointerdown', event => {
            if (event.pointerType === 'mouse' || this.pointerId !== null) return;
            this.lastTouchTime = Date.now(); // Also consume a blocked world gesture.
            if (event.target.tagName !== 'CANVAS') return;
            // We suppress the browser's synthetic click below, so handle dismissal here.
            if (game.app.menuNavigation?.back({toWorld: true})) {
                event.preventDefault();
                return;
            }
            if (game.keyboardHandler.movementIsBlocked()) return;
            event.preventDefault();
            this.hasTouchInput = true;
            this.pointerId = event.pointerId;
            this.dragStartX = event.clientX;
            this.dragStartY = event.clientY;
            // Some embedded wallet browsers can reject pointer capture.
            try { canvas.setPointerCapture?.(event.pointerId); } catch { /* release may still arrive */ }
        });
        canvas.addEventListener('pointermove', event => {
            if (event.pointerId !== this.pointerId) return;
            const dx = event.clientX - this.dragStartX;
            const dy = event.clientY - this.dragStartY;
            if (Math.hypot(dx, dy) >= this.moveThreshold) this.dragging = true;
            this.direction = {
                dx: Math.abs(dx) >= this.moveThreshold ? Math.sign(dx) : 0,
                dy: Math.abs(dy) >= this.moveThreshold ? Math.sign(dy) : 0,
            };
            if (this.dragging && this.updateInterval === null) {
                this.updateInterval = setInterval(() => this.update(), 25);
                this.update();
            }
        });
        canvas.addEventListener('pointerup', event => {
            if (event.pointerId !== this.pointerId) return;
            const tap = !this.dragging && !game.keyboardHandler.movementIsBlocked();
            this.reset({released: true});
            if (tap) {
                this.tap(event);
            }
        });
        for (const type of ['pointercancel', 'lostpointercapture']) {
            canvas.addEventListener(type, event => {
                if (event.pointerId === this.pointerId) this.reset();
            });
        }
        // Suppress duplicate clicks, but retain an unhandled wallet-browser tap.
        canvas.addEventListener('click', event => {
            const touchClick = event.pointerType === 'touch' || event.pointerType === 'pen'
                || event.sourceCapabilities?.firesTouchEvents;
            const recentPointer = Date.now() - this.lastTouchTime < 700;
            if (!touchClick && !recentPointer) return;
            event.preventDefault();
            event.stopImmediatePropagation();
            if (event.target.tagName !== 'CANVAS') return;

            // Some embedded browsers deliver a click even if pointerup is missing.
            if (this.pointerId !== null && (touchClick || !event.pointerType)) {
                // A second finger's click must not end the active pointer.
                if ((event.pointerType === 'touch' || event.pointerType === 'pen')
                    && event.pointerId > 0 && event.pointerId !== this.pointerId) return;
                const tap = !this.dragging && !game.keyboardHandler.movementIsBlocked();
                this.reset({released: true});
                if (tap) this.tap(event);
                return;
            }

            // Do not re-play a completed, canceled, blocked or menu-dismissal gesture.
            if (!touchClick || recentPointer) return;
            if (game.app.menuNavigation?.back({toWorld: true})
                || game.keyboardHandler.movementIsBlocked()) return;
            this.hasTouchInput = true;
            this.tap(event);
        }, true);
        window.addEventListener('blur', () => this.reset());
        document.addEventListener('visibilitychange', () => {
            if (document.hidden) this.reset();
        });
    }

    tap(event) {
        this.game.app.setMouseCoordinates(event);
        this.game.click();
        this.game.app.enterFullscreenOnFirstTap();
    }

    reset({released = false} = {}) {
        if (this.dragging && !released) this.game.keyboardHandler.cancelMomentum();
        const pointerId = this.pointerId;
        this.pointerId = null;
        if (pointerId !== null) {
            try {
                if (this.canvas.hasPointerCapture?.(pointerId)) this.canvas.releasePointerCapture(pointerId);
            } catch { /* the browser may already have released capture */ }
        }
        this.dragging = false;
        this.direction = { dx: 0, dy: 0 };
        clearInterval(this.updateInterval);
        this.updateInterval = null;
        if (pointerId !== null) this.lastTouchTime = Date.now();
    }

    update() {
        if (this.game.keyboardHandler.movementIsBlocked()) {
            this.reset();
            return;
        }
        this.game.keyboardHandler.handleMovement();
    }
}
