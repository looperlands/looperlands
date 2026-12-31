function installInteraction(id) {
    return function installHttp(app, {cache, worlds}) {
        app.post('/session/:sessionId/' + id, async (req, res) => {
            const {sessionId} = req.params;
            const session = cache.get(sessionId);
            if (session?.mapId !== 'burrwood') return res.sendStatus(404);
            const world = worlds().burrwood;
            const player = world?.getPlayerById(session.entityId);
            if (!player?.hasEnteredGame || player.isDead || player.disconnected || player.isBot?.() ||
                player.sessionId !== sessionId || player.mapId !== session.mapId || !player.nftId ||
                player.nftId !== session.nftId || player.walletId !== session.walletId) return res.sendStatus(403);
            try {
                const result = await world.scenes.get(id).interact(player, req.body?.id);
                if (!result) return res.status(409).json({error: 'Step closer or check your Journal for the next stop.'});
                res.json(result);
            } catch {
                res.status(503).json({error: 'Could not save your route. Try again.'});
            }
        });
    };
}

module.exports = {installInteraction};
