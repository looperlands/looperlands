// Tile coordinates in the Beach scene of main. All spawn lanes are on open sand.
module.exports = {
    area: {x: 69, y: 273, width: 7, height: 6},
    marshal: {x: 71, y: 275},
    starts: [[71,276], [72,276], [70,276], [71,274]],
    lanes: {west: [69,276], east: [75,276], north: [71,273], south: [71,278]},
    pauseMs: 4000, moveMs: 550, swingMs: 1800, playerHp: 36, recovery: 12,
    waves: [
        {count: 2, lanes: ['west']},
        {count: 3, lanes: ['east']},
        {count: 4, lanes: ['west','east']},
        {count: 5, lanes: ['north','south']},
        {count: 5, elites: 1, lanes: ['east','south']},
        {count: 6, elites: 1, lanes: ['west','north','east']},
        {count: 7, elites: 1, lanes: ['north','west','south']},
        {count: 7, elites: 2, lanes: ['west','north','east','south']},
        {count: 8, elites: 2, lanes: ['east','west','south','north']},
        {count: 9, elites: 3, lanes: ['north','east','south','west']}
    ]
};
