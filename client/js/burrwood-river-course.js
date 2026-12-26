define([], function () {
    const start = 26 * 16 + 8;
    const finish = 133 * 16 + 8;
    const hz = 60;
    const clampLane = value => Math.max(-1, Math.min(1, value));

    // Rows 121–130 isolate the River Road channel from the ponds on either side.
    // The bridge decks replace water in the map. Join their two banks underneath.
    function chart(map) {
        const river = [], bridges = [];
        let previous;
        for (let x = 24; x <= 135; x++) {
            const wet = [];
            for (let y = 121; y <= 130; y++) {
                const tile = map.data[y * map.width + x];
                if ([].concat(tile).some(id => id >= 36 && id <= 42)) wet.push(y);
            }
            if (!wet.length) continue;
            const mid = (wet[0] + wet[wet.length - 1] + 1) * 8;
            const room = wet.length * 8 - 6;
            if (previous !== undefined && previous < x - 1) {
                bridges.push({left: (previous + 1) * 16, right: x * 16});
                const bank = river[previous];
                for (let i = previous + 1; i < x; i++) {
                    river[i] = {mid: bank.mid + (mid - bank.mid) * (i - previous) / (x - previous),
                        room: Math.min(room, bank.room)};
                }
            }
            river[x] = {mid, room};
            previous = x;
        }

        function channel(px) {
            const column = Math.max(24, Math.min(134.99, (px - 8) / 16));
            const x = Math.floor(column), a = river[x], b = river[x + 1];
            return {mid: a.mid + (b.mid - a.mid) * (column - x), room: a.room + (b.room - a.room) * (column - x)};
        }
        const level = (x, lane) => {
            const {mid, room} = channel(x);
            return mid + room * lane;
        };
        return {channel, level, bridges};
    }

    // Lane −1 is the north bank, +1 the south. The same line works at every width.
    const marks = [
        [29, .56, 'gust'], [38, -.58, 'log'], [41, -.54, 'gust'], [46, .55, 'duck'],
        [50, -.54, 'gust'], [54, .2, 'log'], [63, -.44, 'gust'], [67, .6, 'duck'],
        [70, .53, 'gust'], [74, -.45, 'log'], [80, .75, 'gust'], [91, -.6, 'log'],
        [95, -.57, 'gust'], [100, .56, 'duck'], [111, -.65, 'gust'], [115, .2, 'log'],
        [119, -.54, 'gust'], [124, -.43, 'duck'], [128, .52, 'gust']
    ].map(([column, lane, type]) => ({x: column * 16 + 8, lane, type}));

    function create() {
        return {x: start, rival: start - 20, lane: .56, tick: 0, next: 0, gusts: 0,
            boost: 0, slow: 0, recharge: 0, winner: null};
    }

    function boost(race) {
        if (race.winner || race.recharge > 0) return false;
        race.boost = Math.min(2.6 * hz, race.boost + 1.45 * hz);
        race.slow = 0;
        race.recharge = 7.5 * hz;
        return true;
    }

    function step(race, aim) {
        if (race.winner) return;
        race.tick++;
        const steering = 3.15 / hz;
        race.lane = clampLane(race.lane + Math.max(-steering, Math.min(steering, aim - race.lane)));
        race.x += (race.slow ? 22 : race.boost ? 88 : 50) / hz;
        race.rival += (57 + 3 * Math.sin(race.tick * 1.1 / hz)) / hz;
        if (race.slow) race.slow--;
        if (race.boost) race.boost--;
        if (race.recharge) race.recharge--;

        if (Math.max(race.x, race.rival) >= finish) {
            race.winner = race.x >= race.rival ? 'you' : 'purl';
            return;
        }
        const mark = marks[race.next];
        if (!mark || mark.x > race.x + 6) return;
        race.next++;
        if (Math.abs(mark.lane - race.lane) >= (mark.type === 'gust' ? .48 : .64)) return;
        if (mark.type === 'gust') {
            race.gusts++;
            race.slow = 0;
            race.boost = Math.min(2.6 * hz, race.boost + .95 * hz);
        } else {
            race.boost = 0;
            race.slow = 1.25 * hz;
        }
        return mark.type;
    }

    return {start, finish, hz, marks, chart, create, boost, step};
});
