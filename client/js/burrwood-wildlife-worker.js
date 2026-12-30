// Small outdoor visitors for Burrwood's native renderer. Coordinates
// are in map tiles. Each finch has two clear landing sites, including the
// narrow diagonal boardwalk, so it never hops onto a tree or into water.
(function (root) {
    const finches = [
        [89,118, 91,117],    // Stump Square
        [131,129, 129,130],  // Autumn grove
        [150,18, 152,16],    // Heron dock
        [94,8, 93,6],        // Heron brook
        [129,544, 126,543],  // Falls pier
        [82,184, 81,185]     // Kite field
    ];
    // These sites already have a foraging bird in the landscape shader.
    const originalArtFinches = [
        [94,118, 92,117], [88,100, 90,101], [46,115, 48,115], [128,32, 127,31],
        [131,391, 129,391], [79,530, 77,528], [75,520, 73,521]
    ];
    // Flower beds, ferns and water lilies by day, porch lights and fires
    // after dusk. Avoid the area's existing copper skippers and duck families.
    const butterflies = [
        [93,121], [90,100], [135,135], [143,16], [140,547], [75,534], [89,532],
        [77,513], [131,26], [90,8], [125,67], [37,122], [135,393], [87,183]
    ];
    const moths = [
        [83,112], [89,112], [100,120], [97,121], [90,100], [130,131], [142,22],
        [135,550], [82,540], [70,522], [140,37], [121,60], [40,121]
    ];

    // Four finch poses (rest, peck, upstroke, downstroke), then three
    // wing widths. Colour variants share the same silhouettes.
    const birds = [
        [
            '........kkk...',
            '.......khhhk..',
            '......kbbccck.',
            '......kccckcaa',
            'kk..kkkdbbbk..',
            '.kbkhhbkaakk..',
            '..kdbbdaaaak..',
            '...kkdccack...',
            '.....kkkkk....',
            '......k.k.....'
        ], [
            '..............',
            '..............',
            'kk............',
            '.kbkkkkk......',
            '..kbhhhbkkk...',
            '...kbbbdkhhk..',
            '...kdddaabkck.',
            '....kkccaacck.',
            '.....kkkkk.kaa',
            '......k.k.....'
        ], [
            '...kk.........',
            '...khkk.......',
            '...kbhhk......',
            '...kbbbk.kkk..',
            '....kdbkkhhhk.',
            'kk..kddkbcckc.',
            '.kbkkdbkbbbaaa',
            '..kdbbdkaaak..',
            '...kkccaack...',
            '.....kkkkk....'
        ], [
            '..............',
            '.........kkk..',
            '........khhhk.',
            '....kkkkbcckc.',
            'kkkkhbbkbbbaaa',
            '.kbdhhbkaaak..',
            '..kkdhbkaak...',
            '....kdbkkk....',
            '....kdk.......',
            '....kk........'
        ]
    ];
    const wings = [
        ['.kk...kk.', 'khck.kchk', 'kbhckchbk', '.kdakadk.', '.khbkbhk.', '..kk.kk..'],
        ['..k...k..', '.kck.kck.', '.khbkbhk.', '..kakak..', '..kbkbk..', '...k.k...'],
        ['...k.k...', '...kck...', '...khk...', '...kbk...', '...kak...', '....k....']
    ];
    const width = 14, height = 10;
    function atlas(device) {
        const batch = root.GpuActorBatch, stride = width * birds.length;
        const pixels = new Uint8Array(stride * height * 4 * 4);
        function row(index, frames, colors) {
            const palette = colors.split(' ').map(hex => batch.rgba('#' + hex).map(v => Math.round(v * 255)));
            frames.forEach((frame, i) => frame.forEach((line, y) => {
                for (let x = 0; x < line.length; x++) {
                    const color = palette['kdbhac'.indexOf(line[x])];
                    if (color) pixels.set(color, ((index * height + y) * stride + i * width + x) * 4);
                }
            }));
        }
        row(0, birds, '211b35 233853 296597 6fc3c7 f9bd42 fff3cb');
        row(1, birds, '27192c 54324b 884735 d18749 f0a13c ffe5aa');
        row(2, wings, '39233d a14770 db6073 ffab73 fdd170 fff4ca');
        row(3, wings, '433049 855268 e6a96a ffd99a ffe6ac fffbe1');
        return batch.texture(device, 'Burrwood finches and pollinators', stride, height * 4, pixels);
    }

    const distanceSquared = (x, y, player) => (x - player.x - 8) ** 2 + (y - player.y - 15) ** 2;
    function nearest(view, x, y) {
        let d = view.player ? distanceSquared(x, y, view.player) : Infinity;
        if (view.players) for (const p of view.players) d = Math.min(d, distanceSquared(x, y, p));
        return Math.sqrt(d);
    }

    function finch(gpu, sheet, bird, view, time, x, y) {
        const {dx, dy, seed} = bird;
        const beat = view.reducedMotion ? 1 : (time + seed) % 5.4;
        // A hop, two pecks, turn and hop back. The turn happens at rest.
        const hop = Math.min(1, beat / .24) - Math.min(1, Math.max(0, (beat - 2.8) / .24));
        const elapsed = time - bird.takeoff;
        if (elapsed > .92 && !view.reducedMotion) {
            const home = nearest(view, bird.x, bird.y), away = nearest(view, bird.x + dx, bird.y + dy);
            const here = bird.away ? away : home, there = bird.away ? home : away;
            // Commit to an arc. Don't bounce back towards someone standing
            // between the two patches, or return until the path has cleared.
            if ((here < 28 && there > here + 5) || (bird.away && elapsed > 4 && home > 40)) {
                bird.away = !bird.away;
                bird.takeoff = time;
            }
        }
        const u = view.reducedMotion ? 1 : Math.min(1, (time - bird.takeoff) / .54);
        const travel = view.reducedMotion ? 0 : bird.away ? u : 1 - u;
        const arc = 4 * u * (1 - u);
        const lift = Math.round(17 * arc + 12 * hop * (1 - hop) * (1 - arc));
        const cx = x + Math.round(dx * travel + (hop - .5) * 7 * (1 - arc));
        const cy = y + Math.round(dy * travel);
        const right = u < 1 ? bird.away === (dx > 0) : beat < 2.52 || beat > 5.12;
        const peck = beat > 1.15 && beat < 1.31 || beat > 1.49 && beat < 1.63;
        const pose = u < 1 ? 2 + Math.floor(u * 7) % 2 : Number(peck);
        gpu.rect('actors', cx - 4, cy - 1, 8, 2, [0.09,0.07,0.14,.28 - arc * .2]);
        gpu.draw('actors', sheet, pose * width, bird.row * height, width, height,
            cx + (right ? -7 : 7), cy - height - lift, right ? width : -width, height);
    }

    class BurrwoodWildlife {
        static sheltering(view) {
            return view.storm > .05 || view.rain > .5 || view.snowfall > .02;
        }

        constructor(gpu) {
            this.gpu = gpu;
            this.flock = finches.concat(originalArtFinches).map(([x,y,a,b], i) => ({
                x: x * 16 + 8, y: y * 16 + 10, dx: (a - x) * 16, dy: (b - y) * 16,
                row: i % 2, seed: (x * 17 + y * 13) % 53 / 10, away: false, takeoff: -Infinity
            }));
        }

        destroy() {
            this.sheet?.destroy();
            this.sheet = null;
        }

        draw({mapId, view, scene, weather, lightOptions}, landscape, flocking = false, foraging = false) {
            if (mapId !== 'burrwood' || scene?.weatherExposure !== 'outdoor' ||
                view.ambienceEnabled === false || lightOptions?.ambience === false ||
                view.storm > .05 || view.rain > .5 || weather?.snow > .3) return;
            const gpu = this.gpu, ox = Math.round(-view.cameraX), oy = Math.round(-view.cameraY);
            const time = view.reducedMotion ? 0 : view.parallaxTime / 1000;
            const day = view.daylight >= .5;
            if (day && !flocking) for (let i = 0; i < (landscape ? finches.length : this.flock.length); i++) {
                const bird = this.flock[i], x = bird.x + ox, y = bird.y + oy;
                if (x < -60 || y < -60 || x > gpu.width + 60 || y > gpu.height + 60) continue;
                this.sheet ??= atlas(gpu.device);
                finch(gpu, this.sheet, bird, view, time, x, y);
            }
            if ((day && foraging) || view.rain > .05 || weather?.snow > .02 || view.snowDepth > .1) return;
            for (const [a,b] of day ? butterflies : moths) {
                const x = a * 16 + 8 + ox, y = b * 16 + 6 + oy;
                if (x < -24 || y < -24 || x > gpu.width + 24 || y > gpu.height + 32) continue;
                const t = time + a * 1.73 + b;
                const spread = view.reducedMotion ? 0 : Math.max(0, 1 - nearest(view, x - ox, y - oy) / 38);
                const dx = Math.round((day ? 11 : 8) * Math.sin(t * 1.8) + 3 * Math.cos(t * 3.3));
                const dy = Math.round(5 * Math.cos(t * 2.9) + 2 * Math.sin(t * 5.2) - 16 * spread);
                const pose = Math.round(1 + Math.sin(t * (day ? 16 : 21)));
                this.sheet ??= atlas(gpu.device);
                gpu.draw('actors', this.sheet, pose * width, (day ? 2 : 3) * height, 9, 6, x + dx - 4, y + dy - 7, 9, 6);
            }
        }
    }
    root.BurrwoodWildlife = BurrwoodWildlife;
})(self);
