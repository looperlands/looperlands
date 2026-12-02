(function (factory) {
    if (typeof module === 'object' && module.exports) module.exports = factory();
    else define(factory);
})(function () {
    const BOARD_WIDTH = 320;
    const BOARD_HEIGHT = 528;
    const PLUNGER = {x: 292, y: 487};

    function rails(points, kind = 'rail') {
        return points.slice(1).map(([x2, y2], index) => {
            const [x1, y1] = points[index];
            return {x1, y1, x2, y2, kind};
        });
    }

    const cabinet = [
        ...rails([[99, 466], [77, 461], [30, 406], [14, 363], [14, 86], [24, 58], [44, 34], [74, 15],
            [248, 15], [272, 25], [288, 41], [306, 75], [306, 501], [278, 501], [278, 109]]),
        ...rails([[278, 351], [264, 405], [236, 449], [211, 466]]),
        ...rails([[45, 368], [62, 407], [87, 427]]),
        ...rails([[252, 358], [237, 398], [219, 422]]),
        ...rails([[45, 368], [79, 388], [87, 427]], 'sling'),
        ...rails([[252, 358], [224, 380], [219, 422]], 'sling'),
        ...rails([[278, 99], [306, 113]], 'gate')
    ];

    const bumper = (x, y, radius, points, power) => ({x, y, radius, points, power});
    const target = (x, y, points, radius = 8) => ({x, y, radius, points});
    const lane = (x, y, radius, label, points) => ({x, y, radius, label, points});

    const PINBALL_TABLES = Object.fromEntries([
        {
            id: 'pinball.lunaria-orbit', name: 'Lunaria Orbit', theme: 'orbit',
            objective: 'Light all three orbit lanes within 14 seconds to start Hyperdrive.',
            progressLabel: 'Orbit lanes', modeName: 'Hyperdrive', progressGoal: 3,
            colors: {background: '#101429', field: '#232844', rail: '#a5b7df', accent: '#87faff', secondary: '#fa8de8', glow: '#6580ff'},
            walls: [
                ...rails([[16, 158], [38, 178], [54, 206]]),
                ...rails([[84, 95], [107, 71], [130, 63]]),
                ...rails([[253, 213], [265, 186], [276, 174]]),
                ...rails([[83, 293], [98, 310], [107, 335]]),
                ...rails([[193, 336], [208, 309], [228, 289]])
            ],
            bumpers: [bumper(92, 142, 17, 450, 490), bumper(199, 154, 16, 450, 530), bumper(145, 218, 16, 600, 540)],
            targets: [target(50, 270, 250), target(245, 276, 250)],
            lanes: [lane(42, 133, 16, 'Outer orbit', 750), lane(153, 94, 18, 'Mid orbit', 750), lane(243, 128, 17, 'Inner orbit', 750)],
            mode: {type: 'orbit', duration: 12, multiplier: 2, bonus: 4500, combo: 14}
        },
        {
            id: 'pinball.dragonforge', name: 'Dragonforge', theme: 'forge',
            objective: 'Drop all four rune targets to overheat the forge.',
            progressLabel: 'Runes struck', modeName: 'Overheat', progressGoal: 4,
            colors: {background: '#1d131d', field: '#3e242c', rail: '#dbb97f', accent: '#ffc064', secondary: '#ff795e', glow: '#ff6238'},
            walls: [
                ...rails([[16, 119], [33, 138], [39, 164]]),
                ...rails([[256, 150], [267, 124], [275, 113]]),
                ...rails([[44, 228], [57, 245], [63, 270]]),
                ...rails([[242, 306], [227, 324], [219, 351]])
            ],
            bumpers: [bumper(86, 180, 15, 470, 560), bumper(228, 176, 16, 490, 570),
                bumper(155, 245, 17, 630, 620), bumper(210, 269, 12, 300, 555)],
            targets: [target(94, 102, 900, 9), target(128, 104, 900, 9), target(168, 108, 900, 9), target(205, 106, 900, 9)],
            lanes: [lane(48, 177, 12, 'Bellows', 500), lane(248, 220, 14, 'Chimney', 650)],
            mode: {type: 'drop-targets', duration: 11, multiplier: 3, bonus: 5500}
        },
        {
            id: 'pinball.nexus-undertow', name: 'Nexus Undertow', theme: 'undertow',
            objective: 'Light both tidal lanes, then hit the golden treasure stud.',
            progressLabel: 'Treasure steps', modeName: 'Treasure Rush', progressGoal: 3,
            colors: {background: '#0b2126', field: '#18373d', rail: '#9bbec0', accent: '#79fed3', secondary: '#f6da83', glow: '#2ed5c6'},
            walls: [
                ...rails([[30, 189], [46, 218], [46, 254], [63, 281]]),
                ...rails([[258, 149], [249, 183], [258, 220], [277, 238]]),
                ...rails([[17, 316], [36, 327], [55, 350]]),
                ...rails([[171, 273], [182, 288], [183, 312]])
            ],
            bumpers: [bumper(96, 151, 15, 440, 540), bumper(192, 190, 16, 520, 600),
                bumper(111, 253, 14, 400, 490), bumper(224, 260, 15, 500, 530)],
            targets: [target(147, 132, 850, 12), target(59, 292, 250), target(245, 315, 250)],
            lanes: [lane(63, 211, 15, 'Ebb tide', 850), lane(226, 117, 18, 'Flood tide', 850)],
            mode: {type: 'treasure', duration: 15, multiplier: 2, bonus: 10000}
        }
    ].map(table => [table.id, {...table, walls: [...cabinet, ...table.walls]}]));

    return {BOARD_WIDTH, BOARD_HEIGHT, PLUNGER, PINBALL_TABLES};
});
