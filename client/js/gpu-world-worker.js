// The only inputs to this renderer are game data and art assets. The original
// renderer owns a different surface and is never scheduled for a WebGPU frame.
(function (root) {
    class GpuWorld {
        static async open(canvas, fail, compare = false) {
            if (!self.navigator?.gpu) throw new Error('WebGPU is unavailable in this browser');
            const adapter = await navigator.gpu.requestAdapter();
            if (!adapter || adapter.info?.isFallbackAdapter || adapter.isFallbackAdapter) {
                throw new Error('WebGPU hardware acceleration unavailable');
            }
            let device;
            if (compare && adapter.features.has('timestamp-query')) {
                try {
                    device = await adapter.requestDevice({requiredFeatures: ['timestamp-query']});
                } catch {
                    // A request can consume its adapter. Retry without the optional feature.
                    return GpuWorld.open(canvas, fail);
                }
            } else device = await adapter.requestDevice();
            device.lost.then(info => fail(new Error(info.message || 'WebGPU device lost')));
            device.addEventListener('uncapturederror', event => fail(event.error));
            try {
                importScripts('gpu-batch-worker.js', 'gpu-actors-worker.js', 'gpu-terrain-worker.js',
                    'burrwood-wind-worker.js', 'gpu-light-worker.js');
                const world = new GpuWorld(new self.GpuBatch(device, canvas));
                if (compare && device.features.has('timestamp-query')) {
                    importScripts('gpu-profiler-worker.js');
                    world.profiler = new self.GpuProfiler(device);
                }
                return world;
            } catch (error) {
                device.destroy();
                throw error;
            }
        }

        constructor(gpu) {
            this.gpu = gpu;
            this.terrain = new self.GpuTerrain(gpu);
            this.actors = new self.GpuActors(gpu);
            this.light = new self.GpuLight(gpu);
        }

        draw(frame, packet, inputs, request) {
            const gpu = this.gpu;
            gpu.begin(inputs.width, inputs.height, frame.scale);
            const resolve = request ? undefined : this.profiler?.begin(gpu, frame.profile = {});
            const {extensions} = inputs;
            extensions?.beginGpu?.(gpu, frame);
            if (this.surfaces && this.surfaces.mapId !== frame.mapId) {
                this.simulation?.destroy();
                this.simulation = null;
                this.surfaces.destroy();
                this.surfaces = null;
            }
            if (packet.surfaceMode) {
                if (!self.GpuSurfaces) importScripts('gpu-surfaces-worker.js');
                this.surfaces ??= new self.GpuSurfaces(gpu, frame.mapId);
                inputs.surfaceMap = this.surfaces.map;
            }
            let simulation;
            if (packet.surfaceMode === 1 && packet.simulation && frame.mapId === 'burrwood') {
                if (!self.BurrwoodSimulation) importScripts('burrwood-simulation-worker.js');
                simulation = this.simulation ??= new self.BurrwoodSimulation(gpu);
                const scenery = simulation.terrain(frame, packet, inputs.terrainDefinitions, inputs);
                inputs.stamps = scenery?.stamps;
                inputs.shadowProfiles = scenery?.profiles;
                inputs.shadowHeights = scenery?.heights;
            }
            inputs.tileLights = this.terrain.draw(frame, packet, inputs);
            gpu.flush('ground');
            inputs.landscape?.resolve(frame.view);
            gpu.flush('high');
            // Burrwood projects authored materials with the terrain. Other
            // worlds derive theirs from visible art and the lighting height field.
            const surfaces = packet.surfaceMode && (!inputs.surfaceMap || frame.surfaceGround);
            frame.persistentTracks = !!surfaces && packet.surfaceMode === 1;
            if (!frame.persistentTracks) simulation = undefined;
            simulation?.prepare(frame, packet, inputs);
            extensions?.runGpu?.('prepare', frame, packet, inputs);
            const display = this.actors.draw(frame, packet, inputs,
                request && new self.GpuActorBatch(gpu, 'uiForeground'));
            if (frame.persistentTracks) this.surfaces.wildlife?.draw(frame, inputs.landscape, simulation?.flocking, !!simulation?.fauna);
            gpu.flush('actors');
            gpu.flush('above');
            if (simulation?.flocking) simulation.flock.draw(frame);
            simulation?.leaves?.draw(frame);
            extensions?.runGpu?.('beforeLight', frame, packet, inputs);
            this.light.draw(frame, packet, inputs, surfaces ? 'surfaceSource' : 'lit');
            extensions?.runGpu?.('afterLight', frame, packet, inputs);
            if (surfaces) this.surfaces.draw(frame, packet, inputs);
            simulation?.composite(frame, packet, inputs);
            extensions?.runGpu?.('composite', frame, packet, inputs);
            if (inputs.landscape) {
                gpu.draw('halo', inputs.landscape.halo, 0, 0, gpu.width, gpu.height, 0, 0, gpu.width, gpu.height);
                gpu.flush('halo', gpu.texture('lit'), true, gpu.screenPipeline);
            }
            const {ambience, view, scene, clock, animationClock, weather, scale} = frame;
            const foreground = new self.GpuActorBatch(gpu, 'foreground');
            const nativeView = {...view, scale:1};
            inputs.helpers.drawWorldAmbience(foreground, ambience, nativeView, gpu.width, gpu.height, clock, scene);
            if (weather) inputs.helpers.drawSceneWeather(foreground, frame.weatherScene, nativeView, clock, animationClock, weather);
            // The same nearest-neighbour enlargement as the lit map, once for
            // the entire batch. The display queue already owns camera shake.
            if (gpu.layers.get('foreground')?.count) {
                display.drawImage(gpu.flush('foreground'), 0, 0, gpu.width * scale, gpu.height * scale);
            }
            const shake = packet.combatFeedback?.shake;
            if (request) {
                // Reuse one rendering of foreground wildlife and weather across
                // the live view and shutter, without photographing labels or shake.
                const {outputWidth: w, outputHeight: h} = gpu;
                request.foreground ??= gpu.allocate('Photo foreground', w, h);
                gpu.flush('uiForeground', request.foreground);
                if (!frame.captureOnly) gpu.draw('ui', request.foreground, 0, 0, w, h,
                    (shake?.x || 0) * frame.scale, (shake?.y || 0) * frame.scale, w, h);
            }
            if (!frame.captureOnly) {
                this.overlay(packet.gpuOverlay, view, inputs);
                gpu.present(frame, shake);
            }
            const finishPhoto = request && this.photo(request, frame);
            const read = resolve?.();
            gpu.device.queue.submit([gpu.encoder.finish()]);
            read?.();
            finishPhoto?.();
            return !!request && !finishPhoto;
        }

        overlay(items, view, {cursors, tileset}) {
            if (!items?.length) return;
            const {scale, cameraX, cameraY} = view;
            const ui = new self.GpuActorBatch(this.gpu, 'uiHud');
            for (const item of items) {
                const x = item.dx + Math.round(-cameraX) * scale, y = item.dy + Math.round(-cameraY) * scale;
                if (item.outline) {
                    const {size} = item;
                    ui.fillStyle = item.outline;
                    for (const offset of [0, size]) {
                        ui.fillRect(x - scale, y + offset - scale, size + 2 * scale, 2 * scale);
                        ui.fillRect(x + offset - scale, y + scale, 2 * scale, size - 2 * scale);
                    }
                } else {
                    const change = item.colorShift;
                    const shift = change && ['r','g','b'].map(key => Math.round(change.colorDifference[key] * change.progress));
                    this.gpu.draw('uiHud', item.target ? cursors.target : tileset,
                        item.x, item.y, item.w, item.h, x, y, item.dw, item.dh, {shift});
                }
            }
        }

        // Blend complete frames on the device, then transfer just the finished photo.
        photo(request, frame) {
            const {port, exposure} = request, {view, mapId, scale} = frame;
            const gpu = this.gpu, now = performance.now();
            const {outputWidth: w, outputHeight: h} = gpu;
            const close = request.release ??= () => {
                request.foreground.destroy();
                request.composite?.destroy();
                request.texture?.destroy();
            };
            const unavailable = () => {close(); port.postMessage(null);};
            if (request.mapId !== mapId || Date.now() > request.expiresAt ||
                request.foreground.width !== w || request.foreground.height !== h) return unavailable;
            if (!request.photo) {
                try {
                    request.photo = new OffscreenCanvas(w, h);
                    request.context = gpu.configure(request.photo);
                } catch {return unavailable;}
                request.started = now;
                request.count = 0;
                if (exposure) {
                    request.composite = gpu.allocate('Photo sample', w, h);
                    request.texture = gpu.allocate('Photo exposure', w, h);
                }
            }
            if (now - request.lastSample < 40 && now - request.started < exposure) return;
            request.lastSample = now;
            gpu.draw('photo', gpu.texture('lit'), 0, 0, gpu.width, gpu.height, 0, 0, w, h);
            gpu.draw('photo', request.foreground, 0, 0, w, h, 0, 0, w, h);
            gpu.flush('photo', request.composite || request.context.getCurrentTexture());
            if (exposure) {
                gpu.draw('exposure', request.composite, 0, 0, w, h, 0, 0, w, h, {alpha: 1 / ++request.count});
                gpu.flush('exposure', request.texture, request.count > 1);
                if (now - request.started < exposure) return;
                gpu.draw('shutter', request.texture, 0, 0, w, h, 0, 0, gpu.width, gpu.height);
                gpu.flush('shutter', request.context.getCurrentTexture());
            }
            return async () => {
                let bitmap;
                try {
                    // WebKit can transfer a black canvas while the shutter pass is still queued.
                    await gpu.device.queue.onSubmittedWorkDone();
                    if (Date.now() > request.expiresAt) return port.postMessage(null);
                    bitmap = request.photo.transferToImageBitmap();
                    const focus = view.photoSubjects?.find(subject => subject.focus)?.focus || {
                        x: Math.round(view.player.x + 8 - view.cameraX) * scale,
                        y: Math.round(view.player.y + 4 - view.cameraY) * scale
                    };
                    port.postMessage({bitmap, focus, subjects: view.photoSubjects}, [bitmap]);
                } catch {
                    bitmap?.close();
                    port.postMessage(null);
                } finally {
                    close();
                }
            };
        }
    }

    root.GpuWorld = GpuWorld;
})(self);
