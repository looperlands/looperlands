define(function () {
    class BeachWaves {
        constructor(game) {
            this.game = game;
            this.panel = document.createElement('section');
            this.clock = document.createElement('span');
            this.clock.setAttribute('role','timer');
            this.clock.setAttribute('aria-label','Wave time remaining');
            this.panel.id = 'beach-waves';
            this.panel.className = 'game-panel';
            this.panel.setAttribute('aria-label','Beach survival');
            this.panel.hidden = true;
            this.panel.addEventListener('pointerdown',e=>e.stopPropagation());
            this.panel.addEventListener('click',e=>e.stopPropagation());
            document.querySelector('#container').appendChild(this.panel);
        }

        send(action,x=0,y=0) {
            this.game.client.sendMessage([Types.Messages.BEACH_WAVES,action,x,y]);
        }

        near() {
            const p = this.game.player;
            return this.beacon && p && Math.abs(p.gridX-this.beacon.x)+Math.abs(p.gridY-this.beacon.y)<=3;
        }

        talk(npc) {
            if (npc.id!==this.beacon?.marshal) return false;
            this.showMenu();
            return true;
        }

        step() {
            const p = this.game.player;
            if (this.active) this.send('step',p.gridX,p.gridY);
            else if (!this.phase || this.phase==='menu') this.prompt();
        }

        blocked({x,y}) {
            if (!this.active) return false;
            const a = this.beacon.area;
            return !this.hp || x<a.x || y<a.y || x>=a.x+a.width || y>=a.y+a.height;
        }

        draw(title, text, buttons) {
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
            this.panel.classList.toggle('beach-in-combat', Boolean(this.active));
            this.panel.replaceChildren(heading, line, controls);
            this.panel.hidden=false;
        }

        prompt() {
            if (!this.near() || this.game.player.isDead) { this.panel.hidden=true; this.phase=null; return; }
            if (this.phase==='menu') return;
            this.draw('Beach marshal','Ten waves on the open sand.',[['Talk to marshal',()=>this.showMenu(),true]]);
        }

        showMenu() {
            this.phase='menu';
            this.draw('Beach survival','Fight solo or gather 2–4 at the marshal. Fallen allies watch until the run ends.',[
                ['Start solo',()=>this.send('solo'),true],['Join crew',()=>this.send('join')],
                ['Back',()=>{this.phase=null;this.prompt();}]
            ]);
        }

        receive(s) {
            if (s.phase==='beacon') {this.beacon=s; this.prompt(); return;}
            if (s.phase==='unavailable') {this.game.showNotification('Stand beside the beach marshal and try again.');return;}
            if (s.phase==='full') {this.game.showNotification('Crew full. Wait for the next departure.'); return;}
            if (s.phase==='closed') {this.phase=null;this.prompt();return;}
            if (['hit','hurt','miss'].includes(s.phase)) {this.combatCue(s);return;}
            const transition=this.phase!==s.phase || this.wave!==s.wave;
            this.phase=s.phase;
            this.wave=s.wave;
            if (!['wave','warning'].includes(s.phase)) {
                this.stopClock();
                delete this.panel.dataset.phase;
                this.battle=null;
            }
            if (s.phase==='lobby') {
                const buttons=[['Leave crew',()=>this.send('leave')]];
                if (s.host && s.size>=2) buttons.unshift(['Start crew run',()=>this.send('start'),true]);
                this.draw('Beach crew · '+s.size+'/4',s.host?'Gather at least two, then start.':'Waiting for the crew leader.',buttons);
                return;
            }
            if (['left','won','lost'].includes(s.phase)) {
                this.active=false;
                if(s.phase==='won') this.game.audioManager.playSound('achievement');
                if(s.phase==='lost') this.game.audioManager.playSound('death');
                this.game.player.disengage(); this.game.player.cancelPath();
                this.game.combatPrototype?.connect(this.game.client.connection);
                const best = this.personalBest(s);
                const defeat = s.reason==='timeout' ? 'Time ran out' : 'Crew defeated';
                this.draw(s.phase==='won'?'Beach defended!':s.phase==='lost'?defeat:'Left the beach run',
                    s.cleared+(s.cleared===1?' wave':' waves')+' cleared · Crew of '+s.size+' · '+best,
                    [['Done',()=>{this.phase=null;this.prompt();},true]]);
                return;
            }
            if (!this.active) {this.game.player.disengage(); this.game.player.cancelPath();}
            const restored = this.active ? Math.max(0,s.hp-this.hp) : 0;
            this.active=true; this.hp=s.hp;
            this.drawBattle(s,transition,restored);
        }

        drawBattle(s,transition,restored) {
            const warning=s.phase==='warning';
            if (!this.battle || transition) {
                this.stopClock();
                this.panel.dataset.phase=s.phase;
                const buttons=[['Leave run',()=>this.send('leave')]];
                if (!warning) buttons.unshift(['Strike nearby',()=>this.send('strike'),true]);
                const wave=(s.wave===s.total?'Final wave ':'Wave ')+s.wave+'/'+s.total;
                const title=warning && s.wave>1?'Wave '+(s.wave-1)+' cleared!':wave;
                this.draw(title,warning?'':wave,buttons);
                const line=this.panel.querySelector('p');
                const health=document.createElement('meter');
                health.min=0;health.max=s.maxHp;health.low=s.maxHp*.25;health.high=s.maxHp*.55;health.optimum=s.maxHp;health.setAttribute('aria-label','Encounter health');
                const vitals=document.createElement('div');vitals.className='beach-vitals';
                const count=document.createElement('span');vitals.append(health,count);line.after(vitals);
                const feed=document.createElement('div');feed.className='beach-feed';
                const outgoing=document.createElement('span'),incoming=document.createElement('span');
                feed.append(outgoing,incoming);vitals.after(feed);
                this.battle={line,health,count,feed,outgoing,incoming};
                this.panel.querySelector('h2').appendChild(this.clock);
                if (warning) {
                    line.textContent=(s.wave>1?wave+' · ':'')+'Incoming from '+s.lanes.join(' + ')+(s.elites?' · '+s.elites+' elite':'');
                    if(s.wave>1) this.game.audioManager.playSound('achievement');
                } else {
                    line.hidden=true;
                    outgoing.textContent='Fight!';
                    this.game.audioManager.playSound('hit2');
                }
                if(restored) incoming.textContent='+'+restored+' HP recovered';
            }
            const {health,count}=this.battle;
            health.value=s.hp;
            count.textContent=s.hp+'/'+s.maxHp+' HP · '+s.remaining+' remaining'+(s.size>1?' · '+s.standing+'/'+s.size+' standing':'');
            if(!s.hp) this.battle.incoming.textContent='Down · Watching your crew';
            const strike=this.panel.querySelector('button');
            if(!warning) strike.disabled=!s.hp;
            this.showClock(warning?s.startsInMs:s.timeLeftMs,warning);
        }

        combatCue(s) {
            if (!this.battle || this.phase!=='wave') return;
            const hurt=s.phase==='hurt', miss=s.phase==='miss';
            const label=hurt?this.battle.incoming:this.battle.outgoing;
            const name=miss?'':Types.getKindAsString(s.kind);
            if(miss) label.textContent='Out of reach · Move closer';
            else if(hurt) {
                label.textContent=name+' hit you · −'+s.damage+' HP';
                const p=this.game.player;
                this.game.infoManager.addDamageInfo(-s.damage,p.x,p.y-15,'received',p.id);
                this.game.combatFeedback.addPlayerImpact(s.damage,this.game.currentTime,this.game.getEntityById(s.attacker));
                this.game.audioManager.playSound('hurt');
            } else {
                label.textContent=s.hp>0?'Hit '+name+' · −'+s.damage+' · '+s.hp+'/'+s.maxHp+' HP':name+' defeated · −'+s.damage;
                this.game.audioManager.playSound(s.hp>0?'hit1':'kill1');
            }
            if (!this.game.app.settings.getReducedMotion()) label.animate?.([{opacity:.55},{opacity:1}],{duration:180});
        }

        showClock(ms,warning) {
            if (!Number.isFinite(ms)) return;
            this.clockEnd=performance.now()+ms;
            const render=()=>{
                const seconds=Math.max(0,Math.ceil((this.clockEnd-performance.now())/1000));
                const label=warning?'Next wave in '+seconds:'0:'+String(seconds).padStart(2,'0');
                if(this.clock.textContent!==label) {
                    this.clock.textContent=label;
                    if(seconds>0 && seconds<=3) this.game.audioManager.playSound('ufo-countdown');
                }
                this.clock.classList.toggle('urgent',!warning && seconds<=5);
            };
            render();
            this.clockInterval ??= setInterval(render,150);
        }

        stopClock() {
            clearInterval(this.clockInterval);
            this.clockInterval = null;
            this.clock.remove();
        }

        personalBest(result) {
            const avatar = this.game.storage?.nftId;
            try {
                if (avatar && this.game.storage.hasLocalStorage()) {
                    const key = 'beach-waves:best:'+avatar+':'+result.size;
                    const saved = Number(localStorage.getItem(key));
                    const best = Math.max(result.best,Number.isInteger(saved) && saved<=10 ? saved : 0);
                    localStorage.setItem(key,String(best));
                    return 'Best on this device '+best;
                }
            } catch (_) { /* Private browsing may disallow storage. */ }
            return 'Session best '+result.best;
        }

        close() {this.stopClock();this.panel.remove();}
    }
    return BeachWaves;
});
