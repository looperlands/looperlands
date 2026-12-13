importScripts('band-art.js');

// Native-pixel offsets from the stands to the pairs of lamps in the Taiko stage artwork.
const taikoLamps = [[-29, -5], [-25, -1], [-16, 7], [-12, 10]];
const taikoHalos = [];

function taikoPulse(stand, view) {
    const age = view.healthTime - stand.at;
    return !view.reducedMotion && age >= 0 && age < 420 ? (1 - age / 420) ** 2 : 0;
}

// A single soft sprite per instrument covers both bulbs and the wash on the stage.
function taikoHalo(ctx, slot, x, y, radius, strength) {
    if (!taikoHalos[slot]) {
        const image = new OffscreenCanvas(80, 80);
        const paint = image.getContext('2d');
        const gradient = paint.createRadialGradient(40, 40, 0, 40, 40, 40);
        gradient.addColorStop(0, self.BandArt.colors[slot]);
        gradient.addColorStop(1, self.BandArt.colors[slot] + '00');
        paint.fillStyle = gradient;
        paint.fillRect(0, 0, 80, 80);
        taikoHalos[slot] = image;
    }
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = strength;
    ctx.drawImage(taikoHalos[slot], x - radius, y - radius, radius * 2, radius * 2);
    ctx.restore();
}

function taikoStrip(ctx, y, slot, pulse) {
    ctx.fillStyle = self.BandArt.colors[slot];
    for (let i = 0; i < 8; i++) {
        const brightness = 1 - Math.abs(3.5 - i) * .15;
        ctx.globalAlpha = .16 + .8 * pulse * brightness;
        ctx.fillRect(-23 + i * 6, y, 5, 1);
    }
}

// The lamp housings and upper truss are overhead map tiles. Light them in
// the stage foreground pass, leaving the beams and floor behind the players.
self.TaikoRig = {
    draw(ctx, stands, view) {
        stands.forEach((stand, slot) => {
            const pulse = taikoPulse(stand, view);
            ctx.save();
            ctx.translate(Math.round(stand.x * 16 + 8 - view.cameraX), Math.round(stand.y * 16 - 20 - view.cameraY));
            taikoStrip(ctx, -20, slot, pulse);
            for (const lamp of taikoLamps[slot]) {
                taikoHalo(ctx, slot, lamp, 0, 19, (stand.playerId != null ? .25 : .13) + .3 * pulse);
                ctx.globalAlpha = .65 + .3 * pulse;
                ctx.fillStyle = self.BandArt.colors[slot];
                ctx.fillRect(lamp - 4, -1, 8, 2);
                ctx.fillStyle = '#fff6db';
                ctx.fillRect(lamp - 2, 0, 4, 1);
            }
            ctx.restore();
        });
    }
};

function drawTaikoLights(ctx, slot, occupied, pulse) {
    taikoHalo(ctx, slot, 0, 28, 40, (occupied ? .08 : .04) + .14 * pulse);
    ctx.fillStyle = self.BandArt.colors[slot];
    ctx.globalAlpha = (occupied ? .14 : .07) + pulse * .21;
    taikoLamps[slot].forEach((lamp, side) => {
        const target = side ? -7 : 7;
        for (let row = 0; row < 20; row++) {
            const center = Math.round(lamp + (target - lamp) * row / 20);
            const radius = 3 + Math.floor(row / 3);
            ctx.fillRect(center - radius, row * 2, radius * 2, 2);
        }
    });
    ctx.fillRect(-14, 37, 28, 8);
    ctx.fillRect(-18, 39, 36, 4);
    ctx.fillRect(-9, 45, 18, 1);
    taikoStrip(ctx, 59, slot, pulse);
}

self.RendererExtensions.register('taiko-band', {
    layer: 'entities',
    entries(stands, view) {
        const entries = [];
        const showLights = view.ambienceEnabled !== false && stands.some(stand => stand.playerId != null);
        stands.forEach((stand, slot) => {
            const x = Math.round(stand.x * 16 + 8 - view.cameraX);
            const y = Math.round(stand.y * 16 - view.cameraY);
            if (x < -40 || x > view.viewportWidth + 40 || y < -48 || y > view.viewportHeight + 40) return;
            const occupied = stand.playerId != null;
            const age = view.healthTime - stand.at;
            const playing = age >= 0 && age < 550;
            const color = self.BandArt.colors[slot];
            const pulse = showLights ? taikoPulse(stand, view) : 0;
            if (showLights) {
                entries.push({y: stand.y * 16 - 20, draw(ctx) {
                    ctx.scale(view.scale, view.scale);
                    ctx.translate(x, y - 20);
                    drawTaikoLights(ctx, slot, occupied, pulse);
                }});
            }
            entries.push({y: stand.y * 16 + (occupied ? 18 : 4), draw(ctx) {
                ctx.scale(view.scale, view.scale);
                const base = occupied ? 21 : 16;
                ctx.translate(x, y);
                ctx.fillStyle = '#211835';
                ctx.fillRect(-12, base - 3, 24, 4);
                ctx.fillStyle = occupied || playing ? color : '#7775a6';
                ctx.fillRect(-10, base - 2, 20, 1);
                if (showLights) taikoHalo(ctx, slot, 0, base - 2, 21, (occupied ? .08 : .04) + .14 * pulse);
                ctx.save();
                ctx.translate(-16, base - 30 - (playing && !view.reducedMotion && age < 130 ? 2 : 0));
                self.BandArt.draw(ctx, slot);
                ctx.restore();
                if (playing) {
                    // Keep the entire note below the overhead tiles, even on unoccupied backing stands.
                    const lift = view.reducedMotion ? 0 : Math.round(age / 55);
                    ctx.translate(-20, -lift);
                    if (!view.reducedMotion) ctx.globalAlpha = Math.min(1, (550 - age) / 180);
                    ctx.fillStyle = '#211835';
                    ctx.fillRect(-1, -1, 6, 5);
                    ctx.fillRect(2, -7, 6, 7);
                    ctx.fillStyle = color;
                    ctx.fillRect(0, 0, 4, 3);
                    ctx.fillRect(3, -6, 1, 7);
                    ctx.fillRect(4, -6, 3, 2);
                    ctx.fillStyle = '#fff6db';
                    ctx.fillRect(1, 0, 1, 1);
                }
            }});
        });
        return entries;
    }
});
