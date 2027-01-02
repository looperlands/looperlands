// Run from the repository root with Node 24 and a Pixel Studio checkout.
// node art/parallax/export.mjs ../pixelstudio
import {readFile, writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';

if (!process.argv[2]) throw new Error('Pass the path to the Pixel Studio checkout');
const studio = pathToFileURL(resolve(process.argv[2], 'src') + '/');
const {decodeAIProject} = await import(new URL('formats/pxa.js', studio));
const {compositeFrame} = await import(new URL('domain/project.js', studio));
const {renderOperations, renderParts} = await import(new URL('domain/artwork.js', studio));
const {encodePng} = await import(new URL('formats/png.js', studio));

async function load(name) {
    return decodeAIProject(await readFile(new URL(name + '.pxa', import.meta.url), 'utf8'));
}

// PXA swatches are opaque. Bake the opacity of each shade into the game textures.
async function bake(name, {palette, width, height}, opacity, pixels) {
    if (opacity.length !== palette.length) throw new Error('Missing opacity for ' + name);
    const colors = palette.map((color, i) => [...Buffer.from(color.slice(1), 'hex'), opacity[i]]);
    const rgba = new Uint8Array(pixels.length * 4);
    pixels.forEach((index, i) => {
        if (index !== -1) rgba.set(colors[index], i * 4);
    });
    const output = new URL('../../client/img/parallax/' + name + '.png', import.meta.url);
    await writeFile(output, await encodePng(rgba, width, height));
}

const mist = await load('mist');
await bake('mist', mist, [22, 42, 69, 103, 140, 172, 202, 222, 237], compositeFrame(mist, mist.animations[0].frames[0]));

const spores = await load('burrwood-spores');
const parts = renderParts(spores.parts, spores.palette);
const placements = spores.animations[0].frames[0].cels[0].source.ops;

// The Upside Down spreads the same motes over a wider area. Scale the distance
// between centers only, so even here each glow has a single bright pixel.
async function scatter(name, width, height) {
    const ops = placements.map(op => {
        const part = parts.get(op.partId);
        return {...op,
            x: Math.floor((op.x + part.width / 2) * width / spores.width) - Math.floor(part.width / 2),
            y: Math.floor((op.y + part.height / 2) * height / spores.height) - Math.floor(part.height / 2)
        };
    });
    await bake(name, {palette: spores.palette, width, height}, [9, 18, 30, 48, 77, 255], renderOperations(ops, width, height, parts));
}

await scatter('burrwood-spores', spores.width, spores.height);
await scatter('burrwood-spores-wide', 448, 284);
