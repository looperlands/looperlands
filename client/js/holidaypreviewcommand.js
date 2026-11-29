define(function () {
    function pack(text) {
        const [command, ...args] = text.trim().toLowerCase().split(/\s+/);
        if (command !== '/holiday') return undefined;
        const [value] = args;
        return args.length === 1 && (value === 'christmas' || value === 'new-year') ? value : null;
    }

    async function open(sessionId, pack) {
        const response = await fetch('/session/' + encodeURIComponent(sessionId) + '/holiday-preview', {
            method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({pack})
        });
        if (response.status === 403) throw new Error('Sign in to the game to open a holiday playtest.');
        if (response.status === 404) throw new Error('This holiday playtest is currently unavailable.');
        if (!response.ok) throw new Error('Could not open the holiday playtest.');
        const {url, ticket} = await response.json();

        const form = document.createElement('form');
        form.method = 'POST';
        form.action = url;
        const input = document.createElement('input');
        input.type = 'hidden';
        input.name = 'ticket';
        input.value = ticket;
        form.append(input);
        document.body.append(form);
        form.submit();
    }

    return {pack, open};
});
