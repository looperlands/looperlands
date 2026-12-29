// GraphicPixel's shipped SVG font is a collection of rectangular pixels.
// Pack the white glyph and its one-pixel outline side by side once per device.
(function(root) {
    const {rgba, texture} = root.GpuActorBatch;
    const columns = 16, cell = 20, baseline = 13, margin = 4;
    const width = columns * cell * 2;
    const fonts = new WeakMap();
    function atlas(device, svg) {
        const glyphs = new Map(), entries = [...svg.matchAll(/<glyph unicode="([^"]+)"([^>]*)>/g)];
        const height = Math.ceil(entries.length / columns) * cell;
        if (!height) throw new Error('Empty GraphicPixel font');
        const pixels = new Uint8Array(width * height * 4);
        for (const [index, [, code, attributes]] of entries.entries()) {
            const letter = code.replace(/&#x(\w+);/, (_, n) => String.fromCodePoint(parseInt(n, 16)));
            const x = index % columns * 2 * cell, y = Math.floor(index / columns) * cell;
            const advance = Number(attributes.match(/horiz-adv-x="(\d+)"/)?.[1] || 1228);
            glyphs.set(letter, {x,y,advance:advance/2048});
            // Only M/h/v/z occur in this artwork. A stroke starts at the top or
            // bottom of a pixel, depending on the direction of the first edge.
            for (const [, left, base, axis, first, second] of attributes.matchAll(/M(-?\d+)\s*(-?\d+)\s*([vh])(-?\d+)\s*[hv](-?\d+)/g)) {
                const w = Math.round((axis === 'v' ? second : first) / 200);
                const h = Math.round((axis === 'v' ? first : second) / 200);
                const x0 = margin + Math.round(left / 200);
                const y0 = baseline - Math.round(base / 200) - Math.max(0, h);
                for (let dy = -1; dy <= Math.abs(h); dy++) for (let dx = -1; dx <= w; dx++) {
                    const i = ((y+y0+dy)*width + x+x0+dx) * 4;
                    pixels.fill(255, i+cell*4, i+cell*4+4);
                    if (dx >= 0 && dx < w && dy >= 0 && dy < Math.abs(h)) pixels.fill(255,i,i+4);
                }
            }
        }
        // A faded label should apply opacity only once to each pixel.
        for (let y=0; y<height; y++) for (let x=0; x<width; x+=cell*2) {
            const start = (y*width+x)*4;
            for (let i=start; i<start+cell*4; i+=4) if (pixels[i]) pixels.fill(0,i+cell*4,i+cell*4+4);
        }
        return {image: texture(device, 'GraphicPixel', width, height, pixels), glyphs};
    }
    function load(gpu) {
        if (fonts.has(gpu)) return;
        fonts.set(gpu, null);
        fetch('../fonts/graphicpixel-webfont.svg').then(response => response.text()).then(svg => {
            fonts.set(gpu, atlas(gpu.device, svg));
        }).catch(error => console.warn('GraphicPixel could not load', error));
    }
    function glyphRun(font, value) {
        return Array.from(String(value), c => font.glyphs.get(c) || font.glyphs.get('?'));
    }
    const advance = (run, size) => run.reduce((width, glyph) => width + glyph.advance * size, 0);
    function measure(ctx, value, size) {
        const font = fonts.get(ctx.gpu);
        return font ? advance(glyphRun(font, value), size) : 0;
    }
    function draw(ctx, value, x, y, size, centered, fill, stroke, weight, maxWidth) {
        const font = fonts.get(ctx.gpu);
        if (!font) return;
        const {image} = font;
        const text = glyphRun(font, value);
        const unit = size * 200 / 2048;
        const width = centered || maxWidth ? advance(text, size) : 0;
        const squeeze = maxWidth > 0 && maxWidth < width ? maxWidth / width : 1;
        const left = x - (centered ? width * squeeze / 2 : 0);
        const top = y - Math.round(baseline * unit);
        const edge = Math.round(cell * unit);
        function pass(color, offset, extra) {
            let at = left;
            for (const glyph of text) {
                const dx = Math.round(at-margin*unit*squeeze);
                ctx.quad(image,glyph.x+offset,glyph.y,cell,cell,dx,top,edge*squeeze,edge,color);
                if (extra) ctx.quad(image,glyph.x+offset,glyph.y,cell,cell,dx+1,top,edge*squeeze,edge,color);
                at += glyph.advance * size * squeeze;
            }
        }
        if (stroke) pass(rgba(stroke), cell, false);
        pass(rgba(fill), 0, weight === 'bold');
    }
    root.GpuActorFont = {load, measure, draw};
})(self);
