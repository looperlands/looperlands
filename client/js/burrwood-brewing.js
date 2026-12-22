define(['../../shared/js/burrwood-brewing', 'burrwood-brew-sounds', 'burrwood-botanicals'], function (Chemistry, play, Botanicals) {
    const rows = ['bottle', 'spark', 'clover', 'ripple', 'firefly', 'thorn', 'moon', 'soot', 'honey', 'ember'];
    const labels = {
        hpRegen: 'regeneration', meleeDamageTaken: 'melee damage taken', meleeDamageDealt: 'melee damage',
        rangedDamageDealt: 'ranged damage', attackRate: 'attack speed', stealth: 'stealth', xp: 'XP',
        hate: 'aggro', targetWidth: 'fishing target size'
    };
    const tips = [
        'The rarest ingredient sets the strength, even in the finish slot.',
        'Mix Sunplum with Alder dace for rarer catches. Reel carefully!',
        'Skim a Foamflower from the Stump Square riverbank for an easier catch.',
        'Honeycap can hold two rivals together.',
        'Use Kiln Gin as a finish for a dangerous kick.',
        ...Chemistry.discoveries.map(entry => entry.hint)
    ];
    function describe(stat, n) {
        if (stat === 'rareCatch') return n + '% chance to roll twice and hook the rarer catch';
        if (stat === 'extraDrop') return n + '% chance to retry an empty drop for provisions';
        if (stat === 'reflect') return 'Return ' + n + '% melee damage to ordinary mobs';
        if (stat === 'forageRadius') return 'Light up ripe plants within ' + n + ' tiles';
        return (n > 0 ? '+' : '') + n + '% ' + labels[stat];
    }

    function sprite(fx) {
        const node = document.createElement('span');
        node.className = 'brew-sprite';
        node.style.backgroundPositionY = rows.indexOf(fx) * 100 / (rows.length - 1) + '%';
        node.setAttribute('aria-hidden', 'true');
        return node;
    }

    function icon(item) {
        if (item.group === 'Rare') return Botanicals.icon(item.row);
        const image = document.createElement('img');
        image.src = 'img/1/' + item.sprite + '.png';
        image.alt = item.name;
        return image;
    }

    function button(container, label, action, selected) {
        const node = document.createElement('button');
        node.textContent = label;
        if (selected !== undefined) node.setAttribute('aria-pressed', String(selected));
        node.onclick = action;
        container.append(node);
        return node;
    }

    function note(parent, text, tone = '') {
        const line = document.createElement('div');
        line.className = tone;
        line.textContent = text;
        parent.append(line);
    }

    function result(parent, brew) {
        note(parent, (brew.secret ? '★ ' : '') + brew.name + ' · ' + (brew.surge || brew.seconds) + 's', 'brew-name');
        if (brew.potency) note(parent, potencyLabel(brew.potency) + ' infusion', 'brew-margin');
        const discovery = {
            ghost: 'Turn ghostly beneath the moon.',
            river: 'Mark legendary fishing piers within 14 tiles.',
            bloom: 'Double regen for a companion within 6 tiles at first sip.',
            skipper: 'Look like an Acorn Skipper.'
        }[brew.secret];
        if (discovery) note(parent, discovery);
        for (const [stat, n] of Object.entries(brew.stats)) {
            note(parent, describe(stat, n), Chemistry.beneficial(stat, n) ? 'brew-good' : 'brew-bad');
        }
        if (brew.fatigue) note(parent, 'Then ' + brew.fatigue + '% attack speed for ' + (brew.seconds - brew.surge) + 's', 'brew-bad');
        if (brew.warning || brew.blocked) note(parent, brew.blocked || brew.warning, 'brew-bad');
    }

    function pop(game, node, keyframes, duration) {
        if (!game.app.settings.getReducedMotion()) node.animate(keyframes, {duration, easing: 'ease-out'});
    }

    function potencyLabel(potency) {
        return potency === 2 ? 'Very rare' : 'Rare';
    }

    function habitat(item, now) {
        const remaining = Math.ceil((item.readyAt - now) / 60000);
        const rarity = potencyLabel(item.potency);
        const delay = minutes => minutes % 60 === 0 ? minutes / 60 + 'h' : minutes + 'm';
        const time = remaining > 0 ? 'New patch in ' + delay(remaining) : 'Regrows elsewhere in ' + delay(item.minutes);
        return rarity + (item.water ? ' water plant' : '') + ' · ' + item.source + ' · ' + time;
    }

    function open(game, tile, recipe) {
        if (game.mapId !== 'burrwood' || !game.player || game.player.isDead || document.querySelector('.brew-lab[open]')) return;
        const {player, sessionId} = game;
        const url = '/session/' + encodeURIComponent(sessionId) + '/burrwood-brewing';
        const dialog = document.createElement('dialog');
        dialog.className = 'midnight-kitchen brew-lab';
        dialog.setAttribute('aria-label', 'Morel’s Kettle');
        dialog.innerHTML = `
            <header><span class="cook"></span><div><small>Burrwood</small><h2>Morel’s Kettle</h2></div>
                <button class="exit" aria-label="Close">×</button></header>
            <nav></nav>
            <div class="brew-body"></div>
            <p class="brew-message" role="status">Opening your satchel…</p>`;
        const find = selector => dialog.querySelector(selector);
        const message = find('.brew-message'), body = find('.brew-body');
        let page = tile ? 'Mix' : 'Satchel', stock, state, pending = false, offset = 0;
        let selection = recipe?.items.slice() || [], slot = recipe ? 2 : 0, group = 'In bag', charm = recipe?.charm;
        const live = () => game.player === player && game.mapId === 'burrwood' && !player.isDead &&
            !game.mapTransition?.active && !game.disconnected && game.sessionId === sessionId &&
            (!tile || game.isNearTileAction(tile));
        const getBrew = row => Chemistry.mix(...row.items.map(key => stock.get(key)));
        // Redrawing removes the clicked button. Keep native dialog focus so
        // Escape and movement keys cannot fall through to the game menu.
        function keepFocus() {
            if (!dialog.contains(document.activeElement)) find('.exit').focus({preventScroll: true});
        }
        const remaining = () => Math.max(0, Math.ceil((state.readyAt - Date.now() - offset) / 1000));
        let tipIndex = Math.floor(Math.random() * tips.length);
        const tip = () => tips[tipIndex++ % tips.length];
        function close() {
            clearInterval(watch);
            dialog.close();
            dialog.remove();
            if (tile && live()) game.showTileActionBubble(tile, tile.inspection);
        }
        function tick() {
            if (!live()) return close();
            if (!state || pending) return;
            for (const drink of dialog.querySelectorAll('.drink')) {
                const seconds = remaining();
                drink.disabled = seconds > 0;
                drink.textContent = seconds ? 'Wait ' + seconds + 's' : 'Drink';
            }
        }
        const watch = setInterval(tick, 250);
        find('.exit').onclick = close;
        dialog.oncancel = e => {e.preventDefault(); close();};
        for (const event of ['click', 'mousemove', 'touchstart', 'touchmove', 'keydown', 'keyup']) {
            dialog.addEventListener(event, e => e.stopPropagation());
        }
        game.keyboardHandler?.handleBlur();
        document.body.append(dialog);
        dialog.showModal();

        async function request(action, input) {
            if (!live() || pending) return;
            pending = true;
            body.inert = true;
            keepFocus();
            if (action) message.textContent = action === 'bottle' ? 'Sealing the bottle…' : 'Uncorking…';
            let data;
            try {
                const response = action ? await axios.post(url, {revision: state.revision, action, ...input}, {timeout: 10000}) :
                    await axios.get(url, {timeout: 8000});
                data = response.data;
                if (game.sessionId === sessionId && game.player === player) {
                    if (action === 'bottle') game.tileActions?.refreshInventory();
                    if (action) game.app.refreshConsumableHud?.();
                }
            } catch (error) {
                if (error.response?.status === 409) data = error.response.data;
            } finally {
                pending = false;
                body.inert = false;
            }
            if (!dialog.open || !live()) return;
            if (!data?.shelf) {
                find('nav').replaceChildren();
                body.replaceChildren();
                message.textContent = 'Could not confirm your satchel. Check it before trying again.';
                button(body, 'Check satchel', () => request());
                return;
            }
            const found = action === 'bottle' && !data.error && Chemistry.discoveries.find(entry =>
                data.discoveries[entry.id] && !state.discoveries[entry.id]);
            state = data;
            offset = data.now - Date.now();
            stock = new Map(data.shelf.map(item => [item.id, item]));
            if (data.error) message.textContent = data.error;
            else if (action === 'drink') {
                play(game, 'sip');
                close();
                return;
            } else if (action === 'bottle') {
                const name = getBrew(data.bottles.at(-1)).name;
                play(game, found ? 'discovery' : 'cork');
                selection = [];
                charm = null;
                slot = 0;
                page = 'Satchel';
                message.textContent = found ? '★ ' + found.tier + ' discovery · ' + name + ' · ' + totalFound() + ' in your notebook!' :
                    name + ' bottled! Open the flask on your HUD to drink later.';
            } else message.textContent = recipe ? 'Check your supplies before bottling.' :
                tile ? tip() : 'One brew at a time · 90s between drinks';
            draw();
            if (action === 'bottle' && !data.error) {
                const row = body.lastElementChild;
                row.scrollIntoView({block: 'nearest'});
                pop(game, row, [{transform: 'translateY(-18px) scale(.92)'}, {transform: 'scale(1.025)'}, {transform: 'none'}], 420);
                if (!game.app.settings.getReducedMotion()) celebrate(row);
            }
        }

        function celebrate(row) {
            const vial = sprite('bottle');
            vial.classList.add('new-vial');
            row.append(vial);
            pop(game, vial, [
                {transform: 'translateY(12px) scale(.35, .2)', opacity: 0},
                {transform: 'translateY(-18px) scale(1.3)', opacity: 1, offset: .24},
                {transform: 'scale(1)', opacity: 1, offset: .65},
                {transform: 'translate(-45px, 5px) scale(.4)', opacity: 0}
            ], 890);
            for (let i = 0; i < 10; i++) {
                const mote = sprite('spark');
                mote.classList.add('new-vial');
                row.append(mote);
                const a = i * Math.PI / 5;
                const end = 'translate(' + Math.round(100 * Math.cos(a)) + 'px, ' + Math.round(60 * Math.sin(a)) + 'px)';
                pop(game, mote, [{opacity: 0, transform: 'scale(.1)'}, {opacity: 1, offset: .24},
                    {opacity: 0, transform: end + ' scale(.5)'}], 740);
                setTimeout(() => mote.remove(), 750);
            }
            setTimeout(() => vial.remove(), 900);
        }

        function totalFound() {
            return Chemistry.discoveries.filter(row => state.discoveries[row.id]).length + '/' + Chemistry.discoveries.length;
        }

        function draw() {
            const nav = find('nav');
            nav.replaceChildren();
            for (const tab of tile ? ['Mix', 'Satchel', 'Notebook'] : ['Satchel', 'Notebook']) {
                const label = tab === 'Satchel' ? tab + ' ' + state.bottles.length + '/' + Chemistry.capacity : tab;
                const tabButton = button(nav, label, () => {
                    if (pending) return;
                    if (tab === 'Notebook') {
                        close();
                        game.app.fieldGuide.open('brewing');
                        return;
                    }
                    page = tab;
                    message.textContent = tab === 'Mix' ? tip() : 'One brew at a time · 90s between drinks';
                    draw();
                }, tab === page);
                if (tab === 'Notebook') {
                    const count = document.createElement('span');
                    count.textContent = ' ' + totalFound();
                    count.setAttribute('aria-hidden', 'true');
                    tabButton.append(count);
                    tabButton.title = totalFound() + ' discoveries';
                }
            }
            if (tile) button(nav, 'Hint', () => {message.textContent = tip();});
            body.replaceChildren();
            if (page === 'Mix') drawMix();
            else drawSatchel();
            keepFocus();
        }

        function drawSatchel() {
            if (!state.bottles.length) note(body, 'No bottles yet. Mix two ingredients at the kettle.');
            for (const entry of state.bottles) {
                const row = document.createElement('section'), info = document.createElement('div');
                row.className = 'bottle-row';
                const brew = getBrew(entry);
                result(info, brew);
                const recipe = document.createElement('small');
                recipe.textContent = entry.items.map(key => stock.get(key).name).join(' + ');
                if (entry.charm) {
                    const label = stock.get(entry.charm);
                    recipe.append(' · ' + label.name + ' ', icon(label));
                }
                info.append(recipe);
                row.append(sprite(brew.fx), info);
                button(row, 'Drink', () => request('drink', {bottle: entry.id})).className = 'drink';
                body.append(row);
            }
            tick();
        }

        function drawMix() {
            const scroll = find('.brew-shelf')?.scrollTop || 0;
            body.innerHTML = `
                <div class="brew-grid">
                    <section class="brew-preview">
                        <div class="brew-pot"><div class="simmer"><img src="img/1/burrwood-midnight-kitchen.png" alt=""></div></div>
                        <div class="brew-slots"></div><div class="brew-result"></div>
                        <button class="seal">Bottle potion</button>
                    </section>
                    <section class="brew-stock"><div class="brew-filter"></div><small></small><div class="brew-shelf"></div></section>
                </div>`;
            const preview = find('.brew-result'), slots = find('.brew-slots'), seal = find('.seal');
            const selected = selection.map(key => stock.get(key));
            ['Base', 'Partner', 'Finish'].forEach((label, index) => {
                const item = selected[index];
                const node = button(slots, label, () => {
                    if (index === slot) selection[index] = null;
                    slot = index;
                    drawMix();
                    message.textContent = 'Choose a replacement or tap the highlighted slot to empty it.';
                }, index === slot);
                if (item) {
                    node.append(icon(item));
                    node.title = item.name;
                    note(node, index === 2 ? item.finish : item.property);
                } else note(node, '+', 'plus');
            });
            const [a, b, last] = selected;
            const brew = a && b && Chemistry.mix(a, b, last);
            const pot = find('.brew-pot');
            if (brew) {
                result(preview, brew);
                const fx = brew.finish === 'Overboil' ? 'ember' : brew.finish === 'Moonlit' ? 'moon' : brew.fx;
                pot.append(sprite(fx));
                pot.classList.toggle('split', !!brew.warning);
            } else {
                note(preview, 'Choose a base and partner. A finish is optional.');
                note(preview, 'Match properties to double their strength. The rarest ingredient sets the power.', 'brew-good');
            }
            if (charm) {
                const tag = stock.get(charm);
                button(preview, tag.name + ' ×', () => {charm = null; drawMix();}).className = 'brew-tag';
            }
            const missing = selected.find(item => item && selection.filter(key => key === item.id).length > item.qty);
            const reserve = selected.some(item => item?.reserved && item.qty - selection.filter(key => key === item.id).length < item.reserved);
            const full = state.bottles.length >= Chemistry.capacity;
            seal.disabled = !brew || !!brew.blocked || !!missing || full || !!(charm && !stock.get(charm).qty);
            if (full) seal.textContent = 'Satchel full';
            else if (missing) seal.textContent = 'Need more ' + missing.name;
            else if (reserve) {
                note(preview, 'Loam needs this cordial for The Night Shift.', 'brew-bad');
                seal.textContent = 'Use quest supply';
            }
            seal.onclick = () => request('bottle', {items: selection.filter(Boolean), charm});
            const shelf = find('.brew-shelf');
            for (const name of ['In bag', 'Plants', 'Fish', 'Loot', 'Rare', 'Oddities']) {
                button(find('.brew-filter'), name, () => {group = name; shelf.scrollTop = 0; drawMix();}, name === group);
            }
            find('.brew-stock small').textContent = group === 'Oddities' ? 'Reusable labels. Never consumed.' :
                group === 'Rare' ? 'Tap an empty stack for a gathering hint.' :
                slot === 2 ? 'Choose a finish · Tap it again to remove' : 'Choose a ' + (slot === 0 ? 'base' : 'partner') + ' · One per slot';
            for (const item of state.shelf) {
                if (group === 'In bag' ? !item.qty : item.group !== group) continue;
                const tag = item.group === 'Oddities';
                const line = button(shelf, '', () => {
                    if (!item.qty) {
                        message.textContent = habitat(item, Date.now() + offset);
                        return;
                    }
                    const targetSlot = slot;
                    if (tag) charm = charm === item.id ? null : item.id;
                    else {
                        selection[slot] = item.id;
                        slot = !selection[0] ? 0 : !selection[1] ? 1 : 2;
                    }
                    const from = line.getBoundingClientRect();
                    const reaction = drawMix();
                    const target = find('.brew-pot');
                    const to = target.getBoundingClientRect();
                    const fly = icon(item);
                    fly.classList.add('brew-toss');
                    target.append(fly);
                    const x = from.left - to.left - to.width / 2 + 22;
                    const y = from.top - to.top - to.height / 2 + 20;
                    pop(game, fly, [{transform: 'translate(' + x + 'px,' + y + 'px)', opacity: 1},
                        {transform: 'translate(' + x / 2 + 'px,' + (Math.min(y, 0) - 42) + 'px) rotate(140deg)', opacity: 1},
                        {transform: 'rotate(290deg) scale(.5)', opacity: 0}], 360);
                    play(game, tag ? 'luck' : target.classList.contains('split') ? 'clash' : ['scoop', 'stir', 'finish'][targetSlot]);
                    message.textContent = tag ? 'Bottle labels stay in your bag.' :
                        reaction?.secret ?
                            'Secret recipe! This combination replaces the ordinary finish.' :
                        item.name + ' · ' + item.property + ' · ' + item.finish + ' finish · ' + Chemistry.finishes[item.finish];
                }, tag && charm === item.id);
                const rare = item.group === 'Rare';
                line.disabled = !item.qty && !rare;
                if (item.potency) line.classList.add(item.potency === 2 ? 'very-rare' : item.water ? 'aquatic' : 'rare');
                line.append(icon(item));
                const text = document.createElement('span');
                text.textContent = item.name;
                const trait = tag ? 'Label' : slot === 2 ? item.finish : item.property;
                note(text, item.potency ? potencyLabel(item.potency) + ' · ' + trait : trait, 'brew-good');
                const count = document.createElement('b');
                count.textContent = '×' + item.qty;
                line.append(text, count);
                line.title = tag ? item.name : item.property + ' · ' + Chemistry.finishes[item.finish] + (rare ? ' · ' + habitat(item, Date.now() + offset) : '');
            }
            if (!shelf.childElementCount) note(shelf, 'Pick Woodmint near Stump Square or catch fish with Bobbin’s Willow Rod.');
            shelf.scrollTop = scroll;
            keepFocus();
            return brew;
        }
        request();
    }

    function sync(game, state, serverTime) {
        if (!game) return;
        const old = game.brewHud;
        if (state && old?.state?.count === state.count && old.state.herbCount === state.herbCount &&
            old.state.expiresAt === state.expiresAt && old.state.name === state.name) return;
        game.localCostume = state?.secret === 'skipper' ? {sprite: 'burrwood_skipper'} :
            state?.secret === 'ghost' ? {opacity: .52} : null;
        if (old) {
            clearInterval(old.timer);
            old.node.remove();
            game.brewHud = null;
        }
        if (!state) return;
        const harvesting = !state.count && !state.name;
        const node = button(document.getElementById('field-hud'), '', () =>
            harvesting ? game.app.fieldGuide.open('brewing', 'Plants') : open(game));
        node.className = 'brew-hud';
        // The HUD is created after the game binds its static click targets.
        for (const type of ['mousedown', 'mouseup', 'pointerdown', 'pointerup', 'touchstart', 'touchend', 'click']) {
            node.addEventListener(type, event => event.stopPropagation());
        }
        node.append(sprite(harvesting ? 'firefly' : 'bottle'));
        const badge = document.createElement('span');
        node.append(badge);
        const clock = Date.now() - serverTime;
        function tick() {
            const left = Math.ceil((state.expiresAt - Date.now() + clock) / 1000);
            badge.textContent = harvesting ? 'Herbs ×' + state.herbCount :
                (left > 0 ? state.name + ' ' + left + 's · ' : '') + state.count + '/' + Chemistry.capacity;
        }
        tick();
        node.title = harvesting ? 'Open plant notebook' : 'Open potion satchel';
        node.setAttribute('aria-label', node.title);
        game.brewHud = {node, state, timer: state.expiresAt ? setInterval(tick, 500) : null};
    }
    return {open, sync, result, icon, habitat};
});
