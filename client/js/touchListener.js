const TOUCH_ONLY_POINTER = -1;

class TouchListener {
    constructor(game, controls) {
        this.game = game;
        this.pointerId = null;
        this.gesture = null;
        this.dragging = false;
        this.moveThreshold = 16;
        this.direction = { dx: 0, dy: 0 };
        this.updateInterval = null;
        this.lastTouchTime = 0;
        this.canvas = document.getElementById('canvas');
        this.bindMovement(this.canvas);
        this.controls = controls;
        if (controls) {
            this.pad = controls.querySelector('.move-pad');
            this.dialogue = document.getElementById('dialogue-popup');
            this.bindMovement(this.pad);
            this.bindButtons();
        }
        this.canvas.addEventListener('click', event => this.handleCanvasClick(event), true);
        window.addEventListener('blur', () => this.reset());
        document.addEventListener('visibilitychange', () => {
            if (document.hidden) this.reset();
        });
    }

    layoutControls(mobile, scale, viewportScale) {
        if (!this.controls) return;
        this.controlsEnabled = mobile && this.game.app.settings.getOnScreenControls();
        if (this.gesture?.padBounds) this.reset();
        if (!this.controlsEnabled) {
            this.controls.hidden = true;
            return;
        }
        // The game frame and the browser's initial viewport both scale the HUD.
        this.controls.parentElement.style.setProperty('--control-px', 1 / (scale * viewportScale) + 'px');
        this.controls.parentElement.style.setProperty('--frame-scale', scale);
        this.updateControls();
    }

    updateControls() {
        if (!this.controlsEnabled) return;
        const nav = this.game.app.menuNavigation;
        const hidden = !!nav.panel || nav.isSuspended() || this.dialogue.classList.contains('active');
        if (this.controls.hidden === hidden) return;
        this.controls.hidden = hidden;
        if (hidden && this.gesture?.padBounds) this.reset();
    }

    bindButtons() {
        // The second finger may produce no click while steering. Consume its
        // touchstart so the compatibility click cannot repeat the action.
        this.controls.addEventListener('touchstart', event => {
            const button = event.target.closest('[data-action]');
            if (!button) return;
            event.preventDefault();
            button.classList.add('pressed');
            this.activate(button.dataset.action);
        }, {passive: false});
        for (const type of ['touchend', 'touchcancel']) {
            this.controls.addEventListener(type, event => event.target.closest('[data-action]')?.classList.remove('pressed'));
        }
        this.controls.addEventListener('click', event => {
            event.stopPropagation();
            const button = event.target.closest('button');
            if (button?.dataset.action) return this.activate(button.dataset.action);
            if (this.gesture?.surface === this.pad) return this.finishClick(event);
            if (this.gesture || !button || (event.detail && Date.now() - this.lastTouchTime < 700)) return;
            // Assistive clicks have no pointer coordinates. Step toward the
            // center of the chosen arrow, using the same grid as a press.
            const {left, top, width, height} = button.getBoundingClientRect();
            const center = this.touchPoint(event, {clientX: left + width / 2, clientY: top + height / 2});
            this.begin(this.pad, center, TOUCH_ONLY_POINTER);
            this.reset({released: true});
        });
        this.controls.addEventListener('contextmenu', event => event.preventDefault());
    }

    activate(action) {
        const {app, keyboardHandler} = this.game;
        if (this.controls.hidden || app.menuNavigation.isSuspended() || this.dialogue.classList.contains('active')
            || keyboardHandler.inputHasFocus() || keyboardHandler.hasOpenPanel()) return;
        this.hasTouchInput = true;
        if (action === 'interact') keyboardHandler.interact();
        if (action === 'attack') keyboardHandler.attack(this.game.getClosestTarget());
    }

