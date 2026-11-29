import {Rng, hex} from './lib/pixelfx/core/index.mjs';

export const meta = {size: [32, 32], origin: [16, 24], duration: 0.75};
const white = hex('#f4fcff');
const ice = hex('#94daf5');
const shadow = hex('#4d809e');
const gold = hex('#ffc35d');

export function create({seed}) {
    const rng = new Rng(seed);
    const flakes = [-1, 1, -1, 1].map((side, index) => ({
        x: side * rng.range(6, 13),
        y: index < 2 ? -rng.range(8, 12) : -rng.range(1, 5),
    }));
    return {draw(p, time) {
        const y = -4 - Math.min(4, Math.floor(time * 20));
        if (time < 0.38) {
            const spread = Math.min(1, time * 6);
            for (const flake of flakes) {
                const fx = Math.round(flake.x * spread);
                const fy = Math.round(-4 + flake.y * spread + time * time * 19);
                p.px(fx, fy, white);
                p.px(fx, fy + 1, ice);
            }
        }
        if (time < 0.45) {
            const radius = Math.min(4, 1 + Math.floor(time * 27));
            for (let arm = 0; arm < 6; arm++) {
                const angle = arm * Math.PI / 3 - Math.PI / 2;
                const x = Math.round(Math.cos(angle) * radius);
                const tip = Math.round(Math.sin(angle) * radius);
                p.line(0, y + 1, x, y + tip + 1, shadow);
                p.line(0, y, x, y + tip, ice);
                if (radius === 4) {
                    for (const side of [-1, 1]) {
                        const branch = angle + side * Math.PI / 3;
                        p.px(Math.round(x / 2 + Math.cos(branch)), y + Math.round(tip / 2 + Math.sin(branch)), white);
                    }
                }
            }
            p.px(0, y, white);
        } else {
            const fall = (time - 0.45) / 0.3;
            for (const flake of flakes) {
                const x = Math.round(flake.x * (0.25 + fall * 0.5));
                const fy = Math.round(y + flake.y * fall / 2 + fall * fall * 10);
                p.blend(x, fy, gold, 1 - fall);
                p.blend(x, fy - 1, white, 1 - fall * 2);
            }
        }
    }};
}
