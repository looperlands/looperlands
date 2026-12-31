define(['scenery-prompt', 'burrwood-brew-sounds'], function (prompt, play) {
    const sheetRows = 17;
    const pending = new WeakSet();
    function nearby(game) {
        const {player} = game;
        if (game.mapId !== 'burrwood' || !player || player.isDead || player.isFishing || game.fishingRequest) return;
        const plants = game.worldAmbience?.config?.rendererExtensions?.find(row => row.id === 'burrwood-botanicals');
        const target = plants?.data.sites.find(site => {
            const dx = Math.abs(player.gridX - site.x), dy = Math.abs(player.gridY - site.y);
            return site.water ? dx + dy === 1 : Math.max(dx, dy) <= 1;
        });
        if (target) return {target, token: 'pick-' + target.id};
    }
    function interact(game) {
        const action = nearby(game);
        if (!action) return false;
        const {player, sessionId} = game;
        if (pending.has(player)) return true;
        pending.add(player);
        const {id, x, y, row} = action.target;
        const current = () => game.player === player && game.sessionId === sessionId && game.mapId === 'burrwood';
        axios.post('/session/' + encodeURIComponent(sessionId) + '/burrwood-brewing', {action: 'pick', id, x, y}, {timeout: 8000})
            .then(({data}) => {
                if (!current()) return;
                if (action.target.water) game.showFishingPrompt();
                play(game, action.target.water ? 'skim' : 'harvest');
                game.app.highlightInventoryChange?.('herb_' + id);
                game.showNotification(data.name + ' +1');
                if (game.app.settings.getReducedMotion()) return;
                const bud = icon(row);
                bud.classList.add('brew-harvest');
                document.body.append(bud);
                setTimeout(() => bud.remove(), 1150);
            }).catch(error => {
                if (current()) game.showNotification(error.response?.data?.error || 'Check your connection and try again.');
            }).finally(() => pending.delete(player));
        return true;
    }
    function icon(row) {
        const bud = document.createElement('span');
        bud.className = 'brew-herb';
        bud.style.backgroundPositionY = row * 100 / (sheetRows - 1) + '%';
        bud.setAttribute('aria-hidden', 'true');
        return bud;
    }
    return {prompt: game => prompt(game, nearby), interact, icon};
});
