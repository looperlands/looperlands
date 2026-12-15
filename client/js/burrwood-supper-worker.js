// The Long Table: composite on the runner before actors and high tiles.
(() => {
    // ApplePie from art/burrwood/long-table/Supper.pxa, with its native
    // palette. Cache both settings so the worker only blits at frame time.
    const palette = {0: '#1e142a', 2: '#69252b', 4: '#c05b2b', 5: '#e58935', 6: '#ffab34',
        7: '#ffcf57', 8: '#ffe795', 9: '#fffad7', A: '#142e3b', B: '#065055', F: '#81213d'};
    function stamp(rows, colors = palette) {
        const image = new OffscreenCanvas(Math.max(...rows.map(row => row.length)), rows.length);
        const ctx = image.getContext('2d');
        rows.forEach((row, y) => {
            for (let x = 0; x < row.length; x++) {
                if (row[x] === '.') continue;
                ctx.fillStyle = colors[row[x]];
                ctx.fillRect(x, y, 1, 1);
            }
        });
        return image;
    }
    const pie = stamp([
        '..........766676667',
        '.......76777F777F77767',
        '.....7777F7FFF7FFF7F7777',
        '...77777FFF76FFF76FFF77777',
        '..7777F77F5677F5677F66F7777',
        '.067FF55F6F55F6F55F6FFFFF760',
        '.4777FFF6F7FF6F7FF6F7FFFF666',
        '0467FF66F5F66F5F66F5F77FF6640',
        '046666FFFF65F7F65F7F55F666640',
        '00466666FFFF5FFFF5FFF66666400',
        '.0444688886FFFFFFF6F66664440',
        '.00444466666FF6FF66666444400',
        '..0004444466777777644444000',
        '....000444444464444444000',
        '......00000444444400000',
        '..........000000000'
    ]);
    const lamp = ['...000...', '..05.20..', '..07740..', '.0566540.', '045555420', '.0BBBBA0.',
        '.0BBBBA0.', '.0BAABA0.', '.0BAABA0.', '.0BBBBA0.', '.0577540.', '024444420', '.0000000.'];
    const unlit = stamp(lamp);
    const lit = stamp(lamp, {...palette, B: palette[7], A: palette[9]});

    self.RendererExtensions.register('burrwood-supper', {
        layer: 'ground',
        draw(ctx, {servedAt}, view) {
            if (view.mapId !== 'burrwood' || Number(view.sceneId) !== 599 || view.ambienceEnabled === false) return;
            const x = 34 * 16 - view.cameraX, y = 757 * 16 - view.cameraY;
            if (x + 226 < 0 || y + 56 < 0 || x + 129 > ctx.canvas.width || y - 10 > ctx.canvas.height) return;
            const age = servedAt === null ? -1 : view.reducedMotion ? Infinity : Math.max(0, view.worldTime - servedAt);
            ctx.translate(x, y);
            ctx.drawImage(age < 640 ? unlit : lit, 160, 20);
            if (age < 0) return;
            // A short hand-off, a shallow arc, then one small settling step.
            const t = Math.min(1, age / 580);
            const lift = Math.round(Math.sin(Math.PI * t) * 6) + (age >= 610 && age < 690 ? 1 : 0);
            ctx.drawImage(pie, 187 - Math.round(25 * (1 - t)), 21 - Math.round(17 * (1 - t)) - lift);
            if (age < 640) return;
            const glow = ctx.createRadialGradient(164, 27, 1, 164, 27, 34);
            glow.addColorStop(0, 'rgba(255,201,87,0.54)');
            glow.addColorStop(1, 'rgba(255,152,45,0)');
            ctx.globalAlpha = Math.min(1, (age - 640) / 360);
            ctx.fillStyle = glow;
            ctx.fillRect(130, -7, 68, 68);
        }
    });
})();
