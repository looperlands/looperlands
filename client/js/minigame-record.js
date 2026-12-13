(function (root) {
    'use strict';
    const names = new Map([
        ['bowling.tenpin-solo-v1','Nexus Bowling · Solo'],
        ['darts.nexus-nine','Nexus Darts · Nexus Nine'],
        ['turtlesurfer.precision','Turtle Surfer'],
        ['spaceowls.classic','Space Owls'],
        ['ufochase.classic','Duckville UFO Chase'],
        ['penguinglide.fewest-moves','Penguin Glide'],
        ['pocketpool.solo','Pocket Pool · Solo'],
        ['pocketpool.cpu','Pocket Pool · vs CPU'],
        ['pocketpool.duel','Pocket Pool · Two players'],
        ['skeeball.nexus','Skee-Ball'],
        ['crossing.nexus','Rush Crossing'],
        ['duckshot.nexus','Duck Snap'],
        ['pinball.dragonforge','Dragonforge'],
        ['pinball.lunaria-orbit','Lunaria Orbit'],
        ['pinball.nexus-undertow','Nexus Undertow']
    ]);
    const pianoBoard = /^piano\.song-(?:0|[1-9][0-9]*)-v1$/;
    const labels = {personal:'New personal best!', first:'First world record!', world:'New world record!'};
    const seen = new Set();
    let current;

    // Title and reward are independent. A score or a #1 rank is not an award.
    function result(receipt, context) {
        const {boardId, runId, value} = context;
        if (!receipt || !(names.has(boardId) || pianoBoard.test(boardId)) ||
            typeof runId !== 'string' || !runId || runId.length > 128 || !Number.isSafeInteger(value) || value < 0 ||
            (receipt.runId !== undefined && receipt.runId !== runId) ||
            (receipt.boardId !== undefined && receipt.boardId !== boardId) ||
            (receipt.value !== undefined && receipt.value !== value)) return null;

        const oldPinballAward = boardId.startsWith('pinball.') && receipt.pointsAwarded === 5 &&
            receipt.worldRecord == null && receipt.firstRecord == null;
        const kind = receipt.firstRecord === true ? 'first' : receipt.worldRecord === true || oldPinballAward ? 'world' :
            receipt.personalBest === true ? 'personal' : null;
        if (!kind) return null;
        const award = kind === 'world' && receipt.pointsAwarded === 5;
        const title = context.title || names.get(boardId) || 'Nexus Grand';
        const unit = boardId === 'penguinglide.fewest-moves' ? 'moves' :
            boardId.startsWith('pocketpool.') ? (value === 1 ? 'ball' : 'balls') : 'points';
        return {kind, award, title, score:value.toLocaleString() + ' ' + unit};
    }

    function node(tag, className, text) {
        const el = root.document.createElement(tag);
        el.className = className;
        if (text !== undefined) el.textContent = text;
        return el;
    }

    function dismiss(scope) {
        if (!current || (scope && scope !== current.scope)) return;
        root.clearTimeout(current.timer);
        current.banner.remove();
        current = null;
    }

    function show(receipt, context) {
        const data = result(receipt, context);
        if (!data) return false;
        const {runId, scope = root.document.body} = context;
        if (!scope.isConnected || (scope.tagName === 'DIALOG' && !scope.open)) return false;
        if (seen.has(runId)) return true; // The globally unique run may be presented only once.
        seen.add(runId);
        if (seen.size > 256) seen.delete(seen.values().next().value);
        dismiss();
        const banner = node('aside', 'll-record');
        banner.dataset.kind = data.kind;
        banner.toggleAttribute('data-reduced', context.reduced === true);
        banner.setAttribute('role', 'status');
        banner.setAttribute('aria-live', 'polite');
        banner.setAttribute('aria-atomic', 'true');
        if (typeof banner.showPopover === 'function') banner.setAttribute('popover', 'manual');
        scope.append(banner);
        if (banner.hasAttribute('popover')) banner.showPopover();
        const medal = node('i', 'll-record-medal');
        medal.setAttribute('aria-hidden', 'true');
        const text = node('div', 'll-record-text');
        banner.append(medal, text);
        text.append(node('strong','ll-record-title',labels[data.kind]),
            node('small','ll-record-score',data.title + ' · ' + data.score));
        if (data.award) text.append(node('b','ll-record-points','+5 Daily Points'));
        const timer = root.setTimeout(() => dismiss(scope), 5500);
        current = {scope, banner, timer};
        return true;
    }

    const api = {show, dismiss, result, pianoBoard};
    if (typeof module === 'object' && module.exports) module.exports = api;
    else root.LooperRecords = api;
})(typeof window === 'undefined' ? globalThis : window);
