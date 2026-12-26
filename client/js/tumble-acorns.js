// Distances are native pixels inside the logs. The gold acorn marks the
// center of the scoring rings on the ground, so a roll can stop on it.
define([], function () {
    const court = {width: 320, height: 144, radius: 6};
    const rings = [{radius: 18, points: 5}, {radius: 34, points: 3}, {radius: 50, points: 1}];
    const starts = [116, 28, 72];
    const launchInset = 12;
    const shotsPerRound = starts.length * 2;
    const clamp = (n, lo, hi) => Math.max(lo, Math.min(n, hi));
    const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
    const step = 1 / 120, drag = 280;
    const speedFor = d => Math.sqrt(2 * drag * d);
    const maxSpeed = 450;

    // Logs use round ends, with the same radius as their straight sides.
    const stump = (x, y) => ({kind: 'stump', x, y, radius: 12});
    const rocks = (x, y) => ({kind: 'rocks', x, y, radius: 12});
    const log = (x, y) => ({kind: 'log', x, y, radius: 6, halfLength: 18});
    const rounds = [
        {y: 72, obstacles: [stump(82, 44), rocks(104, 120), stump(238, 44), rocks(216, 120)]},
        {y: 60, obstacles: [log(78, 28), stump(86, 90), log(242, 28), stump(234, 90)]},
        {y: 84, obstacles: [rocks(82, 70), log(92, 123), stump(114, 22), rocks(238, 70), log(228, 123), stump(206, 22)]}
    ];

    function points(nut, target) {
        const d = distance(nut, target);
        return rings.find(ring => d <= ring.radius)?.points || 0;
    }

    function flick(from, goal, team) {
        const d = distance(from, goal) || 1;
        const speed = speedFor(d);
        return {...from, team, vx: (goal.x - from.x) * speed / d, vy: (goal.y - from.y) * speed / d};
    }

    // Intersect this step with the obstacle before reflecting. Sampling the
    // normal after penetration would send faster rolls off a stump at a
    // different angle, even with the same line of aim.
    function bank(nut, obstacle, ux, uy, travel, hit) {
        const half = obstacle.halfLength || 0, radius = court.radius + obstacle.radius;
        const dx = obstacle.x - nut.x, dy = obstacle.y - nut.y;
        if (Math.abs(dx) > half + radius + travel || Math.abs(dy) > radius + travel) return false;
        let contact = Infinity, nx, ny;
        if (half && uy) {
            const edge = (dy - Math.sign(uy) * radius) / uy;
            if (edge >= 0 && Math.abs(dx - edge * ux) <= half) {
                contact = edge;
                nx = 0;
                ny = -Math.sign(uy);
            }
        }
        // A log has two round ends. Stumps and rocks have just one center.
        for (const cx of half ? [dx - half, dx + half] : [dx]) {
            const across = cx * uy - dy * ux;
            if (Math.abs(across) >= radius) continue;
            const entry = cx * ux + dy * uy - Math.sqrt(radius * radius - across * across);
            if (entry < 0 || entry >= contact) continue;
            contact = entry;
            nx = (entry * ux - cx) / radius;
            ny = (entry * uy - dy) / radius;
        }
        if (contact > travel) return false;
        const impulse = -1.84 * (ux * nx + uy * ny);
        const speed = Math.hypot(nut.vx, nut.vy);
        nut.x += ux * travel + nx * impulse * (travel - contact);
        nut.y += uy * travel + ny * impulse * (travel - contact);
        nut.vx += nx * impulse * speed;
        nut.vy += ny * impulse * speed;
        if (impulse * speed > 35) hit?.();
        return true;
    }

    function collide(nut, other, fixed, hit) {
        const half = other.halfLength || 0;
        const dx = nut.x - clamp(nut.x, other.x - half, other.x + half);
        const dy = nut.y - other.y;
        const limit = court.radius + (other.radius || court.radius);
        if (dx * dx + dy * dy >= limit * limit) return;
        const d = Math.hypot(dx, dy), x = d ? dx / d : 1, y = d ? dy / d : 0;
        const approach = (nut.vx - (other.vx || 0)) * x + (nut.vy - (other.vy || 0)) * y;
        const move = (limit - d) / (fixed ? 1 : 2);
        const impulse = Math.max(0, -approach) * (fixed ? 1.84 : 0.91);
        nut.x += move * x;
        nut.y += move * y;
        nut.vx += impulse * x;
        nut.vy += impulse * y;
        if (!fixed) {
            other.x -= move * x;
            other.y -= move * y;
            other.vx -= impulse * x;
            other.vy -= impulse * y;
        }
        if (impulse > 35) hit?.();
    }

    function roll(nuts, obstacles, hit) {
        for (const nut of nuts) {
            const speed = Math.hypot(nut.vx, nut.vy);
            if (!speed) continue;
            const dt = Math.min(step, speed / drag), endSpeed = Math.max(0, speed - drag * step);
            const travel = (speed + endSpeed) * dt / 2;
            const ux = nut.vx / speed, uy = nut.vy / speed;
            nut.vx = ux * endSpeed;
            nut.vy = uy * endSpeed;
            if (!obstacles.some(obstacle => bank(nut, obstacle, ux, uy, travel, hit))) {
                nut.x += ux * travel;
                nut.y += uy * travel;
            }
        }
        for (let i = 0; i < nuts.length; i++) {
            const nut = nuts[i];
            for (let j = i + 1; j < nuts.length; j++) collide(nut, nuts[j], false, hit);
            for (const obstacle of obstacles) collide(nut, obstacle, true, hit);
            if (nut.x < 0 || nut.x > court.width) {
                if (Math.abs(nut.vx) > 35) hit?.();
                const edge = clamp(nut.x, 0, court.width);
                nut.x = edge - (nut.x - edge) * 0.84;
                nut.vx *= -0.84;
            }
            if (nut.y < 0 || nut.y > court.height) {
                if (Math.abs(nut.vy) > 35) hit?.();
                const edge = clamp(nut.y, 0, court.height);
                nut.y = edge - (nut.y - edge) * 0.84;
                nut.vy *= -0.84;
            }
        }
        return nuts.some(n => n.vx || n.vy);
    }

    class Match {
        constructor(random = Math.random) {
            this.random = random;
            this.score = [0, 0];
            this.round = 0;
            this.rack();
        }

        rack() {
            const layout = rounds[this.round];
            this.bullseye = {x: court.width / 2, y: layout.y};
            this.obstacles = layout.obstacles;
            this.previous = this.score.slice();
            this.turn = 0;
            this.phase = 'aim';
            this.time = 0;
            this.nuts = [];
            this.prepareThrow();
        }

        get origin() {
            return {x: this.turn % 2 ? court.width - launchInset : launchInset, y: starts[Math.floor(this.turn / 2)]};
        }

        prepareThrow() {
            this.target(this.bullseye.x, this.bullseye.y);
            this.power = Math.round(100 * speedFor(distance(this.origin, this.bullseye)) / maxSpeed);
        }

        target(x, y) {
            if (this.phase !== 'aim' || !Number.isFinite(x) || !Number.isFinite(y)) return;
            const from = this.origin;
            if (Math.hypot(x - from.x, y - from.y) < court.radius) return;
            this.angle = Math.atan2(y - from.y, Math.max(0, x - from.x));
        }

        setPower(value) {
            if (this.phase === 'aim' && Number.isFinite(value)) this.power = clamp(value, 0, 100);
        }

        nudge(x, y, dt) {
            if (this.phase !== 'aim') return;
            this.setPower(this.power + x * dt * 40);
            this.angle = clamp(this.angle + y * dt * 0.5, -Math.PI / 2, Math.PI / 2);
        }

        get aim() {
            const speed = maxSpeed * Math.round(this.power) / 100;
            const range = speed * speed / (2 * drag);
            const from = this.origin;
            return {x: from.x + range * Math.cos(this.angle), y: from.y + range * Math.sin(this.angle)};
        }

        play() {
            if (this.phase === 'round') {
                this.round++;
                this.rack();
                return true;
            }
            if (this.phase !== 'aim' || !Math.round(this.power)) return false;
            this.launch(this.aim);
            return true;
        }

        launch(goal) {
            this.nuts.push(flick(this.origin, goal, this.turn % 2));
            this.phase = 'rolling';
        }

        // Aim dots and Tumble's candidate shots use the exact same rebounds
        // and knock-ons as live play, without moving any real acorns.
        predict(goal, dots) {
            const nuts = this.nuts.map(n => ({...n}));
            const shot = flick(this.origin, goal, this.turn % 2);
            nuts.push(shot);
            let last = this.origin;
            while (roll(nuts, this.obstacles)) {
                if (dots && distance(shot, last) >= 6) {
                    last = {x: shot.x, y: shot.y};
                    dots.push(last);
                }
            }
            if (dots) dots.push({x: shot.x, y: shot.y});
            return nuts;
        }

        reply() {
            // Try the open center, both shoulders and a bank from either log.
            // Tumble's paw slips a little even when he picks a good route.
            const {x, y} = this.bullseye;
            const goals = [{x, y}, {x, y: y - 28}, {x, y: y + 28}, {x: x + 24, y},
                {x: x - 16, y: -y - 16}, {x: x - 16, y: 2 * court.height - y + 16}];
            let best, margin = -Infinity;
            for (const goal of goals) {
                const scores = this.tally(this.predict(goal));
                if (scores[1] - scores[0] > margin) {
                    margin = scores[1] - scores[0];
                    best = goal;
                }
            }
            const spread = () => (this.random() - 0.5) * (52 - this.round * 6);
            this.launch({x: best.x + spread(), y: best.y + spread()});
        }

        tally(nuts) {
            const scores = this.previous.slice();
            for (const nut of nuts) scores[nut.team] += points(nut, this.bullseye);
            return scores;
        }

        settle() {
            // Only resting positions count. A knock-out can take points away
            // during this round, but never changes a completed round's total.
            this.score = this.tally(this.nuts);
            this.turn++;
            if (this.turn === shotsPerRound) {
                this.phase = this.round + 1 === rounds.length ? 'complete' : 'round';
            } else {
                this.phase = this.turn % 2 ? 'reply' : 'aim';
                if (this.phase === 'aim') this.prepareThrow();
                this.timer = 0.85;
            }
        }

        advance(dt, impact) {
            this.time += Math.min(0.1, dt);
            while (this.time >= step) {
                this.time -= step;
                if (this.phase === 'rolling') {
                    if (!roll(this.nuts, this.obstacles, impact)) this.settle();
                } else if (this.phase === 'reply') {
                    this.timer -= step;
                    if (this.timer <= 0) this.reply();
                }
            }
        }

        snapshot() {
            const ready = this.phase === 'aim', guide = [];
            const power = ready ? Math.round(this.power) : null;
            if (power) this.predict(this.aim, guide);
            return {
                phase: this.phase, score: this.score, turn: this.turn, shotsPerRound,
                round: this.round + 1, rounds: rounds.length,
                nuts: this.nuts, bullseye: this.bullseye, rings, obstacles: this.obstacles,
                next: ready || this.phase === 'reply' ? this.origin : null, guide, power
            };
        }
    }
    return {Match, court};
});
