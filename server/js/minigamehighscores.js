const {randomUUID} = require('crypto');
const {boards, acceptsScore} = require('./minigameboards');

// Browser games may report a result only for a recent playthrough of their own board.
// Keep a small window so a restart can overlap delivery of the preceding result.
function installMinigameHighscores(app, sessions, worlds, platform) {
    const ticketsByPlayer = new WeakMap();
    const base = '/session/:sessionId/highscores/:boardId';

    const catalog = Array.from(boards, ([id, {name, metric, unit, singularUnit, scale, direction, source}]) =>
        ({id, name, metric, unit, singularUnit, scale, direction, source}));
    app.get('/minigame-boards', (_req, res) => res.json(catalog));

    function handle(action, clientOnly = false) {
        return async (req, res) => {
            const {sessionId, boardId} = req.params;
            const session = sessions.get(sessionId);
            const player = session && worlds()[session.mapId]?.getPlayerById(session.entityId);
            if (!session?.nftId || !player || player.sessionId !== sessionId || player.walletId !== session.walletId) {
                return res.status(401).json({error: 'An active Looper is required.'});
            }
            const board = boards.get(boardId);
            if (!board) return res.status(404).json({error: 'Unknown leaderboard.'});
            if (clientOnly && board.source !== 'client') return res.status(403).json({error: 'This game records its own scores.'});
            res.set('Cache-Control', 'no-store');
            try {
                return await action(req, res, board, session.nftId, player);
            } catch (error) {
                if (error.response?.status === 409) return res.status(409).json({error: 'This run already has a different result.'});
                return res.status(503).json({error: 'Scores are temporarily unavailable.'});
            }
        };
    }

    app.get(base, handle(async (req, res, board, nftId) => {
        const standings = await platform.getMinigameScores(req.params.boardId, nftId);
        return res.json({board, ...standings});
    }));

    app.post(base + '/runs', handle((req, res, board, nftId, player) => {
        const now = Date.now();
        const tickets = (ticketsByPlayer.get(player) || []).filter(ticket => now - ticket.started < 24 * 3600000);
        if (tickets.filter(ticket => now - ticket.started < 60000).length >= 12) {
            return res.status(429).json({error: 'Please wait before starting another ranked run.'});
        }
        const id = randomUUID();
        tickets.push({id, boardId: req.params.boardId, sessionId: req.params.sessionId, nftId, started: now});
        ticketsByPlayer.set(player, tickets.slice(-16));
        return res.status(201).json({runId: id});
    }, true));

    app.put(base + '/runs/:runId', handle(async (req, res, board, nftId, player) => {
        const {boardId, sessionId, runId} = req.params;
        const ticket = ticketsByPlayer.get(player)?.find(t => t.id === runId && t.boardId === boardId &&
            t.sessionId === sessionId && t.nftId === nftId && Date.now() - t.started < 24 * 3600000);
        if (!ticket) return res.status(404).json({error: 'This playthrough has expired.'});
        const value = req.body?.value;
        if (!acceptsScore(board, value)) return res.status(400).json({error: 'Invalid score.'});
        if (ticket.value !== undefined && ticket.value !== value) return res.status(409).json({error: 'This run already has a different result.'});
        ticket.value = value;
        await platform.recordMinigameScore(boardId, runId, nftId, value);
        return res.json({recorded: true});
    }, true));
}

module.exports = {installMinigameHighscores};
