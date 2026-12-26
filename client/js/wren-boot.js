define([], function () {
    const found = new WeakSet();
    function key({walletId, nftId}) {
        return walletId && nftId && 'looperlands.wren.' + JSON.stringify([walletId, nftId]);
    }

    return {
        inspect(game) {
            const id = key(game.app.storage);
            found.add(game.player);
            try {
                if (id) localStorage.setItem(id, '1');
            } catch (_) { /* Keep the discovery for this session. */ }
            return {name: 'Wren’s nest', image: 'img/parallax/wren-nest.png'};
        },

        greeting(game, npc, dialogue) {
            if (game.mapId !== 'burrwood' || Number(npc?.kind) !== 1800000031 || dialogue.replyGroup !== 'hello') return dialogue;
            const id = key(game.app.storage);
            let seen = found.has(game.player);
            try {
                if (!seen && id) seen = localStorage.getItem(id) === '1';
            } catch (_) { /* Storage can be disabled. */ }
            return seen ? {...dialogue, text: '“Mind the shelf, will you? I’ve taken the bells off the drawers. The little ones finally fell asleep.”'} : dialogue;
        }
    };
});
