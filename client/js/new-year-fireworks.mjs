import {PixelFxPainter, rotatePixels} from './pixelfxpainter.mjs';
import {composite} from './lib/pixelfx/core/index.mjs';

// The four repeating sky cues occupy about 24 MiB cropped, or 85 MiB at full size.
// Party Beach has a longer, non-repeating score and only needs its recent frames.
export class FireworkPainter extends PixelFxPainter {
    constructor(cacheBytes = 26 * 1024 * 1024) {
        super(undefined, undefined, cacheBytes);
        this.crops = new WeakMap();
    }

    beginFrame(upload) {
        if (this.upload !== upload) this.resetOutput(upload);
        super.beginFrame();
    }

    advance(fx, firstStep, lastStep) {
        // A zero-time update consumes random numbers in the burst. Follow the same
        // steps when joining mid-flight so cached and newly painted frames line up.
        for (let i = firstStep; i <= lastStep; i++) {
            fx.update(i / PixelFxPainter.fps - fx.t);
        }
    }

    rasterize(item, hue) {
        const {raw} = item;
        const {left, top, width, height} = trim(raw);
        const buffer = item.pixels ||= new Uint8ClampedArray(raw.w * raw.h * 4);
        const pixels = buffer.subarray(0, width * height * 4);
        composite({...raw, w: width, h: height}, pixels);
        rotatePixels(pixels, hue);
        let image;
        if (this.upload) {
            image = this.upload(width, height, pixels, 'Fireworks');
        } else {
            image = this.canvas(width, height);
            image.getContext('2d').putImageData(new ImageData(pixels, width, height), 0, 0);
        }
        this.crops.set(image, {left, top, width: raw.w, height: raw.h});
        return image;
    }

    draw(ctx, effect, age, x, y, scale, appearance) {
        const image = this.frame(effect, age, appearance);
        if (!image) return false;
        // Project the crop through the original rounded destination, including when zoom changes.
        const rect = this.destination(effect, x, y, scale);
        const crop = this.crops.get(image);
        const sx = rect.width / crop.width, sy = rect.height / crop.height;
        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(image, rect.left + crop.left * sx, rect.top + crop.top * sy, image.width * sx, image.height * sy);
        return true;
    }
}

// Trim before compositing. A glow may extend beyond every opaque particle.
function trim({w, h, color, light}) {
    let left = w, right = -1, top = h, bottom = -1;
    for (let y = 0; y < h; y++) {
        const start = y * w;
        let x = 0;
        while (x < w && !(color[start + x] | light[start + x])) x++;
        if (x === w) continue;
        top = Math.min(top, y);
        bottom = y;
        left = Math.min(left, x);
        x = w - 1;
        while (!(color[start + x] | light[start + x])) x--;
        right = Math.max(right, x);
    }
    if (bottom < 0) return {left: 0, top: 0, width: 1, height: 1};
    const width = right - left + 1, height = bottom - top + 1;
    // The painter clears both buffers before drawing the next step.
    for (let y = 0; y < height; y++) {
        const start = (y + top) * w + left;
        color.copyWithin(y * width, start, start + width);
        light.copyWithin(y * width, start, start + width);
    }
    return {left, top, width, height};
}
