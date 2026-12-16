class KeyBoardHandler {
    constructor(game, app) {
        this.keys = {
            w: 0,
            a: 0,
            s: 0,
            d: 0,
            arrowup: 0,
            arrowleft: 0,
            arrowdown: 0,
            arrowright: 0            
        };

        this.app = app;

        this.weapons = null;

        this.wasRenderingText = this.app.settings.getRenderText();
        this.ctrlIsDown = false;

        this.keyCallbacks = {
            'Comma': () => this.previousWeapon(),
            'Period': () => this.nextWeapon(),
            'Tab': (event) => this.highlightNextTarget(event),
            'Space': (event) => this.engageTarget(event),
        };
        this.game = game;
        this.interval = false;
        this.game.player.onPathContinuation(() => this.getContinuationPath());

        console.log("Created keyboard handler");

        document.addEventListener('keydown', event => this.handleConversationKey(event), true);
        document.addEventListener('keydown', (event) => this.handleKeyDown(event));
        document.addEventListener('keyup', (event) => this.handleKeyUp(event));
        window.addEventListener('blur', this.handleBlur.bind(this));
    }

    handleConversationKey(event) {
        if (!this.game.started || this.game.player.isDead || this.inputHasFocus() || this.hasOpenPanel() || event.ctrlKey || event.metaKey || event.altKey) return;
        if ($('#dialogue-popup').hasClass('active')) {
            if (!['w', 's', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Enter', 'e', ' ', 'Escape'].includes(event.key)) return;
            this.handleBlur();
            if (!event.repeat) this.app.handleChoiceKeyboardInput(event);
        }
        else return;
        event.preventDefault(); event.stopImmediatePropagation();
    }

    handleKeyDown(event) {
        if (this.game.player?.isDead || this.app.christmasPostcards?.isOpen() ||
            this.app.menuNavigation?.isSuspended() || this.app.menuNavigation?.activePanel() ||
            (this.app.menuNavigation && $('#dialogue-popup').hasClass('active'))) return;
        const key = event.key.toLowerCase();
        if ((key === ' ' || key === 'enter') && event.target?.closest?.('button, a[href], [role=button]')) return;
        if (key === 'enter' && this.game.started && !this.inputHasFocus() && !event.isComposing &&
            !event.ctrlKey && !event.metaKey && !event.altKey && !event.defaultPrevented) {
            // Prevent the opening keystroke from inserting a newline into the newly focused draft.
            event.preventDefault();
            if (!event.repeat) this.app.showChat();
            return;
        }
        if (!this.inputHasFocus() && this.keys.hasOwnProperty(key)) {
            // Held movement already runs on the interval. A catch must stay consumed until release.
            const down = key === 'arrowdown' || key === 's';
            if (down && event.repeat) return;
            if (down && this.game.player.isFishing
                && !this.movementIsBlocked() && this.game.isFishingAtMainCoast()) {
                this.game.clickFishingBar();
                return;
            }
            this.keys[key] = 1;
            if (!this.interval) {
                this.handleMovement(); // Execute one instantly so there's no interval delay
                this.interval = setInterval(this.handleMovement.bind(this), 25);
            }
        }

        if(this.keyCallbacks.hasOwnProperty(event.code)) {
            this.keyCallbacks[event.code](event);
        }

        // Keyboard shortcuts
        const shortCuts = 'ezxcvbtmjph1234';

        if (shortCuts.indexOf(key) > -1) {
            if(!this.game.started || this.inputHasFocus() || event.repeat || event.metaKey || event.altKey || event.ctrlKey) {
                return;
            }
            switch (key) {
                case 'h':
                    if (!event.isComposing && !event.defaultPrevented) this.game.objectiveGuide?.toggle();
                    break;
                case 'j':
                    this.app.fieldGuide?.open();
                    break;
                case 'e': {
                    if (this.hasOpenPanel()) break;
                    const prompt = $('#minigameprompt');
                    if (this.game.player.triggerArea?.minigame && prompt.hasClass('active')) {
                        prompt.triggerHandler('click');
                    } else {
                        this.game.interact();
                    }
                    break;
                }
                case 'z':
                    this.app.toggleInventory();
                    break;
                case 'x':
                    this.app.toggleAchievements();
                    break;
                case 'c':
                    this.app.toggleSettings();
                    break;
                case 'v':
                    this.app.toggleWeaponInfo(event);
                    break;
                case 'b':
                    this.app.toggleAvatarInfo(event);
                    break;
                case '1':
                    this.app.consumeSlot(0);
                    break;
                case '2':
                    this.app.consumeSlot(1);
                    break;
                case '3':
                    this.app.consumeSlot(2);
                    break
                case '4':
                    this.app.consumeSlot(3);
                    break;
                case 't':
                    this.highlightClosestTarget(event);
                    break;
                case 'm':
                    this.app.toggleMiniMap();
                    break;
                case 'p':
                    if (this.app.christmasPostcards?.available) this.app.christmasPostcards.takePhoto();
                    break;
            }
        }

        if (event.ctrlKey && !this.ctrlIsDown) {
            this.ctrlIsDown = true;
            this.wasRenderingText = this.app.settings.getRenderText();
            this.app.settings.setRenderText(true);
        }
    }

    handleKeyUp(event) {
        const key = event.key.toLowerCase();
        if (this.keys.hasOwnProperty(key)) {
            this.keys[key] = 0;
            if (this.interval && Object.values(this.keys).every((v) => v === 0)) {
                clearInterval(this.interval);
                this.interval = false;
            }
        }

        if(!event.ctrlKey && this.ctrlIsDown) {
            this.app.settings.setRenderText(this.wasRenderingText);
            this.ctrlIsDown = false;
        }
    }

    handleMovement() {
        if (this.game.player.path != null || this.movementIsBlocked()) {
            return;
        }
        const { dx, dy } = this.getMovementDirection();
        if (dx === 0 && dy === 0) {
            return;
        }
        var x = this.game.player.gridX;
        var y = this.game.player.gridY;
        this.game.click({x: x + dx,
                         y: y + dy,
                          keyboard: true});
    }

    getMovementDirection() {
        const touch = this.game.touchListener?.direction || { dx: 0, dy: 0 };
        return {
            dx: Math.sign(touch.dx + this.keys.d + this.keys.arrowright - this.keys.a - this.keys.arrowleft),
            dy: Math.sign(touch.dy + this.keys.s + this.keys.arrowdown - this.keys.w - this.keys.arrowup),
        };
    }

    movementIsBlocked() {
        return !this.game.started || this.game.player.isDead || this.game.player.isRooted
            || !!this.game.movementSpeedLimitSync
            || this.game.combatPrototype?.locked() || this.game.scriptedSequence?.locked
            || this.inputHasFocus() || this.hasOpenPanel()
            || $('#dialogue-popup').hasClass('active')
            || this.game.minigameLoaded || this.game.hoveringMinigamePrompt || this.game.doorCheck
            // Ignore stale :hover on panels that have left the layout.
            || $('.panel:hover').filter(function () { return this.getClientRects().length > 0; }).length > 0;
    }

    getContinuationPath() {
        const player = this.game.player;
        // Only a sustained, directly steered step carries momentum. Consume it
        // once so a tap, replacement path or the slide itself cannot start a slide.
        const heldPath = this.heldPath;
        this.heldPath = null;
        if (!this.game.keyboardMovement || this.movementIsBlocked() || player.hasTarget()
            || this.game.map.isDoor(player.gridX, player.gridY)) {
            return null;
        }

        let { dx, dy } = this.getMovementDirection();
        const sliding = !dx && !dy;
        if (sliding) {
            if (!heldPath || heldPath !== player.path || Object.values(this.keys).some(Boolean)
                || this.game.touchListener?.dragging || player.isFishing || player.surfPose
                || document.hidden || this.game.isStopped || this.game.disconnected
                || this.game.client?.connection?.connected === false || this.game.mapTransition?.active) return null;
            const [[x, y], [toX, toY]] = heldPath;
            if (player.gridX !== toX || player.gridY !== toY) return null;
            dx = toX - x;
            dy = toY - y;
        }

        const start = [player.gridX, player.gridY];
        const end = [player.gridX + dx, player.gridY + dy];
        if (sliding && (!this.game.isSnowCovered?.(...start) || !this.game.isSnowCovered?.(...end))) return null;
        if (this.game.canFish(end[0], end[1], true)) return null;
        const walkable = ([x, y]) => {
            const row = this.game.finalPathingGrid[y];
            const entity = this.game.getEntityAt(x, y);
            return row && (row[x] === 0 || row[x] === false) && !this.game.map.isColliding(x, y)
                && (!entity || entity === this.game.getItemAt(x, y)) && !this.game.map.isDoor(x, y);
        };
        if (!walkable(end)) return null;
        if (dx && dy) {
            const corners = [[end[0], start[1]], [start[0], end[1]]].filter(walkable);
            // Held input can step around a blocked corner. A slide cannot turn.
            if (corners.length < 2) return !sliding && corners.length ? [start, corners[0], end] : null;
        }
        const path = [start, end];
        if (sliding) player.glidePath = path;
        else this.heldPath = path;
        return path;
    }

    cancelMomentum() {
        this.heldPath = null;
    }

    handleBlur() {
        this.cancelMomentum();
        for (let k in this.keys) {
            if(this.keys.hasOwnProperty(k)) {
                this.keys[k] = 0;
            }
        }
        if (this.interval) {
            clearInterval(this.interval);
            this.interval = false;
        }
    }

    previousWeapon() {
        if(!this.game.player.hasWeapon()) {
            return
        }

        if(!this.game.started || this.inputHasFocus() || this.hasOpenPanel()) {
            return;
        }

        let self = this;
        this.getWeapons((weapons) => {
            self.equipWeapon(self.getNextWeapon(weapons));
        });
    }

    nextWeapon() {
        if(!this.game.player.hasWeapon()) {
            return
        }

        if(!this.game.started || this.inputHasFocus() || this.hasOpenPanel()) {
            return;
        }

        let self = this;
        this.getWeapons((weapons) => {
            self.equipWeapon(self.getPreviousWeapon(weapons));
        });
    }

    inputHasFocus() {
        const elem = document.activeElement;
        return elem && (['INPUT', 'TEXTAREA', 'SELECT'].includes(elem.tagName.toUpperCase()) || elem.isContentEditable || elem.closest('#global, #map-transition'));
    }

    hasOpenPanel() {
        return !!this.app.menuNavigation?.activePanel() || !!this.app.fieldGuide?.opened || this.app.christmasPostcards?.isOpen() || $('body').hasClass('settings') ||
            $('body').hasClass('inventory') ||
            $('body').hasClass('credits') ||
            $('#chatbox').hasClass("active") ||
            $(`#minigame`).hasClass("active");
    }

    equipWeapon(weapon) {
        let weaponId = Types.getKindFromString(weapon);
        let nftId = weapon.replace("NFT_", "0x");
        this.game.client.sendEquipInventory(weaponId, nftId);
        this.game.player.switchWeapon(weapon,1);
    }

    getWeapons(callback) {
        if(this.weapons == null) {
            var inventoryQuery = "/session/" + this.game.sessionId + "/inventory";
            let self = this;
            this.weapons = [];
            axios.get(inventoryQuery).then(function(response) {
                for(var i = 0; i < response.data.inventory.length; i++) {
                    if (Types.isWeapon(Types.Entities[response.data.inventory[i].nftId])) {
                        self.weapons.push(response.data.inventory[i].nftId);
                    }
                }
                callback(self.weapons);
            });
        } else {
            callback(this.weapons);
        }
    }

    getPreviousWeapon(weapons) {
        var currentWeapon = this.game.player.getWeaponName();
        var currentWeaponIndex = weapons.indexOf(currentWeapon);
        var prevWeaponIndex = (currentWeaponIndex + 1) % weapons.length;

        return weapons[prevWeaponIndex];
    }

    getNextWeapon(weapons) {
        var currentWeapon = this.game.player.getWeaponName();
        var currentWeaponIndex = weapons.indexOf(currentWeapon);
        var nextWeaponIndex;
        if(currentWeaponIndex === 0) {
            nextWeaponIndex = weapons.length -1;
        } else {
            nextWeaponIndex = (currentWeaponIndex - 1) % weapons.length;
        }

        return weapons[nextWeaponIndex];
    }

    highlightNextTarget(event) {
        if(!this.game.started || this.inputHasFocus() || this.hasOpenPanel()) {
            return;
        }

        if (event !== undefined) {
            event.preventDefault();
            event.stopImmediatePropagation();
        }

        this.game.highlightNextTarget();
    }

    highlightClosestTarget() {
        if(!this.game.started || this.inputHasFocus() || this.hasOpenPanel()) {
            return;
        }

        this.game.highlightClosestTarget();
    }

    engageTarget(event) {
        if(!this.game.started || this.inputHasFocus() || this.hasOpenPanel()) {
            return;
        }

        if (event !== undefined) {
            event.preventDefault();
            event.stopImmediatePropagation();
        }

        const combat = this.game.combatPrototype;
        if (combat?.canTechnique()) {
            if (!event?.repeat) combat.technique();
            return;
        }

        if (this.game.beachWaves?.active && !this.game.beachWaves.away && (!this.game.highlightedTarget || this.game.beachWaves.scenery.has(this.game.highlightedTarget.id))) {
            if (this.game.beachWaves.hp) this.game.beachWaves.send('strike');
            return;
        }

        if(this.game.highlightedTarget) {
            if(!this.game.highlightedTarget.isDead) {
                this.game.makePlayerAttack(this.game.highlightedTarget);
            }
        }
    }
}
