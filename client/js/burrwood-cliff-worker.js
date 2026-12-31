(function () {
    function load(name, seasonal) {
        const art = {};
        const read = suffix => fetch('/img/burrwood/' + name + suffix + '.png')
            .then(response => response.blob()).then(blob => createImageBitmap(blob));
        read('').then(image => {art.base = image;}).catch(() => {});
        if (seasonal) read('-snow').then(image => {art.snow = image;}).catch(() => {});
        return art;
    }
    const terrain = {
        yard: load('flying-yard-cliff', true),
        steps: load('heron-steps', true),
        roots: load('upside-down-roots', false)
    };

    self.RendererExtensions.register('burrwood-cliff', {
        // Draw the raised face above ground weather, behind everyone on the rim.
        layer: 'entities',
        entries({site, x, y}, view) {
            const {base, snow} = terrain[site] || {};
            if (!base || view.mapId !== 'burrwood') return [];
            const left = Math.round(x * 16 - view.cameraX), top = Math.round(y * 16 - view.cameraY);
            if (left + base.width <= 0 || top + base.height <= 0 ||
                left >= view.viewportWidth || top >= view.viewportHeight) return [];
            const scale = view.scale;
            return [{y: y * 16, draw(ctx) {
                ctx.drawImage(base, left * scale, top * scale, base.width * scale, base.height * scale);
                if (snow && view.snowDepth > 0) {
                    ctx.globalAlpha = view.snowDepth;
                    ctx.drawImage(snow, left * scale, top * scale, base.width * scale, base.height * scale);
                }
            }}];
        }
    });
})();
