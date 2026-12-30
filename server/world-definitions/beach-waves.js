const {Entities} = require('../../shared/js/gametypes');

// Existing main-world enemies use the normal melee animation and private encounter stats.
const {layout} = require('./survival-site');
const rat = {kind: Entities.RAT, level: 3, hp: 4, damage: 1};
const snake = {kind: Entities.SNAKE, level: 5, hp: 4, damage: 3};
const guard = {kind: Entities.SKELETON, level: 8, hp: 8, damage: 3, elite: true};
const brute = {kind: Entities.OGRE, level: 12, hp: 12, damage: 4, elite: true};

module.exports = function settingsFor(site) {
    const {name,x,y,width,height,waveSeconds,commonMob}=site;
    const common={kind:Entities[commonMob.toUpperCase()],level:2,hp:4,damage:2};
    const recovery = 18;
    const formations = [
        {title: 'Pincer', count: 6, pack: [common, rat, common], lanes: ['west','east']},
        {title: 'Rat swarm', count: 9, pack: [rat, rat, common, rat], lanes: ['south','west','east']},
        {title: 'Viper rush', count: 9, pack: [snake, common, rat, snake], lanes: ['north','east']},
        {title: 'Bone patrol', count: 10, pack: [guard, rat, common, snake], lanes: ['west','north','east']},
        {title: 'Ogre siege', count: 11, pack: [brute, rat, guard, common, snake, common], lanes: ['north','east','south','west']}
    ];
    const compass = ['north','east','south','west'];
    return {
        name, area:{x,y,width,height}, ...layout(site),
        waveTimeMs: waveSeconds*1000, pauseMs: 4000, moveMs: 550, swingMs: 1800, playerHp: 36, recovery,
        endlessWave(number) {
            const cycle = Math.floor((number-1)/formations.length);
            const formation = formations[(number-1)%formations.length];
            // Rotate the approach each circuit. Cap the roster so a timed clear stays possible.
            const length = formation.count + Math.min(8, cycle*2);
            return {
                title: formation.title,
                lanes: formation.lanes.map(lane=>compass[(compass.indexOf(lane)+cycle)%compass.length]),
                pack: Array.from({length}, (_,i)=>formation.pack[i%formation.pack.length]),
                recovery: Math.max(6, recovery-cycle*3)
            };
        },
        // Reinforcements repeat this wave's roster in order for each additional player.
        waves: [
            {pack: [common, rat, common, rat, common], lanes: ['west','east']},
            {pack: [rat, common, snake, rat, common, rat, common], lanes: ['east','south']},
            {pack: [snake, rat, common, snake, common, rat, common, rat], lanes: ['north','east','west']},
            {pack: [common, guard, rat, snake, common, rat, snake, common, rat], lanes: ['north','south','west']},
            {pack: [guard, rat, common, snake, rat, guard, common, snake, rat, common], lanes: ['east','south','west']},
            {pack: [snake, common, rat, guard, snake, common, rat, guard, snake, common, rat, common], lanes: ['west','north','east']},
            {pack: [brute, rat, common, snake, rat, guard, snake, common, rat, guard, snake, rat, common], lanes: ['north','west','south','east']},
            {pack: [guard, snake, rat, common, brute, rat, snake, common, guard, rat, snake, common, guard, rat], lanes: ['west','north','east','south']},
            {pack: [snake, guard, rat, common, brute, snake, rat, guard, common, snake, rat, brute, common, snake, rat, common], lanes: ['east','west','south','north']},
            {pack: [brute, snake, rat, guard, common, snake, rat, brute, common, guard, snake, rat, common, guard, snake, rat, brute, common], lanes: ['north','east','south','west']}
        ]
    };
};
