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
            this.phase=s.phase;
            if (s.phase!=='wave') this.stopClock();
            if (s.phase==='lobby') {
                const buttons=[['Leave crew',()=>this.send('leave')]];
                if (s.host && s.size>=2) buttons.unshift(['Start crew run',()=>this.send('start'),true]);
                this.draw('Beach crew · '+s.size+'/4',s.host?'Gather at least two, then start.':'Waiting for the crew leader.',buttons);
                return;
            }
            if (['left','won','lost'].includes(s.phase)) {
                this.active=false;
                this.game.player.disengage(); this.game.player.cancelPath();
                this.game.combatPrototype?.connect(this.game.client.connection);
                const best = this.personalBest(s);
                const defeat = s.reason==='timeout' ? 'Time ran out' : 'Crew defeated';
                this.draw(s.phase==='won'?'Beach defended!':s.phase==='lost'?defeat:'Left the beach run',
                    s.cleared+(s.cleared===1?' wave':' waves')+' cleared · Crew of '+s.size+' · '+best,
                    [['Done',()=>{this.phase=null;this.prompt();}]]);
                return;
            }
            if (!this.active) {this.game.player.disengage(); this.game.player.cancelPath();}
            this.active=true; this.hp=s.hp;
            const title=(s.wave===s.total?'Final wave ':'Wave ')+s.wave+'/'+s.total+' · '+s.remaining+(s.remaining===1?' crab':' crabs');
            const line = s.phase==='warning'?'Incoming from '+s.lanes.join(' + ')+(s.elites?' · '+s.elites+' elite':''):
                s.hp?'Click a crab to attack, or strike one beside you.':'Down · Watching your crew';
            const buttons = [['Leave run',()=>this.send('leave')]];
            if (s.hp && s.phase==='wave') buttons.unshift(['Strike nearby',()=>this.send('strike'),true]);
            let crew = s.size===1 ? 'Solo' : s.standing+'/'+s.size+' standing';
            if (s.gone) crew += ' · '+s.gone+' left';
            this.draw(title,line+' · '+s.hp+' HP · '+crew,buttons);
            if (s.phase==='wave' && Number.isFinite(s.timeLeftMs)) this.showClock(s.timeLeftMs);
        }

        showClock(timeLeftMs) {
            this.clockEnd = performance.now()+timeLeftMs;
            this.panel.querySelector('h2').appendChild(this.clock);
            const render = () => {
                const seconds = Math.max(0,Math.ceil((this.clockEnd-performance.now())/1000));
                const label = seconds+'s left';
                if (this.clock.textContent!==label) this.clock.textContent=label;
            };
            render();
            this.clockInterval ??= setInterval(render,200);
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
