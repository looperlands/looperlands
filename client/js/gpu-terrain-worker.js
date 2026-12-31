// Feed the original map commands to the atlas batcher. Static layers live on
// the device until the camera crosses a pixel or their retained data changes.
(function (root) {
    'use strict';
    const size = 16;

    function tileOffset(index, count, slide = 0) {
        const value = index * size + slide;
        return value >= count * size ? (count - 1) * size : Math.max(0, value);
    }

    function appearanceKey(x, y, gid) {
        return x + ',' + y + ',' + gid;
    }

    function tileOptions(shift, eraseMask) {
        const options = eraseMask ? {eraseMask} : undefined;
        if (!shift) return options;
        const {colorDifference: c, progress} = shift;
        return {...options, shift: [Math.round(c.r * progress), Math.round(c.g * progress), Math.round(c.b * progress)]};
    }

    // All map coordinates use zero-based cells. Appearance and emitter data
    // refer to Tiled's one-based GIDs, including doors and mission changes.
    function tiles(gpu, layer, input, entries, x0, y0, variants, lights) {
        const {tileset: sheet, landscape, lightEmittingTiles, bakedShadowMask, shadowScene} = input;
        for (const tile of entries) {
            const {cellid, gridW, setW, decoration} = tile;
            if (tile.tileid < 0) continue;
            const replaced = landscape?.replaces(tile);
            // Decorations are independently authored even on generated ground.
            if (replaced && !decoration) continue;
            const x = cellid % gridW, y = Math.floor(cellid / gridW);
            const left = x * size, top = y * size;
            const gid = tile.tileid + 1;
            const light = lights && !replaced && lightEmittingTiles?.[gid];
            if (light) {
                const source = {...light, x: left + 8, y: top + 8};
                if (layer === 'highTiles' || layer === 'high') source.overhead = true;
                lights.push(source);
            }
            const dx = left - x0, dy = top - y0;
            const override = variants.size && variants.get(appearanceKey(x, y, gid));
            // A replacement may extend beyond its anchor tile. Queue it at the
            // original depth in both atlases, beneath any later props or roofs.
            const stamp = !override && input.stamps?.get(cellid);
            if (stamp?.gid === gid) {
                const top = dy + stamp.offset;
                if (dx > -size && dx < gpu.width && top > -stamp.height && top < gpu.height) {
                    gpu.draw(layer, input.facades ? stamp.material : stamp.art, stamp.x, stamp.y, size, stamp.height,
                        dx, top, size, stamp.height);
                }
                continue;
            }
            if (dx <= -size || dy <= -size || dx >= gpu.width || dy >= gpu.height) continue;
            const setH = tile.setH ?? sheet.height / size;
            const id = override?.to > 0 && override.to <= setW * setH ? override.to - 1 : tile.tileid;
            const sx = tileOffset(id % setW, setW, tile.slideOffsetX);
            const sy = tileOffset(Math.floor(id / setW), tile.setH ?? Infinity, tile.slideOffsetY);
            // Legacy atlases mix interiors and outdoor art. Only erase baked
            // shadows within the region receiving the live sky shadow pass.
            const mask = bakedShadowMask && shadowScene &&
                x >= shadowScene.x && x < shadowScene.x + shadowScene.width &&
                y >= shadowScene.y && y < shadowScene.y + shadowScene.height &&
                sy * bakedShadowMask.width < bakedShadowMask.height * sheet.width ? bakedShadowMask : undefined;
            if (!replaced && sy < sheet.height) {
                gpu.draw(layer, sheet, sx, sy, size, size, dx, dy, size, size,
                    input.facades ? undefined : tileOptions(override?.colorShift ?? tile.colorShift, mask));
                if (input.facades) {
                    const rise = input.surfaceMap.facadeRise(id);
                    if (rise) input.facades.push({dx, dy, rise});
                }
            }
            if (!decoration || override) continue;
            const {tile: detail, turns, mirror} = decoration;
            gpu.draw(layer, sheet, detail % setW * size, Math.floor(detail / setW) * size, size, size,
                dx + (mirror ? size : 0), dy, mirror ? -size : size, size, {angle: turns * Math.PI / 2});
        }
    }

    class GpuTerrain {
        constructor(gpu) {
            this.gpu = gpu;
            this.layers = new Map();
            this.variants = new Map();
            if (!root.GpuTerrainPalette) importScripts('gpu-terrain-palette-worker.js');
            if (!root.GpuTerrainWater) importScripts('gpu-terrain-water-worker.js');
            this.palette = new root.GpuTerrainPalette(gpu);
        }

        retainedLayer(input, id, entries, x, y) {
            const gpu = this.gpu;
            const texture = gpu.texture(id + 'Tiles');
            const prior = this.layers.get(id);
            const scene = input.bakedShadowMask && input.shadowScene;
            const bounds = scene && [scene.x, scene.y, scene.width, scene.height].join(',');
            if (prior?.texture === texture && prior.entries === entries && prior.x === x && prior.y === y &&
                prior.mask === input.bakedShadowMask && prior.bounds === bounds && prior.stamps === input.stamps &&
                prior.replaces === input.landscape?.replaces && prior.emitters === input.lightEmittingTiles && prior.variants === this.variants) {
                return prior;
            }
            const lights = [];
            tiles(gpu, id + 'Tiles', input, entries, x, y, this.variants, lights);
            gpu.flush(id + 'Tiles', texture);
            const result = {texture, entries, x, y, lights, replaces: input.landscape?.replaces, stamps: input.stamps,
                emitters: input.lightEmittingTiles, variants: this.variants, mask: input.bakedShadowMask, bounds};
            this.layers.set(id, result);
            return result;
        }

        draw(frame, packet, input) {
            const {gpu} = this;
            const {view} = frame;
            frame.groundMask = undefined;
            // Release the previous map's atlas before uploading another. Some
            // sheets exceed 100 MiB, and not every map draws every cached layer.
            if (this.tileset !== input.tileset) {
                if (this.tileset) gpu.releaseImage(this.tileset);
                this.tileset = input.tileset;
                this.layers.clear();
                this.palette.reset();
            }
            const {landscape, terrainDefinitions, tileAppearance = [], water} = input;
            const x = -Math.round(-view.cameraX), y = -Math.round(-view.cameraY);
            const key = JSON.stringify(tileAppearance);
            if (this.appearance !== key) {
                this.variants = new Map(tileAppearance.map(tile => [appearanceKey(tile.x, tile.y, tile.from), tile]));
                this.appearance = key;
            }
            // A new map or session invalidates both footprints and wake histories.
            if (this.water?.data !== water) {
                this.water?.destroy();
                this.water = water?.wet?.length ? new root.GpuTerrainWater(gpu, water) : undefined;
            }
            this.water?.immerse(view, input.sprites);
            input.extensions?.draw('background', new root.GpuActorBatch(gpu, 'ground'), frame.extensions, {...view, scale: 1});

            const lights = landscape?.lights?.slice() || [];
            const plane = (layer, texture) => gpu.draw(layer, texture, 0, 0, gpu.width, gpu.height, 0, 0, gpu.width, gpu.height);
            // Parallax fills only the holes left by the complete terrain,
            // including replacement floors absent from the tile atlas.
            const cutoutLayers = input.cutouts?.length ? [] : null;
            // These are queued references. Their texture passes run after the
            // palette has supplied the night bake, before the queued draws flush.
            if (landscape) {
                if (cutoutLayers) cutoutLayers.push(landscape.ground);
                else plane('ground', landscape.ground);
                plane('high', landscape.canopy);
            }
            let ground;
            for (const command of packet.renderData) {
                const id = command?.id;
                if (id !== 'background' && id !== 'high') continue;
                const definition = terrainDefinitions.get(id);
                const layer = id === 'background' ? 'ground' : 'high';
                if (command.clear) {
                    const entries = command.tiles ?? (definition?.revision === command.revision && definition?.tiles);
                    if (!entries) continue;
                    const cached = this.retainedLayer(input, id, entries, x, y);
                    if (input.surfaceMap) {
                        // Project the unlit source stamps in their original order,
                        // even where a landscape shader replaced the visible art.
                        const name = id === 'background' ? 'surfaceGround' : 'surfaceHigh';
                        const surfaceMap = input.surfaceMap, atlas = surfaceMap.atlas(input.tileset);
                        if (cached.atlas !== atlas) {
                            cached.facades = [];
                            tiles(gpu, name, {tileset:atlas, surfaceMap, facades:cached.facades, stamps:input.stamps}, entries, x, y, this.variants);
                            cached.material = gpu.flush(name);
                            if (id === 'background' && landscape?.roadMaterials) {
                                cached.material = landscape.roadMaterials(cached.material);
                            }
                            cached.atlas = atlas;
                        }
                        frame[name] = cached.material;
                        (frame.surfaceFacades ??= []).push(...cached.facades);
                    }
                    if (id === 'background') ground = cached;
                    lights.push(...cached.lights);
                    const texture = this.palette.apply(frame, input, id, cached);
                    if (id === 'background' && cutoutLayers) cutoutLayers.push(texture);
                    else plane(layer, texture);
                } else {
                    if (command.terrainRevision != null && command.terrainRevision !== definition?.revision) continue;
                    const animated = command.tiles ?? definition?.animation;
                    if (!animated?.length) continue;
                    if (id === 'background' && cutoutLayers) {
                        // Some maps put entire cliffs on the animation layer.
                        // Key those colours too, leaving underlying artwork intact.
                        const cached = this.retainedLayer(input, 'animation', animated, x, y);
                        lights.push(...cached.lights);
                        cutoutLayers.push(this.palette.apply(frame, input, 'animation', cached));
                    } else tiles(gpu, layer, input, animated, x, y, this.variants, lights);
                }
            }

            if (landscape) {
                if (ground && frame.nightOpacity) this.palette.lightLandscape(landscape, frame.nightOpacity);
                landscape.render(frame.surfaceMirror);
            }
            if (cutoutLayers?.length) {
                if (cutoutLayers.length === 1) frame.groundMask = cutoutLayers[0];
                else {
                    for (const texture of cutoutLayers) plane('groundMask', texture);
                    frame.groundMask = gpu.flush('groundMask');
                }
                plane('ground', frame.groundMask);
            }
            if (ground && this.water) {
                const banks = terrainDefinitions.get('background')?.walkable?.bankTiles;
                this.water.draw(frame, input, x, y, () => {
                    if (ground.bankMask) return ground.bankMask;
                    if (banks) tiles(gpu, 'bankMask', input, banks, x, y, this.variants);
                    ground.bankMask = gpu.flush('bankMask');
                    return ground.bankMask;
                });
            }
            if (landscape?.plants) plane('ground', landscape.plants);
            if (ground) this.palette.garden(frame, x, y);
            return lights;
        }
    }
    root.GpuTerrain = GpuTerrain;
})(self);
