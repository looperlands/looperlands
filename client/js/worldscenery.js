// Composition root for world scenery features; Renderer remains content-agnostic.
define(['penguincrossing', 'photowall', 'tumble-pitch', 'burrwood-sky', 'burrwood-couriers', 'courier-trail', 'burrwood-brewing', 'burrwood-botanicals', 'cliffdive'],
    function (PenguinCrossing, PhotoWall, TumblePitch, Sky, Couriers, CourierTrail, Brewing, Botanicals, CliffDive) {
    return {
        sky: Sky,
        trail: CourierTrail,
        prompt(game) {
            const config = game.worldAmbience?.config;
            return game.cliffDive?.prompt() || (config?.couriers && Couriers.prompt(game)) || Botanicals?.prompt?.(game) || (config?.sky && Sky.prompt(game));
        },
        interact(game) {
            const config = game.worldAmbience?.config;
            return game.cliffDive?.interact() || (config?.couriers && Couriers.interact(game)) || Botanicals?.interact?.(game) || (config?.sky && Sky.interact(game));
        },
        playReply(game, npc, reply) {
            return TumblePitch.playReply(game, npc, reply);
        },
        inspectPhoto(game) {
            return PhotoWall.inspect(game);
        },
        attach(renderer) {
            if (!this.renderers) this.renderers = new WeakMap();
            if (!this.renderers.has(renderer)) this.renderers.set(renderer, new Set());
        },
        update(renderer, config, game) {
            this.attach(renderer);
            if (game && config?.cliffDive) game.cliffDive ??= new CliffDive(game);
            else if (game?.cliffDive) {
                renderer.setExtensionData('burrwood-splash', null);
                game.cliffDive = null;
            }
            if (game?.map) game.map.mill = config?.mill;
            if (game?.map) game.map.photoWallTile = config?.rendererExtensions?.find(extension => extension.id === 'photo-wall')?.data;
            PhotoWall?.syncDisplay(renderer, game?.client, config?.photoWallRevision);
            game?.client?.syncHolidayPreviewActors?.(config?.holidayPreviewActors || []);
            const previous = this.renderers.get(renderer), active = new Set();
            for (const extension of config?.rendererExtensions || []) {
                if (!/^[a-z][a-z0-9-]*$/.test(extension.id) || !/^[a-z][a-z0-9-]*-worker\.js$/.test(extension.script)) continue;
                renderer.registerExtension(extension.script);
                if (game && extension.id === 'winter-penguin-puzzle') {
                    if (!game.penguinCrossing) {
                        game.penguinCrossing = new PenguinCrossing(game, renderer);
                    }
                    game.penguinCrossing.place(extension);
                } else if (game && extension.id === 'burrwood-brewing') {
                    renderer.setExtensionData(extension.id, Brewing.sync(game, config, extension.data.actors));
                } else if (extension.alignStart && Number.isFinite(extension.data?.startedAt) && Number.isFinite(config.serverTime)) {
                    // Carry the elapsed time across scenes without trusting the player's wall clock.
                    const elapsed = Math.max(0, config.serverTime - extension.data.startedAt);
                    renderer.setExtensionData(extension.id, {...extension.data, startedAt: Date.now() - elapsed});
                } else renderer.setExtensionData(extension.id, extension.data);
                active.add(extension.id);
            }
            if (game?.brewActors && !active.has('burrwood-brewing')) Brewing.sync(game);
            for (const id of previous) if (!active.has(id)) renderer.setExtensionData(id, null);
            if (game?.penguinCrossing && !active.has('winter-penguin-puzzle')) {
                game.penguinCrossing.dispose();
                game.penguinCrossing = null;
            }
            this.renderers.set(renderer, active);
            const audio = game?.audioManager, music = config?.musicAreas || [];
            if (audio && JSON.stringify(music) !== game.worldMusicSnapshot) {
                audio.areas = audio.areas.filter(area => !(game.worldMusicAreas || []).includes(area));
                game.worldMusicAreas = [];
                for (const area of music) {
                    audio.addArea(area.x, area.y, area.width, area.height, area.track);
                    const created = audio.areas.pop();
                    game.worldMusicAreas.push(created); audio.areas.unshift(created);
                }
                game.worldMusicSnapshot = JSON.stringify(music); audio.updateMusic();
            }
        },
    };
});
