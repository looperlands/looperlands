define(function () {
    function pack(text) {
        const [command, ...args] = text.trim().toLowerCase().split(/\s+/);
        if (command !== '/holiday') return undefined;
        const [value] = args;
        return args.length === 1 && (['christmas', 'new-year', 'off'].includes(value)) ? value : null;
    }

    async function open(sessionId, pack) {
        const response = await fetch('/session/' + encodeURIComponent(sessionId) + '/holiday-preview', {
            method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({pack})
        });
        if (response.status === 403) throw new Error('Sign in to the game to open a holiday playtest.');
        if (response.status === 404) throw new Error('This holiday playtest is currently unavailable.');
        if (!response.ok) throw new Error('Could not open the holiday playtest.');
        return (await response.json()).label;
    }

    return {pack, open};
});
