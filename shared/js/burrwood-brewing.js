// The preview and the authoritative brew use the same chemistry. Only the server
// supplies the ingredients, spends inventory and applies the resulting modifiers.
(function (factory) {
    if (typeof define === 'function' && define.amd) define([], factory);
    else module.exports = factory();
})(function () {
    // Columns are ordinary, rare and very rare. Only the strongest ingredient
    // counts, so adding a second rare ingredient never multiplies its bonus.
    const properties = {
        Mending: ['hpRegen', 12, 20, 30], Guard: ['meleeDamageTaken', -6, -8, -10],
        Might: ['meleeDamageDealt', 6, 8, 10], Aim: ['rangedDamageDealt', 6, 8, 10],
        Haste: ['attackRate', 6, 8, 10], Veil: ['stealth', 12, 16, 20],
        Angling: ['targetWidth', 6, 8, 10], Insight: ['xp', 5, 7, 10]
    };
    const friends = {
        'Guard+Mending': 'hearth', 'Haste+Might': 'rush',
        'Aim+Veil': 'quill', 'Angling+Insight': 'bobbin'
    };
    // These keys are saved in the notebook. Substituting ingredients, a
    // different finish or a different label still counts as one discovery.
    const specials = {
        silver: ['Silvercurrent', 'Start with Sunplum. Pair its Fortune with a fish that helps your cast.'],
        pockets: ['Lucky Pockets', 'Try Skipper Nut with a quick herb from Stump Square.'],
        fortune: ['Double Fortune', 'Try two sources of Fortune in the same pot.'],
        foxfire: ['Foxfire', 'A luminous mushroom and a sprig of mint reveal hidden growth.'],
        briar: ['Briarcoat', 'Start with Hollow Bark. Look for berries that grow on thorns.'],
        hearth: ['Hearthkeeper', 'One ingredient guards you. Its partner should mend wounds.'],
        rush: ['Thornrush', 'Mix a fiery source of Might with something that quickens your attacks.'],
        quill: ['Silent Quill', 'Try a keen-eyed ingredient with one that hides your tracks.'],
        bobbin: ['Bobbin’s Luck', 'Pair the Angling of a common river fish with a little Insight.']
    };
    const rivals = new Set(['Mending+Might', 'Guard+Haste', 'Aim+Angling', 'Insight+Veil']);
    const finishes = {
        Long: '10 extra seconds', Strong: '1.5× power, half time',
        Bind: 'Keep both rival effects',
        Overboil: 'Double power, half time. Take 20% more melee damage or attack 20% slower with Guard.',
        Buoyant: 'Widen the fishing target by 8%',
        Dew: 'Halve drawbacks, rounding away from zero',
        Wisp: 'Reveal ripe plants 8 tiles farther away',
        Moonlit: '20 extra seconds, attack 20% slower'
    };

    // Complete triples take precedence over ordinary reactions. The first
    // two ingredients are interchangeable, but the finishing step matters.
    const secrets = {
        'coalfin+velvetcap+woodmint': {name: 'Cindercoat', seconds: 90, fx: 'ember', secret: 'cindercoat',
            hint: 'Hook a Coalfin off a copper bridge. Pair it with a velvet cap and finish with mint.',
            stats: {lavaWard: 100, meleeDamageTaken: -8}},
        'glassjaw+reedheart+cinderfig': {name: 'Glasswater', seconds: 60, fx: 'ripple', secret: 'glasswater',
            hint: 'Mix Glassjaw with the heart of a reed. Stir in a fig from the kiln last.',
            stats: {lavaWard: 50, targetWidth: 12, rareCatch: 35}},
        'emberbloom+sunforge+copperbulb': {name: 'Forgeheart', seconds: 45, fx: 'ember', secret: 'forgeheart',
            hint: 'Pair the orchard’s golden koi with an ember flower. Finish with a copper bulb.',
            stats: {reflect: 22, meleeDamageDealt: 12, attackRate: -10}},
        'rainbell+rudderleaf+batberry': {name: 'Sky River', seconds: 60, fx: 'ripple', secret: 'sky',
            hint: 'Pair Trout Run’s golden leaf with a hanging bell. Finish with a berry from the sky.',
            stats: {rareCatch: 70, targetWidth: 10, stealth: -30}},
        'dust+willowveil+moonlace': {name: 'Ghost of the Grove', seconds: 45, fx: 'moon', secret: 'ghost',
            hint: 'Look for a veiled fish at Kingfisher bend. Add moth dust and finish with a silver flower.',
            stats: {stealth: 80, hate: -50, meleeDamageDealt: -20}},
        'emberbloom+kilntea+gin': {name: 'King’s Last Breath', seconds: 20, fx: 'ember', secret: 'kiln',
            hint: 'Start with the Kiln King’s tea. Add a fiery flower and finish with gin.',
            stats: {meleeDamageDealt: 50, rangedDamageDealt: 50}, surge: 12, fatigue: -25},
        'echoeel+fallwarden+mistbell': {name: 'The River Remembers', seconds: 90, fx: 'ripple', secret: 'river',
            hint: 'Try the Warden and an echo from the falls. Finish with a violet bell.',
            stats: {targetWidth: 20, meleeDamageDealt: -15}},
        'glowmorel+lotuscrown+honey': {name: 'Bloom of Life', seconds: 60, fx: 'firefly', secret: 'bloom',
            hint: 'A crowned fish and a glowing mushroom need a sweet finish from the lanterns.',
            stats: {hpRegen: 100, attackRate: -15}},
        'bellringer+velvetcap+cinderfig': {name: 'Midnight Mischief', seconds: 60, fx: 'honey', secret: 'skipper',
            hint: 'Start with the Bellringer. Add a red mushroom and finish with a fig from the kiln.',
            stats: {attackRate: 25, meleeDamageDealt: -15}},
        'petalfin+plumheart+woodmint': {name: 'Plum Blossom Tea', seconds: 90, fx: 'firefly', secret: 'plum',
            hint: 'Look for a pink flower and a pink-finned fish in Plum Forest. Finish with mint from Stump Square.',
            stats: {forageRadius: 12, targetWidth: 12}},
        'fallstar+petalfin+glasslotus': {name: 'Starfall Draught', seconds: 90, fx: 'ripple', secret: 'starfall',
            hint: 'Pair a pink fin from Plum Forest with a star from the Seven Falls shallows. Finish with a bloom from Pike’s dock.',
            stats: {targetWidth: 100, rareCatch: 100}}
    };

    const discoveries = [
        ...Object.entries(specials).map(([id, [, hint]]) => ({id, hint, tier: 'Special'})),
        ...Object.values(secrets).map(({secret: id, hint}) => ({id, hint, tier: 'Legendary'}))
    ];

    function mix(base, partner, last) {
        const a = base.property, b = partner.property, finish = last?.finish;
        const pair = [a, b].sort().join('+');
        const ingredients = [base.id, partner.id].sort().join('+');
        const special = last && secrets[ingredients + '+' + last.id];
        if (special) return {...special, discovery: special.secret};
        const conflict = rivals.has(pair);
        const split = conflict && finish !== 'Bind';
        const same = a === b;
        const double = finish === 'Overboil';
        const strong = finish === 'Strong';
        const potency = Math.max(base.potency || 0, partner.potency || 0, last?.potency || 0);
        const power = (same ? 2 : 1) * (double ? 2 : strong ? 1.5 : 1);
        const friendly = friends[pair] || pair === 'Angling+Fortune';
        let seconds = (friendly ? 40 : 30) + potency * 10;
        if (conflict) seconds = split ? 15 : 20 + potency * 5;
        if (strong || double) seconds = Math.ceil(seconds / 2);
        if (finish === 'Long') seconds += 10;
        if (finish === 'Moonlit') seconds += 20;

        const stats = {};
        const add = (stat, amount) => {stats[stat] = (stats[stat] || 0) + amount;};
        let discovery = friends[pair];
        let fx = 'spark';
        let warning, blocked;
        if (!conflict && finish === 'Bind') blocked = 'Bind only helps rivals. Remove the finish or try another.';
        if (pair === 'Angling+Fortune') {
            discovery = 'silver';
            fx = 'ripple';
            // Even the strongest Silvercurrent stays below Sky River.
            add('rareCatch', Math.min(65, Math.round((25 + potency * 10) * power)));
            add('targetWidth', -15);
        } else if (ingredients === 'glowmorel+woodmint') {
            discovery = 'foxfire';
            fx = 'firefly';
            add('forageRadius', Math.round((6 + potency) * power));
            add('stealth', -30);
        } else if (ingredients === 'bark+briarberry') {
            discovery = 'briar';
            fx = 'thorn';
            add('reflect', (12 + potency * 4) * power);
            add('attackRate', -15);
        } else {
            const active = split || same ? [a] : [a, b];
            for (const property of active) {
                if (property === 'Fortune') {
                    discovery = same ? 'fortune' : 'pockets';
                    fx = 'clover';
                    add('extraDrop', Math.min(75, Math.round((15 + potency * 5) * power)));
                    add('hate', 25);
                } else {
                    const [stat, ...values] = properties[property];
                    add(stat, Math.round(values[potency] * power));
                }
            }
            if (split) {
                warning = b + ' lost. Bind with Honeycap or Mistbell.';
                fx = 'soot';
            } else if (conflict) fx = 'honey';
            else if (fx === 'spark' && active.includes('Veil')) fx = 'moon';
        }
        if (finish === 'Buoyant') add('targetWidth', 8);
        if (finish === 'Wisp') add('forageRadius', 8);
        if (finish === 'Dew') {
            const drawbacks = Object.keys(stats).filter(stat => !beneficial(stat, stats[stat]));
            if (!drawbacks.length) blocked = 'Dew needs a drawback. Try a Fortune brew.';
            for (const stat of drawbacks) stats[stat] = Math.sign(stats[stat]) * Math.ceil(Math.abs(stats[stat]) / 2);
        }
        if (double) {
            if (stats.meleeDamageTaken < 0) add('attackRate', -20);
            else add('meleeDamageTaken', 20);
        }
        if (finish === 'Moonlit') add('attackRate', -20);
        if (!Object.entries(stats).some(([stat, value]) => beneficial(stat, value))) {
            blocked = 'This finish cancels all benefits. Try Woodmint for extra time.';
        }
        const name = discovery ? specials[discovery][0] : split ? 'Split ' + a : same ? 'Pure ' + a : a + ' & ' + b;
        return {name, seconds, stats, fx, finish, warning, blocked, discovery, potency};
    }

    function beneficial(stat, value) {
        return stat === 'meleeDamageTaken' || stat === 'hate' ? value < 0 : value > 0;
    }

    const labels = {
        hpRegen: 'regeneration', meleeDamageTaken: 'melee damage taken', meleeDamageDealt: 'melee damage',
        rangedDamageDealt: 'ranged damage', attackRate: 'attack speed', stealth: 'stealth', xp: 'XP',
        hate: 'aggro', targetWidth: 'fishing target size'
    };
    function describe(stat, n) {
        if (stat === 'lavaWard') return n + '% less damage from Lavaland vents';
        if (stat === 'targetWidth' && n === 100) return '2× fishing target size';
        if (stat === 'rareCatch' && n === 100) return 'Keep the rarer of two rolls on every cast';
        if (stat === 'rareCatch') return n + '% chance to roll twice and hook the rarer catch';
        if (stat === 'extraDrop') return n + '% chance to retry an empty drop for provisions';
        if (stat === 'reflect') return 'Return ' + n + '% melee damage to ordinary mobs';
        if (stat === 'forageRadius') return 'Light up ripe plants within ' + n + ' tiles';
        return (n > 0 ? '+' : '') + n + '% ' + labels[stat];
    }

    return {mix, finishes, discoveries, beneficial, describe, cooldown: 90};
});
