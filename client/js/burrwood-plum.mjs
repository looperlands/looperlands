import {hash, Rng} from './lib/pixelfx/core/math.mjs';

// A mature riverside plum. Distances are native Burrwood pixels from the roots.
// The order is significant: two layers of blossom with the forks between them.
export const WOOD = 0, BLOSSOM = 1, FALLEN = 2, DRIFT = 3, GUST = 4;
export const LEAF = 5, FLOWER = 6, HOLLOW = 7;
export const STRIDE = 8; // two vec4s per instance, see Part in burrwood-plum.wgsl

export function grow(seed) {
    const rng = new Rng(seed);
    const back = [], wood = [], front = [], litter = [], drift = [];
    const flowers = [], tips = [];
    const range = (a, b) => rng.range(a, b);
    const point = (x, y, radius) => ({x, y, radius});
    const mirror = rng.sign(), reach = range(.89, 1.06), height = range(.92, 1.05);
    const lean = range(-5, 5);
    const habit = ['swept', 'round', 'weeping', 'upright'][hash(seed) % 4];

    // Shape the skeleton before growing its forks. Blossom fans keep their
    // native proportions even on the narrow, high-shouldered trees.
    function crownPoint(x, y, radius) {
        if (habit === 'swept') {
            x = x * .77 - Math.max(0, -y - 37) * .46;
            y *= .92;
        } else if (habit === 'weeping') {
            x *= 1.05;
            y = y * .87 + Math.max(0, Math.abs(x) - 25) * .18;
        } else if (habit === 'upright') {
            x *= .70;
            y = y * .84 - 22;
        }
        return point(lean + x * mirror, y * height, radius);
    }

    // Kinks are perpendicular to the limb. Each child starts on an actual
    // joint, including the small forks that show through the pink.
    function limb(start, end, steps, kink) {
        const path = [start];
        const dx = end.x - start.x, dy = end.y - start.y;
        const length = Math.hypot(dx, dy) || 1;
        const grain = rng.next();
        for (let i = 1; i <= steps; i++) {
            const t = i / steps;
            const bend = range(-kink, kink) * Math.sin(t * Math.PI);
            const next = i === steps ? end : point(
                start.x + t * dx - bend * dy / length,
                start.y + t * dy + bend * dx / length,
                start.radius + t * (end.radius - start.radius));
            const prev = path[i - 1];
            wood.push(prev.x, prev.y, prev.radius, WOOD, next.x, next.y, next.radius, grain);
            path.push(next);
        }
        return path;
    }

    // Large scalloped fans like Burrwood's plum trees. The darker leaves hang
    // below a spray, with small, gold-centred flowers facing the sun.
    function spray(layer, x, y, radius, exposure) {
        const slope = range(-.35, .35);
        const light = exposure + (-y - 72) * .034 - x * .012;
        const fan = (dx, dy, size, kind, tint) => {
            layer.push(x + dx, y + dy + dx * slope, size, kind,
                range(.72, 1.03), slope, light + tint, rng.next());
        };
        fan(0, 0, radius, BLOSSOM, -.9);
        for (let i = 0; i < 6; i++) {
            const angle = range(0, Math.PI);
            fan(Math.cos(angle)*radius, Math.sin(angle)*radius*.83, range(3, 5.5), LEAF, -.82);
        }
        for (let i = 0; i < 12; i++) {
            const angle = i * 2.4 + slope * 8;
            const u = Math.sqrt((i + 1) / 12);
            const dx = Math.cos(angle) * u, dy = Math.sin(angle) * u;
            const tone = -dx * .42 - dy * 1.38 + range(-.38, .38);
            fan(dx * radius, dy * radius * .76, radius * range(.29, .59), BLOSSOM, tone);
        }
        if (layer === front) {
            tips.push({x, y, radius});
            for (let i = 0; i < 5; i++) {
                fan(range(-1, 1)*radius, range(-.86, .72)*radius, range(1.65, 3.2), FLOWER, .54);
            }
        }
        flowers.push({x, y});
    }

    const heel = point(0, -6, 12);
    const bend = point(mirror * range(-4, 2), -21, 9.5);
    const fork = point(mirror * range(1, 7), -34, 6);
    const heart = crownPoint(range(-13, -5), -62, 3.2);
    const top = crownPoint(range(-23, -8), -97, 1);
    limb(heel, bend, 3, 1.45);
    const trunk = limb(bend, fork, 3, 1.7);
    const leader = limb(fork, heart, 5, 2.4);
    const crown = limb(heart, top, 5, 3);
    for (const side of [-1, 1]) {
        for (let i = 0; i < 3; i++) {
            const base = point(side * (6 - i*2), -range(10, 15), 6.4 - i*.5);
            const toe = point(side * (range(19, 24) - i*5), i*5 - 5, range(1.4, 2.6));
            limb(base, toe, 3, 1.9);
            front.push(toe.x - side*3, toe.y - 2, range(2, 4), LEAF, .55, -.5*side, 4, rng.next());
        }
    }

    function bough(base, tx, ty, thickness, size) {
        const tip = crownPoint(tx * reach, ty, .85);
        const dx = tip.x - base.x, dy = tip.y - base.y;
        const elbow = point(base.x + dx * range(.26, .63), base.y + dy * range(.26, .77), thickness * .68);
        const joint = limb({...base, radius: thickness}, elbow, 3, 1.8);
        const branch = limb(elbow, tip, 4, 2.1);
        for (const from of [joint[2], branch[1], branch[3]]) {
            const sprig = point(from.x + range(-9, 9), Math.max(-114, from.y - range(10, 18)), .52);
            const nodes = limb({...from, radius: range(1.18, 1.76)}, sprig, 3, 1.6);
            limb({...nodes[1], radius: .95}, point(sprig.x + rng.sign() * range(4, 8), sprig.y + 3, .56), 2, 1);
            spray(back, sprig.x, sprig.y, size * range(.61, .91), 2.82);
        }
        spray(back, branch[2].x, branch[2].y - 4, size * .82, 2.31);
        spray(front, tip.x, tip.y, size, 4.12);
        spray(front, branch[3].x + range(-4, 4), branch[3].y - range(5, 11), size * .72, 4.64);
    }

    bough(trunk[2], range(31, 42), range(-49, -38), 4.5, 11);
    bough(fork, range(-47, -38), range(-64, -48), 4.8, 12);
    bough(leader[2], range(36, 48), range(-71, -58), 3.48, 12);
    bough(leader[3], range(-39, -25), range(-87, -72), 3, 12);
    bough(heart, range(16, 29), range(-89, -77), 2.65, 13);
    bough(crown[2], range(-9, 9), range(-95, -82), 2.1, 12);
    spray(front, top.x, top.y, 13, 4.61);
    spray(front, heart.x + range(-5, 5), heart.y - 6, 11, 3.83);
    spray(front, leader[2].x + mirror * 19, leader[2].y - 18, 10, 3.82);
    for (const [x, y, radius, light] of [[5, -78, 13, 4.68], [-26, -68, 11, 4.11]]) {
        const tip = crownPoint(x, y, radius);
        spray(front, tip.x, tip.y, radius, light);
    }
    // Small pendant shoots tuck under the outer fans, away from the hollow.
    for (const {x, y, radius} of tips) {
        if (Math.abs(x) < 27 || y < -76 || rng.chance(.18)) continue;
        const start = x + Math.sign(x)*radius*.57;
        const weeping = habit === 'weeping';
        const length = weeping ? Math.min(rng.int(11, 18), Math.floor((-y - 15) / 1.83)) : rng.int(4, 8);
        for (let i = 0; i < length; i++) {
            const side = i%2 ? 1 : -1;
            const size = 3.4 - 1.85*i/length;
            const dx = Math.sin(i*.48)*2.1 + side;
            const kind = i === length - 1 ? FLOWER : weeping && i % 3 ? BLOSSOM : LEAF;
            front.push(start + dx, y + radius*.67 + i*1.83, size, kind,
                1.25, side*.57, range(1.7, 4.9), rng.next());
        }
    }
    front.push(bend.x*.55, -16, 9, HOLLOW, 0, 0, 0, rng.next());

    for (let i = 0; i < 64; i++) {
        const x = rng.gauss() * 15;
        const y = range(-4, 7) * (1 - Math.min(.9, Math.abs(x) / 62));
        litter.push(x, y, range(.72, 1.72), FALLEN, .55, range(-.42, .42), range(2, 6), rng.next());
    }
    for (const [kind, count] of [[DRIFT, 29], [GUST, 26]]) {
        for (let i = 0; i < count; i++) {
            const {x, y} = rng.pick(flowers);
            drift.push(x, y, range(.87, 1.52), kind, i/count, range(4, 8), range(3, 7), rng.next());
        }
    }
    // Vary maturity separately from crown shape. Scale around the root before
    // rasterising so even the smaller trees keep sharp, single-pixel details.
    const size = .8 + (hash(seed, 3) % 21) / 100;
    const parts = new Float32Array([...back, ...litter, ...wood, ...front, ...drift]);
    for (let i = 0; i < parts.length; i += STRIDE) {
        const kind = parts[i+3];
        parts[i] *= size;
        parts[i+1] *= size;
        if (kind === WOOD) {
            parts[i+4] *= size;
            parts[i+5] *= size;
            parts[i+6] *= size;
        }
        if (kind !== DRIFT && kind !== GUST && kind !== FALLEN) parts[i+2] *= size;
    }
    return parts;
}
