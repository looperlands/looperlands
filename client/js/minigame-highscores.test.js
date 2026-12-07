const fs = require('fs');
const path = require('path');
const vm = require('vm');

function scoreboard(fetch) {
    const window = {location: {search: '?sessionId=session-1'}};
    vm.runInNewContext(fs.readFileSync(path.join(__dirname, 'minigame-highscores.js'), 'utf8'), {
        window, URLSearchParams, fetch, setTimeout: callback => callback()
    });
    return window.LooperHighscores;
}

const board = 'pinball.dragonforge';
const replay = {version: 1, ticks: 900, inputs: [[0, 'P+'], [70, 'P-']]};
const receipt = {recorded: true, pointsAwarded: 5};

test('a busy verifier and a lost response retry the same replay and return the confirmed reward', async () => {
    const fetch = jest.fn().mockResolvedValueOnce({ok: false, status: 429})
        .mockRejectedValueOnce(new TypeError('Connection interrupted'))
        .mockResolvedValueOnce({ok: true, json: async () => receipt});
    await expect(scoreboard(fetch).finishPinballRun(board, 'run-1', replay)).resolves.toEqual(receipt);
    expect(fetch).toHaveBeenCalledTimes(3);
    const first = fetch.mock.calls[0];
    expect(first).toEqual(['/session/session-1/highscores/' + board + '/runs/run-1',
        expect.objectContaining({method: 'PUT', body: JSON.stringify({replay})})]);
    expect(fetch.mock.calls[1]).toEqual(first);
    expect(fetch.mock.calls[2]).toEqual(first);
});

test.each([[400, 1], [401, 1], [404, 1], [409, 1], [503, 3]])(
    'a rejected pinball score with HTTP %i is attempted %i time(s)', async (status, attempts) => {
        const fetch = jest.fn().mockResolvedValue({ok: false, status});
        await expect(scoreboard(fetch).finishPinballRun(board, 'run-1', replay)).rejects.toMatchObject({status});
        expect(fetch).toHaveBeenCalledTimes(attempts);
    }
);
