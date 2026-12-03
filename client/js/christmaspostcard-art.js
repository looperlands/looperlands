(function (root, factory) {
    if (typeof define === 'function' && define.amd) define([], factory);
    else if (typeof module === 'object' && module.exports) module.exports = factory();
    else root.ChristmasPostcardArt = factory();
})(typeof self === 'undefined' ? null : self, function () {
    const width = 960;
    const height = 660;
    const loopMilliseconds = 4000;
    const photo = {x: 34, y: 34, width: 892, height: 484};

    function fill(ctx, colour, x, y, w, h) {
        ctx.fillStyle = colour;
        ctx.fillRect(x, y, w, h);
    }

    function cover(sourceWidth, sourceHeight, targetWidth, targetHeight) {
        const scale = Math.max(targetWidth / sourceWidth, targetHeight / sourceHeight);
        const w = targetWidth / scale;
        const h = targetHeight / scale;
        return [(sourceWidth - w) / 2, (sourceHeight - h) / 2, w, h];
    }

    function drawCaption(ctx, text, x, y, maxWidth, font) {
        ctx.font = font;
        ctx.fillText(text, x, y, maxWidth);
    }

    function star(ctx, x, y, radius) {
        ctx.beginPath();
        ctx.moveTo(x, y - radius);
        ctx.lineTo(x + radius * .24, y - radius * .24);
        ctx.lineTo(x + radius, y);
        ctx.lineTo(x + radius * .24, y + radius * .24);
        ctx.lineTo(x, y + radius);
        ctx.lineTo(x - radius * .24, y + radius * .24);
        ctx.lineTo(x - radius, y);
        ctx.lineTo(x - radius * .24, y - radius * .24);
        ctx.closePath();
        ctx.fill();
    }

    function drawStamp(ctx, artwork) {
        ctx.save();
        ctx.translate(840, 98);
        ctx.rotate(.085);
        if (artwork) {
            const stampHeight = 120;
            const stampWidth = artwork.width * stampHeight / artwork.height;
            ctx.drawImage(artwork, -stampWidth / 2, -50, stampWidth, stampHeight);
        } else {
            fill(ctx, '#fff0cc', -40, -48, 80, 104);
            fill(ctx, '#214743', -33, -41, 66, 90);
            ctx.fillStyle = '#fad98e';
            star(ctx, 0, 3, 26);
        }
        ctx.restore();
    }

    function drawBorder(ctx) {
        fill(ctx, '#f4e3ba', 0, 0, width, height);
        ctx.save();
        ctx.beginPath();
        ctx.rect(0, 0, width, height);
        ctx.rect(13, 13, width - 26, height - 26);
        ctx.clip('evenodd');
        ctx.transform(1, 0, -.62, 1, 0, 0);
        const colours = ['#8c292b', '#254a41'];
        for (let x = 0, stripe = 0; x < width + height * .62; x += 34, stripe++) {
            fill(ctx, colours[stripe % colours.length], x, 0, 23, height);
        }
        ctx.restore();
        ctx.strokeStyle = '#a27a45';
        ctx.lineWidth = 2;
        ctx.strokeRect(21, 21, width - 42, height - 42);
    }

    function drawCard(ctx, image, stamp, greeting, place) {
        drawBorder(ctx);
        fill(ctx, '#16322f', 30, 30, 900, 492);
        fill(ctx, '#101e23', photo.x, photo.y, photo.width, photo.height);
        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(image, ...cover(image.width, image.height, photo.width, photo.height),
            photo.x, photo.y, photo.width, photo.height);
        drawStamp(ctx, stamp);

        ctx.fillStyle = '#416053';
        drawCaption(ctx, 'W I N T E R   P O S T   /   L O O P E R L A N D S', 46, 554, 540, 'bold 15px monospace');
        const size = Math.max(26, Math.min(51, 980 / Math.max(greeting.length, 1)));
        ctx.fillStyle = '#762c2f';
        drawCaption(ctx, greeting, 44, 610, 610, 'italic ' + size + 'px Georgia, serif');

        fill(ctx, '#c19c60', 686, 543, 1, 76);
        ctx.fillStyle = '#416053';
        drawCaption(ctx, 'S E N T   F R O M', 708, 563, 201, 'bold 14px monospace');
        ctx.fillStyle = '#223d34';
        drawCaption(ctx, place, 708, 601, 202, 'bold 24px Georgia, serif');
    }

    // Repeatable particles keep the preview, still image and looping export in sync.
    const flakes = Array.from({length: 72}, (_, i) => ({
        x: ((i * 73 + 19) % 211) / 211,
        y: ((i * 97 + 33) % 223) / 223,
        size: [1.4, 2, 2.8, 3.8][i % 4],
        phase: i * 1.99,
        speed: 1 + i % 2,
        opacity: .31 + (i % 6) * .095
    }));
    const lights = [
        [51, 42], [86, 47], [124, 54], [163, 57], [204, 54], [242, 48], [280, 42],
        [672, 42], [713, 48], [752, 54], [791, 57], [831, 54], [869, 48], [909, 42]
    ];

    function drawMotion(ctx, offset) {
        const phase = offset * Math.PI * 2;
        ctx.save();
        ctx.beginPath();
        ctx.rect(photo.x, photo.y, photo.width, photo.height);
        ctx.clip();
        const runway = photo.height + 24;
        for (const flake of flakes) {
            const x = photo.x + flake.x * photo.width + Math.sin(phase + flake.phase) * 13;
            const progress = (flake.y + offset * flake.speed) % 1;
            const y = photo.y - 12 + progress * runway;
            ctx.globalAlpha = flake.opacity;
            ctx.fillStyle = '#eefaff';
            if (flake.size >= 3) star(ctx, x, y, flake.size + 1);
            else ctx.fillRect(Math.floor(x), Math.floor(y), flake.size, flake.size);
        }
        ctx.restore();

        ctx.save();
        lights.forEach(([x, y], i) => {
            const pulse = .5 + .5 * Math.sin(phase * 2 + i * 1.8);
            ctx.globalAlpha = .45 + pulse * .55;
            ctx.fillStyle = i % 5 === 3 ? '#ff8b89' : '#ffe4a0';
            star(ctx, x, y, 3 + pulse * 4);
        });
        ctx.restore();
    }

    return {width, height, loopMilliseconds, cover, drawCard, drawMotion};
});
