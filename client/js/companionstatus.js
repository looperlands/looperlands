// The card and the small HUD timer share one countdown. A summon is always
// explicit, even after the relay's recovery window has elapsed.
define(function () {
    const clock = seconds => Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0');

    class CompanionStatus {
        constructor(slot, summon) {
            this.slot = slot;
            this.timer = document.getElementById('companion-timer');
            this.el = document.createElement('div');
            this.el.className = 'lc-companion-status';
            this.list = document.createElement('div');
            this.action = document.createElement('button');
            this.action.type = 'button';
            this.action.className = 'lc-summon';
            this.action.textContent = 'Summon companion';
            this.action.hidden = true;
            this.action.addEventListener('click', async () => {
                if (this.action.disabled || this.action.hidden || !this.info) return;
                this.action.disabled = true;
                try {
                    await summon({nftId: this.info.assetId});
                } finally {
                    this.action.disabled = false;
                }
            });
            this.el.append(this.list, this.action);
        }

        sync(info) {
            this.info = info;
            this.readyAt = Number.isFinite(info.recoveryMs) ? Date.now() + info.recoveryMs : null;
            this.slot.toggleAttribute('data-recovering', this.readyAt !== null);
        }

        tick(hud, showTimers) {
            const now = Date.now();
            const seconds = this.readyAt === null ? null : Math.max(0, Math.ceil((this.readyAt - now) / 1000));
            const effects = seconds === null ? hud?.companionEffects(now, this.info.entityId) || [] : [];
            const boost = effects.find(effect => effect.id === 'companion:xp') || effects[0];
            const timer = seconds === 0 ? 'Summon' : seconds ? clock(seconds) : boost && showTimers ? clock(boost.seconds) : '';
            const rows = seconds === null ? effects.map(effect => [effect.label, showTimers ? clock(effect.seconds) : ''])
                : seconds > 0 ? [['Summon again in', clock(seconds)]] : [];
            if (seconds === null && !rows.length) rows.push(['No active buffs', '']);
            const key = JSON.stringify([rows, timer]);
            if (key === this.lastRows) return;
            this.lastRows = key;
            this.timer.textContent = timer;
            this.timer.hidden = !timer;
            this.slot.toggleAttribute('data-boost', !!boost && showTimers);
            this.action.hidden = seconds !== 0;
            this.list.replaceChildren(...rows.map(([label, remaining]) => {
                const row = document.createElement('div');
                row.textContent = label;
                if (remaining) {
                    const time = document.createElement('span');
                    time.textContent = remaining;
                    row.append(time);
                }
                return row;
            }));
        }
    }

    return CompanionStatus;
});
