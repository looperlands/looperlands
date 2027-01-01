define(['../../shared/js/turtlesurf'], function (Course) {
    const direction = key => ({ArrowLeft:-1, a:-1, A:-1, ArrowRight:1, d:1, D:1})[key];
    class TurtleSurfer {
        constructor(game, berth) {
            this.game = game;
            this.berth = berth;
            this.start = Course.launch(berth);
            this.gateLap = 0;
            this.bites = new Map();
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
            const now = performance.now(), worldTime = game.currentTime;
            const dissolveTime = game.app.settings.getReducedMotion() ? 120 : 320;
            if (state.phase === 'exiting') {
                if (previous) previous.exiting = {startedAt:worldTime,duration:dissolveTime,incoming:false};
                return;
            }
            const origin = {x:actor.x,y:actor.y};
            if (!previous) { actor.disengage(); actor.cancelPath(); }
            const x = Math.round(state.x), y = Math.round(state.y);
            if (actor.gridX !== x || actor.gridY !== y) game.makeCharacterTeleportTo(actor, x, y);
            if (state.phase !== 'riding') {
                this.riders.delete(id);
                actor.surfPose = null;
                if (state.phase === 'left') {
                    actor.pixelDissolve = {startedAt:worldTime,duration:dissolveTime,incoming:true};
                    if (local) {
                        this.close();
                        game.showNotification('Back at the dock · Lap ' + state.lap + ' · ' + state.cleared + ' gates · ' + state.score + ' pts');
                    }
                } else {
                    this.bites.set(id,{x:actor.x,y:actor.y,at:now});
                    if (local) {
                        this.hud.textContent = 'Shark strike!';
                        const reason = state.phase === 'missed' ? Course.missLimit + ' misses in a row' : 'Lost your balance';
                        this.riderFeedback(state, reason, false);
                        this.dockResult = reason + ' · Lap ' + state.lap + ' · ' + state.cleared + ' gates · ' + state.score + ' pts';
                        this.callout.textContent = this.dockResult;
                    }
                }
                return;
            }
            const boarding = previous ? previous.boarding : state.seconds < -2 && state.lap === 1 ?
                {...origin,startedAt:worldTime,duration:dissolveTime} : null;
            this.riders.set(id, {actor,state,from:previous?.state || state,received:now,boarding});
            if (local) {
                if (!this.dialog?.open) this.open();
                if (this.gateLap !== state.lap) {
                    this.gateLap = state.lap;
                    this.gates = Course.gates(this.start,state.lap);
                    this.foam = this.gates.map((gate,index) => {
                        const previousGate = this.gates[index-1]?.seconds || 0;
                        const marks = [];
                        for (let time=gate.seconds-.24; time>previousGate; time-=.32) {
                            const frame = Course.frame(this.start,time,state.lap);
                            const lane = Course.position(frame,gate.offset*frame.lane/Course.lane);
                            marks.push({...lane,time,dx:frame.dx,dy:frame.dy});
                        }
                        return marks;
                    });
                    if (state.lap > 1) this.callout.textContent = 'Lap ' + state.lap + ' · Faster water, narrower gates';
                }
                const passed = state.passed;
                if (passed !== previous?.state.passed && passed) {
                    const lastChance = state.misses === Course.missLimit - 1;
                    const clear = state.gatePoints >= 145 ? 'Bullseye!' : 'Gate clear';
                    const label = state.clean ? clear + ' +' + state.gatePoints : lastChance ? 'Last chance!' : 'Miss!';
                    this.riderFeedback(state, label, state.clean);
                    this.callout.textContent = state.clean ? label : state.misses + '/' + Course.missLimit + ' misses · ' +
                        (lastChance ? 'Clear the next gate to stay on!' : 'Clear a gate to recover.');
                    game.audioManager?.playSound(state.clean ? 'loot' : 'noloot');
                }
                const gate = this.gates[passed];
                this.section.textContent = 'Lap ' + state.lap + ' · ' + (gate?.section || 'Pier turn');
                this.updateCountdown(state);
                this.hud.textContent = state.score + ' pts · ' + state.cleared + ' cleared' +
                    (gate ? ' · Gate ' + (passed+1) + '/' + Course.gateCount : '');
            }
        }

        riderFeedback(state, label, positive) {
            this.game.infoManager.addDamageInfo(label, state.x*16, state.y*16-46, 'combo', this.game.playerId,
                false, {scale:1.15, color:positive ? '#a4ffac' : '#ff9878'});
        }

        updateCountdown(state) {
            const beat = state.seconds < 0 ? String(Math.ceil(-state.seconds)) :
                state.lap === 1 && state.seconds < .7 ? 'Go!' : '';
            if (beat === this.countdown.textContent) return;
            this.countdown.textContent = beat;
            this.launch.hidden = !beat;
            if (state.seconds < 0) this.game.audioManager?.playSound('ufo-countdown');
        }

        backAtDock() {
            if (this.dockResult) this.game.showNotification(this.dockResult);
            this.dockResult = null;
        }

        // The most recent direction wins until its source is released.
        lean(source, side) {
            if (side) this.directions.set(source, side);
            else this.directions.delete(source);
            const value = [...this.directions.values()].at(-1) || 0;
            if (value === this.balance) return;
            this.balance = value;
            this.send(value < 0 ? 'left' : value > 0 ? 'right' : 'steady');
        }

        handleGamepad(button, down) {
            if (button === 'b' && down) this.send('leave');
            if (button === 'left' || button === 'right') {
                this.lean(button, down ? (button === 'left' ? -1 : 1) : 0);
            }
        }

        resetGamepad() {
            if (this.game.arcadeSession !== this) return;
            this.directions.delete('left');
            this.lean('right', 0);
        }

        open() {
            window.LooperRecords?.dismiss(document.body);
            const game = this.game;
            game.arcadeSession = this;
            game.minigameLoaded = true;
            game.keyboardHandler?.handleBlur();
            game.touchListener?.reset();
            if (game.player.isFishing) game.stopFishing();
            const dialog = this.dialog = document.getElementById('turtle-surf');
            this.hud = dialog.querySelector('header strong');
            this.launch = dialog.querySelector('.surf-launch');
            this.launch.hidden = true;
            this.countdown = this.launch.querySelector('strong');
            this.countdown.textContent = '';
            this.dockResult = null;
            this.section = dialog.querySelector('header span');
            this.callout = dialog.querySelector('output');
            this.callout.textContent = game.gamepadListener?.isActive()
                ? 'Lean with the left stick or D-pad. Centre the gold marker in the green zone. B to dismount.'
                : 'Lean ← or → to line up the gold marker with the centre of the green part of the bow.';
            this.controls = new AbortController();
            const listen = (target, type, fn) => target.addEventListener(type, fn, {signal:this.controls.signal});
            this.directions = new Map();
            this.balance = 0;
            for (const type of ['keydown','keyup']) listen(dialog,type,event => {
                event.stopPropagation();
                const side = direction(event.key);
                if (side === undefined) return;
                event.preventDefault();
                if (!event.repeat) this.lean(event.key.toLowerCase(), type === 'keydown' ? side : 0);
            });
            for (const button of dialog.querySelectorAll('[data-lean]')) {
                listen(button,'pointerdown',event => {
                    event.preventDefault();
                    button.setPointerCapture(event.pointerId);
                    this.lean(event.pointerId, Number(button.dataset.lean));
                });
                listen(button,'lostpointercapture',event => this.lean(event.pointerId, 0));
            }
            listen(window,'blur',() => {
                this.directions.clear();
                this.resetGamepad();
            });
            listen(dialog,'cancel',event => {event.preventDefault(); this.send('leave');});
            listen(dialog.querySelector('[data-leave]'),'click',() => this.send('leave'));
            this.gateLap = 0;
            dialog.showModal();
            dialog.focus();
        }

        close({rearm = true} = {}) {
            if (this.dialog) window.LooperRecords?.dismiss(this.dialog);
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
            let guide = null;
            for (const [id, rider] of this.riders) {
                const {actor, state, from} = rider;
                if (actor.isDead || (actor !== game.player && game.getEntityById(id) !== actor)) {
                    actor.surfPose = null;
                    this.riders.delete(id);
                    continue;
                }
                const blend = Math.min(1, (now-rider.received)/85);
                const x = (from.x + (state.x-from.x)*blend)*16, y = (from.y + (state.y-from.y)*blend)*16;
                const seconds = from.seconds + (state.seconds-from.seconds)*blend;
                const {dx,dy,speed} = Course.frame(this.start, from.lap===state.lap ? seconds : state.seconds, state.lap);
                const facing = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? Types.Orientations.RIGHT : Types.Orientations.LEFT) :
                    (dy > 0 ? Types.Orientations.DOWN : Types.Orientations.UP);
                if (actor.orientation !== facing || !actor.currentAnimation?.name?.startsWith('idle')) actor.idle(facing);
                actor.surfPose = {x:x-dy*state.roll*5, y:y+dx*state.roll*5-6};
                const boarding = rider.boarding;
                if (boarding) {
                    const age = game.currentTime-boarding.startedAt;
                    if (age < boarding.duration) {
                        actor.surfPose = {...boarding,dissolve:{startedAt:boarding.startedAt,duration:boarding.duration,incoming:false}};
                    } else if (age < 2*boarding.duration) {
                        actor.surfPose.dissolve = {startedAt:boarding.startedAt+boarding.duration,duration:boarding.duration,incoming:true};
                    } else rider.boarding = null;
                }
                if (rider.exiting) actor.surfPose.dissolve = rider.exiting;
                if (actor === game.player) {
                    if (!rider.boarding && !rider.exiting && state.seconds >= 0) {
                        const gate = this.gates[state.passed];
                        guide = {
                            x:actor.surfPose.x, y:actor.surfPose.y,
                            roll:from.roll + (state.roll-from.roll)*blend,
                            target:gate ? {min:(gate.offset-gate.width)/Course.lane, max:(gate.offset+gate.width)/Course.lane} : null,
                            foam:(this.foam?.[state.passed] || []).filter(mark => mark.time>seconds)};
                    }
                    const lead = Math.min(1,Math.max(0,seconds),Course.duration-seconds) * speed * 9;
                    this.viewPoint = {x:actor.surfPose.x+dx*lead,y:actor.surfPose.y+dy*lead};
                }
                turtles.push({x,y,angle:Math.round(Math.atan2(-dx,dy)/(Math.PI/8))*(Math.PI/8),roll:state.roll,rider:true,speed});
            }
            const run = this.riders.get(game.playerId)?.state;
            if (!run) turtles.push({x:this.start.x*16, y:this.start.y*16});
            const bites=[];
            for (const [id,bite] of this.bites) {
                const age=now-bite.at;
                if (age>600) this.bites.delete(id);
                else bites.push({...bite,progress:age/600});
            }
            game.renderer.setExtensionData('turtle-surfer',{turtles,bites,guide,gates:run && this.gates ? this.gates.slice(run.passed,run.passed+2) : [],
                frame:Math.floor(now/180)%4});
        }

        updateView() {
            this.game.renderer.camera.follow(this.viewPoint || this.game.player);
        }
    }
    return TurtleSurfer;
});
