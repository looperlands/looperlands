(function () {
    function endpoint(boardId) {
        const sessionId = new URLSearchParams(window.location.search).get('sessionId');
        if (!sessionId) throw new Error('An active Looper is required.');
        return '/session/' + encodeURIComponent(sessionId) + '/highscores/' + encodeURIComponent(boardId);
    }

    async function request(url, method = 'GET', body, signal) {
        const response = await fetch(url, {
            method, credentials: 'same-origin', cache: 'no-store', signal,
            headers: body ? {'Content-Type': 'application/json'} : {},
            body: body && JSON.stringify(body)
        });
        if (!response.ok) throw Object.assign(new Error('Highscores are unavailable.'), {status: response.status});
        return response.json();
    }

    function node(tag, text, className) {
        const el = document.createElement(tag);
        if (text !== undefined) el.textContent = text;
        if (className) el.className = className;
        return el;
    }

    function scoreText(value, board, difficulty) {
        const label = {beginner: 'Beginner', normal: 'Normal', expert: 'Expert'};
        const amount = (value / (board.scale || 1)).toLocaleString(undefined, {maximumFractionDigits: 3});
        const unit = value === 1 && board.singularUnit ? board.singularUnit : board.unit;
        const score = unit === '×' ? amount + '×' : amount + ' ' + unit;
        return Object.hasOwn(label, difficulty) ? score + ' · ' + label[difficulty] : score;
    }

    function render(body, {board, personalBest, entries}, boardId) {
        const showDifficulty = /^piano[.]song-(?:0|[1-9][0-9]*)-v1$/.test(boardId);
        const displayScore = entry => scoreText(entry.value, board, showDifficulty ? entry.difficulty : undefined);
        body.replaceChildren(node('h3', board.name), node('p', board.metric, 'll-score-metric'),
            node('small', board.source === 'replay' ? 'New runs verified by server' : board.source === 'client' ? 'Client-reported' : 'Server-scored'));
        body.append(node('p', personalBest
            ? 'Personal best · #' + personalBest.rank + ' · ' + displayScore(personalBest)
            : 'Complete a ranked run to set your personal best.', 'll-score-best'));
        if (!entries.length) {
            body.append(node('p', 'No scores yet.'));
            return;
        }
        const table = node('table');
        const headings = table.createTHead().insertRow();
        for (const label of ['Rank', 'Looper', 'Score']) headings.append(node('th', label));
        const rows = table.createTBody();
        for (const entry of entries) {
            const row = rows.insertRow();
            if (entry.isMe) row.className = 'll-score-you';
            row.append(node('td', '#' + entry.rank), node('td', entry.name + (entry.isMe ? ' (you)' : '')),
                node('td', displayScore(entry)));
        }
        body.append(table);
    }

    let currentDialog;
    async function open(boardId) {
        currentDialog?.close();
        const dialog = node('dialog', undefined, 'game-panel ll-highscores');
        dialog.gamepadSession = {
            handleGamepad(button, down) {
                if (!down) return;
                if (button === 'b') dialog.close();
                if (button === 'a') (body.querySelector('button') || close).click();
                if (button === 'up' || button === 'down') dialog.scrollTop += button === 'up' ? -96 : 96;
            }
        };
        currentDialog = dialog;
        dialog.dataset.board = boardId;
        dialog.setAttribute('aria-label', 'Global highscores');
        const header = node('header');
        const close = node('button', 'Close', 'game-button');
        close.type = 'button';
        close.addEventListener('click', () => dialog.close());
        header.append(node('h2', 'Global highscores', 'game-panel-title'), close);
        const body = node('section', 'Loading scores…');
        body.setAttribute('aria-live', 'polite');
        dialog.append(header, body);
        dialog.addEventListener('close', () => {
            if (currentDialog === dialog) currentDialog = null;
            dialog.remove();
        }, {once: true});
        for (const type of ['keydown', 'keyup', 'pointerdown', 'pointerup', 'click']) {
            dialog.addEventListener(type, event => event.stopPropagation());
        }
        document.body.append(dialog);
        dialog.showModal();
        try {
            const data = await request(endpoint(boardId));
            if (dialog.open) render(body, data, boardId);
        } catch {
            if (!dialog.open) return;
            body.replaceChildren(node('p', 'Scores are temporarily unavailable.'));
            const retry = node('button', 'Try again', 'game-button game-button-primary');
            retry.addEventListener('click', () => open(boardId));
            body.append(retry);
        }
    }

    async function finishReplay(boardId, runId, replay) {
        const url = endpoint(boardId) + '/runs/' + encodeURIComponent(runId);
        for (let attempt = 0; ; attempt++) {
            try {
                return await request(url, 'PUT', {replay});
            } catch (error) {
                const status = error.status;
                if (attempt >= 2 || (status && status < 500 && status !== 408 && status !== 429)) throw error;
                // A busy verifier or lost acknowledgement can be retried on the same ticket.
                await new Promise(resolve => setTimeout(resolve, 400 * (attempt + 1)));
            }
        }
    }

    async function startSeededRun(boardId, body) {
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 3500);
        try {
            return await request(endpoint(boardId) + '/runs', 'POST', body, controller.signal);
        } finally {
            clearTimeout(timeout);
        }
    }

    window.LooperHighscores = {
        open,
        close(boardId) {
            if (currentDialog?.dataset.board === boardId) currentDialog.close();
        },
        async startRun(boardId) {
            return (await request(endpoint(boardId) + '/runs', 'POST')).runId;
        },
        finishPinballRun: finishReplay,
        finishUfoRun: finishReplay,
        startUfoRun: (boardId, version) => startSeededRun(boardId, {ufoReplay: version}),
        startMidwayRun: boardId => startSeededRun(boardId),
        finishMidwayRun: finishReplay,
        async finishRun(boardId, runId, value) {
            return request(endpoint(boardId) + '/runs/' + encodeURIComponent(runId), 'PUT', {value});
        }
    };
})();
