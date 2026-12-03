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

    // All cabinets use the same return gate and plunger. The left rim,
    // inlanes, slingshots and flipper positions belong to each table.
    const shooter = [
        ...rails([[243, 15], [272, 25], [288, 41], [306, 75], [306, 501], [278, 501], [278, 109]]),
        ...rails([[278, 99], [306, 113]], 'gate')
    ];

    const flipper = (side, x, y, length) => ({side, x, y, length});
    const bumper = (x, y, radius, points, power) => ({x, y, radius, points, power});
    const target = (x, y, points, radius = 8) => ({x, y, radius, points});
    const lane = (x, y, radius, label, points) => ({x, y, radius, label, points});
    const shot = (x, y, radius, label) => ({x, y, radius, label});

    const PINBALL_TABLES = Object.fromEntries([
        {
            id: 'pinball.lunaria-orbit', name: 'Lunaria Orbit', theme: 'orbit',
            objective: 'Light all three orbit lanes within 14 seconds to start Hyperdrive.',
            progressLabel: 'Orbit lanes', modeName: 'Hyperdrive', progressGoal: 3,
            colors: {background: '#101429', field: '#232844', rail: '#a5b7df', accent: '#87faff', secondary: '#fa8de8', glow: '#6580ff'},
            walls: [
                ...rails([[99, 466], [77, 461], [47, 430], [25, 397], [14, 363], [14, 102], [21, 70],
                    [40, 42], [67, 24], [102, 15], [243, 15]]),
                ...rails([[278, 349], [267, 393], [240, 433], [211, 466]]),
                ...rails([[45, 366], [56, 400], [87, 427]]),
                ...rails([[251, 353], [241, 391], [220, 421]]),
                ...rails([[45, 366], [76, 382], [87, 427]], 'sling'),
                ...rails([[251, 353], [223, 374], [220, 421]], 'sling'),
                ...rails([[54, 101], [63, 81], [85, 63], [109, 53], [145, 49], [191, 48], [228, 54], [254, 68]]),
                ...rails([[17, 214], [37, 235], [52, 270]]),
                ...rails([[245, 285], [260, 253], [277, 238]]),
                ...rails([[82, 298], [100, 321], [107, 345]])
            ],
            flippers: [flipper('left', 99, 466, 44), flipper('right', 211, 466, 44)],
            bumpers: [bumper(86, 175, 17, 450, 490), bumper(204, 163, 16, 450, 530),
                bumper(148, 226, 18, 600, 540), bumper(118, 127, 10, 300, 455)],
            targets: [target(50, 278, 250), target(235, 305, 450), target(254, 212, 350)],
            lanes: [lane(38, 135, 18, 'Outer orbit', 750), lane(155, 91, 20, 'Mid orbit', 750), lane(248, 127, 18, 'Inner orbit', 750)],
            mode: {type: 'orbit', duration: 12, multiplier: 2, bonus: 4500, combo: 14},
            skillShot: {lane: 0, points: 2400, seconds: 1.12},
            routes: [{
                id: 'star-loop', name: 'Star Loop', points: 650, window: 4,
                path: [[34, 91], [47, 68], [73, 45], [114, 35], [171, 33], [222, 29]],
                shots: [shot(34, 91, 20, 'Swingby'), shot(120, 35, 18, 'Zenith'), shot(222, 29, 19, 'Launch Arc')],
                reward: {name: 'Supernova', points: 7000, multiplier: 3, duration: 10}
            }]
        },
        {
            id: 'pinball.dragonforge', name: 'Dragonforge', theme: 'forge',
            objective: 'Drop all four rune targets to overheat the forge.',
            progressLabel: 'Runes struck', modeName: 'Overheat', progressGoal: 4,
            colors: {background: '#1d131d', field: '#3e242c', rail: '#dbb97f', accent: '#ffc064', secondary: '#ff795e', glow: '#ff6238'},
            walls: [
                ...rails([[105, 472], [76, 455], [39, 412], [17, 366], [17, 254], [24, 230], [17, 205],
                    [17, 109], [36, 68], [62, 42], [103, 23], [159, 15], [243, 15]]),
                ...rails([[278, 369], [260, 404], [247, 444], [221, 467]]),
                ...rails([[45, 376], [61, 425], [87, 441]]),
                ...rails([[256, 379], [234, 393], [228, 425]]),
                ...rails([[45, 376], [82, 394], [87, 441]], 'sling'),
                ...rails([[256, 379], [237, 376], [228, 425]], 'sling'),
                ...rails([[215, 287], [225, 251], [223, 212], [210, 183], [218, 154]]),
                ...rails([[17, 172], [42, 194], [53, 231]]),
                ...rails([[72, 254], [93, 276], [119, 297]]),
                ...rails([[56, 102], [74, 81], [111, 63]])
            ],
            flippers: [flipper('left', 105, 472, 46), flipper('right', 221, 467, 48), flipper('right', 216, 319, 31)],
            bumpers: [bumper(75, 171, 18, 500, 575), bumper(122, 202, 15, 520, 600),
                bumper(170, 179, 17, 630, 620), bumper(171, 269, 12, 340, 535)],
            targets: [target(77, 130, 900, 9), target(113, 109, 900, 9), target(158, 88, 900, 9), target(196, 123, 900, 9)],
            lanes: [{...lane(47, 150, 15, 'Bellows', 500), labelAbove: true}, lane(194, 50, 13, 'Chimney', 650)],
            mode: {type: 'drop-targets', duration: 11, multiplier: 3, bonus: 5500},
            skillShot: {lane: 1, points: 2800, seconds: 2},
            routes: [{
                id: 'molten-chute', name: 'Molten Chute', points: 750, window: 5,
                path: [[253, 350], [251, 301], [249, 253], [248, 190], [246, 153]],
                shots: [shot(253, 350, 22, 'Pour'), shot(249, 253, 24, 'Crucible'), shot(246, 153, 24, 'Anvil')],
                reward: {name: 'Molten Jackpot', points: 10500, multiplier: 2, duration: 8, kick: {vx: -355, vy: -495}}
            }]
        },
        {
            id: 'pinball.nexus-undertow', name: 'Nexus Undertow', theme: 'undertow',
            objective: 'Light both tidal lanes, then hit the golden treasure stud.',
            progressLabel: 'Treasure steps', modeName: 'Treasure Rush', progressGoal: 3,
            colors: {background: '#0b2126', field: '#18373d', rail: '#9bbec0', accent: '#79fed3', secondary: '#f6da83', glow: '#2ed5c6'},
            walls: [
                ...rails([[91, 455], [66, 450], [36, 420], [19, 385], [14, 346], [14, 116], [23, 80],
                    [50, 50], [85, 32], [142, 17], [192, 15], [243, 15]]),
                ...rails([[278, 342], [270, 381], [276, 410], [253, 455], [212, 478]]),
                ...rails([[39, 356], [47, 388], [75, 424]]),
                ...rails([[264, 392], [248, 424], [224, 448]]),
                ...rails([[39, 356], [70, 371], [75, 424]], 'sling'),
                ...rails([[264, 392], [228, 400], [224, 448]], 'sling'),
                ...rails([[58, 145], [53, 175], [52, 205], [58, 243], [71, 272], [70, 297], [87, 323]])
            ],
            flippers: [flipper('left', 91, 455, 50), flipper('right', 212, 478, 46)],
            bumpers: [bumper(104, 151, 15, 440, 454), bumper(195, 187, 16, 520, 504),
                bumper(125, 232, 15, 400, 412), bumper(253, 242, 14, 500, 445)],
            targets: [target(160, 122, 850, 12), target(90, 229, 250), target(235, 274, 250), target(256, 332, 350)],
            lanes: [lane(45, 213, 23, 'Ebb tide', 850), lane(182, 51, 13, 'Flood tide', 850)],
            mode: {type: 'treasure', duration: 15, multiplier: 2, bonus: 10000},
            skillShot: {lane: 1, points: 2600, seconds: 2},
            routes: [{
                id: 'reef-current', name: 'Reef Current', points: 700, window: 5,
                path: [[50, 318], [47, 283], [40, 259], [32, 218], [32, 180]],
                shots: [shot(50, 318, 24, 'Rescue Buoy'), shot(40, 259, 22, 'Reef Gate'), shot(32, 180, 17, 'Breakwater')],
                reward: {name: 'Lifeboat Save', repeatName: 'Lifeboat Jackpot', points: 6500, ballSave: 8}
            }]
        }
    ].map(table => [table.id, {...table, walls: [...shooter, ...table.walls]}]));

    return {BOARD_WIDTH, BOARD_HEIGHT, PLUNGER, PINBALL_TABLES};
});
