// Positions are in native pixels, relative to the inside of the moss rails.
define([], function () {
    const clamp = (n, lo, hi) => Math.max(lo, Math.min(n, hi));
    const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

    // Acorns roll a predictable distance on grass. Aim beyond the logs to bank a shot.
    const court = {left: 0, right: 147, top: 0, bottom: 53, radius: 5.7};
    const drag = 184;
    function flick(from, goal, team) {
        const d = distance(from, goal) || 1,
            speed = Math.sqrt(2 * drag * Math.min(300, d));
        return {...from, team, vx: ((goal.x - from.x) * speed) / d, vy: ((goal.y - from.y) * speed) / d};
    }
    function rollNuts(nuts, dt, hit = () => {}) {
        for (const a of nuts) {
            if (a.team === 2) continue;
            const speed = Math.hypot(a.vx, a.vy);
            if (speed) {
                const decay = Math.max(0, 1 - (drag * dt) / speed);
                a.x += a.vx * dt * (1 + decay) * 0.5;
                a.y += a.vy * dt * (1 + decay) * 0.5;
                a.vx *= decay;
                a.vy *= decay;
            }
            for (const [axis, lo, hi] of [
                ['x', court.left, court.right],
                ['y', court.top, court.bottom]
            ]) {
                if (a[axis] < lo || a[axis] > hi) {
                    a[axis] = clamp(a[axis], lo, hi);
                    a['v' + axis] *= -0.84;
                    if (speed > 36) hit(a);
                }
            }
        }
        for (let i = 0; i < nuts.length; i++)
            for (let j = i + 1; j < nuts.length; j++) {
                const a = nuts[i],
                    b = nuts[j],
                    d = distance(a, b),
                    overlap = court.radius * 2 - d;
                if (overlap <= 0) continue;
                const x = d ? (a.x - b.x) / d : 1,
                    y = d ? (a.y - b.y) / d : 0,
                    wa = Number(a.team !== 2),
                    wb = Number(b.team !== 2);
                const dv = (a.vx - b.vx) * x + (a.vy - b.vy) * y;
                const impulse = (Math.max(0, -dv) * (wa && wb ? 1.82 : 1.39)) / (wa + wb);
                const move = (overlap + 0.001) / (wa + wb);
                for (const [p, w] of [
                    [a, wa],
                    [b, -wb]
                ]) {
                    p.x += move * x * w;
                    p.y += move * y * w;
                    p.vx += impulse * x * w;
                    p.vy += impulse * y * w;
                }
                if (impulse > 28) hit(a);
            }
        return nuts.some((p) => Math.hypot(p.vx, p.vy) > 0);
    }
    function nearest(nuts) {
        const gap = (team) => Math.min(...nuts.filter((p) => p.team === team).map((p) => distance(nuts[0], p)));
        const a = gap(0),
            b = gap(1);
        return Math.abs(a - b) < 0.1 || a === b ? -1 : a < b ? 0 : 1;
    }

    const aimStep = 82;
    const ends = [
        [93, 22],
        [58, 38],
        [106, 30],
        [73, 14],
        [46, 17]
    ];
    const step = 1 / 120;

    class Match {
        constructor(random = Math.random) {
            this.random = random;
            this.score = [0, 0];
            this.round = 0;
            this.rack();
        }

        rack() {
            this.turn = 0;
            this.phase = 'aim';
            this.time = 0;
            const [x, y] = ends[this.round % ends.length];
            this.nuts = [{x, y, vx: 0, vy: 0, team: 2}];
            this.aim = {x: x - 13, y: y + 4};
        }

        get origin() {
            return {x: this.turn % 2 ? 139 : 9, y: [43, 9, 28][Math.floor(this.turn / 2)]};
        }

        target(x, y) {
            if (this.phase !== 'aim' || !Number.isFinite(x) || !Number.isFinite(y)) return;
            this.aim = {x: clamp(x, 0, 226), y: clamp(y, -72, 125)};
        }

        nudge(x, y, dt) {
            this.target(this.aim.x + x * dt * aimStep, this.aim.y + y * dt * aimStep);
        }

        play() {
            if (this.phase === 'round') {
                this.round++;
                this.rack();
                return true;
            }
            if (this.phase !== 'aim' || distance(this.origin, this.aim) < 6) return false;
            this.launch(this.aim);
            return true;
        }

        launch(goal) {
            this.nuts.push(flick(this.origin, goal, this.turn % 2));
            this.phase = 'rolling';
        }

        reply() {
            const gold = this.nuts[0];
            const nearestPlayer = this.nuts
                .filter((n) => n.team === 0)
                .sort((a, b) => distance(a, gold) - distance(b, gold))[0];
            const target = this.turn === 5 && nearestPlayer.x > gold.x ? nearestPlayer : gold;
            this.launch({x: target.x + 4 + this.random() * 20, y: target.y + this.random() * 42 - 21});
        }

        // Keep the aim preview and the actual shot on the same integrator.
        guide() {
            const dots = [],
                shot = flick(this.origin, this.aim, 0);
            for (let i = 0; i < 240; i++) {
                if (!rollNuts([shot], step) || this.nuts.some((n) => distance(shot, n) < court.radius * 2)) break;
                if (i % 5 === 0) dots.push([shot.x, shot.y]);
            }
            return dots;
        }

        settle() {
            this.turn++;
            if (this.turn === 6) {
                const winner = nearest(this.nuts);
                if (winner >= 0) this.score[winner]++;
                this.phase = this.score.includes(2) ? 'complete' : 'round';
            } else {
                this.phase = this.turn % 2 ? 'reply' : 'aim';
                this.timer = 0.78;
            }
        }

        advance(dt, impact) {
            this.time += Math.min(0.1, dt);
            while (this.time >= step) {
                this.time -= step;
                if (this.phase === 'rolling') {
                    if (!rollNuts(this.nuts, step, impact)) this.settle();
                } else if (this.phase === 'reply') {
                    this.timer -= step;
                    if (this.timer <= 0) this.reply();
                }
            }
        }

        snapshot() {
            const ready = this.phase === 'aim';
            return {
                phase: this.phase,
                score: this.score,
                turn: this.turn,
                nuts: this.nuts,
                leader: nearest(this.nuts),
                next: ready || this.phase === 'reply' ? this.origin : null,
                guide: ready ? this.guide() : []
            };
        }
    }
    return {Match, court};
});
