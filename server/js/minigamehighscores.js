const {createHash, randomBytes, randomUUID} = require('crypto');
const {boards, acceptsScore} = require('./minigameboards');
const {validProof, replayScore} = require('./pinballreplay');

const {REPLAY_VERSION: ufoReplayVersion, validUfoProof, replayUfoScore} = require('./uforeplay');
const ufoBoard = 'ufochase.classic';

const sendRecordCard = card => require('./discord').sendGameLogCard(card);

// Browser games may report a result only for a recent playthrough of their own board.
// Keep a small window so a restart can overlap delivery of the preceding result.
function installMinigameHighscores(app, sessions, worlds, platform, sendCard = sendRecordCard) {
    const ticketsByPlayer = new WeakMap();
    let activeReplays = 0;
    const base = '/session/:sessionId/highscores/:boardId';

    const catalog = Array.from(boards, ([id, {name, metric, unit, singularUnit, scale, direction, source}]) =>
        ({id, name, metric, unit, singularUnit, scale, direction, source}));
    app.get('/minigame-boards', (_req, res) => res.json(catalog));

    function handle(action, clientOnly = false) {
        return async (req, res) => {
            const {sessionId, boardId} = req.params;
            const session = sessions.get(sessionId);
            const world = session && worlds()[session.mapId];
            const player = world?.getPlayerById(session.entityId);
            if (!session?.nftId || !player || player.sessionId !== sessionId || player.walletId !== session.walletId) {
                return res.status(401).json({error: 'An active Looper is required.'});
            }
            const board = boards.get(boardId);
            if (!board) return res.status(404).json({error: 'Unknown leaderboard.'});
            if (clientOnly && board.source === 'server') return res.status(403).json({error: 'This game records its own scores.'});
            res.set('Cache-Control', 'no-store');
            try {
                return await action(req, res, board, session.nftId, player, world, session);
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

    app.post(base + '/runs', handle((req, res, board, nftId, player, world, session) => {
        const {boardId, sessionId} = req.params;
        const rankedUfo = boardId === ufoBoard && req.body?.ufoReplay === ufoReplayVersion;
        const isPinball = board.source === 'replay';
        if (rankedUfo || isPinball) {
            const cabinet = rankedUfo ? 'ufochase' : boardId;
            const adjacent = Object.values(world.map?.triggers || {}).some(area => area.minigame === cabinet &&
                player.x >= area.x - 1 && player.x <= area.x + area.w &&
                player.y >= area.y - 1 && player.y <= area.y + area.h);
            if (player.isDead || !adjacent || (rankedUfo && (session.mapId !== 'duckville' || !player.walletId))) {
                return res.status(403).json({error: 'Start a ranked run at this cabinet.'});
            }
        }
        const now = Date.now();
        const tickets = (ticketsByPlayer.get(player) || []).filter(ticket => now - ticket.started < 24 * 3600000);
        if (tickets.filter(ticket => now - ticket.started < 60000).length >= 12) {
            return res.status(429).json({error: 'Please wait before starting another ranked run.'});
        }
        const id = randomUUID();
        const seed = rankedUfo ? randomBytes(4).readUInt32LE() : undefined;
        tickets.push({id, boardId, sessionId, nftId, started: now, seed, ...(rankedUfo && {walletId:player.walletId})});
        ticketsByPlayer.set(player, tickets.slice(-16));
        return res.status(201).json(rankedUfo ? {runId:id, seed, ufoReplay:ufoReplayVersion} : {runId:id});
    }, true));

    app.put(base + '/runs/:runId', handle(async (req, res, board, nftId, player) => {
        const {boardId, sessionId, runId} = req.params;
        const ticket = ticketsByPlayer.get(player)?.find(t => t.id === runId && t.boardId === boardId &&
            t.sessionId === sessionId && t.nftId === nftId && Date.now() - t.started < 24 * 3600000);
        if (!ticket) return res.status(404).json({error: 'This playthrough has expired.'});
        if (board.source === 'replay') {
            const proof = req.body?.replay;
            if (req.body?.value !== undefined || !validProof(proof, Date.now() - ticket.started)) {
                return res.status(400).json({error: 'A valid Pinball replay is required.'});
            }
            const fingerprint = createHash('sha256').update(JSON.stringify([proof.version, proof.ticks, proof.inputs])).digest('hex');
            if (ticket.fingerprint && ticket.fingerprint !== fingerprint) {
                return res.status(409).json({error: 'This run already has a different result.'});
            }
            if (ticket.pending || (ticket.value === undefined && activeReplays >= 2)) {
                return res.status(429).json({error: 'Please retry the same replay shortly.'});
            }
            if (ticket.value === undefined) {
                ticket.pending = true;
                ticket.fingerprint = fingerprint;
                activeReplays++;
                try {
                    ticket.value = await replayScore(boardId, proof);
                } finally {
                    activeReplays--;
                    ticket.pending = false;
                }
            }
            if (!acceptsScore(board, ticket.value)) return res.status(400).json({error: 'The Pinball run did not finish.'});
            const receipt = await platform.recordMinigameScore(boardId, runId, nftId, ticket.value, player.walletId);
            const pointsAwarded = [0, 5].includes(receipt?.pointsAwarded) ? receipt.pointsAwarded : null;
            if (pointsAwarded === 5 && !ticket.recordCardQueued) {
                // A repeated platform receipt confirms the same award. Claim it synchronously
                // on the session-bound ticket before scheduling the best-effort Discord send.
                ticket.recordCardQueued = true;
                const card = {type: 'record', key: `pinball-record:${boardId}:${runId}`, player,
                    boardName: board.name, score: ticket.value, pointsAwarded};
                void Promise.resolve().then(() => sendCard(card)).catch(error => {
                    console.warn('Pinball Discord card delivery failed', {boardId, runId, error: error?.code ?? error?.name});
                });
            }
            return res.json({recorded: true, pointsAwarded});
        }

        if (ticket.seed !== undefined) {
            const proof = req.body?.replay;
            if (req.body?.value !== undefined || !validUfoProof(proof, Date.now() - ticket.started)) {
                return res.status(400).json({error: 'A completed UFO Chase replay is required.'});
            }
            const fingerprint = createHash('sha256').update(JSON.stringify([proof.version, proof.ticks, proof.inputs])).digest('hex');
            if (ticket.fingerprint && ticket.fingerprint !== fingerprint) {
                return res.status(409).json({error: 'This run already has a different result.'});
            }
            if (ticket.pending || (ticket.value === undefined && activeReplays >= 2)) {
                return res.status(429).json({error: 'Please retry the same replay shortly.'});
            }
            if (ticket.value === undefined) {
                ticket.fingerprint = fingerprint;
                ticket.pending = true;
                activeReplays++;
                try {
                    ticket.value = await replayUfoScore(ticket.seed, proof);
                } finally {
                    activeReplays--;
                    ticket.pending = false;
                }
            }
            if (!acceptsScore(board, ticket.value)) return res.status(400).json({error: 'The UFO Chase run did not finish.'});
            const receipt = await platform.recordMinigameScore(boardId, runId, nftId, ticket.value, ticket.walletId);
            const flag = name => typeof receipt?.[name] === 'boolean' ? receipt[name] : null;
            return res.json({recorded:true, boardId, runId, value:ticket.value, personalBest:flag('personalBest'),
                worldRecord:flag('worldRecord'), firstRecord:flag('firstRecord'),
                pointsAwarded:[0, 5].includes(receipt?.pointsAwarded) ? receipt.pointsAwarded : null});
        }

        const value = req.body?.value;
        if (!acceptsScore(board, value)) return res.status(400).json({error: 'Invalid score.'});
        if (ticket.value !== undefined && ticket.value !== value) return res.status(409).json({error: 'This run already has a different result.'});
        ticket.value = value;
        await platform.recordMinigameScore(boardId, runId, nftId, value);
        return res.json({recorded: true});
    }, true));
}

module.exports = {installMinigameHighscores};
