// Standard mapping. Directional buttons and the left stick represent the
// same controls inside a minigame, even when both are held.
const minigameButtons = ['a', 'b', 'x', 'y', 'lb', 'rb', 'lt', 'rt', null, 'start', null, null,
    'up', 'down', 'left', 'right'];

class GamePadListener {
    constructor(game) {
        this.game = game;
        this.buttonStates = [];
        this.heldKeys = new Set();
        this.heldButtons = new Set();
        this.sessionButtons = new Set();
        window.addEventListener('blur', () => this.resetSession());
        window.addEventListener('gamepadconnected', event => {
            if (this.gamepad && this.gamepad.index !== event.gamepad.index) this.disconnect();
            this.gamepad = event.gamepad;
        });
        window.addEventListener('gamepaddisconnected', event => {
            if (this.gamepad?.index === event.gamepad.index) this.disconnect();
        });
    }

    disconnect() {
        this.resetSession();
        this.heldButtons.clear();
        this.releaseStick();
        this.gamepad = null;
        this.buttonStates = [];
        this.direction = null;
        this.waitForNeutral = false;
        this.game.app.menuNavigation?.setInput('keyboard');
    }

    resetSession() {
        if (this.sessionButtons.size) this.session?.resetGamepad?.();
        this.sessionButtons.clear();
        this.session = null;
    }

    activeSession() {
        const dialog = globalThis.document?.activeElement?.closest?.('dialog[open]');
        // A modal can temporarily lose focus when a game disables or rebuilds
        // its controls. Keep routing to it until close or a new dialog opens.
        if (dialog) this.modal = dialog;
        if (!this.modal?.open) this.modal = null;
        if (this.modal?.gamepadSession) return this.modal.gamepadSession;
        if (this.game.arcadeSession) return this.game.arcadeSession;
        if (this.game.penguinCrossing?.active) return this.game.penguinCrossing;
        return globalThis.document?.getElementById?.('minigame')?.gamepadSession || null;
    }

    // Only send releases to the session that received the corresponding
    // press. Returning from a scoreboard must never fire a held action.
    routeSession(session, buttons) {
        const previous = this.heldButtons;
        this.heldButtons = buttons;
        if (this.session !== session) this.resetSession();
        this.session = session;
        if (!session) return;
        const send = (button, down) => {
            if (down) this.sessionButtons.add(button);
            else this.sessionButtons.delete(button);
            session.handleGamepad(button, down);
        };
        for (const button of this.sessionButtons) {
            if (!buttons.has(button)) send(button, false);
        }
        if (buttons.has('b') && !previous.has('b')) return send('b', true);
        for (const button of buttons) {
            if (!previous.has(button) && this.activeSession() === session) send(button, true);
        }
    }

    update() {
        const session = this.activeSession();
        if (session || this.game.minigameLoaded) {
            this.releaseStick();
            this.direction = null;
            if (!session?.handleGamepad) {
                this.resetSession();
                this.resuming = true;
                return;
            }
        }
        const pads = navigator.getGamepads?.();
        if (!this.gamepad) {
            this.gamepad = pads?.find(Boolean);
            if (!this.gamepad) this.resuming = false;
            return;
        }
        const pad = pads?.[this.gamepad.index];
        if (!pad) return this.disconnect();
        this.gamepad = pad;

        // Sample edges even while another experience owns the controller. A held
        // button must not turn into a fresh action when that experience closes.
        const pressed = [];
        for (let i = 0; i < pad.buttons.length; i++) {
            if (pad.buttons[i].pressed && !this.buttonStates[i]) pressed.push(i);
            this.buttonStates[i] = pad.buttons[i].pressed;
        }
        const app = this.game.app, nav = app.menuNavigation;
        const [x, y] = pad.axes, moving = Math.abs(x) > 0.5 || Math.abs(y) > 0.5;
        const buttons = new Set();
        if (x < -0.5) buttons.add('left');
        if (x > 0.5) buttons.add('right');
        if (y < -0.5) buttons.add('up');
        if (y > 0.5) buttons.add('down');
        minigameButtons.forEach((name, index) => {
            if (name && this.buttonStates[index]) buttons.add(name);
        });
        if (this.resuming || (session && (document.hidden || document.hasFocus?.() === false))) {
            this.resetSession();
            this.heldButtons = buttons;
            this.resuming = false;
            this.waitForNeutral = this.ignoreMenuStick = moving;
            return;
        }
        if (!moving) this.waitForNeutral = this.ignoreMenuStick = false;
        if (pressed.length || (moving && !this.waitForNeutral)) nav?.setInput('gamepad');
        this.routeSession(session, buttons);
        if (session) {
            this.waitForNeutral = this.ignoreMenuStick = moving;
            return;
        }
        if (this.game.player?.isDead && !app.christmasPostcards?.isOpen()) {
            if (!document.hidden && pressed.includes(0)) document.getElementById('respawn')?.click();
            this.waitForNeutral = moving;
            this.releaseStick();
            return;
        }
        if (nav ? nav.isSuspended('gamepad') : app.isMapTransitionVisible() || app.christmasPostcards?.isOpen()) {
            this.releaseStick();
            this.waitForNeutral = moving;
            this.direction = null;
            return;
        }

        const panel = nav?.activePanel();
        const dialogue = document.getElementById?.('dialogue-popup')?.classList.contains('active');
        if (panel || dialogue) {
            // Opening a menu mid-stride must not change its initial selection.
            if (this.heldKeys.size && moving) this.ignoreMenuStick = true;
            this.releaseStick();
            this.waitForNeutral = moving;
            this.navigate(panel, pressed, x, y);
            return;
        }

        this.direction = null;
        if (this.game.keyboardHandler?.inputHasFocus()) {
            this.releaseStick();
            this.waitForNeutral = moving;
            return;
        }
        if (pressed.includes(9)) {
            this.waitForNeutral = this.ignoreMenuStick = moving;
            this.releaseStick();
            app.fieldMenu.open();
            return;
        }
        if (!this.waitForNeutral) this.walk(x, y);
        for (const index of pressed) {
            this.handleButtonPress(index);
            if (nav?.activePanel()) break;
        }
    }

