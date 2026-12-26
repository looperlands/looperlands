(() => {
    const status = document.getElementById('status');
    const filter = document.getElementById('find');
    const stages = document.getElementById('stages');
    const nav = document.querySelector('nav');
    let busy = false;

    function message(text, error = false) {
        status.textContent = text;
        status.classList.toggle('error', error);
    }

    async function launch(stage, button) {
        if (busy) return;
        const tab = window.open('about:blank', 'burrwood-test');
        if (!tab) return message('Allow pop-ups to launch a stage.', true);
        busy = true;
        button.textContent = 'Starting…';
        try {
            const response = await fetch('/local/api/session', {
                method: 'POST', headers: {'Content-Type': 'application/json'},
                body: JSON.stringify({burrwoodStage: stage.id}), signal: AbortSignal.timeout(30000)
            });
            const result = await response.json();
            if (!response.ok || !result.url) throw new Error(result.error || 'Could not start this stage.');
            const url = new URL(result.url, location.origin);
            if (url.hostname !== location.hostname || url.protocol !== location.protocol) throw new Error('Expected the local game address.');
            tab.location.replace(url.href);
            tab.focus();
            message('Opened ' + stage.label + '. Return here to jump to another stage.');
        } catch (error) {
            tab.close();
            message(error.message, true);
            status.scrollIntoView({block: 'nearest'});
        } finally {
            busy = false;
            button.textContent = 'Launch';
        }
    }

    function show(rows) {
        const groups = new Map();
        for (const stage of rows) {
            if (!groups.has(stage.group)) {
                const section = document.createElement('section');
                section.id = 'group-' + groups.size;
                const heading = document.createElement('h2');
                heading.textContent = stage.group;
                const link = document.createElement('a');
                link.href = '#' + section.id;
                link.textContent = stage.group;
                link.onclick = () => { filter.value = ''; filter.dispatchEvent(new Event('input')); };
                nav.append(link);
                section.append(heading);
                stages.append(section);
                groups.set(stage.group, section);
            }
            const row = document.createElement('div');
            row.className = 'row';
            const name = document.createElement('strong');
            name.textContent = stage.label;
            const location = document.createElement('small');
            location.textContent = [stage.x + ', ' + stage.y, stage.time || '11:00', stage.y >= 732 ? 'Doors open' : 'Normal gates'].join(' · ');
            name.append(location);
            const description = document.createElement('span');
            description.textContent = stage.check;
            const button = document.createElement('button');
            button.className = 'primary';
            button.textContent = 'Launch';
            button.setAttribute('aria-label', 'Launch ' + stage.label);
            button.onclick = () => launch(stage, button);
            row.append(name, description, button);
            groups.get(stage.group).append(row);
        }
        filter.oninput = () => {
            const search = filter.value.trim().toLowerCase();
            let count = 0;
            for (const [label, section] of groups) {
                for (const row of section.querySelectorAll('.row')) {
                    row.hidden = !(label + ' ' + row.textContent).toLowerCase().includes(search);
                    if (!row.hidden) count++;
                }
                section.hidden = !section.querySelector('.row:not([hidden])');
            }
            message(count + ' stages · Quest steps and items are prepared automatically.');
        };
        filter.oninput();
    }

    fetch('/local/api/catalog').then(response => response.json()).then(data => {
        if (!data.burrwoodStages?.length) throw new Error('Start the local game with Burrwood loaded, then reload this page.');
        show(data.burrwoodStages);
    }).catch(error => message(error.message, true));
})();