    bindMovement(surface) {
        surface.addEventListener('pointerdown', event => {
            if (surface === this.canvas && (event.pointerType === 'mouse' || event.isPrimary === false)) return;
            if (event.button > 0) return;
            if (this.gesture) {
                // A fresh primary contact cannot be a second finger. Recover a
                // stale pointer whose terminal event never arrived.
                if (event.isPrimary !== true || this.gesture.pointerId === TOUCH_ONLY_POINTER
                    || event.pointerType !== this.gesture.pointerType) return;
                this.reset();
            }
            this.begin(surface, event, event.pointerId);
        });
        surface.addEventListener('pointermove', event => {
            if (event.pointerId === this.pointerId) this.move(event);
        });
        surface.addEventListener('pointerup', event => {
            if (event.pointerId === this.gesture?.pointerId) this.finish(event);
        });
        for (const type of ['pointercancel', 'lostpointercapture']) {
            surface.addEventListener(type, event => {
                if (event.pointerId === this.gesture?.pointerId) this.reset();
            });
        }
        // Android WebViews can deliver native TouchEvents even if the pointer
        // sequence is incomplete. Associate both streams with one contact.
        surface.addEventListener('touchstart', event => {
            if (event.touches.length !== 1) {
                if (surface === this.canvas || this.gesture?.touchIdentifier != null) return;
                if (this.gesture && this.gesture.surface !== surface) return;
            }
            const touch = event.changedTouches[0];
            if (!touch) return;
            if (this.gesture?.pointerType === 'pen') return;
            if (this.gesture?.touchIdentifier === null) {
                this.gesture.touchIdentifier = touch.identifier;
                // Fullscreen on release can retarget the pad's compatibility click to the world.
                if (this.gesture.padBounds) event.preventDefault();
                return;
            }
            if (this.gesture?.touchIdentifier === touch.identifier) return;
            if (this.gesture) this.reset();
            this.begin(surface, this.touchPoint(event, touch), TOUCH_ONLY_POINTER, touch.identifier);
        }, {passive: false});
        surface.addEventListener('touchmove', event => {
            const touch = this.matchTouch(event);
            if (!touch || this.pointerId === null) return;
            event.preventDefault();
            this.move(touch);
        }, {passive: false});
        surface.addEventListener('touchend', event => {
            const touch = this.matchTouch(event);
            if (touch) this.finish(this.touchPoint(event, touch));
        });
        surface.addEventListener('touchcancel', event => {
            if (this.matchTouch(event)) this.reset();
        });
    }

    inControlArea({clientX, clientY}) {
        if (!this.controls || this.controls.hidden) return false;
        const {left, right, top, bottom, height} = this.controls.getBoundingClientRect();
        if (!height || clientY < top - this.moveThreshold || clientY > bottom + this.moveThreshold) return false;

        // The HUD reserves one pad width at each end. Allow the same drift as
        // a tap around both clusters while keeping the map between them usable.
        const reach = this.pad.getBoundingClientRect().width + this.moveThreshold;
        return clientX <= left + reach || clientX >= right - reach;
    }

    // Suppress duplicate clicks, but retain an unhandled wallet-browser tap.
    handleCanvasClick(event) {
        const touchClick = event.pointerType === 'touch' || event.pointerType === 'pen'
            || event.sourceCapabilities?.firesTouchEvents;
        const recentPointer = Date.now() - this.lastTouchTime < 700;
        if (!touchClick && !recentPointer && !this.inControlArea(event)) return;
        event.preventDefault();
        event.stopImmediatePropagation();
        if (event.target.tagName !== 'CANVAS' || event.isPrimary === false) return;

        // Some embedded browsers deliver a click even if pointerup is missing.
        if (this.gesture) {
            if (this.gesture.surface === this.canvas && (touchClick || !event.pointerType)) this.finishClick(event);
            return;
        }

        // Do not re-play a completed, canceled, blocked or menu-dismissal gesture.
        if (!touchClick || recentPointer) return;
        if (this.game.app.menuNavigation?.back({toWorld: true})
            || this.game.keyboardHandler.movementIsBlocked()) return;
        this.hasTouchInput = true;
        this.tap(event);
    }

    finishClick(event) {
        // A second finger's click must not end the active contact.
        if ((event.pointerType === 'touch' || event.pointerType === 'pen')
            && event.pointerId > 0 && this.gesture.pointerId !== TOUCH_ONLY_POINTER
            && event.pointerId !== this.gesture.pointerId) return;
        this.finish(event);
    }

