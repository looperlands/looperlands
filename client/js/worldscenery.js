// Composition root for world scenery features; Renderer remains content-agnostic.
define(['penguincrossing', 'relay-audio'], function (PenguinCrossing, updateRelayAudio) {
    // The local guide never changes shared puzzle progress.
    function relayHandbook(game, renderer) {
        let scene, floor;
        function publish() {
            renderer.setExtensionData(scene.id, floor ? {...scene.data, guide:floor} : scene.data);
        }
        function toggle(event) {
            const keys=game.keyboardHandler;
            if (event.code!=='KeyH' || event.repeat || event.ctrlKey || event.altKey || event.metaKey ||
                !game.started || !keys || keys.inputHasFocus() || keys.hasOpenPanel()) return;
            event.preventDefault();
            if (floor) floor=null;
            else {
                const {grid,width,height}=game.map;
                // The worker's terrain cache covers only the camera. Send a compact
                // walkability mask for routing to other decks while help is open.
                const mask=new Uint32Array(Math.ceil(width*height/32));
                for (let y=0;y<height;y++) for (let x=0;x<width;x++) {
                    const i=y*width+x;
                    if (grid[y][x]===0) mask[i>>>5] |= 1<<(i&31);
                }
                floor={mask,width,height};
            }
            publish();
        }
        if (typeof document !== 'undefined') document.addEventListener('keydown',toggle);
        return {
            update(extension) {scene=extension;publish();},
            dispose() {if (typeof document !== 'undefined') document.removeEventListener('keydown',toggle);}
        };
    }

    return {
        attach(renderer) {
            if (!this.renderers) this.renderers = new WeakMap();
            if (!this.renderers.has(renderer)) this.renderers.set(renderer, new Set());
        },
        update(renderer, config, game) {
            this.attach(renderer);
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
                } else if (game && (extension.id === 'relay-factory' || extension.id === 'relay-labs')) {
                    if (!this.relay) this.relay = new WeakMap();
                    if (!this.relay.has(renderer)) this.relay.set(renderer, relayHandbook(game, renderer));
                    this.relay.get(renderer).update(extension);
                } else renderer.setExtensionData(extension.id, extension.data);
                active.add(extension.id);
            }
            for (const id of previous) if (!active.has(id)) renderer.setExtensionData(id, null);
            if (game?.penguinCrossing && !active.has('winter-penguin-puzzle')) {
                game.penguinCrossing.dispose();
                game.penguinCrossing = null;
            }
            if (this.relay?.has(renderer) && !active.has('relay-factory') && !active.has('relay-labs')) {
                this.relay.get(renderer).dispose();
                this.relay.delete(renderer);
            }
            if (game) updateRelayAudio(game, config?.rendererExtensions);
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
