define(['burrwoodsky-worker', 'worldtime-worker', 'photostore'], function (Sky, WorldTime, PhotoStore) {
    const chapters = ['Places', 'Light', 'Groups', 'Encounters'];
    const pageSize = 4;
    function element(tag, style, text) {
        const node = document.createElement(tag);
        node.className = style;
        if (text) node.textContent = text;
        return node;
    }

    function button(text, key, action) {
        const node = element('button', 'sky-button', text);
        node.type = 'button';
        node.dataset.fgFocus = 'sky-' + key;
        node.addEventListener('click', action);
        return node;
    }

    function sketch(index) {
        const paper = element('span', 'sky-sketch');
        paper.setAttribute('aria-hidden', 'true');
        paper.style.backgroundPosition = (index % 4) * 100 / 3 + '% ' + Math.floor(index / 4) * 100 / 3 + '%';
        return paper;
    }

    function clock(time) {
        const minute = WorldTime.minuteOfDay(time);
        return [Math.floor(minute / 60), minute % 60].map(n => String(n).padStart(2, '0')).join(':');
    }

    // Tracing paper is outside the canvas so it never appears on a saved print.
    function pin(journal, index) {
        journal.skyOverlay?.remove();
        const {game} = journal.app;
        const scene = Sky.scenes[index], box = Sky.boxes[scene.id];
        const tracing = sketch(index);
        tracing.classList.add('sky-overlay');
        document.body.append(tracing);
        let frame;
        function remove() {
            cancelAnimationFrame(frame);
            tracing.remove();
            journal.skyOverlay = null;
        }
        function position() {
            const sky = game.worldAmbience?.config?.sky;
            if (!sky?.active || sky.done.includes(scene.id) || !game.started || game.player?.isDead || game.mapId !== 'burrwood') {
                remove();
                return;
            }
            const x = (scene.x + .5) * 16 + box.x, y = (scene.y + .5) * 16 + box.y;
            const start = game.renderer.getScreenPosition(x - box.width / 2, y - box.height / 2);
            const end = game.renderer.getScreenPosition(x + box.width / 2, y + box.height / 2);
            Object.assign(tracing.style, {left: start.x + 'px', top: start.y + 'px',
                width: end.x - start.x + 'px', height: end.y - start.y + 'px'});
            frame = requestAnimationFrame(position);
        }
        journal.skyOverlay = {index, remove};
        position();
        journal.close();
    }

    function open(journal, detail, quest) {
        const {game, christmasPostcards} = journal.app;
        const entries = Sky.scenes.map(scene => quest.objectives.find(row => row.id === scene.id));
        const count = entries.filter(row => row.done).length;
        const first = entries.findIndex(row => !row.done);
        let index = journal.skySelection ?? Math.max(0, first);
        const title = element('header', 'sky-title');
        title.append(element('h2', '', quest.name), element('span', '', count + ' / ' + entries.length));
        const forecast = element('div', 'journal-illustration');
        forecast.dataset.scene = 'sky';
        const navigation = element('div', 'sky-tabs'), strip = element('div', 'sky-strip');
        const caption = element('section', 'sky-caption'), actions = element('div', 'sky-actions');
        detail.classList.add('sky-notebook');
        detail.append(title, forecast, navigation, strip, caption, actions);
        function update() {
            const now = game.getWorldTime(), weather = game.worldAmbience?.config?.sky?.forecast;
            const parts = ['Burrwood ' + clock(now)];
            for (const [type, name] of [['rain', 'Rain'], ['snow', 'Snow']]) {
                const window = weather?.[type];
                if (window && window.end > now) parts.push(name + (window.start <= now ? ' now' : ' ' + clock(window.start)));
            }
            forecast.textContent = parts.join('   ·   ');
        }
        const urls = [];
        let generation = 0;
        function close() {
            generation++;
            for (const url of urls) URL.revokeObjectURL(url);
            urls.length = 0;
        }
        async function restorePhotos(prints) {
            if (!prints.size) return;
            const current = generation;
            // Another device or cleared site data can leave a credited sketch without a local print.
            const photos = await PhotoStore.findSubjects(game.storage, prints.keys()).catch(() => null);
            if (!photos || generation !== current) return;
            for (const [name, blob] of photos) {
                const image = element('img', 'sky-print');
                image.alt = '';
                image.src = URL.createObjectURL(blob);
                urls.push(image.src);
                prints.get(name).append(image);
            }
        }
        function select(next) {
            journal.skySelection = index = next;
            const entry = entries[index], scene = Sky.scenes[index];
            for (const node of strip.children) node.setAttribute('aria-pressed', String(node.dataset.fgFocus === 'sky-' + scene.id));
            const sky = game.worldAmbience?.config?.sky;
            const pending = sky?.active && game.mapId === 'burrwood' && !entry.done;
            const prep = scene.preps[sky?.preparations[scene.id] || 0];
            caption.replaceChildren(element('strong', '', (entry.done ? '✓ ' : '') + entry.photoName),
                element('p', '', quest.readyToReport || quest.status === 'COMPLETED' ? quest.desc : entry.label));
            if (pending && prep) caption.append(element('p', 'sky-next', 'E · ' + prep.label));
            if (pending && !prep) caption.append(element('p', 'sky-next', scene.preps.length ?
                'P · Watch for the pose. Your preparations are saved.' : 'P · Take a photograph'));
            actions.replaceChildren();
            if (journal.skyOverlay?.index === index) {
                actions.append(button('Unpin sketch', 'pin', () => { journal.skyOverlay?.remove(); select(index); }));
            } else if (pending) actions.append(button('Pin sketch', 'pin', () => pin(journal, index)));
            if (christmasPostcards?.available) actions.append(button('My panorama', 'album', () => {
                const opener = journal.returnFocus || christmasPostcards.trigger;
                journal.close();
                christmasPostcards.openAlbum(opener, true);
            }));
        }
        function showPage(page, selected) {
            close();
            strip.replaceChildren();
            Array.from(navigation.children).forEach((tab, i) => tab.setAttribute('aria-pressed', String(i === page)));
            const start = page * pageSize, prints = new Map();
            for (let i = start; i < start + pageSize; i++) {
                const row = entries[i], print = button('', Sky.scenes[i].id, () => select(i));
                print.setAttribute('aria-label', row.photoName + (row.done ? ' · Taken' : ' · To find'));
                print.title = row.photoName;
                print.append(sketch(i));
                if (row.done) {
                    print.classList.add('sky-taken');
                    prints.set(row.photoName, print);
                }
                strip.append(print);
            }
            select(selected ?? start);
            void restorePhotos(prints);
        }
        chapters.forEach((name, i) => navigation.append(button(name, 'page-' + i, () => showPage(i))));
        update();
        showPage(Math.floor(index / pageSize), index);
        return {update, close};
    }
    return {open};
});
