import './christmaspostcard-art.js';
import {GIFEncoder, quantize, applyPalette, nearestColorIndex} from './lib/gifenc/gifenc.mjs';

const {width, height, loopMilliseconds, drawMotion} = self.ChristmasPostcardArt;
const gifWidth = 640;
const gifHeight = Math.round(gifWidth * height / width);
const delay = 100;

self.onmessage = ({data: base}) => {
    try {
        const canvas = new OffscreenCanvas(gifWidth, gifHeight);
        const ctx = canvas.getContext('2d', {alpha: false, willReadFrequently: true});
        const gif = GIFEncoder();
        ctx.drawImage(base, 0, 0, gifWidth, gifHeight);
        const still = ctx.getImageData(0, 0, gifWidth, gifHeight);
        const stillPixels = new Uint32Array(still.data.buffer);
        const motionColours = new Map();
        let palette, stillIndices;
        for (let elapsed = 0; elapsed < loopMilliseconds; elapsed += delay) {
            if (elapsed !== 0) ctx.putImageData(still, 0, 0);
            ctx.save();
            ctx.scale(gifWidth / width, gifHeight / height);
            drawMotion(ctx, elapsed / loopMilliseconds);
            ctx.restore();
            const pixels = ctx.getImageData(0, 0, gifWidth, gifHeight).data;
            if (elapsed === 0) {
                palette = quantize(pixels, 256);
                // Keep the photo and lettering on fixed palette indices. Mapping each
                // frame independently can choose a different index for the same RGB bin.
                stillIndices = applyPalette(still.data, palette);
            }
            const framePixels = new Uint32Array(pixels.buffer);
            const indices = stillIndices.slice();
            for (let index = 0; index < framePixels.length; index++) {
                const pixel = framePixels[index];
                if (pixel === stillPixels[index]) continue;
                const rgb = pixel & 0xffffff;
                if (!motionColours.has(rgb)) {
                    motionColours.set(rgb, nearestColorIndex(palette, [rgb & 0xff, (rgb >>> 8) & 0xff, rgb >>> 16]));
                }
                indices[index] = motionColours.get(rgb);
            }
            gif.writeFrame(indices, gifWidth, gifHeight, {delay, ...(elapsed === 0 ? {palette, repeat: 0} : {})});
        }
        gif.finish();
        self.postMessage(new Blob([gif.bytesView()], {type: 'image/gif'}));
    } catch (error) {
        self.postMessage(null);
        console.warn('Unable to encode postcard GIF', error);
    } finally {
        base.close();
    }
};
