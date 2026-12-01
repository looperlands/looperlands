define(['ufochase-engine'], function (createArena) {
    const boardId = 'ufochase.classic';
    const keys = {ArrowUp:'up',ArrowDown:'down',ArrowLeft:'left',ArrowRight:'right',
        w:'up',s:'down',a:'left',d:'right'};
    const sound = {gold:'ufo-coin',potion:'teleport',cherry:'chest',capture:'kill1',
        ready:'hurt',lost:'death',won:'achievement'};

    class UfoChase {
        constructor(game, options) {
            this.game = game;
            this.options = options;
            this.renderer = game.renderer;
            this.arena = createArena(game.map);
            this.onAction = this.onAction.bind(this);
            const center = this.arena.worldPoint(this.arena.hangar);
            this.arenaScene = game.map.getCurrentScene({gridX:center.x,gridY:center.y});
            if (!this.arenaScene) throw new Error('Laser tag arena is unavailable.');
            this.dialog = document.getElementById('ufo-chase');
            this.surface = this.dialog.querySelector('.chase-surface');
            this.card = this.dialog.querySelector('.chase-card');
            this.scoreStatus = this.dialog.querySelector('.chase-score-status');
            this.radar = this.dialog.querySelector('.chase-radar');
            this.stats = Object.fromEntries([...this.dialog.querySelectorAll('[data-hud]')].map(e => [e.dataset.hud,e]));
            this.bestKey = 'll-duckville-ufo-best:' + (game.player.getArmorSprite()?.name || game.player.name);
            try {this.best = Number(localStorage.getItem(this.bestKey)) || 0;} catch (_) {this.best = 0;}
        }

        open() {
            const {game,renderer,dialog} = this, camera = renderer.camera;
            this.returnView = {x:camera.x,y:camera.y,bounds:camera.boundsOverride};
            this.controls = new AbortController();
            const listen = (element,type,handler) => element.addEventListener(type,handler,{signal:this.controls.signal});
            this.resetRun();
            this.elapsed = 0;
            this.lastTime = game.currentTime;
            game.player.stop();
            game.player.pathRequestId = (game.player.pathRequestId || 0)+1;
            game.player.disengage();
            if (game.player.isFishing) game.stopFishing();
            game.keyboardHandler?.handleBlur();
            game.touchListener?.reset();
            renderer.registerExtension('ufo-chase-worker.js');
            game.arcadeSession = this;
            game.minigameLoaded = true;
            this.beginTransition(true);
            this.card.hidden = true;
            dialog.showModal();
            this.fit();
            this.viewObserver = new ResizeObserver(() => this.fit());
            this.viewObserver.observe(renderer.canvas);
            listen(window,'resize',() => this.fit());
            if (window.visualViewport) listen(window.visualViewport,'resize',() => this.fit());
            listen(dialog,'cancel',event => {event.preventDefault();this.leave();});
            listen(dialog,'keydown',event => {
                event.stopPropagation();
                const direction = keys[event.key] || keys[event.key.toLowerCase()];
                if (direction) {
                    event.preventDefault();
                    if (!event.repeat) this.steer(direction);
                }
            });
            listen(dialog,'click',event => {
                event.stopPropagation();
                const button = event.target.closest('button');
                if (button?.dataset.action === 'exit') this.leave();
                else if (button?.dataset.action === 'start') this.start();
                else if (button?.dataset.action === 'leaderboard') this.openLeaderboard();
                else if (button?.dataset.dir) this.steer(button.dataset.dir);
            });
            for (const type of ['keyup','mousedown','mouseup','touchstart','touchend','contextmenu']) {
                listen(dialog,type,event => event.stopPropagation());
            }
            listen(this.surface,'pointerdown',event => {
                if (!event.isPrimary) return;
                this.swipe = {x:event.clientX,y:event.clientY};
                this.surface.setPointerCapture(event.pointerId);
            });
            listen(this.surface,'pointermove',event => {
                if (!event.isPrimary || !this.swipe) return;
                const dx = event.clientX-this.swipe.x, dy = event.clientY-this.swipe.y;
                if (Math.max(Math.abs(dx),Math.abs(dy)) < 10) return;
                this.steer(Math.abs(dx)>Math.abs(dy) ? (dx<0?'left':'right') : (dy<0?'up':'down'));
                this.swipe = {x:event.clientX,y:event.clientY};
            });
            listen(this.surface,'lostpointercapture',() => {this.swipe = null;});
            this.prepareRadar();
            this.updateView(game.currentTime);
        }

        beginTransition(entering) {
            this.transition = {entering, startedAt:this.game.currentTime,
                duration:this.game.app.settings.getReducedMotion() ? 120 : 180};
            this.dialog.classList.add('in-transit');
        }
        leave() {
            if (this.transition) {
                if (this.transition.entering) this.exitOnArrival = true;
                return;
            }
            this.beginTransition(false);
        }
        fit() {
            const rect = this.renderer.canvas.getBoundingClientRect(), box = this.dialog.querySelector('.chase-glass');
            this.hasViewport = rect.width > 0 && rect.height > 0;
            const left = Math.max(0,rect.left), top = Math.max(0,rect.top);
            Object.assign(box.style,{left:left+'px',top:top+'px',width:(Math.min(innerWidth,rect.right)-left)+'px',
                height:(Math.min(innerHeight,rect.bottom)-top)+'px'});
        }
        showCard(title,message,action) {
            this.card.querySelector('h2').textContent = title;
            this.card.querySelector('p').textContent = message;
            const button = this.card.querySelector('button');
            button.textContent = action;
            this.card.hidden = false;
            button.focus({preventScroll:true});
        }
        resetRun() {
            this.run = this.arena.create();
            this.ticket = null;
            this.receipt = null;
            this.scoreStatus.textContent = '';
        }
        finishRankedRun() {
            if (this.receipt) return;
            const run = this.run;
            this.scoreStatus.textContent = 'Saving global score…';
            this.receipt = this.ticket.then(runId => {
                if (!runId) throw new Error('Ranked run unavailable');
                return window.LooperHighscores.finishRun(boardId,runId,run.score);
            }).then(() => 'Global score saved.', () => 'Global score unavailable.').then(message => {
                if (this.game.arcadeSession === this && this.run === run) this.scoreStatus.textContent = message;
            });
        }
        async openLeaderboard() {
            const run = this.run;
            await this.receipt;
            if (this.game.arcadeSession === this && this.run === run && !this.transition && !this.card.hidden) {
                window.LooperHighscores.open(boardId);
            }
        }
        start() {
            if (this.transition) return;
            if (this.run.phase === 'won' || this.run.phase === 'lost') this.resetRun();
            this.steer('left');
        }
        steer(direction) {
            if (this.transition) return;
            this.arena.steer(this.run,direction);
            if (this.run.phase !== 'playing') return;
            if (!this.ticket) this.ticket = window.LooperHighscores.startRun(boardId).catch(() => null);
            this.introAt = null;
            this.card.hidden = true;
            this.surface.focus({preventScroll:true});
        }
        onAction(type, capture) {
            this.game.audioManager?.playSound(sound[type]);
            if (type !== 'capture') return;
            this.game.infoManager.addDamageInfo('UFO +'+capture.points,capture.x*16,capture.y*16-12,
                'combo','ufo-chase-'+capture.index,false,{scale:1.2});
        }
        prepareRadar() {
            this.radarBase = document.createElement('canvas');
            const {width,height,neighbors} = this.arena;
            this.radarBase.width = this.radar.width = width;
            this.radarBase.height = this.radar.height = height;
            const ctx = this.radarBase.getContext('2d');
            ctx.fillStyle = '#655779';
            neighbors.forEach((links,tile) => {
                if (!Object.keys(links).length) ctx.fillRect(tile%width,Math.floor(tile/width),1,1);
            });
        }
        publish() {
            const {run,arena} = this;
            const gold = [...run.dots].map(arena.worldPoint), potions = [...run.potions].map(arena.worldPoint);
            const ufos = run.ufos.flatMap((ufo,index) => ufo.launch > run.lifeTicks ? [] :
                [{...arena.point(ufo),id:index+1,facing:ufo.facing}]);
            const cherry = run.fruit && arena.worldPoint(run.fruit.tile);
            const recharging = [...run.recharge].map(([tile,readyAt]) => ({...arena.worldPoint(tile),
                seconds:Math.ceil((readyAt-run.ticks)/arena.tickRate)}));
            this.renderer.setExtensionData('ufo-chase',{gold,potions,recharging,cherry,ufos,power:run.power,tick:run.ticks});
            this.stats.score.textContent = 'Score '+run.score;
            this.stats.gold.textContent = 'Gold '+gold.length;
            this.stats.lives.textContent = 'Lives '+run.lives;
            this.dialog.querySelector('.chase-signal').textContent = run.power ? 'UFOs vulnerable · '+Math.ceil(run.power/arena.tickRate)+'s' :
                cherry ? 'Bonus cherry in the tunnel' : '';
            const ctx = this.radar.getContext('2d');
            ctx.clearRect(0,0,arena.width,arena.height);
            ctx.drawImage(this.radarBase,0,0);
            function mark(point,color,size) {
                ctx.fillStyle = color;
                ctx.fillRect(Math.round(point.x-arena.bounds.x),Math.round(point.y-arena.bounds.y),size,size);
            }
            gold.forEach(p => mark(p,'#ffca65',1));
            recharging.forEach(p => mark(p,'#697778',2));
            potions.forEach(p => mark(p,'#6bf3d0',2));
            ufos.forEach(p => mark(p,run.power ? '#83fff3' : '#ff697d',2));
            mark(arena.point(run.player),'#fff',3);
        }
        updateView(time) {
            const {run,arena,renderer,game} = this;
            // The world can rescale and translate its canvas after the orientation event.
            if (!this.lastFit || time-this.lastFit >= 250) {
                this.fit();
                this.lastFit = time;
            }
            let dissolve;
            if (this.transition) {
                const {entering,startedAt,duration} = this.transition;
                const age = time-startedAt;
                this.lastTime = time;
                if (age >= duration*2) {
                    if (!entering) {this.close(); return;}
                    this.transition = null;
                    if (this.exitOnArrival) {
                        this.beginTransition(false);
                    } else {
                        this.dialog.classList.remove('in-transit');
                        this.surface.focus({preventScroll:true});
                        this.introAt = time + 400;
                    }
                } else {
                    const incoming = age >= duration;
                    dissolve = {startedAt:startedAt+(incoming ? duration : 0),duration,incoming};
                    if (incoming !== entering) {
                        if (this.scene) {
                            renderer.setExtensionData('ufo-chase',null);
                            this.dialog.classList.remove('in-arena');
                        }
                        this.scene = null;
                        renderer.playerRenderPose = {x:game.player.x,y:game.player.y,dissolve};
                        this.restoreCamera();
                        return;
                    }
                }
            }
            if (!this.transition && this.introAt != null && time >= this.introAt) {
                this.introAt = null;
                this.showCard('Collect the gold','Steer with arrows, WASD or swipes. Blue potions let you catch UFOs for 10 seconds.','Start chase');
            }
            if (!this.scene) {
                this.scene = this.arenaScene;
                this.dialog.classList.add('in-arena');
                const {x,y,width,height} = this.scene;
                renderer.camera.boundsOverride = {x,y,w:width,h:height};
            }
            if (!this.hasViewport) {
                this.lastTime = time;
                return;
            }
            this.elapsed += Math.min(120, Math.max(0,time-this.lastTime));
            this.lastTime = time;
            const interval = 1000/arena.tickRate;
            while (this.elapsed >= interval) {
                const previous = run.phase;
                arena.tick(run,this.onAction);
                this.elapsed -= interval;
                if (run.phase === previous) continue;
                this.onAction(run.phase);
                if (run.phase === 'ready') {
                    this.showCard('Caught!',run.lives+' '+(run.lives===1?'life':'lives')+' left. Collected gold stays cleared.','Continue');
                } else {
                    this.finishRankedRun();
                    this.best = Math.max(this.best,run.score);
                    try {localStorage.setItem(this.bestKey,String(this.best));} catch (_) { /* Session best still works. */ }
                    this.showCard(run.phase === 'won' ? 'Arena cleared!' : 'Game over',
                        'Score '+run.score+' · UFOs caught '+run.captures+' · Local best '+this.best,'Play again');
                }
            }
            const point = arena.point(run.player), player = game.player;
            const moving = run.phase === 'playing' && (run.player.progress > 0 || arena.neighbors[run.player.tile][run.player.direction] !== undefined);
            const orientation = Types.Orientations[run.player.facing.toUpperCase()];
            const name = player.orientedAnimationName(moving?'walk':'idle',orientation);
            if (this.animationName !== name || this.sprite !== player.sprite) {
                this.sprite = player.sprite;
                this.animationName = name;
                this.animation = this.sprite?.createAnimation(name);
                this.animation?.setSpeed(moving?100:player.idleSpeed);
            }
            this.animation?.update(time);
            const pose = {x:point.x*16,y:point.y*16,orientation,animation:this.animation,dissolve};
            renderer.playerRenderPose = pose;
            renderer.camera.follow(pose);
            if (this.lastRun !== run || this.publishedTick !== run.ticks) {
                this.publish();
                this.lastRun = run;
                this.publishedTick = run.ticks;
            }
        }
        restoreCamera() {
            this.renderer.camera.boundsOverride = this.returnView.bounds;
            this.renderer.camera.setPosition(this.returnView.x,this.returnView.y);
        }
        close(settings = {}) {
            if (this.game.arcadeSession !== this) return;
            window.LooperHighscores.close(boardId);
            this.controls.abort();
            this.viewObserver.disconnect();
            this.dialog.close();
            this.dialog.classList.remove('in-transit','in-arena');
            this.renderer.setExtensionData('ufo-chase',null);
            this.renderer.playerRenderPose = null;
            this.restoreCamera();
            this.game.arcadeSession = null;
            this.game.minigameLoaded = false;
            this.game.touchListener?.reset();
            if (settings.rearm !== false) this.options.onClose?.();
        }
    }
    return UfoChase;
});
