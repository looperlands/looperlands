(async () => {
    const $ = id => document.getElementById(id);
    const make = (tag, text, cls) => {
        const node = document.createElement(tag);
        if (cls) node.className = cls;
        if (text) node.textContent = text;
        return node;
    };
    const storageKey = 'burrwood.walkthrough.mysteries.v1';
    const completed = new Set();
    function temporary() {
        $('storage').textContent = 'Checklist saved for this tab only.';
    }
    try {
        for (const id of JSON.parse(localStorage.getItem(storageKey) || '[]')) completed.add(id);
    } catch {temporary();}

    const assets = window.burrwoodOffline;
    const sprite = id => assets ? assets.images[id] : '/img/1/' + id + '.png';
    if (assets) $('back').hidden = true;
    const sheet = new Image();
    sheet.src = sprite('tilesheet_burrwood');
    async function read(url) {
        const response = await fetch(url);
        if (!response.ok) throw new Error('Failed to load ' + url);
        return response.json();
    }
    const [{entries, finale}, map] = await Promise.all([
        assets?.guide || read('./api/burrwood-mysteries'),
        assets?.map || read('/maps/world_client_burrwood.json'), sheet.decode()
    ]);
    const all = [...entries, finale];
    const pad = i => String(i + 1).padStart(2, '0');
    const small = matchMedia('(max-width:970px)');
    let current, active, offsetX, offsetY, zoom, drag;
    let hints;
    function link(entry) {return '#' + (hints ? 'hints/' : '') + entry.id;}
    const canvas = document.querySelector('canvas');
    const ctx = canvas.getContext('2d');
    const sceneAt = ({x, y}) => map.scenes.find(s => x >= s.x && y >= s.y && x < s.x + s.w && y < s.y + s.h);
    const area = ({x, y}) => y < 160 ? {x: 0, y: 0, w: map.width, h: 160} : sceneAt({x, y});
    function draw() {
        if (!active || $('route').hidden || !canvas.clientWidth) return;
        const bounds = area(active);
        const ratio = Math.min(2, window.devicePixelRatio || 1);
        canvas.width = Math.round(canvas.clientWidth * ratio);
        canvas.height = Math.round(canvas.clientHeight * ratio);
        ctx.imageSmoothingEnabled = false;
        const size = Math.round(zoom * ratio);
        const px = x => Math.round((x - offsetX) * size + canvas.width / 2);
        const py = y => Math.round((y - offsetY) * size + canvas.height / 2);
        const dx = canvas.width / size / 2, dy = canvas.height / size / 2;
        for (let y = Math.max(bounds.y, Math.floor(offsetY - dy)); y < Math.min(bounds.y + bounds.h, offsetY + dy); y++) {
            for (let x = Math.max(bounds.x, Math.floor(offsetX - dx)); x < Math.min(bounds.x + bounds.w, offsetX + dx); x++) {
                const stack = map.data[y * map.width + x];
                for (const gid of Array.isArray(stack) ? stack : [stack]) {
                    if (!gid || gid === 120) continue;
                    const id = gid - 1;
                    ctx.drawImage(sheet, id % map.tilesetColumns * 16, Math.floor(id / map.tilesetColumns) * 16,
                        16, 16, px(x), py(y), size, size);
                }
            }
        }
        for (const point of active.route?.slice(1) || []) {
            ctx.beginPath();
            ctx.arc(px(point.x + .5), py(point.y + .5), 4.5 * ratio, 0, Math.PI * 2);
            ctx.fillStyle = '#ffe299'; ctx.fill();
            ctx.strokeStyle = '#49342a'; ctx.lineWidth = 2 * ratio; ctx.stroke();
        }
        const x = px(active.x + .5), y = py(active.y + .5);
        ctx.translate(x, y);
        ctx.scale(ratio, ratio);
        ctx.strokeStyle = '#382116';
        ctx.lineWidth = 3;
        ctx.fillStyle = '#ffcb56';
        ctx.beginPath();
        ctx.moveTo(0, -4); ctx.lineTo(-11, -18); ctx.arc(0, -26, 13.6, 2.51, 6.91);
        ctx.closePath(); ctx.fill(); ctx.stroke();
        ctx.fillStyle = '#302319';
        ctx.beginPath(); ctx.arc(0, -26, 5, 0, 2 * Math.PI); ctx.fill();
        ctx.fillStyle = '#fff3bb'; ctx.fillRect(-3, -2, 6, 5);
    }
    function recenter() {
        const bounds = area(active);
        const indoors = bounds.weatherExposure === 'indoor';
        zoom = Math.max(15, Math.min(40, Math.round(canvas.clientWidth / (indoors ? 15 : 18))));
        // Near a wall, keep the rest of the room in view instead of centering empty space.
        const center = (target, start, length, pixels) => {
            const margin = Math.min(length, pixels / zoom) / 2;
            return Math.max(start + margin, Math.min(start + length - margin, target));
        };
        offsetX = center(active.x + .5, bounds.x, bounds.w, canvas.clientWidth);
        offsetY = center(active.y + (indoors ? .4 : -.5), bounds.y, bounds.h, canvas.clientHeight);
        draw();
    }
    function pan(x, y) {
        const b = area(active);
        offsetX = Math.max(b.x, Math.min(b.x + b.w, offsetX + x));
        offsetY = Math.max(b.y, Math.min(b.y + b.h, offsetY + y));
        draw();
    }
    function resize(factor) {
        zoom = Math.min(64, Math.max(3, Math.round(zoom * factor)));
        draw();
    }
    $('plus').onclick = () => resize(1.5);
    $('minus').onclick = () => resize(1 / 1.5);
    $('center').onclick = recenter;
    canvas.onpointerdown = e => {
        canvas.setPointerCapture(e.pointerId);
        drag = e;
    };
    canvas.onpointermove = e => {
        if (!drag || drag.pointerId !== e.pointerId) return;
        pan((drag.clientX - e.clientX) / zoom, (drag.clientY - e.clientY) / zoom);
        drag = e;
    };
    canvas.onlostpointercapture = () => {drag = null;};
    canvas.onkeydown = e => {
        const move = {ArrowLeft: [-2, 0], ArrowRight: [2, 0], ArrowUp: [0, -2], ArrowDown: [0, 2]}[e.key];
        if (move) {e.preventDefault(); pan(...move);}
        if (e.key === '+' || e.key === '=') resize(1.5);
        if (e.key === '-') resize(1 / 1.5);
    };
    new ResizeObserver(draw).observe(canvas);

    function index() {
        const q = $('query').value.toLowerCase().trim();
        const nav = $('index');
        nav.replaceChildren();
        let lastGroup;
        all.forEach((entry, i) => {
            const group = entry === finale ? 'After the stories' : entry.group === 'Resident story' ? 'Resident stories' : 'Discoveries';
            const terms = [entry.title, entry.group, ...entry.stops.flatMap(s => [s.title, s.object, sceneAt(s).name, s.note])];
            if (!terms.join(' ').toLowerCase().includes(q)) return;
            if (group !== lastGroup) nav.append(make('h2', group));
            lastGroup = group;
            const solved = completed.has(entry.id);
            const a = make('a');
            a.href = link(entry);
            if (solved) a.className = 'solved';
            if (entry === current) a.setAttribute('aria-current', 'page');
            a.append(make('span', solved ? '✓' : entry === finale ? '✦' : pad(i)), make('b', entry.title));
            a.onclick = () => {
                menu(false);
                if (entry === current) select();
            };
            nav.append(a);
        });
        if (!nav.childElementCount) nav.append(make('p', 'No matches. Try a different name.'));
        const count = entries.filter(e => completed.has(e.id)).length;
        $('total').textContent = count + ' / ' + entries.length + ' solved';
        $('meter').max = entries.length;
        $('meter').value = count;
        $('done').hidden = current === finale;
        $('done').setAttribute('aria-pressed', String(completed.has(current.id)));
        $('done').textContent = completed.has(current.id) ? 'Solved' : 'Mark solved';
    }
    function menu(open) {
        $('rail').classList.toggle('open', open);
        $('menu').setAttribute('aria-expanded', String(open));
        $('rail').inert = small.matches && !open;
        document.querySelector('main').inert = small.matches && open;
        if (open) {
            $('query').focus();
            $('index').querySelector('[aria-current]')?.scrollIntoView({block: 'nearest'});
        }
        else if (small.matches) $('menu').focus({preventScroll: true});
    }
    $('menu').onclick = () => menu(true);
    $('close').onclick = () => menu(false);
    small.onchange = () => menu(false);
    document.onkeydown = e => {if (e.key === 'Escape' && $('rail').classList.contains('open')) menu(false);};
    document.addEventListener('pointerdown', e => {
        if ($('rail').classList.contains('open') && !$('rail').contains(e.target)) menu(false);
    });
    $('query').oninput = index;
    $('done').onclick = () => {
        if (completed.has(current.id)) completed.delete(current.id);
        else completed.add(current.id);
        try {localStorage.setItem(storageKey, JSON.stringify([...completed]));} catch {temporary();}
        index();
    };

    function focusStop(stop) {
        active = stop;
        [...$('steps').children].forEach((el, i) => el.setAttribute('aria-pressed', String(current.stops[i] === stop)));
        $('place').textContent = sceneAt(stop).name;
        $('coords').textContent = stop.x + ', ' + stop.y;
        $('legend').textContent = stop.time ? 'In-game time. The pin marks one stop on this villager’s round. Zoom out for other stops in gold. Allow time for travel.' :
            'The pin marks the interaction tile. Select a step to move the pin, or drag the map to explore.';
        recenter();
    }
    function stepButton(stop, i) {
        const btn = make('button', '', 'step');
        const text = make('span', '', 'copy');
        const prefix = stop.optional ? (stop.icon ? 'Optional keepsake' : 'Optional follow-up') : stop.exit ? 'Way out' : '';
        if (prefix) text.append(make('span', prefix, 'tag'));
        text.append(make('strong', stop.title));
        const subtitle = [sceneAt(stop).name, stop.x + ', ' + stop.y, stop.time].filter(Boolean).join(' · ');
        text.append(make('span', subtitle, 'sub'));
        if (stop.choices?.length) text.append(make('span', stop.choices.map(c => '“' + c + '”').join(' → '), 'line'));
        if (stop.note) text.append(make('span', stop.note, 'line'));
        btn.append(make('span', stop.exit ? '↩' : stop.optional ? '✦' : String(i + 1), 'num'), text);
        if (stop.npc || stop.icon) {
            const img = make('img');
            img.alt = '';
            img.src = sprite(stop.npc || stop.icon);
            if (stop.npc) {
                img.style.objectFit = 'none';
                img.style.objectPosition = 'left top';
                img.style.width = img.style.height = '32px';
                img.style.transform = 'scale(1.35)';
            }
            btn.append(img);
        }
        btn.onclick = () => {
            focusStop(stop);
            if (matchMedia('(max-width:715px)').matches) document.querySelector('.atlas').scrollIntoView({block: 'center'});
        };
        return btn;
    }
    function displayRoute(show) {
        $('hint').hidden = show;
        $('route').hidden = !show;
        $('hints').setAttribute('aria-pressed', String(!show));
        $('full').setAttribute('aria-pressed', String(show));
        if (show) focusStop(current.stops[0]);
        $('solution').open = false;
    }
    function select() {
        const hash = location.hash.slice(1);
        hints = hash.startsWith('hints/');
        current = all.find(entry => entry.id === hash.split('/').pop()) || entries[0];
        const i = all.indexOf(current);
        document.title = current.title + ' · Burrwood mysteries';
        $('title').textContent = current.title;
        $('kind').textContent = current === finale ? 'Bonus · Epilogue' : pad(i) + ' / ' + entries.length + '   ·   ' + current.group;
        $('clue').textContent = current.hint;
        $('access').hidden = !current.access;
        $('access').querySelector('p').textContent = current.access || '';
        $('steps').replaceChildren(...current.stops.map(stepButton));
        $('tip').textContent = current.group === 'Resident story' ?
            'Hear both accounts in either order. The second question can appear in the greeting. The third speaker solves the story.' :
            current === finale ? 'After the seven stories, return to Sloe.' : 'Follow these steps in order.';
        $('solution').querySelector('p').textContent = current.answer;
        $('solution').querySelector('summary').textContent = 'Reveal the answer';
        for (const [id, target] of [['prev', all[i - 1]], ['next', all[i + 1]]]) {
            $(id).hidden = !target;
            if (!target) continue;
            $(id).href = link(target);
            $(id).textContent = id === 'prev' ? '← ' + target.title : target.title + ' →';
        }
        index();
        $('index').querySelector('[aria-current]')?.scrollIntoView({block: 'nearest'});
        displayRoute(!hints);
        scrollTo(0, 0);
    }
    $('solution').ontoggle = () => {
        $('solution').querySelector('summary').textContent = $('solution').open ? 'Hide the answer' : 'Reveal the answer';
    };
    function setHints(enabled) {
        hints = enabled;
        history.replaceState(null, '', link(current));
        select();
    }
    $('hints').onclick = () => setHints(true);
    $('full').onclick = () => setHints(false);
    $('reveal').onclick = () => displayRoute(true);
    $('notice').hidden = true;
    document.querySelector('article').hidden = false;
    window.addEventListener('hashchange', select);
    menu(false);
    select();
})().catch(error => {
    console.error(error);
    const notice = document.getElementById('notice');
    notice.hidden = false;
    notice.textContent = 'Could not load the walkthrough. Check that the local playtest is running and reload this page.';
});
