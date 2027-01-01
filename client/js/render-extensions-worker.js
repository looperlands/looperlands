(function (root, factory) {
    if (typeof module === 'object' && module.exports) module.exports = factory;
    else root.RendererExtensions = factory();
})(typeof self !== 'undefined' ? self : null, function () {
    const extensions = new Map(), materials = new Map(), groundLightClips = new Map();
    const hooks = ['prepare', 'beforeLight', 'afterLight', 'composite'];
    const instances = new Map(), failed = new Set(), retired = [];
    let device, map, scene, scratch = false;

    function destroy({id, api, state}) {
        try {api.destroy?.(state);}
        catch (error) {console.error('Failed to release GPU extension ' + id, error);}
    }

    function releaseGpu() {
        for (const effect of instances.values()) destroy(effect);
        for (const effect of retired.splice(0)) destroy(effect);
        instances.clear();
        failed.clear();
        if (scratch) device.releaseLayer('extensionScratch');
        scratch = false;
        device = undefined;
    }

    function beginGpu(gpu, frame) {
        const data = frame.extensions || {};
        if (gpu !== device || map !== frame.mapId || scene !== frame.scene?.id) {
            releaseGpu();
            device = gpu;
            map = frame.mapId;
            scene = frame.scene?.id;
        }
        // A failing callback may already have encoded work. Retire its resources
        // only after the previous submission, never while building that frame.
        for (const effect of retired.splice(0)) destroy(effect);
        for (const [id, effect] of instances) {
            if (data[id] != null && effect.api === extensions.get(id)?.webgpu) continue;
            instances.delete(id);
            destroy(effect);
        }
        for (const [id, {webgpu: api}] of extensions) {
            if (!api || data[id] == null || instances.has(id) || failed.has(id)) continue;
            try {instances.set(id, {id, api, state: api.create?.(gpu)});}
            catch (error) {
                failed.add(id);
                console.error('Disabled GPU extension ' + id, error);
            }
        }
        if (scratch && !Array.from(instances.values()).some(effect => effect.api.composite)) {
            device.releaseLayer('extensionScratch');
            scratch = false;
        }
    }

    function runGpu(phase, frame, packet, inputs) {
        // Registration order is stable even when an effect is re-enabled.
        if (!instances.size) return;
        for (const id of extensions.keys()) {
            const effect = instances.get(id);
            if (!effect?.api[phase]) continue;
            const {api, state} = effect;
            try {
                const data = frame.extensions[id];
                if (phase === 'composite') {
                    scratch = true;
                    if (api.composite(state, frame, packet, inputs, data,
                        device.texture('lit'), device.texture('extensionScratch')) === true) {
                        device.swapTargets('lit', 'extensionScratch');
                    }
                } else api[phase](state, frame, packet, inputs, data);
            } catch (error) {
                instances.delete(id);
                retired.push(effect);
                failed.add(id);
                console.error('Disabled GPU extension ' + id, error);
            }
        }
    }

    function materialById(id, data, view, mapId) {
        const extension = materials.get(id);
        if (!extension || !view || data?.[id] == null) return;
        try {
            const values = extension.sample(data[id], view, mapId);
            if (values?.length === 4 && values.every(Number.isFinite)) return {shader: extension.shader, values};
        } catch (error) {
            materials.delete(id);
            extensions.delete(id);
            console.error('Disabled render extension ' + id + ': ' + error.message);
        }
    }

    // One world pass, one vec4 per active material. Scope GLSL helpers so
    // plugins may use the same function names. Only worker code supplies GLSL.
    let previous = [], combined;
    function compose(shaders) {
        if (previous.length === shaders.length && previous.every((source, i) => source === shaders[i])) return combined;
        previous = shaders;
        const bodies = shaders.map((source, i) => {
            const names = new Set(['worldEffect']);
            for (const match of source.matchAll(/\b(?:void|float|int|uint|bool|[biu]?vec[234]|mat[234])\s+(\w+)\s*\(/g)) names.add(match[1]);
            return ['#define effectData effectData[' + i + ']',
                ...Array.from(names, name => '#define ' + name + ' material' + i + '_' + name),
                source, '#undef effectData', ...Array.from(names, name => '#undef ' + name)].join('\n');
        });
        const calls = shaders.map((_, i) => 'light += material' + i + '_worldEffect(pixel);');
        combined = [...bodies, 'vec3 worldEffect(inout ivec2 pixel) {', 'vec3 light = vec3(0);', ...calls, 'return light; }'].join('\n');
        return combined;
    }

    function gpuMaterial(id, wgsl) {
        return {
            create(gpu) {
                if (!self.GpuMaterial) importScripts('gpu-material-worker.js');
                return new self.GpuMaterial(gpu, id, wgsl);
            },
            composite(state, frame, packet, inputs, data, source, target) {
                const sample = materialById(id, frame.extensions, frame.view, frame.mapId);
                return sample && state.draw(sample.values, source, target);
            },
            destroy(state) {state.destroy();}
        };
    }

    // Delay allocating a native emission surface until a visible extension
    // actually requests one. Faulty effects cannot take down the renderer.
    const emission = method => (data = {}, view) => {
        const painters = [];
        if (!view) return painters;
        for (const [id, extension] of extensions) {
            if (instances.has(id) || typeof extension[method] !== 'function' || data[id] == null) continue;
            try {
                const painter = extension[method](data[id], view);
                if (typeof painter !== 'function') continue;
                painters.push(context => {
                    if (!extensions.has(id)) return;
                    context.save();
                    try {painter(context);}
                    catch (error) {
                        extensions.delete(id);
                        console.error('Disabled render extension ' + id + ': ' + error.message);
                    } finally {context.restore();}
                });
            } catch (error) {
                extensions.delete(id);
                console.error('Disabled render extension ' + id + ': ' + error.message);
            }
        }
        return painters;
    };
    return {
        beginGpu, runGpu, releaseGpu,
        register(id, extension) {
            const layer = extension?.layer;
            if (!/^[a-z][a-z0-9-]*$/.test(id)) throw new Error('Invalid render extension');
            if (layer === 'material') {
                const {sample, shader, wgsl} = extension;
                if (typeof sample !== 'function' || typeof shader !== 'string' ||
                    (wgsl != null && typeof wgsl !== 'string')) throw new Error('Invalid render extension');
                materials.set(id, extension);
                if (wgsl) extensions.set(id, {layer, webgpu: gpuMaterial(id, wgsl)});
                else extensions.delete(id);
                return;
            }
            if (!['background', 'ground', 'entities', 'lighting', 'foreground', 'overlay'].includes(layer) ||
                typeof (layer === 'entities' ? extension.entries : extension.draw) !== 'function') throw new Error('Invalid render extension');
            const api = extension.webgpu;
            if (api && (!hooks.some(name => typeof api[name] === 'function') ||
                [...hooks, 'create', 'destroy'].some(name => api[name] != null && typeof api[name] !== 'function'))) {
                throw new Error('Invalid WebGPU extension');
            }
            extensions.set(id, extension);
            if (extension.clipGroundLight) groundLightClips.set(extension.mapId, extension.clipGroundLight);
        },
        materialById,
        material(data = {}, view, mapId) {
            if (!view || !materials.size) return;
            const active = [];
            for (const id of materials.keys()) {
                const sample = materialById(id, data, view, mapId);
                if (sample) active.push(sample);
            }
            if (active.length < 2) return active[0];
            return {shader: compose(active.map(effect => effect.shader)),
                values: active.flatMap(effect => Array.from(effect.values))};
        },
        ready(data = {}, view) {
            let ready = true;
            for (const [id, extension] of extensions) {
                if (!extension.ready || data[id] == null) continue;
                try {if (!extension.ready(data[id], view)) ready = false;}
                catch (error) {extensions.delete(id); console.error('Disabled render extension ' + id + ': ' + error.message);}
            }
            return ready;
        },
        readsTerrain(data = {}) {
            for (const [id, extension] of extensions) {
                if (data[id] != null && extension.terrainVariant) return true;
            }
            return false;
        },
        hasForeground(data = {}) {
            for (const [id, extension] of extensions) {
                if (extension.layer === 'foreground' && data[id] != null && !instances.has(id)) return true;
            }
            return false;
        },
        // A terrain provider owns both its replacement surfaces and the decision
        // to omit the corresponding tiles. Until it is ready, keep the full atlas.
        terrainLayers(data = {}, view) {
            for (const [id, extension] of extensions) {
                if (!extension.terrainLayers || data[id] == null) continue;
                try {
                    const layers = extension.terrainLayers(data[id], view);
                    if (layers?.ground?.width === view.viewportWidth && layers.ground.height === view.viewportHeight &&
                        typeof layers.replaces === 'function') return layers;
                } catch (error) {
                    extensions.delete(id);
                    console.error('Disabled render extension ' + id + ': ' + error.message);
                }
            }
        },
        // A map can crossfade its static raster into one alternate palette.
        // The source is read-only and replaced on each terrain revision.
        terrainVariant(data = {}, view) {
            for (const [id, extension] of extensions) {
                if (!extension.terrainVariant || data[id] == null) continue;
                try {
                    const variant = extension.terrainVariant(data[id], view);
                    if (variant?.opacity > 0 && variant.opacity <= 1 &&
                        variant.image?.width === view.canvas.width && variant.image.height === view.canvas.height) {
                        return variant;
                    }
                } catch (error) {
                    extensions.delete(id);
                    console.error('Disabled render extension ' + id + ': ' + error.message);
                }
            }
        },
        terrainCutouts(data = {}, view) {
            const cutouts = [];
            for (const [id, extension] of extensions) {
                if (extension.layer !== 'background' || !extension.terrainCutouts || data[id] == null) continue;
                try {cutouts.push(...extension.terrainCutouts(data[id], view).slice(0, 100));}
                catch (error) {extensions.delete(id); console.error('Disabled render extension ' + id + ': ' + error.message);}
            }
            return cutouts;
        },
        backgroundEmission: emission('backgroundEmission'),
        groundEmission: emission('groundEmission'),
        terrainIllumination(data = {}, view) {
            const fields = [];
            if (!view) return fields;
            for (const [id, extension] of extensions) {
                if (typeof extension.terrainIllumination !== 'function' || data[id] == null) continue;
                try {fields.push(...extension.terrainIllumination(data[id], view).slice(0, 4 - fields.length));}
                catch (error) {extensions.delete(id); console.error('Disabled render extension ' + id + ': ' + error.message);}
                if (fields.length >= 4) break;
            }
            return fields;
        },
        tileAppearance(data = {}) {
            const tiles = [];
            for (const [id, extension] of extensions) {
                if (!extension.tileAppearance || data[id] == null) continue;
                try {tiles.push(...extension.tileAppearance(data[id]).slice(0, 512 - tiles.length));}
                catch (error) {extensions.delete(id); console.error('Disabled render extension ' + id + ': ' + error.message);}
                if (tiles.length >= 512) break;
            }
            return tiles;
        },
        shadowBodies(data = {}, view) {
            const bodies = [];
            for (const [id, extension] of extensions) {
                if (!extension.shadowBodies || data[id] == null) continue;
                try {bodies.push(...extension.shadowBodies(data[id], view).slice(0, 512 - bodies.length));}
                catch (error) {extensions.delete(id); console.error('Disabled render extension ' + id + ': ' + error.message);}
                if (bodies.length >= 512) break;
            }
            return bodies;
        },
        sorted(data = {}, view) {
            const entries = [];
            for (const [id, extension] of extensions) {
                if (instances.has(id) || extension.layer !== 'entities' || data[id] == null) continue;
                try {
                    for (const entry of extension.entries(data[id], view).slice(0, 512)) {
                        if (!Number.isFinite(entry.y) || typeof entry.draw !== 'function') continue;
                        entries.push({y: entry.y, renderAbove: entry.renderAbove === true, draw(context) {
                            if (!extensions.has(id)) return;
                            context.save();
                            try {entry.draw(context);}
                            catch (error) {extensions.delete(id); console.error('Disabled render extension ' + id + ': ' + error.message);}
                            finally {context.restore();}
                        }});
                    }
                } catch (error) {extensions.delete(id); console.error('Disabled render extension ' + id + ': ' + error.message);}
            }
            return entries.sort((a, b) => a.y - b.y);
        },
        draw(layer, context, data = {}, view) {
            if (!view) return;
            // Maps can keep moving light off raised scenery, even when a native
            // renderer has already handled their own sunlight pass.
            if (layer === 'ground' && groundLightClips.has(view.mapId)) {
                view = {...view, clipGroundLight: groundLightClips.get(view.mapId)};
            }
            for (const [id, extension] of extensions) {
                // A feature can paint lit scenery and a foreground cue from the same frame data.
                const draw = extension.layer === layer ? extension.draw : layer === 'ground' && extension.drawGround;
                if (instances.has(id) || !draw || data[id] == null) continue;
                context.save();
                try {
                    const projection = (layer === 'ground' || layer === 'lighting') && !extension.subpixel ? {...view,
                        cameraX: -Math.round(-view.cameraX), cameraY: -Math.round(-view.cameraY)} : view;
                    draw.call(extension, context, data[id], projection);
                }
                catch (error) {
                    // A broken feature cannot stop the game or flood every frame.
                    extensions.delete(id);
                    console.error('Disabled render extension ' + id + ': ' + error.message);
                } finally { context.restore(); }
            }
        }
    };
});
