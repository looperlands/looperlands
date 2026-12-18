define(['../../shared/js/mill-gears'], function ({width, height, levels, isDock, mesh}) {
    const direction = turn => turn === 1 ? 'clockwise' : 'counterclockwise';
    const gearAt = (pieces, pin) => pieces.large.includes(pin) ? 'large' : pieces.small.includes(pin) ? 'small' : null;
    const beltAt = (pieces, lane) => pieces.belt.includes(lane) ? 'belt' : pieces.cross.includes(lane) ? 'cross' : null;
    const sprite = name => `<i class="part ${name}" aria-hidden="true"></i>`;

    function mount(plate, {x, y}, type, onClick) {
        const node = document.createElement(onClick ? 'button' : 'div');
        node.className = type;
        node.style.left = x / width * 100 + '%';
        node.style.top = y / height * 100 + '%';
        if (onClick) node.onclick = onClick;
        plate.append(node);
        return node;
    }

    // Some pins are staggered. Prefer the closest pin along the requested axis.
    function navigate(event, plate) {
        const step = {ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1]}[event.key];
        if (!step) return;
        event.preventDefault();
        const [dx, dy] = step;
        let best, distance = Infinity;
        for (const button of plate.querySelectorAll('button:not(:disabled)')) {
            const x = button.offsetLeft - event.target.offsetLeft;
            const y = button.offsetTop - event.target.offsetTop;
            const forward = dx * x + dy * y;
            const score = forward + 3 * Math.abs(dy * x - dx * y);
            if (forward > 0 && score < distance) {
                best = button;
                distance = score;
            }
        }
        best?.focus();
    }

    function lanePath(a, b, type) {
        const angle = Math.atan2(b.y - a.y, b.x - a.x);
        const point = (pin, side) => (pin.x - side * .43 * Math.sin(angle)) + ' ' + (pin.y + side * .43 * Math.cos(angle));
        if (!type) return `M${point(a, 0)} L${point(b, 0)}`;
        const side = type === 'cross' ? -1 : 1;
        return `M${point(a, -1)} L${point(b, -side)} M${point(b, side)} L${point(a, 1)}`;
    }

    return class MillPlate {
        constructor(plate, index, change) {
            this.plate = plate;
            this.index = index;
            this.level = levels[index];
            const {pins, drive, targets, blocked, routes} = this.level;
            plate.innerHTML = `<svg viewBox="0 0 ${width} ${height}" aria-hidden="true"></svg>`;
            plate.onkeydown = e => navigate(e, plate);
            this.lanes = routes.map(({a, b}, i) => {
                const mid = {x: (pins[a].x + pins[b].x) / 2, y: (pins[a].y + pins[b].y) / 2};
                const button = mount(plate, mid, 'lane', () => change('lane', i));
                const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
                path.onclick = () => button.click();
                plate.querySelector('svg').append(path);
                return {button, path, a: pins[a], b: pins[b]};
            });
            this.shafts = pins.map((pin, i) => {
                const goal = targets.find(t => t.pin === i);
                const fixed = goal || i === drive || blocked.includes(i);
                const node = mount(plate, pin, 'shaft', fixed ? null : () => change('shaft', i));
                node.dataset.pin = i;
                if (goal || i === drive) {
                    node.classList.add('fixed', goal ? 'mill' : 'river');
                    // A vertical pair can leave no room below the middle output.
                    const below = pins.some((other, id) => other.x === pin.x && other.y > pin.y &&
                        other.y - pin.y <= 3 && !blocked.includes(id));
                    node.classList.toggle('above', pin.y < height / 2);
                    node.classList.toggle('side', pin.y === height / 2 && below);
                }
                return {node, goal};
            });
        }

        draw(pieces, {turns, jammed}, tool) {
            const {blocked, routes, drive} = this.level;
            this.plate.classList.toggle('jammed', jammed);
            this.lanes.forEach(({button, path, a, b}, i) => {
                const type = beltAt(pieces, i);
                path.setAttribute('d', lanePath(a, b, type));
                const turn = turns[routes[i].a];
                const live = turn && turns[routes[i].b];
                path.setAttribute('class', !type ? 'guide' : live ? turn === 1 ? 'moving' : 'moving backwards' : '');
                button.innerHTML = type ? '' : sprite('link');
                button.setAttribute('aria-label', 'Belt route ' + (i + 1) + ', ' +
                    (type ? (type === 'belt' ? 'open' : 'crossed') + (live ? ', running' : ', idle') : 'empty'));
                button.setAttribute('aria-pressed', !!type);
            });
            this.shafts.forEach(({node, goal}, i) => {
                const gear = gearAt(pieces, i);
                const dock = isDock(this.level, i);
                const turn = turns[i];
                const right = goal && goal.turn === turn;
                const wrong = goal && turn && !right;
                const fixed = goal || i === drive;
                const wheel = i === drive ? 'water' : goal ? right ? 'running' : 'output' : gear;
                node.classList.toggle('fitted', !!gear);
                node.classList.toggle('right', !!right);
                node.classList.toggle('wrong', !!wrong);
                node.classList.toggle('powered', !!turn);
                node.classList.toggle('reverse', turn === -1);
                node.classList.toggle('big', gear === 'large');
                if (blocked.includes(i)) {
                    node.innerHTML = sprite('seized');
                    node.title = 'Broken pin';
                    return;
                }
                if (!fixed) {
                    node.setAttribute('aria-pressed', !!gear);
                    node.setAttribute('aria-label', (dock ? 'Belt pin ' : 'Pin ') + (i + 1) + ', ' +
                        (gear ? gear + ' gear, ' + (turn ? direction(turn) : 'idle') : 'empty'));
                }
                if (!wheel) {
                    node.innerHTML = sprite(dock ? 'socket' : 'post');
                    if ((tool === 'small' || tool === 'large') && pieces[tool].length < this.level.stock[tool]) {
                        const preview = {...pieces, [tool]: [...pieces[tool], i]};
                        const fits = mesh(this.index, preview);
                        node.innerHTML += sprite(tool + ' ghost' + (fits ? '' : ' clash'));
                    }
                    return;
                }
                const arrow = (goal?.turn || turn) === -1 ? 'turn ccw' : 'turn';
                node.innerHTML = sprite(wheel + ' wheel') + (turn || goal ? sprite(arrow) : '');
                // The two radii have 8 and 16 teeth. Synchronise newly fitted gears
                // with the drive, offsetting opposite spins by half a tooth.
                const period = gear === 'large' ? 14000 : 7000;
                node.firstChild.style.animationDelay = '-' + (document.timeline.currentTime % period) + 'ms';
                if (fixed) {
                    const name = goal ? 'Mill' : 'River';
                    node.setAttribute('role', 'img');
                    node.setAttribute('aria-label', name + (goal ? ' needs ' + direction(goal.turn) : '') +
                        ', ' + (turn ? direction(turn) : 'idle'));
                    const label = document.createElement('b');
                    label.textContent = name + (right ? ' ✓' : wrong ? ' !' : '');
                    node.append(label);
                }
            });
        }
    };
});
