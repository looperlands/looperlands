// Share the same call between the Duckville floor and the cabinet.
(function (root, factory) {
    if (typeof module === 'object' && module.exports) module.exports = factory();
    else if (typeof define === 'function') define(factory);
    else root.DartsFeedback = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
    const beds = {S: 'Single', D: 'Double', T: 'Triple'};

    function impact({lastThrow, event, result, legResult, scores}) {
        const {name, points, seat, phase, visitTotal, hatTrick} = lastThrow;
        const bed = beds[name[0]] ? beds[name[0]] + ' ' + name.slice(1) : name;
        const big = (value, praise) => ({value, praise, scale: 2, color: '#ffdf55', duration: 1550, tier: 3});
        const miss = (value, praise) => ({value, praise, scale: 1, color: '#ff8c98', duration: 850, tier: 0});
        if (lastThrow.bust) return miss('Bust!', name + ' · Back to ' + scores[seat]);
        if (legResult === 'checkout') return big('Checkout!', bed + ' · ' + points);
        if (result === 'card' && scores[seat] === 501) return big('501!', 'Perfect card · Bull');
        if (name === 'Miss') return miss('Miss', 'Off the board');
        if (phase === 'race') {
            const {advance, bonus} = lastThrow;
            if (result) return big('Complete!', bed);
            if (!advance && !bonus) return miss(bed, 'No progress');
            return {value: bed, praise: bonus ? '+' + bonus + ' points' : '+' + advance,
                color: '#6affe0', scale: 1.2 + advance * .22, duration: 980, tier: advance > 1 || bonus ? 2 : 1};
        }
        if (phase === 'opening' || phase === 'tiebreak' || phase === 'decider') {
            return {value: bed, praise: event === 'tie' ? 'Dead heat' : '', scale: 1.25, color: '#ffe498', duration: 900, tier: 1};
        }
        if (!points) return miss(bed, 'Wrong target · 0');
        if (visitTotal === 180) return big('180!', 'Three triple 20s');
        if (hatTrick) return big('150!', 'Hat trick · Bull');
        const high = points >= 50 || name.startsWith('T');
        return {
            value: (phase === 'solo' ? '+' : '') + points,
            praise: bed + (high ? '!' : ''),
            color: high ? '#ffdf55' : points >= 25 ? '#6affe0' : '#fff2c0',
            scale: 1 + points / 75 + (high ? .2 : 0),
            duration: high ? 1180 : 900, tier: high ? 2 : 1
        };
    }

    function show(manager, call, x, y) {
        return manager.addDamageInfo(call.value, x, y, 'combo', 'nexus-darts', false, call);
    }

    return {impact, show};
});
