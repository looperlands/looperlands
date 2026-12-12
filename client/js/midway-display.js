define(['midway-skeeball-view', 'midway-crossing-view', 'midway-duckshot-view'],
    function (skee, crossing, duck) {
        const views = {'skeeball.nexus': skee, 'crossing.nexus': crossing, 'duckshot.nexus': duck};
        const textures = new Map();

        function image(file) {
            if (!textures.has(file)) {
                const texture = new Image();
                texture.src = new URL('img/midway/' + file, document.baseURI).href;
                textures.set(file, texture);
            }
            const texture = textures.get(file);
            return texture.complete && texture.naturalWidth ? texture : null;
        }

        // World Looper sheets have a padded frame, usually 32x32. Anchor the
        // animation at the same foot line as the map, including the NFT lift.
        function avatar(ctx, actor, tick, x, y, height, direction = 'up', walking = false) {
            const sprite = actor?.getArmorSprite?.() || actor?.sprite;
            const source = sprite?.getImage?.();
            const side = direction === 'left' ? 'right' : direction;
            const poses = sprite?.animationData;
            const pose = poses?.[(walking ? 'walk_' : 'idle_') + side] || poses?.idle_down;
            if (!source || !pose) {
                ctx.fillStyle = '#ffee94';
                ctx.fillRect(x - 3, y - 9, 6, 8);
                return;
            }
            const scale = sprite.dynamicNFT ? 1 : (sprite.scale || 1);
            const sw = sprite.width * scale, sh = sprite.height * scale;
            const frame = Math.floor(tick / (walking ? 3 : 12)) % pose.length;
            const foot = 16 - (sprite.offsetY ?? -12) - (sprite.groundOffsetY || 0);
            const width = Math.round(height * sprite.width / sprite.height);
            ctx.save();
            ctx.translate(Math.round(x), Math.round(y));
            if (direction === 'left') ctx.scale(-1, 1);
            ctx.drawImage(source, frame * sw, pose.row * sh, sw, sh, -Math.round(width / 2),
                -Math.round(height * foot / sprite.height), width, height);
            ctx.restore();
        }

        function draw(canvas, view, state, actor, spectator, reduced) {
            const ctx = canvas.getContext('2d');
            ctx.imageSmoothingEnabled = false;
            ctx.clearRect(0, 0, canvas.width, canvas.height);
            ctx.save();
            view.draw(ctx, state, {image, spectator, reduced,
                avatar: (...args) => avatar(ctx, actor, state.tick, ...args)});
            ctx.restore();
        }

        // Only a local bitmap crosses the renderer boundary. The network carries
        // ordered controls and a seed, never a texture or an avatar URL.
        function project(renderer, id, canvas, score) {
            const bitmap = canvas?.transferToImageBitmap();
            renderer.worker.postMessage({type: 'midwayFrame', id, bitmap, score}, bitmap ? [bitmap] : []);
        }

        return {views, draw, project};
    });
