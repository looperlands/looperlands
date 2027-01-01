define(['tumble-acorns'], function ({Match, court}) {
    // The path through Toothmark Dam, just north of Tumble’s patrol.
    const center = {x: 374, y: 2256};
    const extension = 'burrwood-acorns';
    const rail = {y: court.height + 17, powerLeft: 110, powerRight: 236, rollLeft: 251};
    const parallaxPlanes = ['parallax-background', 'parallax-ground', 'parallax-entities', 'parallax-foreground'];
    const directions = {ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1]};
    const padDirections = {left: 'ArrowLeft', right: 'ArrowRight', up: 'ArrowUp', down: 'ArrowDown'};

    class TumblePitch {
        static playReply(game, npc, reply) {
            if (reply !== 'match' || game.mapId !== 'burrwood' || Number(npc?.kind) !== 1800000078 ||
                !game.player || game.player.isDead || game.disconnected || game.arcadeSession) return false;
            new TumblePitch(game).open();
            return true;
        }

        constructor(game) {
            this.game = game;
            this.renderer = game.renderer;
            this.match = new Match();
            this.keys = new Set();
            this.padKeys = new Set();
            this.parallax = new Map();
        }

        open() {
            const {game, renderer} = this;
            const {player} = game;
            // Keep the map and its lighting, but use the arcade scene pass so
            // wandering creatures cannot obscure the throwing line or target.
            this.scene = game.map.getCurrentScene(player);
            game.conversationHold.stop();
            player.stop();
            player.pathRequestId = (player.pathRequestId || 0) + 1;
            player.disengage();
            if (player.isFishing) game.stopFishing();
            game.keyboardHandler?.handleBlur();
            game.touchListener?.reset();
            this.camera = {x: renderer.camera.x, y: renderer.camera.y};
            this.controls = new AbortController();
            this.listen();
            game.arcadeSession = this;
            game.minigameLoaded = true;
            renderer.registerExtension(extension + '-worker.js');
            this.updateView(game.currentTime);
        }

        close() {
            if (this.game.arcadeSession !== this) return;
            this.controls.abort();
            this.clearInput();
            this.renderer.forecanvas.style.touchAction = this.previousTouch;
            this.renderer.setExtensionData(extension, null);
            for (const [id, {original, cleared}] of this.parallax) {
                if (this.renderer.extensionData[id] === cleared) this.renderer.setExtensionData(id, original);
            }
            this.renderer.playerRenderPose = null;
            this.renderer.camera.setPosition(this.camera.x, this.camera.y);
            this.game.arcadeSession = null;
            this.game.minigameLoaded = false;
            this.game.touchListener?.reset();
            this.game.keyboardHandler?.handleBlur();
        }

        clearInput() {
            const surface = this.renderer.forecanvas;
            if (this.pointer != null && surface.hasPointerCapture(this.pointer)) surface.releasePointerCapture(this.pointer);
            this.pointer = null;
            this.keys.clear();
            this.resetGamepad();
        }

        point(event) {
            const {canvas, camera, scale} = this.renderer;
            const b = canvas.getBoundingClientRect();
            const pitch = this.pitch;
            const x = ((event.clientX - b.left) * canvas.width / (b.width * scale) + camera.x - pitch.x) / pitch.zoom;
            const y = ((event.clientY - b.top) * canvas.height / (b.height * scale) + camera.y - pitch.y) / pitch.zoom;
            const onRail = Math.abs(y - rail.y) <= 16;
            let control;
            if (onRail && x > pitch.width + 2 && x <= pitch.width + 38) control = 'exit';
            else if (['complete', 'round'].includes(this.match.phase)) control = 'continue';
            else if (this.match.phase === 'aim') {
                if (onRail && x >= rail.rollLeft && x <= pitch.width + 2) control = 'roll';
                else if (onRail && x >= rail.powerLeft - 11 && x < rail.rollLeft) control = 'power';
                else if (x >= 0 && x <= pitch.width && y >= -6 && y <= pitch.height) control = 'aim';
            }
            return {x, y, control};
        }

        drag({x, y}) {
            if (this.control === 'aim') this.match.target(x, y);
            else if (this.control === 'power') this.match.setPower(100 * (x - rail.powerLeft) / (rail.powerRight - rail.powerLeft));
            else return;
            this.publish();
        }

        act() {
            if (this.match.phase === 'complete') this.match = new Match();
            else if (!this.match.play()) return;
            this.sound('chess-tap');
            this.publish();
        }

        steer(key, source) {
            if (this.match.phase !== 'aim') return;
            const held = this.keys.has(key) || this.padKeys.has(key);
            source.add(key);
            if (held) return;
            this.match.nudge(...directions[key], 0.025);
            this.publish();
        }

        handleGamepad(button, down) {
            const key = padDirections[button];
            if (!down) this.padKeys.delete(key);
            else if (key) this.steer(key, this.padKeys);
            else if (button === 'a') this.act();
            else if (button === 'b') this.close();
        }

        resetGamepad() {
            this.padKeys.clear();
        }

        listen() {
            const surface = this.renderer.forecanvas;
            this.previousTouch = surface.style.touchAction;
            surface.style.touchAction = 'none';
            const signal = this.controls.signal;
            const listen = (target, type, fn) => target.addEventListener(type, fn, {capture: true, signal});
            const stop = e => {e.preventDefault(); e.stopImmediatePropagation();};
            listen(window, 'blur', () => this.clearInput());
            listen(surface, 'pointerdown', e => {
                stop(e);
                if (e.button !== 0 || !e.isPrimary || this.pointer != null) return;
                const point = this.point(e);
                if (!point.control) return;
                this.pointer = e.pointerId;
                this.control = point.control;
                surface.setPointerCapture(e.pointerId);
                this.drag(point);
            });
            listen(surface, 'pointermove', e => {
                stop(e);
                if (this.pointer === e.pointerId) this.drag(this.point(e));
            });
            listen(surface, 'pointerup', e => {
                stop(e);
                if (this.pointer !== e.pointerId) return;
                this.pointer = null;
                const point = this.point(e);
                this.drag(point);
                if (point.control !== this.control) return;
                // Consume a mouse's compatibility click before returning control.
                // The game's touch listener swallows that click, so never require it.
                if (this.control === 'exit') setTimeout(() => this.close(), 0);
                else if (this.control === 'roll' || this.control === 'continue') this.act();
            });
            for (const type of ['pointercancel', 'lostpointercapture']) listen(surface, type, e => {
                if (this.pointer === e.pointerId) this.clearInput();
            });
            for (const type of ['mousedown', 'mouseup', 'click', 'contextmenu']) listen(surface, type, stop);
            listen(window, 'keydown', e => {
                if (e.altKey || e.ctrlKey || e.metaKey || e.target?.isContentEditable ||
                    ['INPUT', 'TEXTAREA'].includes(e.target?.tagName)) return;
                if (e.key === 'Escape') {stop(e); this.close();}
                else if (e.key === ' ' || e.key === 'Enter') {stop(e); if (!e.repeat) this.act();}
                else if (directions[e.key]) {
                    stop(e);
                    if (!e.repeat) this.steer(e.key, this.keys);
                }
                else if (e.key.length === 1) e.stopImmediatePropagation();
            });
            listen(window, 'keyup', e => {
                if (directions[e.key]) {stop(e); this.keys.delete(e.key);}
            });
        }

        sound(name) {this.game.audioManager?.playSound(name);}

        publish() {
            const gamepad = this.game.gamepadListener?.isActive();
            this.renderer.setExtensionData(extension, {...this.pitch, rail, gamepad, ...this.match.snapshot()});
        }

        // The large oak over the throwing line is a separate placed sprite,
        // not part of the tilesheet. Keep other trees and any new world updates.
        clearThrowingLine() {
            for (const id of parallaxPlanes) {
                const original = this.renderer.extensionData?.[id];
                if (!original || original === this.parallax.get(id)?.cleared) continue;
                const scenes = original.scenes.map(scene => {
                    if (scene.id !== 3 || !scene.placements) return scene;
                    return {...scene, placements: scene.placements.filter(p => p.x !== 232 || p.y !== 940)};
                });
                const cleared = {...original, scenes};
                this.parallax.set(id, {original, cleared});
                this.renderer.setExtensionData(id, cleared);
            }
        }

        updateView(time) {
            const {camera, canvas, scale} = this.renderer;
            this.clearThrowingLine();
            const width = canvas.width / scale, height = canvas.height / scale;
            camera.setPosition(Math.round(center.x - width / 2), Math.round(center.y - height / 2));
            const zoom = Math.min(1, width / (court.width + 88), height / (court.height + 70));
            const resized = zoom !== this.pitch?.zoom;
            if (resized) {
                const x = Math.round(center.x - court.width * zoom / 2);
                const y = Math.round(center.y - court.height * zoom / 2);
                this.pitch = {x, y, zoom, width: court.width, height: court.height, sceneId: 3};
                this.renderer.playerRenderPose = {x: x - Math.round(20 * zoom) - 8, y: center.y - 6};
            }
            const dt = this.lastTime == null ? 0 : Math.max(0, Math.min(.1, (time - this.lastTime) / 1000));
            this.lastTime = time;
            const phase = this.match.phase;
            if (phase === 'aim' && (this.keys.size || this.padKeys.size)) {
                for (const key in directions) {
                    if (this.keys.has(key) || this.padKeys.has(key)) this.match.nudge(...directions[key], dt);
                }
            } else if (!resized && phase !== 'rolling' && phase !== 'reply') return;
            this.match.advance(dt, () => this.sound('chess-tap'));
            if (phase !== this.match.phase && ['round', 'complete'].includes(this.match.phase)) this.sound('toast-clink');
            this.publish();
        }
    }

    return TumblePitch;
});
