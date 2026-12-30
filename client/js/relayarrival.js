define(function () {
    // Public Line 07 only. Do not infer this from being at the checkpoint:
    // resuming a session or walking back from Works is not a first arrival.
    const shot = {
        name: 'LINE 07 / ARRIVAL',
        focus: {x: 28, y: 15},
        frame: {w: 56, h: 26},
        panSeconds: 1.15,
        holdSeconds: 0.9,
        returnSeconds: 1.15
    };
    const seen = new Set();

    return function relayArrival(game, origin, destination) {
        const {player, storage, scriptedSequence} = game;
        if (origin?.map !== 'main' || origin.x !== 60 || origin.y !== 229 ||
            destination?.map !== 'relaygate' || destination.x !== 28 || destination.y !== 31 ||
            game.mapId !== 'relaygate' || player?.gridX !== 28 || player.gridY !== 31 || player.isDead) return;

        const key = 'looperlands.arrival.line07.' + JSON.stringify([storage.walletId, storage.nftId]);
        if (seen.has(key)) return;
        try {
            if (localStorage.getItem(key)) return;
        } catch { /* Continue without persistent storage. */ }
        if (!scriptedSequence?.playReveal(shot)) return;
        seen.add(key);
        try {
            localStorage.setItem(key, '1');
        } catch { /* The in-memory marker still prevents another play. */ }
    };
});
