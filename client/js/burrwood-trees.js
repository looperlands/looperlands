// The 12 Crown stamps in the Burrwood height profile each occupy 5 × 6 tiles.
// Locate once per map. A fragment from an edited stamp must never disappear.
(() => {
    const species = [121, 449, 454, 459, 464, 469, 474, 479, 484, 489, 494, 499];
    const columns = 5, rows = 6, stride = 64, tile = 16;
    function find(map) {
        const offsets = new Map();
        const crowns = species.map((first, variant) => {
            const crown = {variant, gids: [], origins: new Map()};
            for (let dy = 0; dy < rows; dy++) {
                for (let dx = 0; dx < columns; dx++) {
                    const gid = first + dy * stride + dx;
                    crown.gids.push(gid);
                    offsets.set(gid, {crown, dx, dy});
                }
            }
            return crown;
        });
        function visit(gid, cell) {
            const part = offsets.get(gid);
            if (!part) return;
            const {crown, dx, dy} = part;
            const origin = cell - dy * map.width - dx;
            const bit = 1 << (dy * columns + dx);
            crown.origins.set(origin, (crown.origins.get(origin) || 0) | bit);
        }
        map.data.forEach((stack, index) => {
            if (Array.isArray(stack)) {
                for (const gid of stack) visit(gid, index);
            } else visit(stack, index);
        });
        const remove = new Set(), models = [];
        const complete = (1 << (columns * rows)) - 1;
        for (const {variant, gids, origins} of crowns) {
            if (!origins.size || [...origins.values()].some(mask => mask !== complete)) continue;
            for (const gid of gids) remove.add(gid);
            for (const origin of origins.keys()) {
                const x = (origin % map.width + columns / 2) * tile;
                const y = (Math.floor(origin / map.width) + rows) * tile;
                // Each species has its own crown spread, which also selects its palette.
                models.push([x, y, 76 + variant, rows * tile]);
            }
        }
        models.sort((a, b) => a[1] - b[1] || a[0] - b[0]);
        return {trees: new Float32Array(models.flat()), remove};
    }
    self.BurrwoodTrees = {find};
})();
