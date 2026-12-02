const {Entities} = require('../../shared/js/gametypes');

// Existing main-world enemies use the normal melee animation and private encounter stats.
const crab = {kind: Entities.CRAB, level: 2, hp: 4, damage: 2};
const rat = {kind: Entities.RAT, level: 3, hp: 4, damage: 1};
const snake = {kind: Entities.SNAKE, level: 5, hp: 4, damage: 3};
const guard = {kind: Entities.SKELETON, level: 8, hp: 8, damage: 3, elite: true};
const brute = {kind: Entities.OGRE, level: 12, hp: 12, damage: 4, elite: true};

module.exports = {
    area: {x: 69, y: 273, width: 7, height: 6},
    marshal: {x: 71, y: 275},
    starts: [[71,276], [72,276], [70,276], [71,274]],
    lanes: {west: [69,276], east: [75,276], north: [71,273], south: [71,278]},
    waveTimeMs: 26000, pauseMs: 4000, moveMs: 550, swingMs: 1800, playerHp: 36, recovery: 18,
    // Reinforcements repeat this wave's roster in order for each additional player.
    waves: [
        {pack: [crab, rat, crab, rat, crab], lanes: ['west','east']},
        {pack: [rat, crab, snake, rat, crab, rat, crab], lanes: ['east','south']},
        {pack: [snake, rat, crab, snake, crab, rat, crab, rat], lanes: ['north','east','west']},
        {pack: [crab, guard, rat, snake, crab, rat, snake, crab, rat], lanes: ['north','south','west']},
        {pack: [guard, rat, crab, snake, rat, guard, crab, snake, rat, crab], lanes: ['east','south','west']},
        {pack: [snake, crab, rat, guard, snake, crab, rat, guard, snake, crab, rat, crab], lanes: ['west','north','east']},
        {pack: [brute, rat, crab, snake, rat, guard, snake, crab, rat, guard, snake, rat, crab], lanes: ['north','west','south','east']},
        {pack: [guard, snake, rat, crab, brute, rat, snake, crab, guard, rat, snake, crab, guard, rat], lanes: ['west','north','east','south']},
        {pack: [snake, guard, rat, crab, brute, snake, rat, guard, crab, snake, rat, brute, crab, snake, rat, crab], lanes: ['east','west','south','north']},
        {pack: [brute, snake, rat, guard, crab, snake, rat, brute, crab, guard, snake, rat, crab, guard, snake, rat, brute, crab], lanes: ['north','east','south','west']}
    ]
};
