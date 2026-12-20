define(['tumble-acorns'], function ({Match, court}) {
    // Inside edges of the two rails in the clearing north of Tumble’s patrol.
    const pitch = {x: 222, y: 2240, width: court.right, height: court.bottom, sceneId: 3};
    const extension = 'burrwood-acorns';
    const directions = {ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1]};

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
            this.publish();
        }

        close() {
            if (this.game.arcadeSession !== this) return;
            this.controls.abort();
            this.clearInput();
            this.renderer.forecanvas.style.touchAction = this.previousTouch;
            this.renderer.setExtensionData(extension, null);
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
        }

        point(event) {
            const {canvas, camera, scale} = this.renderer;
            const b = canvas.getBoundingClientRect();
            const x = (event.clientX - b.left) * canvas.width / (b.width * scale) + camera.x - pitch.x;
            const y = (event.clientY - b.top) * canvas.height / (b.height * scale) + camera.y - pitch.y;
            const exit = x >= pitch.width + 2 && y >= pitch.height - 4 && x <= pitch.width + 34 && y <= pitch.height + 24;
            return {x, y, exit};
        }

        act() {
            if (this.match.phase === 'complete') this.match = new Match();
            else if (!this.match.play()) return;
            this.sound('chess-tap');
            this.publish();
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
                const {x, y, exit} = this.point(e);
                if (!exit && ['rolling', 'reply'].includes(this.match.phase)) return;
                this.pointer = e.pointerId;
                this.exit = exit;
                surface.setPointerCapture(e.pointerId);
                if (!exit) {
                    this.match.target(x, y);
                    this.publish();
                }
            });
            listen(surface, 'pointermove', e => {
                stop(e);
                if (!e.isPrimary || (this.pointer != null && this.exit) || this.match.phase !== 'aim') return;
                const {x, y, exit} = this.point(e);
                if (exit) return;
                this.match.target(x, y);
                this.publish();
            });
            listen(surface, 'pointerup', e => {
                stop(e);
                if (this.pointer !== e.pointerId) return;
                this.pointer = null;
                const {x, y, exit} = this.point(e);
                // Consume a mouse's compatibility click before returning control.
                // The game's touch listener swallows that click, so never require it.
                if (this.exit && exit) setTimeout(() => this.close(), 0);
                if (this.exit || exit) return;
                this.match.target(x, y);
                this.act();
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
                else if (directions[e.key]) {stop(e); this.keys.add(e.key);}
                else if (e.key.length === 1) e.stopImmediatePropagation();
            });
            listen(window, 'keyup', e => {
                if (directions[e.key]) {stop(e); this.keys.delete(e.key);}
            });
        }

        sound(name) {this.game.audioManager?.playSound(name);}

        publish() {
            this.renderer.setExtensionData(extension, {...pitch, ...this.match.snapshot()});
        }

        updateView(time) {
            const {camera} = this.renderer;
            camera.setPosition(Math.round(pitch.x + (pitch.width - camera.gridW * 16) / 2),
                Math.round(pitch.y + (pitch.height - camera.gridH * 16) / 2));
            this.renderer.playerRenderPose = {x: pitch.x - 20, y: pitch.y + 18};
            const dt = this.lastTime == null ? 0 : Math.max(0, Math.min(.1, (time - this.lastTime) / 1000));
            this.lastTime = time;
            const phase = this.match.phase;
            if (phase === 'aim' && this.keys.size) {
                for (const key of this.keys) this.match.nudge(...directions[key], dt);
            } else if (phase !== 'rolling' && phase !== 'reply') return;
            this.match.advance(dt, () => this.sound('chess-tap'));
            if (phase !== this.match.phase && ['round', 'complete'].includes(this.match.phase)) this.sound('toast-clink');
            this.publish();
        }
    }

    return TumblePitch;
});
