define(['../../shared/js/burrwood-brewing', 'burrwood-brewing'], function (Chemistry, Brewing) {
    const suggestions = [
        ['sunplum', 'alderdace'], ['acorn', 'woodmint'], ['glowmorel', 'woodmint'],
        ['bark', 'briarberry'], ['briarberry', 'pepper', 'honeycap']
    ];

    function open(journal, panel, {node, button}) {
        const {game} = journal.app;
        const book = node('div', 'journal-quests brew-notes');
        const index = node('div', 'journal-index'), tools = node('div', 'journal-quest-tools');
        const list = node('div', 'journal-quest-list'), detail = node('aside', 'journal-quest-detail brew-leaf');
        list.dataset.fgScroll = 'recipes';
        detail.dataset.fgScroll = 'formula';
        detail.setAttribute('aria-live', 'polite');
        index.append(tools, list);
        book.append(index, detail);
        panel.append(book);
        const illustration = node('div', 'brew-etching');
        illustration.setAttribute('aria-hidden', 'true');
        let data, stock, offset, closed, current, growth, tiers;
        const tabs = new Map();
        const now = () => Date.now() + offset;

        function row(title, subtitle, icon, show) {
            const entry = button('', () => {
                current?.setAttribute('aria-pressed', 'false');
                entry.setAttribute('aria-pressed', 'true');
                current = entry;
                growth = null;
                detail.replaceChildren(illustration);
                show();
                detail.scrollTop = 0;
            }, 'journal-quest');
            const caption = node('span', 'journal-quest-label');
            caption.append(node('strong', '', title), node('span', '', subtitle));
            entry.append(icon, caption);
            entry.setAttribute('aria-pressed', 'false');
            list.append(entry);
        }

        function showRecipe(entry, brew, items, saved) {
            const formula = node('div', 'brew-formula');
            for (const item of items) {
                if (formula.childElementCount) formula.append(node('span', '', '+'));
                const ingredient = node('span', 'brew-component', item.name);
                ingredient.prepend(Brewing.icon(item));
                formula.append(ingredient);
            }
            const result = node('div', 'brew-annotation');
            Brewing.result(result, brew);
            detail.append(formula, result);
            if (entry.charm) detail.append(node('p', '', 'Label · ' + stock.get(entry.charm).name));
            const kettle = () => {
                const {gridX, gridY} = game.player;
                const tile = game.map.findNearestActionTileAround(gridX, gridY, 1);
                if (tile?.action === 'lookMorelPot' && game.isNearTileAction(tile)) return tile;
            };
            if (kettle()) {
                const mix = button(saved ? 'Mix again' : 'Try at kettle', () => {
                    const tile = kettle();
                    if (!tile) return;
                    journal.close();
                    Brewing.open(game, tile, entry);
                });
                detail.append(mix);
            } else detail.append(node('p', 'brew-margin', 'Visit a kettle to mix this recipe.'));
        }

        function recipes() {
            const add = (entry, saved) => {
                const items = entry.items.map(id => stock.get(id));
                const brew = Chemistry.mix(...items);
                const icon = node('span', 'brew-drawing');
                icon.setAttribute('aria-hidden', 'true');
                row((brew.secret ? '★ ' : '') + brew.name, items.map(item => item.name).join(' + '), icon,
                    () => showRecipe(entry, brew, items, saved));
            };
            if (data.recipes.length) {
                list.append(node('p', 'brew-caption', 'My last mixtures · ' + data.recipes.length + ' / 20'));
                for (const entry of data.recipes) add(entry, true);
            }
            const starter = suggestions.filter(items =>
                !data.recipes.some(entry => entry.items.join() === items.join()));
            if (starter.length) list.append(node('p', 'brew-caption', 'From Morel’s notes'));
            for (const items of starter) add({items}, false);
        }

        function discoveries() {
            const found = data.discoveries;
            for (const {tier, entries, count} of tiers) {
                list.append(node('p', 'brew-caption', tier + ' · ' + count + ' / ' + entries.length));
                entries.forEach(({id, hint}, i) => {
                    const recipe = found[id];
                    const title = tier + ' ' + (i + 1);
                    if (recipe) {
                        const items = recipe.items.map(key => stock.get(key));
                        const brew = Chemistry.mix(...items);
                        row(brew.name, title + ' · Found', node('span', 'brew-drawing'),
                            () => showRecipe(recipe, brew, items, true));
                    } else {
                        const unknown = node('span', 'brew-question', '?');
                        row(title, 'Read clue', unknown, () => {
                            detail.append(node('h2', '', title), node('p', 'brew-clue', hint),
                                node('p', 'brew-margin', 'Bottle the mixture to record your discovery.'));
                        });
                    }
                });
            }
        }

        function plants() {
            const herbs = data.shelf.filter(item => item.group === 'Rare').sort((a, b) => b.qty - a.qty);
            list.append(node('p', 'brew-caption', 'Field notes · ' + herbs.length + ' plants'));
            for (const item of herbs) {
                row(item.name + ' ×' + item.qty, item.source, Brewing.icon(item), () => {
                    const heading = node('h2', '', item.name);
                    heading.prepend(Brewing.icon(item));
                    const habitat = node('p', 'brew-margin');
                    growth = () => {habitat.textContent = Brewing.habitat(item, now());};
                    growth();
                    detail.append(heading, habitat,
                        node('p', '', item.water ? 'Stand directly beside the floating leaves and skim them from the bank or dock.' :
                            'Step beside the bloom to pick it. Check another patch when it grows back.'),
                        node('p', 'brew-good', 'Base or partner · ' + item.property),
                        node('p', '', item.finish + ' finish · ' + Chemistry.finishes[item.finish]));
                });
            }
        }

        function turn(page) {
            journal.brewPage = page;
            book.dataset.page = page;
            for (const [name, tab] of tabs) tab.setAttribute('aria-pressed', String(name === page));
            list.replaceChildren();
            if (page === 'Plants') plants();
            else if (page === 'Discoveries') discoveries();
            else recipes();
            list.scrollTop = 0;
            list.querySelector('button').click();
        }

        async function load() {
            list.replaceChildren(node('p', 'fg-notice', 'Opening your notebook…'));
            try {
                const response = await axios.get('/session/' + encodeURIComponent(game.sessionId) + '/burrwood-brewing', {timeout: 8000});
                if (closed || game.mapId !== 'burrwood') return;
                data = response.data;
                stock = new Map(data.shelf.map(item => [item.id, item]));
                offset = data.now - Date.now();
            } catch {
                if (!closed) list.replaceChildren(node('p', 'fg-notice', 'Could not load your notes.'), button('Retry', load));
                return;
            }
            for (const page of ['Recipes', 'Plants', 'Discoveries']) {
                const tab = button(page, () => turn(page));
                tabs.set(page, tab);
                tools.append(tab);
            }
            tiers = ['Special', 'Legendary'].map(tier => {
                const entries = Chemistry.discoveries.filter(row => row.tier === tier);
                return {tier, entries, count: entries.filter(row => data.discoveries[row.id]).length};
            });
            const progress = node('div', 'brew-progress');
            const total = tiers.reduce((sum, group) => sum + group.count, 0);
            progress.append(node('span', 'brew-found', total + '/' + Chemistry.discoveries.length + ' found'));
            for (const {tier, entries, count} of tiers) {
                progress.append(node('span', '', tier + ' ' + count + '/' + entries.length));
            }
            tools.append(progress);
            turn(journal.brewPage || 'Recipes');
        }
        load();
        return {close() {closed = true;}, update() {growth?.();}};
    }
    return {open};
});
