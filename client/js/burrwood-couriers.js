define(['scenery-prompt'], function (prompt) {
    const pending = new WeakSet();
    function nearby(game) {
        const {player} = game;
        if (game.mapId !== 'burrwood' || !player || player.isDead || player.isFishing) return;
        const target = game.worldAmbience?.config?.couriers?.find(site =>
            Math.max(Math.abs(player.gridX - site.x), Math.abs(player.gridY - site.y)) <= 1);
        if (target) return {target, token: 'courier-' + target.id};
    }
    function interact(game) {
        const action = nearby(game);
        if (!action) return false;
        const {player, sessionId} = game;
        if (pending.has(player)) return true;
        pending.add(player);
        const current = () => game.player === player && game.sessionId === sessionId && game.mapId === 'burrwood';
        axios.post('/session/' + sessionId + '/burrwood-couriers', {id: action.target.id}).then(({data}) => {
            if (current()) game.showNotification(data.message);
        }).catch(error => {
            if (current()) game.showNotification(error.response?.data?.error || 'Check your connection and try again.');
        }).finally(() => pending.delete(player));
        return true;
    }
    return {prompt: game => prompt(game, nearby), interact};
});
