define(['../../shared/js/echovaultlayout'], function (Layout) {
    const node = (tag, cls, value) => {
        const element = document.createElement(tag); element.className = cls;
        if (value) element.textContent = value;
        return element;
    };

    class EchoVault {
        constructor(game) {
            this.game = game;
            this.state = null;
            this.root = node('aside', 'echo-vault');
            this.root.setAttribute('aria-label', 'Echo Vaults');
            this.title = node('strong','echo-vault-title','Echo Vaults');
            this.track = node('div','echo-vault-track');
            this.track.setAttribute('aria-hidden','true');
            this.slots = Array.from({length:24}, () => this.track.appendChild(node('i','')));
            this.time = node('span','echo-vault-clock','Connecting…');
            this.objective = node('div','echo-vault-objective');
            this.objective.setAttribute('role','status');
            this.hint = node('p','echo-vault-hint');
            this.hint.id = 'echo-vault-help';
            this.help = node('button','echo-vault-button','Help');
            this.help.type = 'button';
            this.help.setAttribute('aria-controls', this.hint.id);
            this.help.addEventListener('click', () => {
                if (!this.state) return;
                this.hint.hidden = !this.hint.hidden;
                this.help.setAttribute('aria-expanded', String(!this.hint.hidden));
            });
            this.issue = node('p','echo-vault-message');
            this.issue.setAttribute('role','status');
            this.cast = this.button('Echo · Space', 'cast');
            this.reset = this.button('Reset · R', 'reset');
            this.root.append(this.title,this.time,this.objective,this.track,this.hint,this.issue,this.cast,this.reset,this.help);
            document.body.append(this.root);
            this.game.renderer.registerExtension('echo-vault-worker.js');
            this.abort = new AbortController();
            document.addEventListener('keydown', event => this.handleKey(event), {capture:true, signal:this.abort.signal});
            this.root.addEventListener('pointerdown', event => event.stopPropagation(), {signal:this.abort.signal});
            this.root.addEventListener('click', event => event.stopPropagation(), {signal:this.abort.signal});
            this.cast.disabled = this.reset.disabled = true;
        }

        button(text, action) {
            const button = node('button','echo-vault-button',text); button.type = 'button';
            button.addEventListener('click', () => this.command(action));
            return button;
        }

        handleKey(event) {
            const action = event.code === 'Space' ? 'cast' : event.code === 'KeyR' ? 'reset' : '';
            const target = event.target;
            if (!action || !this.game.started || this.game.player?.isDead || this.game.mapTransition?.active ||
                event.ctrlKey || event.metaKey || event.altKey || target?.matches?.('input, textarea, select, button, [contenteditable=true]') ||
                document.querySelector('dialog[open], #dialogue-popup.active') ||
                ['settings','inventory','credits'].some(name => document.body.classList.contains(name))) return;
            event.preventDefault(); event.stopImmediatePropagation();
            if (!event.repeat) this.command(action);
        }

        closedAt(x,y) {
            const index = Layout.gateAt(x,y);
            return index !== -1 && !((1 << index) & (this.state?.mask || 0));
        }

        protectPath(grid) {
            if (!grid) return grid;
            const path = grid.slice(), copied = new Set();
            for (const {gate:[x,y]} of Layout.chambers) {
                if (!grid[y] || !this.closedAt(x,y)) continue;
                if (!copied.has(y)) {path[y] = grid[y].slice();copied.add(y);}
                path[y][x] = 1;
            }
            return path;
        }

        step(x,y) {
            if (this.state) this.game.client.sendEchoVault('step', x, y, this.state.epoch);
        }

        command(action) {
            if (this.state && this.game.started && !this.game.mapTransition?.active)
                this.game.client.sendEchoVault(action, 0, 0, this.state.epoch);
        }

        nextObjective(chamber,state) {
            if (state.mask === Layout.COMPLETE_MASK) return {text:'Dungeon cleared! Use the arch beyond the gate.'};
            if (state.mask & (1 << state.stage)) return {text:'Gate open. Walk through →', tile:chamber.gate};
            const [x,y] = state.player;
            const position = {x,y};
            if (state.stage === 0) {
                const seal = state.timeline[23] === 3 ? 3 : 2;
                const resting = Layout.at(position,chamber.a) || Layout.at(position,chamber.b);
                if (state.ghost) {
                    const target = Layout.at(state.ghost,chamber.b) ? chamber.a : chamber.b;
                    const label = target === chamber.a ? 'I' : 'II';
                    return {text:'4 / 4 · Reach seal ' + label + ' while the echo holds the other.', tile:target};
                }
                if (!resting) return {text:'1 / 4 · Walk to seal I (diamond ↑).', tile:chamber.a};
                if (!state.ready || state.timeline.filter(value => value === seal).length < 15) {
                    return {text:'2 / 4 · Stand still until the bar fills with this seal.', tile:seal === 2 ? chamber.a : chamber.b};
                }
                return {text:'3 / 4 · Cast Echo now. Tap Echo or press Space.', cue:'cast'};
            }
            if (chamber.rule === 'echo-order') {
                return {text:state.ghost ? 'Echo runes · '+state.progress+'/3. Stand on seal II.' : 'Record 1 → 2 → 3 → seal I. Runes in memory: '+(state.memory?.markers || 0)+'/3.',
                    tile:state.ghost ? chamber.b : chamber.markers[0]};
            }
            if (chamber.rule === 'live-relay') {
                return {text:state.ghost ? 'Lamps lit · '+state.progress+'/3. Finish on seal II.' : 'Record a long wait on seal I.',
                    tile:state.ghost ? chamber.markers[state.progress] || chamber.b : chamber.a};
            }
            if (chamber.rule === 'swap') {
                if (!state.ghost) return {text:'Record waiting on seal I, then moving to seal II.', tile:chamber.a};
                return state.progress
                    ? {text:'Exchange positions: you on I, echo on II.', tile:chamber.a}
                    : {text:'Touch the clock while echo stands on seal I.', tile:chamber.clock};
            }
            if (chamber.clock) {
                if (state.ghost && state.rune) return {text:'Echo touched the clock. Hold seal II.', tile:chamber.b};
                if (state.ghost) return {text:'Wait for the echo to touch the clock. Head to seal II.', tile:chamber.b};
                if (state.memory?.clock) return {text:'Clock recorded. Stand on seal I and cast before it fades.', tile:chamber.a};
                return {text:'Record clock → I; your echo must touch the clock first.', tile:chamber.clock};
            }
            return {text:'Keep your echo on one seal while you cross the broken bridge.'};
        }

        receive(state) {
            if (this.game.mapId !== Layout.MAP || !Array.isArray(state?.timeline) || !Layout.chambers[state.stage]) return;
            const chamber = Layout.chambers[state.stage];
            const changedRoom = this.state?.stage !== state.stage;
            this.state = state;
            if (changedRoom) {
                this.hint.hidden = state.stage === 0;
                this.help.setAttribute('aria-expanded', String(!this.hint.hidden));
            }
            const position = this.game.player;
            if (state.correction && position && this.game.playerPositionReady) {
                this.game.keyboardHandler?.handleBlur();
                position.cancelPath();
                this.game.makeCharacterTeleportTo(position, ...state.player);
                position.idle();
                this.game.handleScene(position);
                this.game.resetCamera();
            }
            const put = (element, text) => {if (element.textContent !== text) element.textContent = text;};
            put(this.title, chamber.label);
            put(this.hint, chamber.hint);
            const {text, tile, cue} = this.nextObjective(chamber,state);
            put(this.objective,text);
            this.root.classList.toggle('echo-vault-ready', cue === 'cast');
            put(this.issue, state.issue || '');
            const active = state.replay !== null;
            put(this.time, active ? 'Echo · ' + (Math.max(0, Layout.RECORD_MS - state.replay) / 1000).toFixed(1) + ' s'
                : 'Memory · ' + (state.age / 1000).toFixed(1) + ' / 6 s');
            const cursor = active ? Math.floor(state.replay / 250) : -1;
            this.slots.forEach((slot, index) => {
                const cls = 'echo-vault-segment-' + state.timeline[index] + (index === cursor ? ' active' : '');
                if (slot.className !== cls) slot.className = cls;
            });
            this.cast.disabled = state.mask === Layout.COMPLETE_MASK;
            this.reset.disabled = false;
            const [x,y] = state.player;
            this.game.renderer.setExtensionData('echo-vault', {
                chambers:Layout.chambers, mask:state.mask, ghost:state.ghost ? {x:state.ghost.x,y:state.ghost.y} : null,
                player:{x,y}, stage:state.stage, rune:state.rune, objective:tile, progress:state.progress
            });
        }

        destroy() {
            this.abort.abort();
            this.game.renderer.setExtensionData('echo-vault', null);
            this.root.remove();
        }
    }

    return EchoVault;
});
