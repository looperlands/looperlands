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
            this.hint = node('p','echo-vault-hint');
            this.issue = node('p','echo-vault-message');
            this.issue.setAttribute('role','status');
            this.cast = this.button('Echo · Space', 'cast');
            this.reset = this.button('Reset · R', 'reset');
            this.root.append(this.title,this.time,this.track,this.hint,this.issue,this.cast,this.reset);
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
            const y = Layout.chambers[0].gate[1];
            if (!grid?.[y]) return grid;
            const path = grid.slice();
            path[y] = grid[y].slice();
            for (const {gate:[x,gateY]} of Layout.chambers) if (this.closedAt(x,gateY)) path[gateY][x] = 1;
            return path;
        }

        step(x,y) {
            if (this.state) this.game.client.sendEchoVault('step', x, y, this.state.epoch);
        }

        command(action) {
            if (this.state && this.game.started && !this.game.mapTransition?.active)
                this.game.client.sendEchoVault(action, 0, 0, this.state.epoch);
        }

        receive(state) {
            if (this.game.mapId !== Layout.MAP || !Array.isArray(state?.timeline) || !Layout.chambers[state.stage]) return;
            const chamber = Layout.chambers[state.stage];
            this.state = state;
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
            put(this.issue, state.issue || '');
            const active = state.replay !== null;
            put(this.time, active ? 'Echo · ' + (Math.max(0, Layout.RECORD_MS - state.replay) / 1000).toFixed(1) + ' s'
                : 'Memory · ' + (state.age / 1000).toFixed(1) + ' / 6 s');
            const cursor = active ? Math.floor(state.replay / 250) : -1;
            this.slots.forEach((slot, index) => {
                const cls = 'echo-vault-segment-' + state.timeline[index] + (index === cursor ? ' active' : '');
                if (slot.className !== cls) slot.className = cls;
            });
            this.cast.disabled = state.mask === 7;
            this.reset.disabled = false;
            const [x,y] = state.player;
            this.game.renderer.setExtensionData('echo-vault', {
                chambers:Layout.chambers, mask:state.mask, ghost:state.ghost ? {x:state.ghost.x,y:state.ghost.y} : null,
                player:{x,y}, stage:state.stage, rune:state.rune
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
