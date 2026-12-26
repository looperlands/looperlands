define(function () {
    function isEntrance(map, destination) {
        return map.mapId === 'burrwood' && destination.collection === 'Woodland Folk' &&
            map.scenes[599]?.contains({gridX: destination.x, gridY: destination.y});
    }

    function promptAccess(unavailable) {
        const dialog = document.createElement('dialog');
        dialog.className = 'woodland-pass';
        dialog.setAttribute('aria-labelledby', 'woodland-title');
        dialog.setAttribute('aria-describedby', 'woodland-detail');
        dialog.innerHTML = `
            <button type="button" aria-label="Close" autofocus>×</button>
            <div class="woodland-portraits" aria-hidden="true"><i></i><i></i><i></i></div>
            <h2 id="woodland-title">The Long Table</h2>
            <p id="woodland-detail"></p>
            <div class="woodland-actions">
                <a href="https://looperlands.io/woodland-folk" target="_blank" rel="noopener noreferrer">Meet the Woodland Folk ↗</a>
                <button type="button">Check again</button>
            </div>`;
        dialog.querySelector('p').textContent = unavailable
            ? 'We couldn’t check your wallet. Try again in a moment.'
            : 'To enter the clubhouse, you need a Woodland Folk avatar in your wallet. You can keep playing as your current avatar.';
        if (unavailable) dialog.querySelector('a').remove();
        dialog.querySelector('button').onclick = () => dialog.close();
        dialog.querySelector('.woodland-actions button').onclick = () => dialog.close('retry');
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

    async function check(lookup, stillHere, prompt = promptAccess) {
        while (stillHere()) {
            let owns;
            try {
                owns = await lookup();
            } catch {
                // A failed check is not an ownership denial.
            }
            if (!stillHere()) return false;
            if (owns === true) return true;
            if (!await prompt(owns !== false)) return false;
        }
        return false;
    }

    return {isEntrance, check};
});
