const packs = new Map([
    ['christmas', {day: 24, hour: 12, label: 'Christmas preview'}],
    ['new-year', {day: 31, hour: 20, label: 'New Year preview'}]
]);

function isHolidayCommand(text) {
    return typeof text === 'string' && /^\s*\/holiday(?:\s|$)/i.test(text);
}

function selectedHitForPreview(session, walletHit) {
    return session && Object.hasOwn(session, 'selectedHit') ? session.selectedHit : walletHit;
}

function select(player, pack, year = new Date().getUTCFullYear()) {
    if (pack === 'off') {
        player.holidayPreview = null;
        return {label: 'Holiday preview ended.'};
    }
    const mode = packs.get(pack);
    if (!mode) return null;
    if (player.holidayPreview?.pack !== pack) {
        // Carry progress and equipment between holidays, but start a fresh NPC conversation.
        const previous = player.holidayPreview?.session;
        const session = {gameData: previous?.gameData || {choices: [], quests: {}, items: {}, mobKills: {}}};
        if (previous && Object.hasOwn(previous, 'selectedHit')) session.selectedHit = previous.selectedHit;
        player.holidayPreview = {pack, date: Date.UTC(year, 11, mode.day), hour: mode.hour, session};
    }
    player.holidayPreview.startedAt = Date.now();
    return {label: mode.label + ' active for this session.'};
}

function installHolidayPreview(app, {appUrl, activePlayer}) {
    const origin = new URL(appUrl).origin;
    app.post('/session/:sessionId/holiday-preview', (req, res) => {
        res.set('Cache-Control', 'no-store');
        if (req.headers.origin !== origin) return res.sendStatus(403);
        const player = activePlayer(req.params.sessionId);
        if (!player?.hasEnteredGame || player.disconnected) return res.sendStatus(403);
        const preview = select(player, req.body?.pack);
        if (!preview) return res.sendStatus(400);
        return res.json(preview);
    });
}

function npcForPreview(world, player, kind, entityId) {
    if (!player?.hasEnteredGame || player.isDead || player.disconnected || !player.holidayPreview || entityId === undefined) return null;
    const scene = world?.scenes?.get('seasonal-content');
    const npc = scene?.previewNpc(player, entityId);
    if (npc && Number(kind) === npc.kind && Math.abs(player.x - npc.x) + Math.abs(player.y - npc.y) <= 5) return npc;
    return null;
}

module.exports = {installHolidayPreview, isHolidayCommand, npcForPreview, selectedHitForPreview};
