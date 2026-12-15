define(function () {
    // Fixed RGB raster. No file headers, metadata, URLs or browser image decoders.
    const width = 184, height = 100;
    function canvas() {
        const image = document.createElement('canvas');
        image.width = width;
        image.height = height;
        return image;
    }

    async function prepare(source) {
        const context = canvas().getContext('2d');
        context.drawImage(source, 0, 0, width, height);
        const rgba = context.getImageData(0, 0, width, height).data;
        let rgb = '';
        for (let i = 0; i < rgba.length; i += 4) rgb += String.fromCharCode(rgba[i], rgba[i + 1], rgba[i + 2]);
        const pixels = btoa(rgb);
        const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(pixels));
        const digest = Array.from(new Uint8Array(hash), byte => byte.toString(16).padStart(2, '0')).join('');
        return {pixels, digest};
    }

    function draw(pixels) {
        const image = canvas(), context = image.getContext('2d');
        const rgb = atob(pixels), frame = context.createImageData(width, height);
        for (let i = 0, j = 0; i < rgb.length; i += 3, j += 4) {
            frame.data[j] = rgb.charCodeAt(i);
            frame.data[j + 1] = rgb.charCodeAt(i + 1);
            frame.data[j + 2] = rgb.charCodeAt(i + 2);
            frame.data[j + 3] = 255;
        }
        context.putImageData(frame, 0, 0);
        return image;
    }

    return {prepare, draw};
});
