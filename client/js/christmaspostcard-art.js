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

    const defaultFraming = Object.freeze({zoom: 1, x: 0, y: 0, light: 'normal', depth: 'detail'});
    const zooms = [1, 1.48, 2, 3];
    const exposurePresets = {dark: {color: '#172434', alpha: .2}, bright: {color: '#fff2d6', alpha: .17}};

    function clamp(value, max) {
        return Math.max(0, Math.min(max, value));
    }

    function framePhoto(sourceWidth, sourceHeight, hero, settings) {
        const visibleHero = hero && hero.x >= 0 && hero.x <= sourceWidth && hero.y >= 0 && hero.y <= sourceHeight;
        const cover = Math.max(photo.width / sourceWidth, photo.height / sourceHeight);
        const zoom = settings ? zooms[clamp(settings.zoom, zooms.length - 1)] : visibleHero ? zooms[1] : zooms[0];
        const w = Math.max(1, Math.round(photo.width / (cover * zoom)));
        const h = Math.max(1, Math.round(photo.height / (cover * zoom)));
        const x = clamp(visibleHero ? hero.x - w / 2 : (sourceWidth - w) / 2, sourceWidth - w);
        const y = clamp(visibleHero ? hero.y - h * .53 : (sourceHeight - h) / 2, sourceHeight - h);
        const left = Math.round(clamp(x + (settings?.x || 0), sourceWidth - w));
        const top = Math.round(clamp(y + (settings?.y || 0), sourceHeight - h));
        const focusVisible = visibleHero && hero.x >= left && hero.x <= left + w && hero.y >= top && hero.y <= top + h;
        return {
            crop: [left, top, w, h],
            ...(focusVisible ? {hero: {x: photo.x + (hero.x - left) * photo.width / w, y: photo.y + (hero.y - top) * photo.height / h}} : {})
        };
    }

    function panPhoto(image, focus, settings, dx, dy) {
        const rest = framePhoto(image.width, image.height, focus, {...settings, x: 0, y: 0}).crop;
        const [left, top, width, height] = framePhoto(image.width, image.height, focus, settings).crop;
        return {
            ...settings,
            x: clamp(Math.round(left + dx * width), image.width - width) - rest[0],
            y: clamp(Math.round(top + dy * height), image.height - height) - rest[1]
        };
    }

    function drawLens(ctx, image, framing, settings, scratch) {
        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(image, ...framing.crop, photo.x, photo.y, photo.width, photo.height);
        if (settings?.depth === 'portrait' && scratch) {
            const focus = framing.hero || {x: photo.x + photo.width / 2, y: photo.y + photo.height / 2};
            const soft = scratch.getContext('2d');
            soft.imageSmoothingEnabled = true;
            soft.drawImage(image, ...framing.crop, 0, 0, scratch.width, scratch.height);
            ctx.save();
            ctx.beginPath();
            ctx.rect(photo.x, photo.y, photo.width, photo.height);
            ctx.clip();
            // Fall off in coarse steps; keep the subject's pixels untouched.
            for (const [radius, opacity] of [[.43, .23], [.57, .38], [.73, .55]]) {
                ctx.beginPath();
                ctx.rect(photo.x, photo.y, photo.width, photo.height);
                ctx.ellipse(focus.x, focus.y, photo.width * radius / 2, photo.height * radius / 1.25, 0, 0, 2 * Math.PI);
                ctx.save();
                ctx.clip('evenodd');
                ctx.globalAlpha = opacity;
                ctx.drawImage(scratch, photo.x, photo.y, photo.width, photo.height);
                ctx.restore();
            }
            ctx.restore();
        }
        const exposure = exposurePresets[settings?.light];
        if (exposure) {
            ctx.save();
            ctx.globalAlpha = exposure.alpha;
            ctx.globalCompositeOperation = settings.light === 'dark' ? 'multiply' : 'screen';
            fill(ctx, exposure.color, photo.x, photo.y, photo.width, photo.height);
            ctx.restore();
        }
    }

    function lightHero(ctx, hero) {
        ctx.save();
        ctx.beginPath();
        ctx.rect(photo.x, photo.y, photo.width, photo.height);
        ctx.clip();
        const radius = Math.max(photo.width, photo.height) * .68;
        const lighting = ctx.createRadialGradient(hero.x, hero.y, 0, hero.x, hero.y, radius);
        lighting.addColorStop(0, 'rgba(255,235,183,.22)');
        lighting.addColorStop(.15, 'rgba(255,235,183,.06)');
        lighting.addColorStop(.31, 'rgba(29,43,48,.09)');
        lighting.addColorStop(1, 'rgba(22,34,41,.37)');
        fill(ctx, lighting, photo.x, photo.y, photo.width, photo.height);
        ctx.restore();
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

    function drawCard(ctx, {image, focus, sender, place, logo, settings, scratch, seasonal = true}, greeting) {
        if (seasonal) drawBorder(ctx);
        else fill(ctx, "#261b24", 0, 0, width, height);
        fill(ctx, '#16322f', 30, 30, 900, 492);
        fill(ctx, '#101e23', photo.x, photo.y, photo.width, photo.height);
        const framing = framePhoto(image.width, image.height, focus, settings);
        drawLens(ctx, image, framing, settings, scratch);
        if (!seasonal) {
            ctx.fillStyle = '#e6ca9d';
            drawCaption(ctx, 'L O O P E R L A N D S   /   P H O T O', 46, 558, 864, 'bold 15px monospace');
            ctx.fillStyle = '#fff0cf';
            drawCaption(ctx, place, 46, 609, 864, 'bold 36px monospace');
            return;
        }
        if (framing.hero) lightHero(ctx, framing.hero);
        if (logo) {
            const logoWidth = 162;
            ctx.drawImage(logo, 50, 57, logoWidth, logoWidth * logo.height / logo.width);
        }

        ctx.fillStyle = '#416053';
        const postmark = logo ? 'W I N T E R   P O S T' : 'W I N T E R   P O S T   /   L O O P E R L A N D S';
        drawCaption(ctx, postmark, 46, 554, 540, 'bold 15px monospace');
        const size = Math.max(26, Math.min(51, 980 / Math.max(greeting.length, 1)));
        ctx.fillStyle = '#762c2f';
        drawCaption(ctx, greeting, 44, 610, 610, 'italic ' + size + 'px Georgia, serif');

        fill(ctx, '#c19c60', 686, 541, 1, 79);
        ctx.fillStyle = '#416053';
        drawCaption(ctx, 'F R O M', 708, 553, 201, 'bold 14px monospace');
        ctx.fillStyle = '#223d34';
        drawCaption(ctx, sender, 706, 584, 203, 'bold 29px Georgia, serif');
        ctx.fillStyle = '#416053';
        drawCaption(ctx, place, 708, 611, 201, '16px Georgia, serif');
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

    return {width, height, loopMilliseconds, photo, defaultFraming, framePhoto, panPhoto, drawCard, drawMotion};
});
