define(['text!../img/common/height-proxies/catalog.json'], function (catalog) {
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