    begin(surface, event, pointerId, touchIdentifier = null) {
        this.gesture = {surface, pointerId, touchIdentifier, pointerType: event.pointerType ?? 'touch'};
        this.lastTouchTime = Date.now();
        if (surface === this.pad) {
            if (this.controls.hidden || this.game.app.menuNavigation.isSuspended()) return;
        } else if (event.target.tagName !== 'CANVAS') return;
        else if (this.inControlArea(event) || this.game.app.menuNavigation?.back({toWorld: true})) {
            event.preventDefault();
            return;
        }
        if (this.game.keyboardHandler.movementIsBlocked()) return;
        event.preventDefault();
        this.hasTouchInput = true;
        this.pointerId = pointerId;
        if (pointerId !== TOUCH_ONLY_POINTER) {
            try { surface.setPointerCapture?.(pointerId); } catch { /* release may still arrive */ }
        }
        if (surface === this.pad) {
            this.gesture.padBounds = surface.getBoundingClientRect();
            this.move(event);
        } else {
            this.dragStartX = event.clientX;
            this.dragStartY = event.clientY;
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
        if (this.gesture.padBounds) {
            this.movePad(event);
            return;
        }
        const dx = event.clientX - this.dragStartX;
        const dy = event.clientY - this.dragStartY;
        if (Math.hypot(dx, dy) >= this.moveThreshold) this.dragging = true;
        this.direction = {
            dx: Math.abs(dx) >= this.moveThreshold ? Math.sign(dx) : 0,
            dy: Math.abs(dy) >= this.moveThreshold ? Math.sign(dy) : 0,
        };
        if (this.dragging) this.startMovement();
    }

    movePad(event) {
        const {left, top, width, height} = this.gesture.padBounds;
        // The center cell is neutral. Sliding through a corner holds both axes.
        const axis = position => position < 1 / 3 ? -1 : position > 2 / 3 ? 1 : 0;
        const dx = axis((event.clientX - left) / width);
        const dy = axis((event.clientY - top) / height);
        if (this.gesture.reeled || (dx === this.direction.dx && dy === this.direction.dy)) return;
        this.pad.dataset.held = [['left', '', 'right'][dx + 1], ['up', '', 'down'][dy + 1]].join(' ').trim();
        this.dragging = true;
        if (this.game.player.isFishing && this.game.isReelDirection({dx, dy})) {
            this.gesture.reeled = true;
            this.direction = {dx: 0, dy: 0};
            this.game.clickFishingBar();
            return;
        }
        this.direction = {dx, dy};
        this.startMovement();
    }

    startMovement() {
        if (this.updateInterval === null) {
            this.updateInterval = setInterval(() => this.update(), 25);
            this.update();
        }
    }

    finish(event) {
        const pad = this.gesture.padBounds;
        const tap = !pad && this.pointerId !== null && !this.dragging && !this.game.keyboardHandler.movementIsBlocked();
        this.reset({released: true});
        if (pad) this.game.app.enterFullscreenOnFirstTap();
        else if (tap) this.tap(event);
    }

    tap(event) {
        if (this.inControlArea(event)) return;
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
        if (gesture?.padBounds) delete this.pad.dataset.held;
        if (pointerId !== null && pointerId !== TOUCH_ONLY_POINTER) {
            try {
                const surface = gesture.surface;
                if (surface.hasPointerCapture?.(pointerId)) surface.releasePointerCapture(pointerId);
            } catch { /* the browser may already have released capture */ }
        }
        this.dragging = false;
        this.direction = { dx: 0, dy: 0 };
        clearInterval(this.updateInterval);
        this.updateInterval = null;
        if (gesture) this.lastTouchTime = Date.now();
    }

    update() {
        if (this.game.keyboardHandler.movementIsBlocked() || (this.gesture?.padBounds && this.game.app.menuNavigation.isSuspended())) {
            this.reset();
            return;
        }
        this.game.keyboardHandler.handleMovement();
    }
}
