/* global importScripts, self */
importScripts('../apps/pocketpool/pool.js', '../apps/pocketpool/spectator.js');

(() => {
    const pool = self.PocketPool;
    const colours = ['#fff0ce', '#f7c759', '#62b6ec', '#f97d82', '#ba9be9', '#fbab67', '#a8d872', '#ea9f9e',
        '#161522', '#efd07f', '#72ccef', '#fa9da2', '#d2adee', '#fdb486', '#c4e592', '#edb4ad'];
    const replayMs = 6800;
    let current;

    function start(data) {
        const shot = self.PocketPoolSpectator.decode(data.type);
        if (!shot) return null;
        const game = pool.create(shot.mode, shot.turn);
        game.balls = shot.balls;
        if (!pool.shoot(game, shot.angle, shot.power)) return null;
        return {game, at:data.at, key:data.type, ticks:0};
    }

    self.RendererExtensions.register('pocketpool-spectator', {
        layer: 'ground',
        draw(ctx, data, view) {
            const age = view.healthTime - data.at;
            if (data.sceneId !== view.sceneId || !Number.isFinite(age) || age < 0 || age > replayMs) {
                current = null;
                return;
            }
            const x = Math.round(data.anchor.x * 16 - view.cameraX) - 17;
            const y = Math.round(data.anchor.y * 16 - view.cameraY) + 3;
            if (x + 35 < 0 || y + 14 < 0 || x >= ctx.canvas.width || y >= ctx.canvas.height) return;
            if (!current || current.at !== data.at || current.key !== data.type) current = start(data);
            if (!current) return;
            const frame = view.reducedMotion ? 740 : Math.min(740, Math.floor(age / (1000 * pool.step)));
            while (current.ticks < frame && current.game.phase === 'rolling') {
                pool.tick(current.game);
                current.ticks++;
            }
            if (current.game.phase !== 'rolling' || view.reducedMotion) {
                current.restedAt ??= age;
                if (age - current.restedAt > (view.reducedMotion ? 850 : 1300)) return;
            }

            // Cover only the balls baked into the felt; preserve rails, pockets
            // and the original room tiles. Draw with native two-pixel balls.
            ctx.fillStyle = '#206e61';
            ctx.fillRect(x, y, 35, 14);
            ctx.fillStyle = '#347d68';
            ctx.fillRect(x + 1, y + 1, 33, 1);
            const {left,right,top,bottom} = pool.table;
            for (const ball of current.game.balls) {
                if (ball.sunk) continue;
                const bx = x + Math.max(1, Math.min(32, Math.round(32 * (ball.x - left)/(right - left))));
                const by = y + Math.max(1, Math.min(11, Math.round(11 * (ball.y - top)/(bottom - top))));
                ctx.fillStyle = '#174d46';
                ctx.fillRect(bx, by+1, 3, 2);
                ctx.fillStyle = colours[ball.id];
                ctx.fillRect(bx, by, 2, 2);
                if (ball.id === 8) {
                    ctx.fillStyle = '#e0cfb7';
                    ctx.fillRect(bx, by, 1, 1);
                }
            }
        }
    });
})();
