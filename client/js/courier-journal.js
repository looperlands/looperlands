define(['couriers-worker', 'courier-trail'], function ({office}, Trail) {
    function element(tag, style, text) {
        const node = document.createElement(tag);
        node.className = style;
        if (text) node.textContent = text;
        return node;
    }

    function open(journal, detail, quest) {
        const {game} = journal.app;
        const earned = quest.status === 'COMPLETED';
        const stops = quest.objectives.filter(row => row.id.startsWith('bag-')).map(bag => {
            const id = bag.id.slice(4);
            const [place, clue] = bag.label.split(' · ');
            const letter = quest.objectives.find(row => row.id === 'letter-' + id);
            return {id, place, clue, letter: letter.label, found: bag.done, delivered: earned || letter.done};
        });
        const count = stops.filter(stop => stop.delivered).length;
        const full = count === stops.length;
        const heading = element('header', 'courier-title');
        heading.append(element('h2', '', quest.name), element('span', '', count + ' / ' + stops.length + ' stamps'));
        const map = element('div', 'journal-illustration');
        map.dataset.scene = 'couriers';
        const note = element('section', 'courier-note');
        note.setAttribute('aria-live', 'polite');
        detail.classList.add('courier-book');
        detail.append(heading, map, note);

        function select(stop) {
            for (const tile of map.children) tile.setAttribute('aria-pressed', String(tile.dataset.stop === stop.id));
            const state = stop.delivered ? 'Delivered' : stop.found ? 'Letter' : 'Lost bag';
            const clue = stop.found ? '“' + stop.letter + '”' : stop.clue;
            note.replaceChildren(element('strong', '', stop.place + ' · ' + state), element('p', '', clue));
            if (!stop.delivered) note.append(element('span', '', stop.found ?
                'Talk to the recipient. Other villagers can help.' : 'Pick a stamp to read another route.'));
        }

        stops.forEach((stop, i) => {
            const tile = element(full ? 'span' : 'button', 'courier-stamp');
            tile.dataset.stop = stop.id;
            tile.style.backgroundPosition = (i % 4) * 100 / 3 + '% ' + Math.floor(i / 4) * 50 + '%';
            if (!full) {
                tile.type = 'button';
                tile.dataset.fgFocus = 'stamp-' + stop.id;
                tile.setAttribute('aria-label', stop.place + (stop.delivered ? ', delivered' : stop.found ? ', letter' : ', lost bag'));
                tile.addEventListener('click', () => select(stop));
                if (!stop.delivered) {
                    tile.dataset.state = stop.found ? 'held' : 'lost';
                    tile.append(element('span', 'stamp-number', String(i + 1).padStart(2, '0')));
                }
            }
            map.append(tile);
        });

        if (!full) {
            select(stops.find(stop => stop.found && !stop.delivered) || stops.find(stop => !stop.delivered));
        } else if (!earned) {
            const repairs = quest.objectives.filter(row => row.id.startsWith('fit-') && row.done).length;
            const next = quest.objectives.find(row => !row.done);
            note.append(element('strong', '', office.place + ' · ' + repairs + ' / 4 repairs'),
                element('p', '', next.label), element('span', '', office.clue));
        } else {
            const toggle = element('button', 'courier-toggle');
            toggle.type = 'button';
            toggle.dataset.fgFocus = 'courier-trail';
            function sync() {
                const enabled = Trail.enabled(game);
                toggle.textContent = enabled ? 'Letter trail on' : 'Letter trail off';
                toggle.setAttribute('aria-pressed', String(enabled));
            }
            toggle.addEventListener('click', () => {
                Trail.setEnabled(game, !Trail.enabled(game));
                sync();
            });
            sync();
            note.append(element('strong', '', 'Courier’s Boots'), element('p', '', '+5% movement speed on every map'), toggle);
        }
    }
    return {open};
});
