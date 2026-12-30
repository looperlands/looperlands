define(function () {
    const site = 'https://looperlands.io/relay-07';

    function isEntrance(map, destination) {
        return map.mapId === 'relaygate' && destination.map === 'relayfactory' && destination.collection === 'Relay-07';
    }

    function element(tag, text, className) {
        const node = document.createElement(tag);
        if (className) node.className = className;
        if (text) node.textContent = text;
        return node;
    }

    // The native modal keeps keyboard focus and pointer input off the game.
    function showPanel({title, text, link, retry}) {
        const dialog = element('dialog', '', 'relay-pass');
        dialog.setAttribute('aria-labelledby', 'relay-pass-title');
        dialog.setAttribute('aria-describedby', 'relay-pass-detail');
        const close = element('button', '×', 'relay-pass-close');
        close.setAttribute('aria-label', 'Close');
        close.autofocus = true;
        close.onclick = () => dialog.close();
        const art = element('div', '', 'relay-pass-art');
        art.append(element('span', 'M  /  LINE 07'));
        const body = element('section');
        const heading = element('h2', title);
        heading.id = 'relay-pass-title';
        const detail = element('p', text);
        detail.id = 'relay-pass-detail';
        body.append(heading, detail);
        const actions = element('div', '', 'relay-pass-actions');
        if (link) {
            const anchor = element('a', link + ' ↗');
            anchor.href = site;
            anchor.target = '_blank';
            anchor.rel = 'noopener noreferrer';
            actions.append(anchor);
        }
        const secondary = element('button', retry || 'Back');
        secondary.onclick = () => dialog.close(retry ? 'retry' : '');
        actions.append(secondary);
        body.append(actions);
        dialog.append(close, art, body);
        for (const type of ['keydown', 'keyup', 'pointerdown', 'pointerup', 'click', 'touchstart', 'touchend']) {
            dialog.addEventListener(type, event => event.stopPropagation());
        }
        document.body.append(dialog);
        return new Promise(resolve => {
            dialog.onclose = () => {
                dialog.remove();
                resolve(dialog.returnValue === 'retry');
            };
            dialog.showModal();
        });
    }

    function promptAccess(unavailable) {
        return showPanel(unavailable ? {
            title: 'Scanner offline',
            text: 'The factory couldn’t check your wallet. Try again in a moment.',
            retry: 'Try again'
        } : {
            title: 'Relay-07 required',
            text: 'You need a Relay-07 to enter the factory. Look for the 07 machine at the left end of the platform.',
            link: 'View Relay-07',
            retry: 'Check again'
        });
    }

    function openKiosk() {
        return showPanel({
            title: 'Relay-07 terminal',
            text: 'A Relay-07 unlocks the factory and its research labs. Once you have one, cross the bridge to Gate A.',
            link: 'Buy Relay-07'
        });
    }

    // The visible machine is three tiles tall. Its two solid feet own the interaction.
    function kioskAt(map, x, y) {
        for (let offset = 0; offset < 3; offset++) {
            const tile = map.findNearestActionTileAround(x, y + offset, 0);
            if (tile?.action === 'relay_kiosk') return tile;
        }
    }

    async function check(lookup, stillHere, prompt = promptAccess) {
        while (stillHere()) {
            let result;
            try {
                result = await lookup();
            } catch {
                result = undefined;
            }
            if (!stillHere()) return false;
            if (result === true) return true;
            if (!await prompt(result !== false)) return false;
        }
        return false;
    }

    return {isEntrance, check, openKiosk, kioskAt};
});
