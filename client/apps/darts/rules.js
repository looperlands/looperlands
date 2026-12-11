/* The cabinet and the world server use the same board coordinates and match rules. */
(function (root) {
    'use strict';
    const sectors = [20, 1, 18, 4, 13, 6, 10, 15, 2, 17, 3, 19, 7, 16, 8, 11, 14, 9, 12, 5];
    const rings = {inner: 4.5, bull: 10, triple: 58, tripleEnd: 65, double: 93, edge: 100};
    const calls = [20, 19, 25];
    const variants = {'301': '301', clock: 'Around the Clock', cricket: 'Cricket', order: '1–20 in order'};
    const cricketTargets = [20, 19, 18, 17, 16, 15, 25];
    const visitMs = 30000;
    const maxRounds = 8;
    const breakMs = 4000;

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

    // The fishing marker bounces between two stops. One step is one native board
    // pixel. Both clocks start independently and use the last visible frame.
    const unitsPerPixel = 1.5;
    const halfTrack = 72;
    function newPace() {
        return {x: Math.random(), y: Math.random()};
    }

    function sweep(elapsed, pace) {
        // Integrate a ±20% speed wave from time zero. The shared pace makes
        // the marker independent of frame rate and reproducible on the server.
        const phase = pace * 2 * Math.PI;
        const stepMs = 14 + 2 * pace;
        const travel = elapsed + 40 * (Math.sin(elapsed / 200 + phase) - Math.sin(phase));
        const step = Math.floor(travel / stepMs) % (4 * halfTrack);
        return (halfTrack - Math.abs(step - 2 * halfTrack)) * unitsPerPixel;
    }

    function aim(pace, horizontalMs, verticalMs) {
        return {
            x: sweep(horizontalMs, pace.x),
            y: verticalMs == null ? null : -sweep(verticalMs, pace.y)
        };
    }

    function create(count, opener = null, bestOf = 3, variant = count === 1 ? 'nine' : '301') {
        const seats = Array.from({length: count}, (_, i) => i);
        const game = {
            variant, phase: variant === 'nine' ? 'solo' : 'opening', scores: seats.map(() => variant === '301' ? 301 : 0),
            bestOf: count === 1 || variant !== '301' ? 1 : bestOf, leg: 1, wins: seats.map(() => 0), legWinner: null, legResult: '',
            pending: seats, out: [], distances: [], opener, round: 1, darts: 0, start: 301,
            serial: 0, pace: newPace(), marks: [], card: [], winner: null, result: '', event: ''
        };
        if (variant === '301') {
            if (opener !== null || count === 1) startLeg(game, opener ?? 0);
        } else if (variant !== 'nine') {
            game.phase = 'race';
            game.opener = opener ?? 0;
            game.pending = order(game);
            if (variant === 'cricket') game.cricket = seats.map(() => cricketTargets.map(() => 0));
        }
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

    function winLeg(game, winner, result) {
        game.wins[winner]++;
        game.legWinner = winner;
        game.legResult = result;
        if (game.wins[winner] * 2 > game.bestOf) return finish(game, winner, result);
        game.darts = 0;
        game.pending = [];
        game.phase = 'break';
    }

    function nextLeg(game) {
        game.marks = [];
        game.lastThrow = null;
        game.event = '';
        game.distances = [];
        game.legResult = '';
        game.legWinner = null;
        if (game.leg === game.bestOf) {
            const seats = order(game);
            const high = Math.max(...seats.map(i => game.wins[i]));
            game.pending = seats.filter(i => game.wins[i] === high);
            if (game.pending.length === 1) return finish(game, game.pending[0], 'legs');
            game.phase = 'decider';
            return;
        }
        game.leg++;
        game.round = 1;
        game.scores.fill(301);
        startLeg(game, order(game).find(i => i !== game.opener));
    }

    function winBullOff(game, seat) {
        if (game.phase === 'decider') finish(game, seat, 'bull-off');
        else winLeg(game, seat, 'bull-off');
    }

    function resolveBulls(game) {
        const eligible = game.distances.filter(entry => !game.out.includes(entry.seat));
        const closest = Math.min(...eligible.map(entry => entry.radius));
        const tied = eligible.filter(entry => entry.radius === closest).map(entry => entry.seat);
        game.distances = [];
        if (tied.length > 1) {
            game.pending = tied;
            game.event = closest === 1000 ? 'unattended' : 'tie';
        } else if (game.phase === 'opening') {
            startLeg(game, tied[0]);
            game.event = 'open';
        } else {
            winBullOff(game, tied[0]);
        }
    }

    function nextVisit(game) {
        game.marks = [];
        game.darts = 0;
        game.pending.shift();
        if (game.pending.length === 0) {
            if (game.phase !== 'leg' && game.phase !== 'race') return resolveBulls(game);
            const seats = order(game);
            if (game.phase === 'leg' && seats.length > 1 && game.round === maxRounds) {
                const low = Math.min(...seats.map(i => game.scores[i]));
                const leaders = seats.filter(i => game.scores[i] === low);
                if (leaders.length === 1) return winLeg(game, leaders[0], 'low score');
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

    function target(game, seat = game.pending[0]) {
        if (game.variant === 'nine') return calls[Math.floor(game.card.length / 3)];
        if (game.variant === 'cricket') {
            // A player who closed everything but trails can still score on the opponent's open numbers.
            return cricketTargets.find((_, i) => game.cricket[seat][i] < 3) ??
                cricketTargets.find((_, i) => game.cricket[1 - seat]?.[i] < 3);
        }
        if (game.phase === 'race') return game.scores[seat] === 20 ? 25 : game.scores[seat] + 1;
        return null;
    }

    function raceHit(game, hit) {
        const shot = game.lastThrow;
        const seat = shot.seat;
        const multiplier = hit.sector ? hit.value / hit.sector : 0;
        shot.advance = 0;
        if (game.variant === 'cricket') {
            const index = cricketTargets.indexOf(hit.sector);
            if (index < 0) return;
            const marks = game.cricket[seat];
            shot.advance = Math.min(3 - marks[index], multiplier);
            marks[index] += shot.advance;
            if (game.cricket[1 - seat]?.[index] < 3) {
                shot.bonus = (multiplier - shot.advance) * hit.sector;
                game.scores[seat] += shot.bonus;
            }
            if (marks.every(n => n === 3) && game.scores[seat] >= (game.scores[1 - seat] ?? 0)) finish(game, seat, 'closed');
            return;
        }
        if (hit.sector !== target(game)) return;
        const clock = game.variant === 'clock';
        // Multipliers can skip numbers, but the final bull must actually be hit.
        shot.advance = clock && hit.sector !== 25 ? Math.min(multiplier, 20 - game.scores[seat]) : 1;
        game.scores[seat] += shot.advance;
        if (game.scores[seat] === (clock ? 21 : 20)) finish(game, seat, 'complete');
    }

    function land(game, x, y) {
        if (game.result || game.phase === 'break') return;
        const seat = game.pending[0];
        const hit = bed(x, y);
        const solo = game.phase === 'solo';
        if (solo && !game.darts) game.marks = [];
        const called = !solo || hit.sector === calls[Math.floor(game.card.length / 3)];
        const mark = {x, y, seat, name: hit.name, points: called ? hit.value : 0};
        game.marks.push(mark);
        // The score call survives a handoff, but only this visit's darts stay on the board.
        game.lastThrow = {...mark, phase: game.phase, visitTotal: game.marks.reduce((sum, m) => sum + m.points, 0),
            hatTrick: game.marks.length === 3 && game.marks.every(m => m.name === 'Bull')};
        game.serial++;
        game.pace = newPace();
        game.event = '';
        if (solo) {
            game.card.push(mark.points);
            game.scores[0] += mark.points;
            game.darts = game.card.length % 3;
            if (game.card.length === 9) finish(game, 0, 'card');
        } else if (game.phase === 'race') {
            raceHit(game, hit);
            game.darts++;
            if (!game.result && game.darts === 3) nextVisit(game);
        } else if (game.phase !== 'leg') {
            game.distances.push({seat, radius: Math.hypot(x, y)});
            nextVisit(game);
        } else {
            const left = game.scores[seat] - hit.value;
            if (left < 0 || left === 1 || (left === 0 && !hit.double)) {
                game.lastThrow.bust = left < 0 ? 'overshoot' : left === 1 ? 'left one' : 'double required';
                game.scores[seat] = game.start;
                game.event = 'bust';
                nextVisit(game);
            } else {
                game.scores[seat] = left;
                game.darts++;
                if (!left) winLeg(game, seat, 'checkout');
                else if (game.darts === 3) nextVisit(game);
            }
        }
    }

    function timeout(game) {
        if (game.result || game.phase === 'solo') return;
        if (game.phase === 'break') return nextLeg(game);
        game.pace = newPace();
        if (game.phase !== 'leg' && game.phase !== 'race') game.distances.push({seat: game.pending[0], radius: 1000});
        game.event = 'timeout';
        nextVisit(game);
    }

    function forfeit(game, seat) {
        if (game.result || game.out.includes(seat)) return;
        game.out.push(seat);
        const remaining = players(game);
        if (remaining.length === 1) return finish(game, remaining[0], 'forfeit');
        if (game.phase === 'break') return;
        if (game.phase !== 'leg' && game.phase !== 'race') {
            const contenders = [...game.pending, ...game.distances.map(entry => entry.seat)].filter(i => !game.out.includes(i));
            if (contenders.length === 1) {
                if (game.phase !== 'opening') return winBullOff(game, contenders[0]);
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
        if (double(left)) return [double(left)];
        if (darts < 2 || left > 170) return [];
        const options = [];
        for (const [label, factor] of [['T', 3], ['S', 1], ['D', 2]]) {
            for (let i = 20; i > 0; i--) options.push({name: label + i, value: factor * i});
        }
        options.push({name: '25', value: 25}, {name: 'Bull', value: 50});
        for (const a of options) {
            if (double(left - a.value)) return [a.name, double(left - a.value)];
        }
        if (darts === 3) {
            for (const a of options) {
                for (const b of options) {
                    const last = double(left - a.value - b.value);
                    if (last) return [a.name, b.name, last];
                }
            }
        }
        return [];
    }

    function guide(game) {
        const left = game.scores[game.pending[0]];
        const route = game.phase === 'leg' ? checkout(left, 3 - game.darts) : [];
        let name = 'Bull';
        if (game.phase === 'solo' || game.phase === 'race') {
            const call = target(game);
            if (call !== 25) name = (game.variant === 'order' ? 'S' : 'T') + call;
        } else if (game.phase === 'leg') {
            // With one dart left, leave a playable double instead of suggesting a bust.
            name = route[0] || (left <= 60 ? 'S' + (left > 40 ? left - 40 : 1) : left === 61 ? 'T19' : 'T20');
        }
        if (name === 'Bull') return {name, route, x: 0, y: 0};
        if (name === '25') return {name, route, x: 0, y: -7.5};
        const radius = {D: 96, T: 61.5, S: 79.5}[name[0]];
        return {name, route, ...point(Number(name.slice(1)), radius)};
    }

    const rules = {calls, variants, cricketTargets, target, visitMs, breakMs, maxRounds, unitsPerPixel, halfTrack,
        bed, point, aim, guide, create, land, timeout, forfeit, checkout};
    if (typeof module !== 'undefined' && module.exports) module.exports = rules;
    else root.Darts = rules;
})(typeof window !== 'undefined' ? window : globalThis);