    navigate(panel, pressed, x, y) {
        const nav = this.game.app.menuNavigation;
        const dpad = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'];
        let direction = dpad.find((_, index) => this.buttonStates[index + 12]);
        if (!direction && !this.ignoreMenuStick && Math.max(Math.abs(x), Math.abs(y)) > 0.5) {
            if (Math.abs(x) > Math.abs(y)) direction = x < 0 ? 'ArrowLeft' : 'ArrowRight';
            else direction = y < 0 ? 'ArrowUp' : 'ArrowDown';
        }
        const now = Date.now();
        if (direction && (direction !== this.direction || now >= this.repeatAt)) {
            this.repeatAt = now + (direction === this.direction ? 110 : 330);
            nav?.setInput('gamepad');
            if (panel) nav.move(panel, direction);
            else this.simulateKeyPress(direction, direction);
        }
        this.direction = direction;
        if (!panel) {
            if (pressed.includes(1)) this.simulateKeyPress('Escape', 'Escape');
            else if (pressed.includes(0) || pressed.includes(10)) this.simulateKeyPress('Enter', 'Enter');
        } else if (pressed.includes(9)) nav.back({toWorld: true});
        else if (pressed.includes(1)) nav.back();
        else if (pressed.includes(0)) nav.select(panel);
        else if (pressed.includes(2) && panel.id === 'inventory') nav.assign(0);
        else if (panel.id === 'field-menu' && pressed.includes(3)) nav.shortcut(panel, 'z');
        else if (panel.id === 'field-menu' && pressed.includes(8)) nav.shortcut(panel, 'x');
        else if (panel.id === 'field-menu' && pressed.includes(11)) nav.shortcut(panel, 'm');
        else if (pressed.includes(4) || pressed.includes(5)) nav.tab(panel, pressed.includes(5));
    }

    walk(x, y) {
        const keys = [];
        if (Math.abs(x) > 0.5) keys.push(x < 0 ? 'a' : 'd');
        if (Math.abs(y) > 0.5) keys.push(y < 0 ? 'w' : 's');
        // Idle axes must not synthesize key-ups for a physical keyboard user.
        for (const key of this.heldKeys) {
            if (!keys.includes(key)) this.releaseKey(key);
        }
        for (const key of keys) {
            if (this.heldKeys.has(key)) continue;
            this.heldKeys.add(key);
            this.simulateKeyPress(key, 'Key' + key.toUpperCase());
        }
    }

    releaseStick() {
        for (const key of this.heldKeys) this.releaseKey(key);
    }

    releaseKey(key) {
        this.heldKeys.delete(key);
        document.dispatchEvent(new KeyboardEvent('keyup', {bubbles: true, key, code: 'Key' + key.toUpperCase()}));
    }

    handleButtonPress(buttonIndex) {
        const keys = [
            [' ', 'Space'], ['b', 'KeyB'], ['v', 'KeyV'], ['z', 'KeyZ'],
            ['.', 'Period'], [',', 'Comma'], ['t', 'KeyT'], ['Tab', 'Tab'],
            ['x', 'KeyX'], null, ['e', 'KeyE'], ['m', 'KeyM'],
            ['1', 'Digit1'], ['2', 'Digit2'], ['3', 'Digit3'], ['4', 'Digit4']
        ];
        if (keys[buttonIndex]) this.simulateKeyPress(...keys[buttonIndex]);
    }

    simulateKeyPress(key, code) {
        const event = new KeyboardEvent('keydown', {bubbles: true, cancelable: true, key, code});
        event.fromGamepad = true;
        document.dispatchEvent(event);
    }

    isActive() {
        const nav = this.game.app.menuNavigation;
        return !!this.gamepad && (!nav || nav.input === 'gamepad');
    }
}
