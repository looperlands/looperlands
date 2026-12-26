const TOUCH_ONLY_POINTER = -1;

class TouchListener {
    constructor(game) {
        this.game = game;
        this.pointerId = null;
        this.gesture = null;
        this.dragging = false;
        this.moveThreshold = 16;
        this.direction = { dx: 0, dy: 0 };
        this.updateInterval = null;
        this.lastTouchTime = 0;
        const canvas = document.getElementById('canvas');
        this.canvas = canvas;

        canvas.addEventListener('pointerdown', event => {
            if (event.pointerType === 'mouse' || event.isPrimary === false) return;
            if (this.gesture) {
                // A fresh primary contact cannot be a second finger. Recover a
                // stale pointer whose terminal event never arrived.
                if (event.isPrimary !== true || this.gesture.pointerId === TOUCH_ONLY_POINTER
                    || event.pointerType !== this.gesture.pointerType) return;
                this.reset();
            }
            this.begin(event, event.pointerId);
        });
        canvas.addEventListener('pointermove', event => {
            if (event.pointerId === this.pointerId) this.move(event);
        });
        canvas.addEventListener('pointerup', event => {
            if (event.pointerId === this.gesture?.pointerId) this.finish(event);
        });
        for (const type of ['pointercancel', 'lostpointercapture']) {
            canvas.addEventListener(type, event => {
                if (event.pointerId === this.gesture?.pointerId) this.reset();
            });
        }
        // Android WebViews can deliver native TouchEvents even if the pointer
        // sequence is incomplete. Associate both streams with one contact.
        canvas.addEventListener('touchstart', event => {
            if (event.touches.length !== 1) return;
            const touch = event.changedTouches[0];
            if (!touch) return;
            if (this.gesture?.pointerType === 'pen') return;
            if (this.gesture?.touchIdentifier === null) {
                this.gesture.touchIdentifier = touch.identifier;
                return;
            }
            if (this.gesture?.touchIdentifier === touch.identifier) return;
            if (this.gesture) this.reset();
            this.begin(this.touchPoint(event, touch), TOUCH_ONLY_POINTER, touch.identifier);
        }, {passive: false});
        canvas.addEventListener('touchmove', event => {
            const touch = this.matchTouch(event);
            if (!touch || this.pointerId === null) return;
            event.preventDefault();
            this.move(touch);
        }, {passive: false});
        canvas.addEventListener('touchend', event => {
            const touch = this.matchTouch(event);
            if (touch) this.finish(this.touchPoint(event, touch));
        });
        canvas.addEventListener('touchcancel', event => {
            if (this.matchTouch(event)) this.reset();
        });
        // Suppress duplicate clicks, but retain an unhandled wallet-browser tap.
        canvas.addEventListener('click', event => {
            const touchClick = event.pointerType === 'touch' || event.pointerType === 'pen'
                || event.sourceCapabilities?.firesTouchEvents;
            const recentPointer = Date.now() - this.lastTouchTime < 700;
            if (!touchClick && !recentPointer) return;
            event.preventDefault();
            event.stopImmediatePropagation();
            if (event.target.tagName !== 'CANVAS' || event.isPrimary === false) return;

            // Some embedded browsers deliver a click even if pointerup is missing.
            if (this.gesture && (touchClick || !event.pointerType)) {
                // A second finger's click must not end the active contact.
                if ((event.pointerType === 'touch' || event.pointerType === 'pen')
                    && event.pointerId > 0 && this.gesture.pointerId !== TOUCH_ONLY_POINTER
                    && event.pointerId !== this.gesture.pointerId) return;
                this.finish(event);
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

    begin(event, pointerId, touchIdentifier = null) {
        this.gesture = {pointerId, touchIdentifier, pointerType: event.pointerType ?? 'touch'};
        this.lastTouchTime = Date.now();
        if (event.target.tagName !== 'CANVAS') return;
        if (this.game.app.menuNavigation?.back({toWorld: true})) {
            event.preventDefault();
            return;
        }
        if (this.game.keyboardHandler.movementIsBlocked()) return;
        event.preventDefault();
        this.hasTouchInput = true;
        this.pointerId = pointerId;
        this.dragStartX = event.clientX;
        this.dragStartY = event.clientY;
        if (pointerId !== TOUCH_ONLY_POINTER) {
            try { this.canvas.setPointerCapture?.(pointerId); } catch { /* release may still arrive */ }
        }
    }

    touchPoint(event, touch) {
        return {
            target: event.target,
            clientX: touch.clientX,
            clientY: touch.clientY,
            preventDefault: () => event.preventDefault(),
        };
    }

    matchTouch(event) {
        if (!this.gesture || this.gesture.touchIdentifier === null) return;
        return Array.from(event.changedTouches).find(touch => touch.identifier === this.gesture.touchIdentifier);
    }

    move(event) {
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
    }

    finish(event) {
        const tap = this.pointerId !== null && !this.dragging && !this.game.keyboardHandler.movementIsBlocked();
        this.reset({released: true});
        if (tap) this.tap(event);
    }

    tap(event) {
        this.game.app.setMouseCoordinates(event);
        this.game.click();
        this.game.app.enterFullscreenOnFirstTap();
    }

    reset({released = false} = {}) {
        if (this.dragging && !released) this.game.keyboardHandler.cancelMomentum();
        const pointerId = this.pointerId;
        const gesture = this.gesture;
        this.pointerId = null;
        this.gesture = null;
        if (pointerId !== null && pointerId !== TOUCH_ONLY_POINTER) {
            try {
                if (this.canvas.hasPointerCapture?.(pointerId)) this.canvas.releasePointerCapture(pointerId);
            } catch { /* the browser may already have released capture */ }
        }
        this.dragging = false;
        this.direction = { dx: 0, dy: 0 };
        clearInterval(this.updateInterval);
        this.updateInterval = null;
        if (gesture) this.lastTouchTime = Date.now();
    }

    update() {
        if (this.game.keyboardHandler.movementIsBlocked()) {
            this.reset();
            return;
        }
        this.game.keyboardHandler.handleMovement();
    }
}
