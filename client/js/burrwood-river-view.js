define(['burrwood-river-course'], function ({chart, marks, finish, hz}) {
    const frames = {player: 0, purl: 1, log: 2, gust: 3, duck: 4};
    const round = Math.round;
    const originX = 19 * 16;
    const originY = 114 * 16;

    // Bake just the race strip once from the active map, including the scale
    // selected by the world renderer. Let the sails show through the foliage.
    function scenery(map, tileset, river) {
        const strip = document.createElement('canvas');
        strip.width = 124 * 16;
        strip.height = 22 * 16;
        const ctx = strip.getContext('2d');
        ctx.imageSmoothingEnabled = false;
        const size = tileset.width / map.tilesetColumns;
        const high = new Set(map.high);
        for (let dx = 0; dx < strip.width; dx += 16) {
            const x = originX + dx;
            const {mid, room} = river.channel(x + 8);
            for (let dy = 0; dy < strip.height; dy += 16) {
                const y = originY + dy;
                const cell = map.data[y / 16 * map.width + x / 16];
                for (const gid of [].concat(cell)) {
                    if (!gid) continue;
                    const id = gid - 1;
                    const bank = Math.abs(y + 8 - mid) - room;
                    ctx.globalAlpha = high.has(gid) ? Math.min(1, Math.max(.18, bank / 30)) : 1;
                    ctx.drawImage(tileset, id % map.tilesetColumns * size,
                        Math.floor(id / map.tilesetColumns) * size, size, size, dx, dy, 16, 16);
                }
            }
        }
        return strip;
    }

    return class RiverView {
        constructor(game, canvas) {
            this.canvas = canvas;
            this.ctx = canvas.getContext('2d');
            this.ctx.imageSmoothingEnabled = false;
            this.reduced = game.app.settings.getReducedMotion();
            this.river = chart(game.map);
            this.strip = scenery(game.map, game.renderer.tileset, this.river);
            this.sailor = game.player.getArmorSprite();
            this.sailor?.getImage();
            this.art = new Image();
        }

        // A held finger anywhere above or below the narrow river can steer.
        pointerLane(race, clientY) {
            const rect = this.canvas.getBoundingClientRect();
            const y = this.top + (clientY - rect.top) * this.canvas.height / rect.height;
            const {mid, room} = this.river.channel(race.x);
            return (y - mid) / room;
        }

        rect(x, y, w, h, color) {
            this.ctx.fillStyle = color;
            this.ctx.fillRect(round(x), round(y), w, h);
        }

        sprite(name, x, y, frame = 0) {
            this.ctx.drawImage(this.art, (frames[name] + frame) * 32, 0, 32, 32, round(x) - 16, round(y) - 16, 32, 32);
        }

        drawSailor(x, y) {
            const sprite = this.sailor, image = sprite?.getImage();
            if (!image) return;
            const scale = sprite.dynamicNFT ? 1 : sprite.scale || 1;
            const row = sprite.animationData?.idle_right?.row ?? sprite.animationData?.idle_down?.row ?? 0;
            const w = sprite.width * scale, h = sprite.height * scale;
            this.ctx.drawImage(image, 0, row * h, w, h, x - 15, y - 20, 16, 16);
        }

        boat(x, lane, name, race, time) {
            const y = round(this.river.level(x, lane));
            x = round(x);
            const player = name === 'player', color = player ? '#afff81' : '#ff827a';
            if (this.river.bridges.some(b => x >= b.left && x < b.right)) {
                for (let i = 0; i < 5; i++) this.rect(x - i * 4, y - 1, 2, 2, color);
                this.rect(x - 3, y - 1, 7, 2, color);
                this.rect(x - 1, y - 3, 2, 7, color);
                this.rect(x - 1, y - 1, 2, 2, '#fffce1');
                return;
            }
            const boosted = player && race.boost > 0;
            const wake = boosted ? '#ffe376' : '#acfff3';
            for (let i = 0; i < (boosted ? 14 : 6); i++) {
                const dy = (i % 2 ? 1 : -1) * (2 + (i + time * 10) % 4);
                this.rect(x - 11 - 2 * i, y + dy, 2 + i % 4, 1, wake);
            }
            const bob = round(Math.sin(time * 5 + (player ? 0 : 1)));
            if (player) this.drawSailor(x, y + bob);
            this.sprite(name, x, y - 14 + bob);
            if (player) {
                for (let i = 0; i < 5; i++) {
                    this.rect(x - 5 + i, y - 38 + i, 11 - i * 2, 2, '#1d162a');
                    this.rect(x - 4 + i, y - 38 + i, 9 - i * 2, 1, race.slow ? '#ff845e' : color);
                }
            }
        }

        finishLine() {
            const y = this.river.level(finish, 0);
            for (let i = 0; i < 8; i++) for (let j = 0; j < 2; j++) {
                this.rect(finish - 4 + j * 4, y - 16 + i * 4, 4, 4, (i + j) % 2 ? '#231b31' : '#fff1cb');
            }
            for (const dy of [-22, 23]) {
                this.rect(finish - 2, y + dy - 19, 4, 20, '#331d2d');
                this.rect(finish - 1, y + dy - 18, 2, 18, '#e78f46');
                this.rect(finish + 2, y + dy - 18, 10, 7, '#ffdc72');
            }
        }

        draw(race) {
            const {ctx, canvas, river} = this;
            const time = this.reduced ? 0 : race.tick / hz;
            const left = Math.min(round(race.x) - 96, finish - canvas.width + 75);
            this.top = this.reduced ? 126 * 16 - 100 : round(river.level(race.x + 16, 0)) - 100;
            ctx.save();
            ctx.translate(-left, -this.top);
            ctx.drawImage(this.strip, originX, originY);
            for (const {left: a, right: b} of river.bridges) {
                const y = 123 * 16; // All four decks begin at row 122.
                this.rect(a + 5, y, b - a - 10, 1, '#5a3436');
                for (let i = 0; i < 6; i++) for (let j = 0; j < 5; j++) {
                    this.rect(a + 6 + i * 12 + j, y + 1 + j, 9 - j * 2, 1, ['#ff8368', '#95ffc0', '#ffe18d'][i % 3]);
                }
            }
            for (const {x, lane, type} of marks) {
                if (x < left - 16 || x > left + canvas.width + 16 || (type === 'gust' && x <= race.x + 6)) continue;
                const y = river.level(x, lane);
                if (type === 'duck') {
                    // The Alder duck and duckling paddle together. Keep the wake on the collision lane.
                    const frame = this.reduced ? 0 : (Math.floor(time * 8) + Math.floor(x / 16)) % 6;
                    this.sprite(type, x, y - 7, frame);
                } else {
                    this.rect(x - 10, y + 4, 17, 1, '#aaffef');
                    this.sprite(type, x, y + Math.sin(x + time * 4));
                }
            }
            this.finishLine();
            this.boat(race.rival, -.5 + .23 * Math.sin(race.tick * 1.6 / hz), 'purl', race, time);
            this.boat(race.x, race.lane, 'player', race, time);
            ctx.restore();
        }
    };
});
