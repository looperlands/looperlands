define(function () {
    class BeachWaves {
        constructor(game) {
            this.game = game;
            this.scenery = new Set();
            this.panel = document.createElement('section');
            this.clock = document.createElement('span');
            this.clock.setAttribute('role','timer');
            this.clock.setAttribute('aria-label','Wave time remaining');
            this.readout = document.createElement('div');
            this.readout.id = 'beach-wave-readout';
            this.clearCard = document.createElement('div');
            this.clearCard.id = 'beach-wave-clear';
            this.clearCard.className = 'game-panel';
            this.clearCard.setAttribute('role','status');
            this.clearCard.hidden = true;
            this.readout.hidden = true;
            this.summary = document.createElement('span');
            this.readout.append(this.summary, this.clock);
            this.invite = document.createElement('button');
            this.invite.type = 'button';
            this.invite.id = 'graveyard-sign-invite';
            this.invite.textContent = 'Read sign';
            this.invite.hidden = true;
            this.invite.onclick = () => this.showMenu();
            this.panel.id = 'beach-waves';
            this.panel.className = 'game-panel';
            this.panel.setAttribute('aria-label','Survival waves');
            this.panel.hidden = true;
            this.panel.addEventListener('pointerdown',e=>e.stopPropagation());
            this.panel.addEventListener('click',e=>e.stopPropagation());
            document.querySelector('#container').append(this.invite, this.panel, this.readout, this.clearCard);
        }

        send(action,x=0,y=0) {
            this.game.client.sendMessage([Types.Messages.BEACH_WAVES,action,x,y]);
        }

        near() {
            const p = this.game.player;
            return this.beacon && p && Math.abs(p.gridX-this.beacon.x)+Math.abs(p.gridY-this.beacon.y)<=3;
        }

        talk(npc) {
            if (npc.id!==this.beacon?.sign) return false;
            if (!this.active && this.phase!=='lobby') this.showMenu();
            return true;
        }

        step() {
            const p = this.game.player;
            if (this.active) this.send('step',p.gridX,p.gridY);
            else if (!this.phase || this.phase==='menu') this.prompt();
        }

        draw(title, text, buttons) {
            this.invite.hidden = true;
            const signature = JSON.stringify([title,text,buttons.map(([label])=>label)]);
            if (!this.panel.hidden && this.signature===signature) return;
            this.signature = signature;
            const heading = document.createElement('h2');
            heading.className = 'game-panel-title';
            heading.textContent = title;
            const line = document.createElement('p');
            line.textContent = text;
            const controls = document.createElement('div');
            controls.className = 'beach-actions';
            for (const [label, click, primary] of buttons) {
                const button = document.createElement('button');
                button.type = 'button';
                button.className = primary ? 'game-button game-button-primary' : 'game-button';
                button.textContent = label;
                button.onclick = event => { event.stopPropagation(); click(); };
                controls.appendChild(button);
            }
            this.panel.replaceChildren(heading, line, controls);
            this.panel.hidden=false;
        }

        prompt() {
            const available = this.near() && !this.game.player.isDead && !this.active;
            if (available && this.phase==='menu') return;
            this.panel.hidden=true;
            this.invite.hidden=!available;
            this.phase=null;
        }

        showMenu() {
            this.panel.classList.remove('beach-victory');
            this.phase='menu';
            this.draw(this.beacon.name+' survival','Clear every wave enemy inside the four gold corners before time runs out. Click or tap to attack. Space strikes nearby.',[
                ['Start solo',()=>this.send('solo'),true],['Join crew',()=>this.send('join')],
                ['Back',()=>{this.phase=null;this.prompt();}]
            ]);
        }

        receive(s) {
            if (s.phase==='scenery') {this.scenery=new Set(s.ids);return;}
            if (s.phase==='beacon') {this.beacon=s; this.prompt(); return;}
            if (s.phase==='unavailable') {this.game.showNotification('Stand beside the survival sign and try again.');return;}
            if (s.phase==='full') {this.game.showNotification('Crew full. Wait for the next departure.'); return;}
            if (s.phase==='closed') {this.phase=null;this.prompt();return;}
            if (['hit','hurt','miss'].includes(s.phase)) {this.combatCue(s);return;}
            const transition=this.phase!==s.phase || this.wave!==s.wave;
            this.phase=s.phase;
            this.wave=s.wave;
            if (!['wave','warning'].includes(s.phase)) {
                this.stopClock();
                this.readout.hidden=true;
                this.hideClearCard();
            }
            if (s.phase==='lobby') {
                const buttons=[['Leave crew',()=>this.send('leave')]];
                if (s.host && s.size>=2) buttons.unshift(['Start crew run',()=>this.send('start'),true]);
                this.draw(this.beacon.name+' crew · '+s.size+'/4',s.host?'Gather at least two, then start.':'Waiting for the crew leader.',buttons);
                return;
            }
            if (['left','won','lost'].includes(s.phase)) {
                this.active=false;
                this.setFloorMarks(false);
                this.scenery.clear();
                if(s.phase==='won') this.game.audioManager.playSound('achievement');
                if(s.phase==='lost') this.game.audioManager.playSound('death');
                const player = this.game.player;
                if (!this.away && player.hasTarget()) {player.disengage();player.cancelPath();}
                // A public MOVE sent at path start was ignored while the player was private.
                if (player.isMoving() && player.destination) this.game.client.sendMove(player.destination.gridX,player.destination.gridY);
                this.game.updateBars();
                this.game.combatPrototype?.connect(this.game.client.connection);
                const best = this.personalBest(s);
                const defeat = s.reason==='timeout' ? 'Time ran out' : 'Crew defeated';
                if (s.away) {
                    const title = s.reason==='timeout' ? 'Time ran out' : 'Left the fight';
                    this.game.showNotification(title+' · '+s.cleared+'/10 waves cleared');
                    this.phase=null;
                    return;
                }
                this.panel.classList.toggle('beach-victory',s.phase==='won');
                this.draw(s.phase==='won'?this.beacon.name+' defended!':s.phase==='lost'?defeat:'Left the survival run',
                    s.cleared+(s.cleared===1?' wave':' waves')+' cleared · Crew of '+s.size+' · '+best,
                    [['Done',()=>{this.phase=null;this.prompt();},true]]);
                return;
            }
            if (!this.active) {
                this.setFloorMarks(true);
                this.game.player.disengage();
                this.game.player.cancelPath();
            }
            const restored = this.active ? Math.max(0,s.hp-this.hp) : 0;
            const newlyDown = this.hp>0 && !s.hp;
            this.active=true; this.hp=s.hp; this.maxHp=s.maxHp;
            if (newlyDown) this.game.showNotification('Down · Watching your crew');
            this.drawBattle(s,transition,restored);
        }

        drawBattle(s,transition,restored) {
            const warning=s.phase==='warning';
            this.panel.hidden=true;
            this.invite.hidden=true;
            this.readout.hidden=false;
            const wave=(s.wave===s.total?'Final wave ':'Wave ')+s.wave+'/'+s.total;
            if (transition) {
                this.stopClock();
                if (warning) {
                    this.game.showNotification('Incoming from '+s.lanes.join(' + '));
                    if (s.wave>1) this.announceClear(s.wave-1,s.startsInMs);
                    if (s.wave>1) this.game.audioManager.playSound('achievement');
                } else {
                    this.hideClearCard();
                    this.game.audioManager.playSound('hit2');
                }
            }
            if (s.away && !this.away) this.game.showNotification('Outside the fight · Normal combat · Clock still running');
            this.away=s.away;
            this.game.updateBars();
            this.summary.textContent=wave+' · '+s.remaining+' left';
            if (s.away) this.summary.textContent+=' · Away';
            if (restored) this.floatText(restored,'healed');
            this.showClock(warning?s.startsInMs:s.timeLeftMs,warning);
        }

        announceClear(wave,intermissionMs) {
            this.hideClearCard();
            this.clearCard.textContent='Wave '+wave+' cleared!';
            this.clearCard.hidden=false;
            this.cardTimeout=setTimeout(()=>this.hideClearCard(),Math.min(1800,intermissionMs));
        }

        hideClearCard() {
            clearTimeout(this.cardTimeout);
            this.clearCard.hidden=true;
        }

        setFloorMarks(active) {
            const renderer=this.game.renderer;
            if (!renderer) return;
            if (active && !this.floorRegistered) {
                renderer.registerExtension('graveyard-waves-worker.js');
                this.floorRegistered=true;
            }
            renderer.setExtensionData('graveyard-waves',active ? this.beacon?.area : null);
        }

        floatText(value,type,actor=this.game.player,height=15) {
            if (actor) return this.game.infoManager.addDamageInfo(value,actor.x,actor.y-height,type,actor.id);
        }

        combatCue(s) {
            if (this.phase!=='wave') return;
            if (s.phase==='hurt') {
                this.floatText(-s.damage,'received');
                this.game.combatFeedback.addPlayerImpact(s.damage,this.game.currentTime,this.game.getEntityById(s.attacker));
                this.game.audioManager.playSound('hurt');
            } else if (s.phase==='miss') {
                this.floatText('Out of reach','emote');
            } else {
                // DAMAGE already draws the amount at the target. Put the result on a separate line.
                const target=this.game.getEntityById(s.target);
                if (s.hp>0 && target && this.game.app.settings.isCombatInfoVisible('inflicted')) {
                    this.floatText(s.hp+'/'+s.maxHp+' HP','emote',target,32);
                }
                this.game.audioManager.playSound(s.hp>0?'hit1':'kill1');
            }
        }

        showClock(ms,warning) {
            if (!Number.isFinite(ms)) return;
            this.clockEnd=performance.now()+ms;
            const render=()=>{
                const seconds=Math.max(0,Math.ceil((this.clockEnd-performance.now())/1000));
                const label=warning?'Starts in '+seconds:Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0');
                if(this.clock.textContent!==label) {
                    this.clock.textContent=label;
                    this.clockPopup?.destroy();
                    this.clockPopup=this.floatText(label,'waveClock',this.game.player,46);
                    if(seconds>0 && seconds<=3) this.game.audioManager.playSound('ufo-countdown');
                }
            };
            render();
            this.clockInterval ??= setInterval(render,150);
        }

        stopClock() {
            clearInterval(this.clockInterval);
            this.clockInterval = null;
            this.clock.textContent='';
            this.clockPopup?.destroy();
            this.clockPopup=null;
        }

        personalBest(result) {
            const avatar = this.game.storage?.nftId;
            try {
                if (avatar && this.game.storage.hasLocalStorage()) {
                    const prefix=this.beacon.mapId==='world_main' ? 'graveyard-waves' : 'survival-waves:'+this.beacon.mapId;
                    const key = prefix+':best:'+avatar+':'+result.size;
                    const saved = Number(localStorage.getItem(key));
                    const best = Math.max(result.best,Number.isInteger(saved) && saved<=10 ? saved : 0);
                    localStorage.setItem(key,String(best));
                    return 'Best on this device '+best;
                }
            } catch (_) { /* Private browsing may disallow storage. */ }
            return 'Session best '+result.best;
        }

        close() {this.setFloorMarks(false);this.stopClock();this.hideClearCard();this.clearCard.remove();this.panel.remove();this.readout.remove();this.invite.remove();}
    }
    return BeachWaves;
});
