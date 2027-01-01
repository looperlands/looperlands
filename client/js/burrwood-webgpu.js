// Only the landscape needs the entire map. Send it once per visit, independently
// of the small extension state included in each frame.
define(function () {
    const supported = Boolean(globalThis.navigator?.gpu);
    return class BurrwoodWebGPU {
        sync(renderer, map) {
            const active = !renderer.lowGraphics && (supported || this.preview) && !renderer.webgpu?.error && map?.mapId === 'burrwood' && map.isLoaded &&
                map.renderedWater?.wet && map.scenes?.[4] && map.scenes[405];
            if (this.map && (this.map !== map || this.renderer !== renderer || !active)) {
                this.renderer.setExtensionData('burrwood-webgpu', null);
                this.renderer.worker.postMessage({type: 'burrwoodGPURelease'});
                this.map = null;
            }
            if (!active || this.map === map) return;
            if (this.renderer !== renderer) {
                renderer.registerExtension('burrwood-webgpu-worker.js');
                this.renderer = renderer;
            }
            this.map = map;
            const {width, height, renderedWater, data, high} = map;
            // Keep the ordered runs so narrow currents can override a larger lake.
            const channels = renderedWater.wet.map(({x, y, width, rows, flow}) => ({x, y, width, rows, flow}));
            const {x, y, width: w, height: h} = map.scenes[4];
            // The square's middle street runs between the two wooded approaches.
            const village = [x + 8, y + 32, x + w - 8, y + h - 36];
            const bounds = ({x, y, width, height}) => ({x, y, width, height});
            renderer.worker.postMessage({type: 'burrwoodGPULandscape', width, height, data, high, channels,
                village, basin: bounds(map.scenes[405]), plumForest: map.scenes[991] && bounds(map.scenes[991])});
            renderer.setExtensionData('burrwood-webgpu', this.preview || {enabled: true, cast: 0, elements: 0});
        }
    };
});
