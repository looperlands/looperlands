class PlayerMovementController {
    constructor(cache, worlds) {
        this.cache = cache;
        this.worlds = worlds;
    }

    context(sessionId) {
        const session = this.cache.get(sessionId);
        const world = session && this.worlds()[session.mapId];
        const player = world?.getPlayerById(session.entityId);
        if (!player?.hasEnteredGame || player.disconnected || player.clientReloadPending ||
            player.sessionId !== sessionId || player.walletId !== session.walletId ||
            player.mapId !== session.mapId || player.isBot()) return null;
        return {session, player, world};
    }

    save(req, res) {
        const context = this.context(req.params.sessionId);
        if (!context) return res.status(401).json({error: 'Your game session is no longer active.'});

        const limit = req.body?.movementSpeedLimit;
        if (!Number.isInteger(limit) || limit < 50 || limit > 100) {
            return res.status(400).json({error: 'Choose a movement speed limit between 50% and 100%.'});
        }

        const {player, session} = context;
        const position = req.body.position;
        if (position !== undefined) {
            if (!position || Array.isArray(position) || !Number.isInteger(position.x) || !Number.isInteger(position.y)) {
                return res.status(400).json({error: 'Provide a valid completed tile position.'});
            }
            // HTTP can overtake the final completed-tile report on the game socket.
            if (player.x !== position.x || player.y !== position.y) {
                return res.status(409).json({error: 'Waiting for your movement to finish.'});
            }
        }
        player.setMovementSpeedLimit(limit);
        session.movementSpeedLimit = player.movementSpeedLimit;
        this.cache.set(req.params.sessionId, session);
        return res.json({movementSpeedLimit: player.movementSpeedLimit, moveSpeed: player.getMoveSpeed()});
    }
}

module.exports = PlayerMovementController;
