// The existing crab nameplate displays level. A normal player strike deals 4 HP.
const shore = {level: 2, hp: 4, damage: 1};
const reef = {level: 4, hp: 4, damage: 2};
const hardShell = {level: 6, hp: 8, damage: 2, elite: true};
const veteran = {level: 8, hp: 8, damage: 3, elite: true};
const champion = {level: 10, hp: 12, damage: 3, elite: true};

module.exports = {
    area: {x: 69, y: 273, width: 7, height: 6},
    marshal: {x: 71, y: 275},
    starts: [[71,276], [72,276], [70,276], [71,274]],
    lanes: {west: [69,276], east: [75,276], north: [71,273], south: [71,278]},
    waveTimeMs: 30000, pauseMs: 4000, moveMs: 550, swingMs: 1800, playerHp: 36, recovery: 12,
    // Spawn order follows the lanes. Each additional crew member adds one crab of the last rank.
    waves: [
        {crabs: [shore, shore], lanes: ['west']},
        {crabs: [reef, shore, shore], lanes: ['east']},
        {crabs: [reef, shore, reef, shore], lanes: ['west','east']},
        {crabs: [reef, reef, reef, reef, shore], lanes: ['north','south']},
        {crabs: [hardShell, reef, reef, reef, shore], lanes: ['east','south']},
        {crabs: [hardShell, reef, reef, reef, reef, reef], lanes: ['west','north','east']},
        {crabs: [veteran, reef, reef, reef, reef, reef, reef], lanes: ['north','west','south']},
        {crabs: [veteran, hardShell, reef, reef, reef, reef, reef], lanes: ['west','north','east','south']},
        {crabs: [veteran, veteran, reef, reef, reef, reef, reef, reef], lanes: ['east','west','south','north']},
        {crabs: [champion, veteran, veteran, reef, reef, reef, reef, reef, reef], lanes: ['north','east','south','west']}
    ]
};
