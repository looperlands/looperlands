/* The cabinet and the world server use the same board coordinates and match rules. */
(function (root) {
    'use strict';
    const sectors = [20, 1, 18, 4, 13, 6, 10, 15, 2, 17, 3, 19, 7, 16, 8, 11, 14, 9, 12, 5];
    const rings = {inner: 4.5, bull: 10, triple: 58, tripleEnd: 65, double: 93, edge: 100};
    const calls = [20, 19, 25];
    const visitMs = 30000;
    const maxRounds = 8;

    function bed(x, y) {
        const radius = Math.hypot(x, y);
        if (radius > rings.edge) return {name: 'Miss', sector: 0, value: 0, double: false};
        if (radius <= rings.bull) {
            const inner = radius <= rings.inner;
            return {name: inner ? 'Bull' : 'Outer bull', sector: 25, value: inner ? 50 : 25, double: inner};
        }
        const angle = Math.atan2(x, -y) * 10 / Math.PI;
        const sector = sectors[Math.floor(angle + 20.5) % 20];
        const multiplier = radius >= rings.double ? 2 : radius >= rings.triple && radius <= rings.tripleEnd ? 3 : 1;
        return {name: ['', 'S', 'D', 'T'][multiplier] + sector, sector, value: sector * multiplier, double: multiplier === 2};
    }

    function point(sector, radius) {
        if (sector === 25) return {x: 0, y: 0};
        const angle = sectors.indexOf(sector) * Math.PI / 10;
        return {x: Math.sin(angle) * radius, y: -Math.cos(angle) * radius};
    }

    // A different tempo on each draw. The same release shown on screen is scored
    // on the server, independent of the frame rate and the network round trip.
    function release(serial, heldMs) {
        const beat = 960 + 145 * Math.sin(serial * 2.4);
        const phase = (heldMs / (2 * beat)) % 2;
        const error = 1 - Math.abs(phase - 1) * 2;
        const drift = Math.sin(heldMs / 230 + serial * 1.7);
        const distance = Math.abs(error);
        return {
            error,
            dx: drift * (0.8 + 10 * distance),
            dy: Math.sign(error) * Math.max(0, distance - 0.055) * 42,
            grade: distance <= 0.1 ? 'Perfect' : distance <= 0.24 ? 'Clean' : error < 0 ? 'Early' : 'Late'
        };
    }

    function create(count, opener = null) {
        const seats = Array.from({length: count}, (_, i) => i);
        const game = {
            phase: count === 1 ? 'solo' : 'opening', scores: seats.map(() => count === 1 ? 0 : 301),
            pending: seats, out: [], distances: [], opener, round: 1, darts: 0, start: 301,
            serial: 0, marks: [], card: [], winner: null, result: '', event: ''
        };
        if (opener !== null && count > 1) startLeg(game, opener);
        return game;
    }

    function players(game) {
        return game.scores.map((_, i) => i).filter(i => !game.out.includes(i));
    }

    function startLeg(game, opener) {
        game.phase = 'leg';
        game.opener = opener;
        game.pending = order(game);
        game.start = game.scores[opener];
    }

    function order(game) {
        const count = game.scores.length;
        return game.scores.map((_, i) => (game.opener + i) % count).filter(i => !game.out.includes(i));
    }

    function finish(game, winner, result) {
        game.winner = winner;
        game.result = result;
    }

    function resolveBulls(game) {
        const eligible = game.distances.filter(entry => !game.out.includes(entry.seat));
        const closest = Math.min(...eligible.map(entry => entry.radius));
        const tied = eligible.filter(entry => entry.radius === closest).map(entry => entry.seat);
        game.distances = [];
        if (tied.length > 1) {
            game.pending = tied;
            game.event = 'tie';
        } else if (game.phase === 'opening') {
            startLeg(game, tied[0]);
            game.event = 'open';
        } else {
            finish(game, tied[0], 'bull-off');
        }
    }

    function nextVisit(game) {
        game.darts = 0;
        game.pending.shift();
        if (game.pending.length === 0) {
            if (game.phase !== 'leg') return resolveBulls(game);
            const seats = order(game);
            if (game.round === maxRounds) {
                const low = Math.min(...seats.map(i => game.scores[i]));
                const leaders = seats.filter(i => game.scores[i] === low);
                if (leaders.length === 1) return finish(game, leaders[0], 'low score');
                game.phase = 'tiebreak';
                game.pending = leaders;
                game.event = 'tiebreak';
                return;
            }
            game.round++;
            game.pending = seats;
        }
        game.start = game.scores[game.pending[0]];
    }

    function land(game, x, y) {
        if (game.result) return;
        const seat = game.pending[0];
        const hit = bed(x, y);
        if (!game.darts && !game.distances.length) game.marks = [];
        const mark = {x, y, seat, name: hit.name, points: hit.value};
        game.marks.push(mark);
        game.serial++;
        game.event = '';
        if (game.phase === 'solo') {
            const call = calls[Math.floor(game.card.length / 3)];
            if (hit.sector !== call) mark.points = 0;
            game.card.push(mark.points);
            game.scores[0] += mark.points;
            game.darts = game.card.length % 3;
            if (game.card.length === 9) finish(game, 0, 'card');
        } else if (game.phase !== 'leg') {
            game.distances.push({seat, radius: Math.hypot(x, y)});
            nextVisit(game);
        } else {
            const left = game.scores[seat] - hit.value;
            if (left < 0 || left === 1 || (left === 0 && !hit.double)) {
                game.scores[seat] = game.start;
                game.event = 'bust';
                nextVisit(game);
            } else {
                game.scores[seat] = left;
                game.darts++;
                if (!left) finish(game, seat, 'checkout');
                else if (game.darts === 3) nextVisit(game);
            }
        }
    }

    function timeout(game) {
        if (game.result || game.phase === 'solo') return;
        if (!game.darts && !game.distances.length) game.marks = [];
        if (game.phase !== 'leg') game.distances.push({seat: game.pending[0], radius: 1000});
        game.event = 'timeout';
        nextVisit(game);
    }

    function forfeit(game, seat) {
        if (game.result || game.out.includes(seat)) return;
        game.out.push(seat);
        const remaining = players(game);
        if (remaining.length === 1) return finish(game, remaining[0], 'forfeit');
        if (game.phase !== 'leg') {
            const contenders = [...game.pending, ...game.distances.map(entry => entry.seat)].filter(i => !game.out.includes(i));
            if (contenders.length === 1) {
                if (game.phase === 'tiebreak') return finish(game, contenders[0], 'bull-off');
                game.distances = [];
                game.event = 'open';
                return startLeg(game, contenders[0]);
            }
        }
        if (game.pending[0] === seat) nextVisit(game);
        else game.pending = game.pending.filter(i => i !== seat);
    }

    // Prefer a direct finish, then the shortest route ending on a double.
    function checkout(left, darts) {
        const double = n => n === 50 ? 'Bull' : n > 0 && n <= 40 && n % 2 === 0 ? 'D' + n / 2 : '';
        if (double(left)) return double(left);
        if (darts < 2 || left > 170) return '';
        const options = [];
        for (const [label, factor] of [['T', 3], ['S', 1], ['D', 2]]) {
            for (let i = 20; i > 0; i--) options.push({name: label + i, value: factor * i});
        }
        options.push({name: '25', value: 25}, {name: 'Bull', value: 50});
        for (const a of options) {
            if (double(left - a.value)) return a.name + ' · ' + double(left - a.value);
        }
        if (darts === 3) {
            for (const a of options) {
                for (const b of options) {
                    const last = double(left - a.value - b.value);
                    if (last) return a.name + ' · ' + b.name + ' · ' + last;
                }
            }
        }
        return '';
    }

    const rules = {sectors, rings, calls, visitMs, maxRounds, bed, point, release, create, land, timeout, forfeit, checkout};
    if (typeof module !== 'undefined' && module.exports) module.exports = rules;
    else root.Darts = rules;
})(typeof window !== 'undefined' ? window : globalThis);
