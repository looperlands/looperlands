import {Rng, hex} from './lib/pixelfx/core/index.mjs';

export const meta = {size: [44, 40], origin: [22, 28], duration: 0.75};
const white = hex('#f4fcff');
const ice = hex('#94daf5');
const shadow = hex('#426c87');
const gold = hex('#ffb74e');
const glint = hex('#fff1ae');
const arms = Array.from({length:6}, (_, i) => i * Math.PI / 3 - Math.PI / 2);

function drawCrystal(p, y, radius) {
    // The one-pixel underside keeps the branches legible on both sand and snow.
    for (const [offset, color] of [[1,shadow],[0,ice]]) {
        for (const angle of arms) {
            const dx = Math.cos(angle), dy = Math.sin(angle);
            p.line(0, y + offset, Math.round(dx * radius), y + offset + Math.round(dy * radius), color);
            if (radius < 4) continue;
            const forkX = Math.round(dx * (radius - 2)), forkY = Math.round(dy * (radius - 2));
            for (const side of [-1,1]) {
                const branch = angle + side * Math.PI / 3;
                p.line(forkX, y + offset + forkY, forkX + Math.round(Math.cos(branch)),
                    y + offset + forkY + Math.round(Math.sin(branch)), offset ? shadow : white);
            }
        }
    }
    p.px(0, y, white);
}

export function create({seed}) {
    const rng = new Rng(seed);
    const flakes = [-1, 1, -1, 1].map((side, index) => ({
        x: side * rng.range(11, 17),
        y: index < 2 ? -rng.range(9, 15) : rng.range(-3, 2),
    }));
    return {draw(p, time) {
        const y = -4 - Math.min(4, Math.floor(time * 20));
        if (time < 0.42) {
            const spread = 1 - (1 - Math.min(1, time * 4)) ** 2;
            for (const flake of flakes) {
                const fx = Math.round(flake.x * spread), fy = Math.round(-4 + flake.y * spread + time * time * 22);
                p.line(fx - 1, fy + 1, fx + 1, fy + 1, shadow);
                p.line(fx, fy - 1, fx, fy + 1, white);
                p.line(fx - 1, fy, fx + 1, fy, ice);
                p.px(fx, fy, white);
            }
        }
        if (time < 0.15) {
            const puff = time / 0.15;
            for (const x of [-1,1]) {
                p.disc(x * (2 + puff * 5), -4 + puff, 2.5 - puff, white, 1 - puff);
            }
        }
        if (time < 0.45) {
            drawCrystal(p, y, Math.min(7, 2 + Math.floor(time * 33)));
            return;
        }
        const fall = (time - 0.45) / 0.3;
        const reach = 4 + fall * 8;
        for (const angle of arms) {
            const dx = Math.cos(angle), dy = Math.sin(angle);
            const x = Math.round(dx * reach), fy = y + Math.round(dy * reach + fall * fall * 9);
            p.line(x - Math.round(dx * 2), fy - Math.round(dy * 2), x, fy, gold, 1 - fall);
            p.blend(x, fy, glint, 1 - fall);
            if (fall < 0.45) p.px(x, fy - 1, white);
        }
    }};
}
