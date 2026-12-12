// Both normal play and the local controls use the same renderer passes. Water
// already follows mapped surfaces, including Crystal Beach, without a preset.
define(['living-world-presets'], function (locations) {
    const scenes = new Map([
        [locations['enchanted-forest'].sceneId, {rays: true, foliage: true, fireflies: true}],
        [locations['lava-falls'].sceneId, {heat: true, currents: true, embers: true}],
        [locations['stormy-town'].sceneId, {windows: true}]
    ]);

    return class LivingWorldEffects {
        select(renderer, mapId, sceneId, flags) {
            if (this.previewing) {
                if (mapId !== this.mapId || sceneId !== this.sceneId) this.refreshPreview?.();
                return;
            }
            const preset = mapId === 'main' ? scenes.get(Number(sceneId)) : undefined;
            if (this.mapId === mapId && this.sceneId === sceneId && this.flags === flags && this.renderer === renderer) return;
            this.mapId = mapId;
            this.sceneId = sceneId;
            this.flags = flags;
            const state = {...preset, mapId, sceneId};
            if (!flags.fireflies) delete state.fireflies;
            if (!flags.heat) delete state.heat;
            this.apply(renderer, state);
        }

        preview(renderer, state) {
            this.previewing = true;
            this.mapId = state.mapId;
            this.sceneId = state.sceneId;
            this.apply(renderer, state);
        }

        apply(renderer, state) {
            if (this.renderer !== renderer) {
                renderer.registerExtension('living-world-worker.js');
                this.renderer = renderer;
            }
            // Weather is shared across atlases. Only Main's cottage has authored pools and windows.
            state = {puddles: true, snowCover: true, splashes: true, lightning: true, ...state,
                cottage: state.mapId === 'main' && Number(state.sceneId) === locations['stormy-town'].sceneId};
            renderer.setExtensionData('living-ground', state.foliage || state.puddles || state.snowCover ? state : null);
            const air = state.rays || state.fireflies || state.embers || state.windows || state.lightning || state.rain || state.splashes;
            renderer.setExtensionData('living-air', air ? state : null);
            renderer.setExtensionData('living-magma', state.heat || state.currents ? state : null);
        }
    };
});
