// Both normal play and the local controls use the same renderer passes. Water
// already follows mapped surfaces, including Crystal Beach, without a preset.
define(['living-world-presets'], function (locations) {
    const scenes = new Map([
        [locations['enchanted-forest'].sceneId, {rays: true, foliage: true, fireflies: true}],
        [locations['lava-falls'].sceneId, {heat: true, currents: true, embers: true}],
        [locations['stormy-town'].sceneId, {windows: true, puddles: true, splashes: true, lightning: true, followWeather: true}]
    ]);

    return class LivingWorldEffects {
        select(renderer, mapId, sceneId, flags) {
            if (this.previewing) return;
            const preset = mapId === 'main' ? scenes.get(Number(sceneId)) : undefined;
            if (this.preset === preset && (!preset || this.flags === flags)) return;
            this.preset = preset;
            this.flags = flags;
            const state = {...preset, mapId, sceneId};
            if (!flags.fireflies) delete state.fireflies;
            if (!flags.heat) delete state.heat;
            this.apply(renderer, state);
        }

        preview(renderer, state) {
            this.previewing = true;
            this.apply(renderer, state);
        }

        apply(renderer, state) {
            if (this.renderer !== renderer) {
                renderer.registerExtension('living-world-worker.js');
                this.renderer = renderer;
            }
            renderer.setExtensionData('living-ground', state.foliage || state.puddles ? state : null);
            const air = state.rays || state.fireflies || state.embers || state.windows || state.lightning || state.rain || state.splashes;
            renderer.setExtensionData('living-air', air ? state : null);
            renderer.setExtensionData('living-magma', state.heat || state.currents ? state : null);
        }
    };
});
