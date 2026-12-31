(function () {
    const rows = ['cobnut', 'figlet', 'smudge'];
    const spacing = 20;
    const trail = [], followers = [];
    let sheet, lastFrame;
    fetch('/img/burrwood/dormice.png').then(response => response.blob()).then(blob => createImageBitmap(blob))
        .then(image => {sheet = image;}).catch(() => {});

    // Measure the trail in world pixels so each mouse rounds corners in the
    // player's footsteps, regardless of render rate, camera movement or speed.
    function track(player, now) {
        const {x, y} = player;
        const last = trail[trail.length - 1];
        const distance = last && Math.hypot(x - last.x, y - last.y);
        if (!last || distance > 64 || now < lastFrame || now - lastFrame > 1000) {
            trail.length = followers.length = 0;
            trail.push({x, y, walked: 0, moved: -Infinity});
        } else if (distance >= 0.5) {
            const walked = last.walked + distance;
            trail.push({x, y, walked, moved: now});
            while (walked - trail[1].walked > rows.length * spacing) trail.shift();
        }
        lastFrame = now;
        return trail[trail.length - 1];
    }

    function follow(mouse, leader, nest, row, now) {
        let slot = followers.findIndex(follower => follower.id === mouse.id);
        if (slot < 0) {
            // Stay near the pickup spot until the player sets off. On a
            // reconnect the original clearing may be across the forest.
            let x = mouse.x * 16, y = mouse.y * 16;
            if (Math.hypot(x - leader.x, y - leader.y) > 48) {
                x = leader.x + (row - 1) * spacing;
                y = leader.y + 16;
            } else if (mouse.x === nest.x && mouse.y === nest.y) {
                x += (row - 1) * spacing;
                y -= row === 1 ? 12 : 0;
            }
            slot = followers.push({id: mouse.id, x, y, origin: leader, joined: now}) - 1;
        }
        const start = followers[slot];
        const gap = spacing * (slot + 1);
        const target = leader.walked - gap;
        let a = start, b = start.origin;
        let t = (leader.walked - b.walked) / gap;
        if (target >= b.walked) {
            const index = trail.findLastIndex(point => point.walked <= target);
            a = trail[index];
            b = trail[index + 1];
            t = (target - a.walked) / (b.walked - a.walked);
        }
        return {x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, left: b.x < a.x, joined: now - start.joined};
    }

    function glint(ctx, time) {
        const radius = 3 - Math.floor(Math.abs(time % 2300 - 300) / 95);
        if (radius < 1) return;
        ctx.fillStyle = '#ffcb52';
        ctx.fillRect(7 - radius, -24, radius * 2 + 1, 1);
        ctx.fillRect(7, -24 - radius, 1, radius * 2 + 1);
        ctx.fillStyle = '#fff8cb';
        ctx.fillRect(7, -25, 1, 3);
    }

    self.RendererExtensions.register('burrwood-dormice', {
        layer: 'entities',
        entries({nest, mice}, view) {
            if (!sheet || view.mapId !== 'burrwood' || view.sceneId !== 991) return [];
            const entries = [];
            const animate = !view.reducedMotion && view.ambienceEnabled !== false;
            const now = view.parallaxTime;
            const leader = view.player && mice.some(mouse => mouse.state === 'following') && track(view.player, now);
            for (let i = followers.length - 1; i >= 0; i--) {
                if (!mice.some(mouse => mouse.id === followers[i].id && mouse.state === 'following')) followers.splice(i, 1);
            }

            function place({x, y}, width, draw) {
                const cx = Math.round(x + 8 - view.cameraX), foot = Math.round(y + 16 - view.cameraY);
                if (cx + width / 2 <= 0 || cx - width / 2 >= view.viewportWidth || foot <= 0 || foot - 32 >= view.viewportHeight) return;
                entries.push({y: y + 8, draw(ctx) {
                    ctx.scale(view.scale, view.scale);
                    ctx.translate(cx, foot);
                    ctx.imageSmoothingEnabled = false;
                    draw(ctx);
                }});
            }

            place({x: nest.x * 16, y: nest.y * 16}, 56, ctx => {
                ctx.drawImage(sheet, 0, 72, 48, 24, -24, -24, 48, 24);
                for (const row of [1, 0, 2]) {
                    if (!mice.some(mouse => mouse.id === rows[row] && mouse.state === 'home')) continue;
                    if (row === 2) ctx.scale(-1, 1);
                    ctx.drawImage(sheet, 96, row * 24, 24, 24, row === 1 ? -12 : -26, row === 1 ? -34 : -25, 24, 24);
                }
            });
            for (const mouse of mice) {
                const row = rows.indexOf(mouse.id);
                if (row < 0 || mouse.state === 'home') continue;
                const lost = mouse.state === 'lost';
                if (!lost && !leader) continue;
                const point = lost ? {x: mouse.x * 16, y: mouse.y * 16, left: view.player?.x < mouse.x * 16}
                    : follow(mouse, leader, nest, row, now);
                const time = now + row * 671;
                const moving = !lost && now - leader.moved < 120;
                let frame = 0;
                if (animate && !lost && point.joined < 240) frame = point.joined < 60 ? 3 : 2;
                else if (animate && moving) frame = [3, 0, 2, 0][Math.floor(time / 72) % 4];
                else if (animate && time % 3400 > 3270) frame = 1;
                place(point, 24, ctx => {
                    ctx.fillStyle = 'rgba(42,22,44,0.35)';
                    ctx.fillRect(-6, -2, 13, 3);
                    if (point.left) ctx.scale(-1, 1);
                    ctx.drawImage(sheet, frame * 24, row * 24, 24, 24, -12, frame === 2 ? -26 : -24, 24, 24);
                    if (lost && animate) glint(ctx, time);
                });
            }
            return entries;
        }
    });
})();
