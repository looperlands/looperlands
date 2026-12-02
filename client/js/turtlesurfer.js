define(['../../shared/js/turtlesurf'], function (Course) {
    const direction = key => ({ArrowLeft:-1, a:-1, A:-1, ArrowRight:1, d:1, D:1})[key];
    class TurtleSurfer {
        constructor(game, berth) {
            this.game = game;
            this.berth = berth;
            this.start = Course.launch(berth);
            this.gates = Course.gates(this.start);
            this.riders = new Map();
            game.renderer.registerExtension('turtle-surfer-worker.js');
        }

        mount(onClose) {
            if (this.game.arcadeSession || this.game.player.isDead) return;
            this.rearm = onClose;
            this.send('mount');
        }

        send(action) {
            this.game.client?.sendMessage([Types.Messages.TURTLE_SURF, action]);
        }

        receive(id, state) {
            const game = this.game, local = id === game.playerId;
            const actor = local ? game.player : game.getEntityById(id);
            if (!actor || actor.isDead || game.disconnected) return;
            if (state.phase === 'unavailable') {
                if (local) { game.showNotification('Board Turtle Surfer from the end of the pier.'); this.rearm?.(); }
                return;
            }
            const previous = this.riders.get(id);
            if (!previous) { actor.disengage(); actor.cancelPath(); }
            const x = Math.round(state.x), y = Math.round(state.y);
            if (actor.gridX !== x || actor.gridY !== y) game.makeCharacterTeleportTo(actor, x, y);
            if (state.phase !== 'riding') {
                this.riders.delete(id);
                actor.surfPose = null;
                if (local) {
                    this.close();
                    if (state.phase === 'finish') game.showNotification(state.cleared === Course.gateCount ?
                        'Perfect surf! All six gates cleared.' : 'Back at the pier! ' + state.cleared + ' of ' + Course.gateCount + ' gates cleared.');
                    if (state.phase === 'wipeout') game.showNotification('Splash! Swim back to the turtle for another run.');
                    if (!this.berth.contains(actor)) actor.triggerArea = null;
                }
                return;
            }
            const now = performance.now();
            this.riders.set(id, {actor, state, from:previous?.state || state, received:now});
            if (local) {
                if (!this.dialog?.open) this.open();
                const passed = state.passed;
                if (passed !== previous?.state.passed && passed) {
                    this.callout.textContent = state.clean ? 'Clean gate!' : 'Wide of the gate';
                    if (state.clean) game.audioManager?.playSound('loot');
                }
                this.hud.textContent = state.seconds < 0 ? 'Hold the reins · ' + Math.ceil(-state.seconds) :
                    'Gate ' + Math.min(Course.gateCount, passed + 1) + '/' + Course.gateCount + ' · ' + state.cleared + ' clear';
                this.needle.style.left = (50 + 47 * state.roll) + '%';
                this.dialog.classList.toggle('tipping', Math.abs(state.roll) > .78);
            }
        }

        open() {
            const game = this.game;
            game.arcadeSession = this;
            game.minigameLoaded = true;
            game.keyboardHandler?.handleBlur();
            game.touchListener?.reset();
            if (game.player.isFishing) game.stopFishing();
            const dialog = this.dialog = document.getElementById('turtle-surf');
            this.hud = dialog.querySelector('strong');
            this.needle = dialog.querySelector('i');
            this.callout = dialog.querySelector('output');
            this.callout.textContent = 'Use ← → or A/D to lean. Thread the flags and keep your balance.';
            this.controls = new AbortController();
            const listen = (target, type, fn) => target.addEventListener(type, fn, {signal:this.controls.signal});
            const lean = value => {
                if (value === this.lean) return;
                this.lean = value;
                this.send(value < 0 ? 'left' : value > 0 ? 'right' : 'steady');
            };
            for (const type of ['keydown','keyup']) listen(dialog,type,event => {
                event.stopPropagation();
                const side = direction(event.key);
                if (side === undefined) return;
                event.preventDefault();
                if (type === 'keydown') lean(side);
                else if (this.lean === side) lean(0);
            });
            for (const button of dialog.querySelectorAll('[data-lean]')) {
                listen(button,'pointerdown',event => {
                    event.preventDefault();
                    button.setPointerCapture(event.pointerId);
                    lean(Number(button.dataset.lean));
                });
                listen(button,'lostpointercapture',() => lean(0));
            }
            listen(window,'blur',() => lean(0));
            listen(dialog,'cancel',event => {event.preventDefault(); this.send('leave');});
            listen(dialog.querySelector('[data-leave]'),'click',() => this.send('leave'));
            this.lean = 0;
            dialog.showModal();
            dialog.focus();
        }

        close({rearm = true} = {}) {
            this.controls?.abort();
            if (this.dialog?.open) this.dialog.close();
            const game = this.game;
            this.riders.delete(game.playerId);
            if (game.player) game.player.surfPose = null;
            if (game.arcadeSession === this) {
                game.arcadeSession = null;
                game.minigameLoaded = false;
                game.touchListener?.reset();
            }
            if (rearm && this.berth.contains(game.player)) this.rearm?.();
            this.rearm = null;
        }

        render() {
            const game = this.game, now = performance.now(), turtles = [];
            for (const [id, rider] of this.riders) {
                const {actor, state, from} = rider;
                if (actor.isDead || (actor !== game.player && game.getEntityById(id) !== actor)) {
                    actor.surfPose = null;
                    this.riders.delete(id);
                    continue;
                }
                const blend = Math.min(1, (now-rider.received)/85);
                const x = (from.x + (state.x-from.x)*blend)*16, y = (from.y + (state.y-from.y)*blend)*16;
                const progress = Math.max(0, state.seconds / Course.duration);
                const here = Course.point(this.start, progress);
                const ahead = Course.point(this.start, progress + .001);
                const dx = ahead.x - here.x, dy = ahead.y - here.y;
                const facing = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? Types.Orientations.RIGHT : Types.Orientations.LEFT) :
                    (dy > 0 ? Types.Orientations.DOWN : Types.Orientations.UP);
                if (actor.orientation !== facing || !actor.currentAnimation?.name?.startsWith('idle')) actor.idle(facing);
                actor.surfPose = {x:x+state.roll*3, y:y-6};
                turtles.push({x,y,angle:Math.round(Math.atan2(-dx,dy)/(Math.PI/8))*(Math.PI/8),roll:state.roll,rider:true});
            }
            const run = this.riders.get(game.playerId)?.state;
            if (!run) turtles.push({x:this.start.x*16, y:this.start.y*16});
            game.renderer.setExtensionData('turtle-surfer',{turtles, gates:run ? this.gates.slice(run.passed,run.passed+2) : [],
                frame:Math.floor(now/180)%4});
        }

        updateView() {
            this.game.renderer.camera.follow(this.game.player.surfPose || this.game.player);
        }
    }
    return TurtleSurfer;
});
