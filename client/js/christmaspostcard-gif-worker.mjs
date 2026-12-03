import './christmaspostcard-art.js';
import {GIFEncoder, quantize, applyPalette} from './lib/gifenc/gifenc.mjs';

const {width, height, loopMilliseconds, drawMotion} = self.ChristmasPostcardArt;
const gifWidth = 640;
const gifHeight = Math.round(gifWidth * height / width);
const delay = 100;

self.onmessage = ({data: base}) => {
    try {
        const canvas = new OffscreenCanvas(gifWidth, gifHeight);
        const ctx = canvas.getContext('2d', {alpha: false, willReadFrequently: true});
        const gif = GIFEncoder();
        let palette;
        for (let elapsed = 0; elapsed < loopMilliseconds; elapsed += delay) {
            ctx.drawImage(base, 0, 0, gifWidth, gifHeight);
            ctx.save();
            ctx.scale(gifWidth / width, gifHeight / height);
            drawMotion(ctx, elapsed / loopMilliseconds);
            ctx.restore();
            const pixels = ctx.getImageData(0, 0, gifWidth, gifHeight).data;
            palette ??= quantize(pixels, 256);
            const indices = applyPalette(pixels, palette);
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
