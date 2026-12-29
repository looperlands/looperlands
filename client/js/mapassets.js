define(['text!../img/common/height-proxies/catalog.json',
    'text!../img/common/terrain-decorations.json'], function (catalog, terrain = '{}') {
    const decorations = JSON.parse(terrain);

    // Mix coordinates independently of traversal order, camera, clock and map width.
    function roll(x, y, seed) {
        let bits = Math.imul(x, 0x9e3779b1) ^ Math.imul(y, 0x85ebca77) ^ seed;
        bits = Math.imul(bits ^ (bits >>> 16), 0x7feb352d);
        bits = Math.imul(bits ^ (bits >>> 15), 0x846ca68b);
        return ((bits ^ (bits >>> 16)) >>> 0) / 4294967296;
    }

    const shadowProfiles = JSON.parse(catalog);
    const sharedTilesets = {oa: 'oa', oadungeon: 'oa', oaoverworld: 'oa'};
    const validMap = value => typeof value === 'string' && /^[a-zA-Z0-9_-]+$/.test(value);

    class MapAssets {
        constructor(renderer, loadMap, options = {}) {
            this.renderer = renderer;
            this.loadMap = loadMap;
            this.document = options.document || document;
            this.navigator = options.navigator || navigator;
            this.attempted = new Set();
        }

        static tilesetId(mapId) {
            return sharedTilesets[mapId] || mapId;
        }

        // Painted banks and timber both cross the waterline. The boardwalk
        // trim, ramp joints and forest crossings include translucent shadows
        // that must only be drawn once.
        static waterTrim(mapId, high = []) {
            if (MapAssets.tilesetId(mapId) !== 'burrwood') return null;
            // High art (canopies, roofs) is already drawn above the actors. The
            // renderer repaints ground-level plants after the water pass.
            const foreground = new Set(high);
            const addPlants = (firstGid, width, height) => {
                const atlasColumns = 64;
                for (let y = 0; y < height; y++) {
                    for (let x = 0; x < width; x++) foreground.add(firstGid + y * atlasColumns + x);
                }
            };
            addPlants(1899, 4, 1); // small lily pads
            addPlants(1903, 12, 2); // bank grasses
            addPlants(5147, 4, 3); // large lotus
            addPlants(5162, 3, 3); // cattails
            return {
                first: 5828, last: 8953,
                foreground,
                overhangs: [[9441, 9455], [9569, 9589], [10311, 10331], [11137, 13248]]
            };
        }

        // The Main atlas pairs an animated sand lip with its wave tile. Some cliff
        // faces also expose sand through transparent pixels below the waterline.
        static oceanEdges(mapId, map, ocean) {
            if (MapAssets.tilesetId(mapId) !== 'main') return [];
            const cliffs = new Set([1000, 1020, 1040, 1051, 1060, 1079, 1094, 1095]);
            const cells = new Map();
            const visit = (x, y, north) => {
                if (x < 0 || y < 0 || x >= ocean.width || y >= ocean.height) return;
                const index = (ocean.y + y) * map.width + ocean.x + x;
                const stack = map.data[index];
                const gid = Array.isArray(stack) ? stack[stack.length - 1] : stack;
                const sand = north && gid === 1781;
                if (cliffs.has(gid) || sand) {
                    cells.set(index, {x: x + ocean.x, y: y + ocean.y, gid, sand});
                }
            };
            ocean.rows.forEach((spans, y) => {
                for (let i = 0; i < spans.length; i += 2) {
                    visit(spans[i] - 1, y, false);
                    visit(spans[i + 1], y, false);
                    for (let x = spans[i]; x < spans[i + 1]; x++) visit(x, y - 1, true);
                }
            });
            return [...cells.values()];
        }

        static terrainDecorations(mapId, map) {
            const rules = map.terrainDecorations ?? decorations[this.tilesetId(mapId)];
            if (!rules?.length) return;
            const byBase = new Map();
            for (const rule of rules) {
                for (const base of new Set(rule.on)) {
                    if (!byBase.has(base)) byBase.set(base, []);
                    byBase.get(base).push(rule);
                }
            }
            const result = {};
            map.data.forEach((gid, index) => {
                // Leave authored stacks (including paths over grass) and flipped GIDs alone.
                if (!Number.isInteger(gid) || !byBase.has(gid - 1)) return;
                const x = index % map.width, y = Math.floor(index / map.width);
                let pick = roll(x, y, 1);
                for (const rule of byBase.get(gid - 1)) {
                    if (rule.area) {
                        const [left, top, width, height] = rule.area;
                        if (x < left || y < top || x >= left + width || y >= top + height) continue;
                    }
                    pick -= rule.chance;
                    if (pick >= 0) continue;
                    result[index] = {
                        base: gid - 1, tile: rule.tile,
                        turns: rule.rotate === true ? Math.floor(roll(x, y, 2) * 4) : 0,
                        mirror: rule.mirror === true && roll(x, y, 3) < 0.5
                    };
                    break;
                }
            });
            return result;
        }

        static shadowProfile(mapId) {
            const tileset = MapAssets.tilesetId(mapId);
            return Object.hasOwn(shadowProfiles, tileset) ? shadowProfiles[tileset] : null;
        }

        configuration() {
            const {mobile, tablet, upscaledRendering} = this.renderer;
            return JSON.stringify([this.document.baseURI, Boolean(mobile || tablet), Boolean(upscaledRendering)]);
        }

        near(map, x, y) {
            const connection = this.navigator.connection;
            if (connection?.saveData || /(^|-)2g$/.test(connection?.effectiveType || '')) return;
            if (this.prepared && !this.prepared.map.isLoaded && !this.prepared.map.loadError) return;

            const configuration = this.configuration();
            if (configuration !== this.lastConfiguration) {
                this.attempted.clear();
                this.lastConfiguration = configuration;
            }
            if (this.attempted.size >= 3) return;

            let nearestMap;
            let nearestDistance = 9;
            for (const [tile, destination] of Object.entries(map.doors)) {
                const mapId = destination.map;
                if (!validMap(mapId) || mapId === map.mapId || destination.http_redirect) continue;
                const index = Number(tile) - 1;
                const distance = Math.abs(index % map.width - x) + Math.abs(Math.floor(index / map.width) - y);
                if (distance < nearestDistance) {
                    nearestDistance = distance;
                    nearestMap = mapId;
                }
            }
            if (!nearestMap || this.attempted.has(nearestMap)) return;

            // Retain one destination, and spend at most three loads per map visit.
            this.attempted.add(nearestMap);
            this.prepared = {configuration, map: this.loadMap(nearestMap)};
        }

        take(mapId) {
            const prepared = this.prepared;
            this.prepared = null;
            if (prepared?.configuration === this.configuration() &&
                prepared.map.mapId === mapId && !prepared.map.loadError) {
                return prepared.map;
            }
        }
    }

    return MapAssets;
});
