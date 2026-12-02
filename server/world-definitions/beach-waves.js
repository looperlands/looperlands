const {Entities} = require('../../shared/js/gametypes');

// Existing main-world enemies use the normal melee animation and private encounter stats.
const goblin = {kind: Entities.GOBLIN, level: 2, hp: 4, damage: 2};
const rat = {kind: Entities.RAT, level: 3, hp: 4, damage: 1};
const snake = {kind: Entities.SNAKE, level: 5, hp: 4, damage: 3};
const guard = {kind: Entities.SKELETON, level: 8, hp: 8, damage: 3, elite: true};
const brute = {kind: Entities.OGRE, level: 12, hp: 12, damage: 4, elite: true};

module.exports = {
    area: {x: 55, y: 131, width: 10, height: 8},
    sign: {x: 59, y: 130},
    starts: [[59,135], [60,135], [58,135], [59,134]],
    lanes: {west: [55,135], east: [64,135], north: [59,131], south: [59,138]},
    waveTimeMs: 26000, pauseMs: 4000, moveMs: 550, swingMs: 1800, playerHp: 36, recovery: 18,
    // Reinforcements repeat this wave's roster in order for each additional player.
    waves: [
        {pack: [goblin, rat, goblin, rat, goblin], lanes: ['west','east']},
        {pack: [rat, goblin, snake, rat, goblin, rat, goblin], lanes: ['east','south']},
        {pack: [snake, rat, goblin, snake, goblin, rat, goblin, rat], lanes: ['north','east','west']},
        {pack: [goblin, guard, rat, snake, goblin, rat, snake, goblin, rat], lanes: ['north','south','west']},
        {pack: [guard, rat, goblin, snake, rat, guard, goblin, snake, rat, goblin], lanes: ['east','south','west']},
        {pack: [snake, goblin, rat, guard, snake, goblin, rat, guard, snake, goblin, rat, goblin], lanes: ['west','north','east']},
        {pack: [brute, rat, goblin, snake, rat, guard, snake, goblin, rat, guard, snake, rat, goblin], lanes: ['north','west','south','east']},
        {pack: [guard, snake, rat, goblin, brute, rat, snake, goblin, guard, rat, snake, goblin, guard, rat], lanes: ['west','north','east','south']},
        {pack: [snake, guard, rat, goblin, brute, snake, rat, guard, goblin, snake, rat, brute, goblin, snake, rat, goblin], lanes: ['east','west','south','north']},
        {pack: [brute, snake, rat, guard, goblin, snake, rat, brute, goblin, guard, snake, rat, goblin, guard, snake, rat, brute, goblin], lanes: ['north','east','south','west']}
    ]
};
