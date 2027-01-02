// The worker hands us native art textures and the authored height atlas. Light
// and occlusion never leave the device, including while the camera scrolls.
(function (root) {
    if (!root.SurfaceMaterialStyle && typeof importScripts === 'function') importScripts('surface-material-style-worker.js');
    const snowStyle = root.SurfaceMaterialStyle;
    const padding = 64;
    const actorOnly = {maxHeight: 160};
    const glowLayers = 16, glowSize = 128;
    const maxFields = 4;
    const sceneFloats = 60 + maxFields * 8;
    const sceneShader = `
struct SurfaceLight { bounds: vec4f, falloff: vec4f }
struct Scene {
    size: vec2f, camera: vec2f,
    ambient: vec4f,
    sky: vec4f,             // projection, strength, direct sunlight
    weather: vec4f,         // atmosphere, palette light weight, cloud strength, snow
    cloud: vec4f,           // local origin, inverse step, rain
    snow: vec4f,            // settled depth, scenery casts shadows, has water, garden opacity
    gardenOffset: vec2f, emission: vec2f,
    bounds: vec4f,
    magma: vec4f,
    surfaces: array<SurfaceLight, ${maxFields}>,
    sunlight: vec4f,        // direct irradiance and colour of the scattering light
    wind: vec4f,
    fieldSize: vec2f, fieldOrigin: vec2f,
    playerRect: vec4f, playerCrop: vec4f,
    snowPatch: vec3f, maxRise: f32,
}
@group(0) @binding(0) var<uniform> scene: Scene;
fn indexOf(p: vec2i) -> u32 {
    let q = p + vec2i(scene.fieldOrigin);
    let size = vec2i(scene.fieldSize);
    if (any(q < vec2i(0)) || any(q >= size)) { return 0u; }
    return u32(q.x + q.y * size.x) + 1u;
}
fn projected(foot: vec2i, z: i32) -> vec2i {
    return foot + vec2i(floor(.5 - scene.sky.xy * f32(z)));
}`;

    // One workgroup per 16px map cell. A raised leaf projects a shadow, but
    // leaves air under its crown. A solid trunk also blocks local light rays.
    const projectShader = sceneShader + `
struct Cell { face: atomic<u32>, solid: atomic<u32>, player: atomic<u32>, shade: atomic<u32> }
@group(0) @binding(1) var<storage, read_write> field: array<Cell>;
@group(0) @binding(2) var<storage, read> tiles: array<vec4i>;
@group(0) @binding(3) var atlas: texture_2d<f32>;
@group(0) @binding(4) var actors: texture_2d<f32>;
@group(0) @binding(5) var above: texture_2d<f32>;
@group(0) @binding(6) var playerSheet: texture_2d<f32>;
@group(0) @binding(7) var silhouettes: texture_2d<f32>;
@group(0) @binding(8) var poses: texture_2d<f32>;

@compute @workgroup_size(16, 16)
fn project(@builtin(workgroup_id) group: vec3u, @builtin(local_invocation_id) local: vec3u) {
    let tile = tiles[group.x];
    let pixel = vec2i(local.xy);
    var p = tile.xy + pixel;
    var z: i32;
    var depth: i32;
    var raised = false;
    var player = false;
    var peak = 0;
    var caster = 0;
    var thickness = 0;
    var inset = 0;
    let crown = tile.z > 0 && tile.w == 2;
    let shaped = tile.z > 0 && tile.w != 0 && !crown;
    if (tile.z > 0) {
        p -= vec2i(scene.camera);
        let id = indexOf(p);
        let columns = i32(textureDimensions(atlas).x) / 16;
        let origin = 16 * vec2i((tile.z - 1) % columns, (tile.z - 1) / columns);
        let encoded = vec4i(round(textureLoad(atlas, origin + pixel, 0) * 255.));
        z = select(0,encoded.g,encoded.a>0);
        if (z == 0 && tile.w >= 0) { return; }
        depth = 255 - encoded.b;
        let marker = encoded.r - min(255, 3 * z);
        raised = marker == -1;
        peak = min(i32(scene.maxRise), z + max(0, marker));
        caster = z;
        thickness = depth;
        if (tile.w < 0) {
            // A live silhouette can extend past its original artwork. It
            // replaces the receiver and cast, never the light-blocking volume.
            let address = -1 - tile.w;
            let uv = vec2i(address & 65535, address >> 16) + pixel;
            let shape = vec4i(round(textureLoad(silhouettes,uv,0)*255.));
            caster = shape.g;
            if (z==0 && caster==0) { return; }
            if (z==0) { depth = 0; raised = true; }
            thickness = select(0,255-shape.b,caster>0);
        } else if (tile.w == 1) {
            // A thin hanging object must leave the space under its arm open.
            thickness = 0;
        } else if (tile.w > 2) {
            let width = f32(tile.w >> 8);
            let u = (f32((tile.w & 255) + pixel.x)+.5)*2./width - 1.;
            let radius = sqrt(max(0.,1.-u*u));
            let extent = f32(depth)*.32;
            inset = i32(round(extent*(1.-radius)));
            thickness = i32(round(extent*radius));
        }
        if (id > 0u) { atomicMax(&field[id].face, u32(caster)); }
        if (scene.snow.y == 0.) { return; }
    } else {
        if (any(p < vec2i(0)) || any(p >= vec2i(scene.size))) { return; }
        player = tile.z == -1;
        if (player) {
            // Gear and nearby actors in the composited layer do not belong to the body.
            let uv = (vec2f(p) + .5 - scene.playerRect.xy) / scene.playerRect.zw;
            if (any(uv < vec2f(0.)) || any(uv >= vec2f(1.))) { return; }
            let texel = vec2i(floor(scene.playerCrop.xy + uv * scene.playerCrop.zw));
            if (textureLoad(playerSheet, texel, 0).a < .68) { return; }
        } else if (tile.z < -1) {
            let address = -2 - tile.z;
            let origin = vec2i(address & 65535, address >> 16);
            if (textureLoad(poses,origin + pixel,0).a < .68) { return; }
        } else if (max(textureLoad(actors, p, 0).a, textureLoad(above, p, 0).a) < .68) { return; }
        let rise = tile.w - p.y;
        if (rise < 1) { return; }
        z = min(rise, 12) + max(0, rise-12)*7/10;
        depth = 3;
        peak = z;
        caster = z;
        thickness = depth;
    }
    let foot = p + vec2i(0, z);
    let shadow = projected(p + vec2i(0, caster-inset), caster);
    // Keep the material of the highest blocker with its height, including
    // where a trunk or an actor and a crown project to the same pixel.
    let blocker = u32(caster)*4u + select(0u, 1u, crown && raised) + select(0u, 2u, tile.z <= 0);
    for (var y = 0; y <= max(depth,thickness); y++) {
        let delta = vec2i(0, y);
        let id = indexOf(foot - delta);
        if (!raised && id > 0u && y <= depth) {
            if (player) { atomicMax(&field[id].player, u32(peak)); }
            // The low bit enables the old volume-based contact shadow.
            // A shaped object gets contact from its painted silhouette instead.
            else { atomicMax(&field[id].solid, u32(peak)*2u + select(1u,0u,shaped)); }
        }
        if (y > thickness || caster == 0) { continue; }
        let occlusion = indexOf(shadow - delta);
        if (occlusion > 0u) { atomicMax(&field[occlusion].shade, blocker); }
    }
}`;

    const lighting = sceneShader + `
struct Cell { face: u32, solid: u32, player: u32, shade: u32 }
@group(0) @binding(1) var<storage, read> field: array<Cell>;
fn at(p: vec2i) -> Cell {
    return field[indexOf(p)];
}
fn corner(vertex: u32) -> vec2f {
    return vec2f(f32((vertex << 1u) & 2u), f32(vertex & 2u));
}
fn over(front: vec4f, back: vec4f) -> vec4f { return front + back * (1. - front.a); }
`;

    const lampShader = lighting + `
struct Lamp {
    rect: vec4f,           // origin and size
    color: vec4f,          // RGB, intensity
    settings: vec4f,       // inner radius, shadow, flame, carried
    glow: vec4f,           // kind (-1 point, -2 global, 0 radial, >0 atlas), sprite size, overhead
    beam: vec4f,           // direction, half angles
    tint: vec4f,           // reflected color and aperture radius
}
@group(0) @binding(2) var<storage, read> lamps: array<Lamp>;
@group(0) @binding(3) var glows: texture_2d_array<f32>;
@group(0) @binding(4) var actors: texture_2d<f32>;
@group(0) @binding(5) var high: texture_2d<f32>;
@group(0) @binding(6) var above: texture_2d<f32>;

struct Vertex {
    @builtin(position) position: vec4f,
    @location(0) @interpolate(flat) lamp: u32,
}
@vertex fn vertex(@builtin(vertex_index) v: u32, @builtin(instance_index) i: u32) -> Vertex {
    let r = lamps[i].rect;
    let a = vec2f(f32((v >> 1u) & 1u), f32(v & 1u));
    let p = (r.xy + a * r.zw) / scene.size;
    return Vertex(vec4f(p * vec2f(2, -2) + vec2f(-1, 1), 0, 1), i);
}

// Rays travel in ground space. Lift the source out of its own wall, and
// exclude the player only when tracing light from the carried lantern.
fn visibility(source: vec2f, pixel: vec2f, settings: vec4f) -> f32 {
    if (settings.y <= 0.) { return 1.; }
    let z = max(14. - 4. * settings.z, f32(at(vec2i(source)).face) + 2.);
    let origin = vec3f(source.x, source.y + z, z);
    let endZ = f32(at(vec2i(pixel)).face);
    let ray = vec3f(pixel.x, pixel.y + endZ, endZ) - origin;
    let count = clamp(ceil(max(abs(ray.x), abs(ray.y)) * .45), 1., 24.);
    // Keep scenery occlusion independent of the player's ground shadow.
    var shadow = vec2f(0.);
    var inside = f32(at(vec2i(origin.xy)).solid >> 1u) >= z;
    for (var i = 1.; i < count; i += 1.) {
        let pt = origin + ray * (i / count);
        let block = at(vec2i(floor(pt.xy)));
        let top = vec2f(f32(block.solid >> 1u), f32(select(block.player, 0u, settings.w > 0.)));
        if (inside && max(top.x, top.y) >= pt.z - .5) { continue; }
        inside = false;
        shadow = max(shadow, (top - pt.z - .75) / (1.2 + .05 * (count - i)));
        if (shadow.x >= 1.) { return 1. - settings.y; }
    }
    if (shadow.y <= shadow.x) { return 1. - shadow.x * settings.y; }
    // Only the part of the ground visible behind the actor and gear receives the cast.
    let p = vec2i(pixel);
    let actor = textureLoad(actors, p, 0).a * (1. - textureLoad(high, p, 0).a);
    let ground = (1. - actor) * (1. - textureLoad(above, p, 0).a);
    return 1. - mix(shadow.x, min(1., shadow.y), ground) * settings.y;
}

struct Targets {
    @location(0) light: vec4f,
    @location(1) emission: vec4f,
    @location(2) bounce: vec4f,
    @location(3) groundLight: vec4f,
}
@fragment fn fragment(in: Vertex) -> Targets {
    let lamp = lamps[in.lamp];
    let p = in.position.xy;
    let offset = p - lamp.rect.xy;
    let radius = lamp.rect.z * .5;
    let delta = offset - radius;
    let r = length(delta);
    let kind = lamp.glow.x;
    var result: Targets;
    if (kind == -2.) {
        result.light = vec4f(lamp.color.rgb, 1.) * lamp.color.a;
        return result;
    }
    if (kind <= 0. && r >= radius) { discard; }
    let visible = visibility(lamp.rect.xy + radius, p, lamp.settings);
    let amount = lamp.color.a * visible;
    if (kind > 0.) {
        let texel = vec2i(offset / lamp.rect.zw * lamp.glow.y);
        let glow = textureLoad(glows, texel, i32(kind) - 1, 0);
        result.emission = vec4f(glow.rgb, 0.) * amount;
    } else if (kind == 0.) {
        let f = r / radius;
        // The animated sprite supplies its own bright core. Let the glow
        // spread around the logs without screening out their dark pixels.
        let flame = (1. - smoothstep(0., .9, f)) * mix(.24, .86, smoothstep(1., 10., r));
        let halo = select(pow(1.-f, 2.25), flame, lamp.settings.z > 0.);
        result.emission = vec4f(lamp.color.rgb * (halo * amount), halo * amount);
    } else {
        let t = clamp((r - lamp.settings.x) / max(.001, radius - lamp.settings.x), 0., 1.);
        var power = lamp.color.a * (1. - t);
        if (lamp.beam.z > 0. && r > .001) {
            let angle = acos(clamp(dot(delta/r, lamp.beam.xy), -1., 1.));
            power *= clamp((lamp.beam.z - angle) / max(.001, lamp.beam.z - lamp.beam.w), 0., 1.);
        }
        // Keep firelight amber near the flame. Neutral light belongs to
        // the few hottest pixels in the artwork, even at peak flicker.
        let core = lamp.settings.z * (1. - smoothstep(0., 9., r));
        result.light = vec4f(mix(lamp.color.rgb, vec3f(1., .86, .54), core), 1.) * (power * visible);
        if (scene.weather.y < 1. && lamp.settings.w == 0.) {
            // Overhead tiles illuminate their own layer in the night palette,
            // not the road below. All point sources can lose light to a caster.
            let spill = lamp.glow.z * power * (1. - t) * max(0., 2. * visible - 1.);
            result.groundLight = vec4f(lamp.color.rgb * spill, power * (1. - visible));
        }
    }
    // A compact falloff approximates indirect light inside a tagged emitter's
    // footprint. The palette shader bounds its contribution to painted surfaces.
    if (lamp.tint.a > 0.) {
        let distance = max(0., r - lamp.tint.a * .5);
        let weight = exp(-distance * .11) * visible * (1. - smoothstep(radius*.7, radius, r));
        result.bounce = vec4f(sqrt(lamp.tint.rgb * weight), 1. - smoothstep(lamp.tint.a*.5, lamp.tint.a, r));
    }
    return result;
}`;

    const terrainShader = lighting + `
@group(0) @binding(2) var ground: texture_2d<f32>;
@vertex fn vertex(@builtin(vertex_index) v: u32) -> @builtin(position) vec4f {
    return vec4f(corner(v) * 2. - 1., 0, 1);
}
fn heatLevel(c: vec3f) -> f32 {
    return smoothstep(.47, .83, c.r) * smoothstep(.24, .65, c.r - c.b);
}
fn wetTile(p: vec2i, mask: texture_2d<f32>) -> bool {
    let world = vec2i(scene.camera) + p;
    let tile = world / 16;
    return scene.snow.z > 0. && all(world >= vec2i(0)) && all(tile < vec2i(textureDimensions(mask)))
        && textureLoad(mask,tile,0).a > .5;
}
`;

    // Other worlds share neither Burrwood's palette nor its atlas layout.
    // Classify only visible, unlit scenery. The projection holds authored face
    // heights separately from actor shadows, even with shadow casting disabled.
    const materialShader = terrainShader + `
@group(0) @binding(3) var high: texture_2d<f32>;
@group(0) @binding(4) var waterMask: texture_2d<f32>;
@group(0) @binding(5) var banks: texture_2d<f32>;
@group(0) @binding(6) var groundMask: texture_2d<f32>;

@fragment fn fragment(@builtin(position) pos: vec4f) -> @location(0) vec4f {
    let p = vec2i(pos.xy);
    let world = pos.xy + scene.camera;
    let front = textureLoad(high,p,0);
    let art = over(front,textureLoad(ground,p,0));
    if (art.a < .5 || any(world < scene.bounds.xy) || any(world >= scene.bounds.zw)) { return vec4f(0.); }
    let c = art.rgb / art.a;
    let luma = dot(c,vec3f(.21,.72,.07));
    let overhead = front.a > .48;
    let z = f32(at(p).face);
    if (!overhead && z == 0. && wetTile(p,waterMask) &&
        (textureDimensions(banks).x == 1u || textureLoad(banks,p,0).a < .5)) {
        return vec4f(10./255.,luma,0.,0.);
    }
    // Leave animated cutouts, molten rock and bright flames to their own passes.
    if ((!overhead && textureDimensions(groundMask).x > 1u && textureLoad(groundMask,p,0).a < .5) ||
        (scene.magma.w > 0. && heatLevel(c) >= .4) ||
        (c.r > .81 && c.r-c.b > .43 && c.r > c.g)) { return vec4f(0.); }

    // On maps without a height profile the upper layer is still a reliable
    // silhouette. A green floor pixel alone never acquires a wind response.
    let green = c.g > c.r * 1.04 && c.g > c.b * 1.06;
    let rise = select(z,select(16.,28.,green),overhead && z == 0.);
    let upright = rise > 0.;
    var id = 3.;
    var response = select(0.,1.,upright);
    if (green) {
        id = select(1.,select(6.,5.,rise >= 16.),upright);
        response = min(1.,rise/26.);
    } else if (c.r > c.b + .08 && c.g > c.b) {
        let timber = upright || (c.r > c.g * 1.35 && c.r < .75);
        id = select(2.,4.,timber);
    } else if (!upright && (luma < .055 || c.b > c.r + .22)) {
        // Avoid pooling rain on black voids and unmarked blue backdrops.
        id = 0.;
    }
    // The reflection pass walks up in two-pixel steps. Give an unprofiled
    // silhouette a foot on either row of its lower edge to anchor the mirror.
    var height = rise;
    if (overhead && z == 0. && p.y + 2 < i32(scene.size.y) && textureLoad(high,p + vec2i(0,2),0).a <= .48) {
        height = 1.;
    }
    return vec4f(id/255.,luma,response,height/255.);
}
`;

    // Keep the original painted-space tone curve, directional rim and ambient
    // hue preservation from world-compositor-worker. All targets are premultiplied.
    const compositeShader = terrainShader + `
@group(0) @binding(3) var actors: texture_2d<f32>;
@group(0) @binding(4) var high: texture_2d<f32>;
@group(0) @binding(5) var above: texture_2d<f32>;
@group(0) @binding(6) var lamps: texture_2d<f32>;
@group(0) @binding(7) var glows: texture_2d<f32>;
@group(0) @binding(8) var bounce: texture_2d<f32>;
@group(0) @binding(9) var clouds: texture_2d<f32>;
@group(0) @binding(10) var bilinear: sampler;
@group(0) @binding(11) var drifts: texture_2d<f32>;
@group(0) @binding(12) var waterMask: texture_2d<f32>;
@group(0) @binding(13) var garden: texture_2d<f32>;
@group(0) @binding(14) var backgroundEmission: texture_2d<f32>;
@group(0) @binding(15) var groundEmission: texture_2d<f32>;
@group(0) @binding(16) var groundMask: texture_2d<f32>;
@group(0) @binding(17) var snowSurface: texture_2d<f32>;
@group(0) @binding(18) var groundLight: texture_2d<f32>;
const luma = vec3f(.24, .65, .11);

// Match the living-magma material on Main. Displace only the hot centre
// of the river, and use the extension's clock and reduced motion flags.
fn heat(p: vec2i) -> f32 {
    let q = clamp(p, vec2i(0), vec2i(scene.size)-1);
    let c = over(textureLoad(actors,q,0), textureLoad(ground,q,0));
    return heatLevel(c.rgb);
}
fn molten(pixel: vec2i) -> vec4f {
    let hot = heat(pixel);
    if (hot < .4) { return vec4f(0.); }
    let core = min(hot, min(heat(pixel - vec2i(2,0)), heat(pixel + vec2i(2,0))));
    let p = vec2f(pixel) + scene.magma.xy;
    let t = scene.magma.z;
    var shift = 0.;
    if ((u32(scene.magma.w) & 1u) != 0u && core > .75) {
        let haze = sin(p.y * .43 + p.x * .05 + 3. * t) + sin(p.y * .18 - 2. * t);
        shift = round(haze * .62);
    }
    if (scene.magma.w < 2.) { return vec4f(0.,0.,0.,shift); }
    let row = floor(p.y / 5.);
    let seed = fract(sin(row * 71.19) * 4375.3);
    let u = p.x - floor(t * (6. + seed * 5.)) + floor(seed * 71.);
    let v = p.y - row * 5. - 2. - round(sin(u * .15 + row));
    let run = u - floor(u / 37.) * 37.;
    let streak = step(abs(v), .1) * (1. - smoothstep(2., 6., abs(run - 9.)));
    let pulse = floor(3. + 2. * sin(u * .12 + p.y * .32)) * .035;
    return vec4f(vec3f(1.,.34,.035) * (.14 + pulse) * hot + vec3f(.8,.42,.08) * streak * core, shift);
}

// Approximate the original 4px distance field from static terrain alpha.
// Only emissive cutout scenes need the neighbourhood samples. Never sample
// the moving lava itself to decide where the bank starts.
fn surfaceLight(p: vec2i) -> f32 {
    var power = 0.;
    for (var i = 0; i < ${maxFields}; i++) {
        let field = scene.surfaces[i];
        let radius = field.falloff.x;
        if (radius <= 0.) { break; }
        let world = vec2f(p) + scene.camera;
        if (any(world < field.bounds.xy) || any(world >= field.bounds.zw)) { continue; }
        var distance = radius;
        if (textureLoad(groundMask,p,0).a < .5) { distance = 0.; }
        for (var d = 4.; d < distance; d += 4.) {
            for (var j = 0; j < 8; j++) {
                let angle = f32(j) * .785398;
                let q = p + vec2i(round(vec2f(cos(angle), sin(angle)) * d));
                if (any(q < vec2i(0)) || any(q >= vec2i(scene.size))) { continue; }
                if (textureLoad(groundMask,q,0).a < .5) { distance = d; break; }
            }
        }
        let weight = 1. - distance / radius;
        power = max(power, weight * weight * field.falloff.y);
    }
    return power * scene.ambient.a * (190./255.);
}

// Match the drift grain and 4px slope test in scenery-snow-worker. Evaluate
// the same world location through camera pans, before drawing moving actors.
fn grainAt(p: vec2u) -> f32 {
    let hash = (p.x * 73856093u) ^ (p.y * 19349663u);
    return f32(hash % 997u) / 997.;
}
fn materialAt(p: vec2i) -> i32 {
    if (scene.snowPatch.z == 0.) { return 0; }
    return i32(round(textureLoad(snowSurface, p + vec2i(scene.snowPatch.xy), 0).r * 255.));
}
fn groundSnow(p: vec2i, surface: i32) -> vec4f {
    // The shared drift mask already clips banks and planks to the artwork.
    // Only unclassified ground needs the coarser water footprint.
    if (surface == 0 && wetTile(p,waterMask)) { return vec4f(0.); }
    return textureLoad(drifts,p,0);
}
fn frost(p: vec2i, z: i32, packed: i32) -> vec4f {
    let surface = packed & 15;
    // Material IDs come from scenery-snow-worker. Bare cliff faces collect
    // only a narrow rim where the exposed soil ends, even at zero elevation.
    if (surface == 3 || (surface == 7 && at(p - vec2i(0,2)).face > 0u)) { return vec4f(0.); }
    if (surface == 2 && (materialAt(p - vec2i(0,2)) & 15) != 1) { return vec4f(0.); }
    // Styled maps use a narrow ridge band on its raised art. This uses the
    // same native height field as the fallback, leaving ground/drifts intact.
    if (scene.snowPatch.z > 1.5 && z > 0 && surface != 2 && surface != 7 &&
        !(surface == 1 && (packed >> 4) == 4)) {
        let world = vec2u(vec2i(scene.camera) + p);
        let grain = grainAt(world);
        let bank = grainAt(vec2u(world.x >> 2u, (world.y + (world.x >> 3u)) >> 2u));
        let mainRidge = scene.snowPatch.z > 2.5;
        let span = i32(clamp(floor(select(1.,2.,mainRidge) + select(3.,4.,mainRidge) * scene.snow.x + bank + .5), 1., select(5.,7.,mainRidge)));
        var distance = 0;
        for (var d=1; d<=span; d++) {
            let above = i32(at(p-vec2i(0,d)).face);
            if (above==0 || z-above>=7+d) {distance=d; break;}
        }
        if (distance==0) {return vec4f(0.);}
        let cover = scene.snow.x + .4*bank + .13*grain - select(.42,.22,mainRidge) - select(.17,.11,mainRidge)*f32(distance-1);
        if (cover<=0.) {return vec4f(0.);}
        let crest = distance<=select(1,2,mainRidge);
        let rgb=select(vec3f(188.+18.*bank,219.+12.*bank,255.),vec3f(240.,250.,255.),crest)/255.;
        let amount=min(select(190.,230.,crest),48.+cover*228.)/255.;
        return vec4f(rgb*amount,amount);
    }
    let north = i32(at(p - vec2i(0,4)).face);
    let slope = 4 + z - north;
    let rim = north == 0 || slope > 4 || surface == 2 || surface == 4;
    if (!rim && slope <= 0 && surface != 5 && surface != 6) { return vec4f(0.); }
    let world = vec2u(vec2i(scene.camera) + p);
    let grain = grainAt(world);
    let bank = grainAt(vec2u(world.x >> 2u, (world.y + (world.x >> 3u)) >> 2u));
    let drift = scene.snow.x + .4 * bank + .13 * grain - 1.07;
    var catchment = .04 * f32(max(1, slope));
    if (surface == 5) { catchment = select(-.16, .18, at(p - vec2i(0,12)).face == 0u); }
    if (surface == 6) { catchment = .08; }
    let cover = drift + select(catchment, .4, rim);
    if (cover <= 0.) { return vec4f(0.); }
    let grainScale = select(1., ${(snowStyle?.grainScale ?? 1).toFixed(3)}, scene.snowPatch.z > 1.5);
    let white = vec3f(209. + bank*27. + grain*15.*grainScale, 230. + bank*16. + grain*9.*grainScale, 255.);
    let tint = select(white, vec3f(154,192,225), cover < .12) / 255.;
    let amount = min(select(160.,220.,rim), 62. + cover * 223.) / 255. * select(1., ${(snowStyle?.woodScale ?? 1).toFixed(3)}, (packed >> 4) == 4);
    return vec4f(tint * amount, amount);
}

fn obstruction(p: vec2i) -> f32 {
    let c = at(p);
    let contact = select(0u, c.solid >> 1u, (c.solid & 1u) != 0u);
    return smoothstep(0., 10., f32(max(contact, c.player)));
}
fn occlusion(p: vec2i) -> f32 {
    let z = i32(at(p).face);
    let receiver = projected(p + vec2i(0, z), z);
    let blocker = at(receiver).shade;
    let gap = f32(i32(blocker >> 2u) - z);
    let fade = min(1., abs(gap) / 90.);
    let clearance = gap - select(0., 3.5, z > 0);
    var amount = (1. - .28 * fade) * clamp(clearance / (4. + 8. * fade), 0., 1.);
    if (z == 0) {
        let d = vec2i(0, 2);
        let contact = obstruction(p + d) + obstruction(p - d) + obstruction(p + d.yx) + obstruction(p - d.yx);
        amount += (1. - amount) * .22 * contact;
    }
    return amount;
}
fn shadow(p: vec2i, cloud: f32) -> f32 {
    if (scene.sky.z <= .001) { return 0.; }
    var a = occlusion(p);
    if (at(p).face == 0u) {
        let x = vec2i(1, 0);
        let y = vec2i(0, 1);
        let cross = occlusion(p + x) + occlusion(p - x) + occlusion(p + y) + occlusion(p - y);
        let corners = occlusion(p + x + y) + occlusion(p - x + y) + occlusion(p + x - y) + occlusion(p - x - y);
        // Extend the ground penumbra to two pixels without sampling a full 5x5 grid.
        let outer = occlusion(p + 2*x) + occlusion(p - 2*x) + occlusion(p + 2*y) + occlusion(p - 2*y);
        let soft = (4.*a + 3.*cross + 2.*corners + 2.*outer) / 32.;
        // Shadows stay sharper near an animated body than under tall trees.
        let body = scene.sunlight.x > 0. && (at(p).shade & 2u) != 0u;
        a = mix(soft, a, select(0., .44, body));
    }
    return min(1., 1.32 * scene.sky.z * a) * (1. - .68 * cloud);
}
// A five-pixel tent filter on just the light keeps the paving and sprites
// crisp. Bilinear taps at 4/3 combine the outer weights (2,1) on each side.
fn softGroundLight(source: texture_2d<f32>, p: vec2i) -> vec4f {
    let uv = (vec2f(p) + .5) / scene.size;
    let d = (4. / 3.) / scene.size;
    var pool = vec4f(0.);
    for (var y = -1; y <= 1; y++) {
        for (var x = -1; x <= 1; x++) {
            pool += textureSampleLevel(source, bilinear, uv + vec2f(f32(x), f32(y)) * d, 0.);
        }
    }
    return pool / 9.;
}
fn skylight(p: vec2f) -> f32 {
    let axis = vec2f(p.x) + vec2f(-.52, .52) * p.y;
    let light = .52 + .26 * sin(axis * .043 + sin(p.y * .024))
        + .16 * sin(axis * .084 - .4) + .13 * sin(axis * .151 + 1.);
    return clamp(mix(light.x, light.y, smoothstep(-.8, .8, scene.sky.x)), 0., 1.) - .5;
}
${root.BurrwoodWind.wgsl}
// Interpolate between native pixel clusters. Use a single world-space
// aperture pattern for both the light on the path and the air above it.
fn aperture(pos: vec2f) -> f32 {
    let cell = vec2u(vec2i(floor(pos)));
    let f = smoothstep(vec2f(0.), vec2f(1.), fract(pos));
    let a = mix(grainAt(cell), grainAt(cell + vec2u(1,0)), f.x);
    let b = mix(grainAt(cell + vec2u(0,1)),grainAt(cell + vec2u(1,1)), f.x);
    return mix(a,b,f.y);
}
fn canopyLight(p: vec2i, world: vec2f) -> vec2f {
    // Sample along the viewing ray, projecting each height back onto the
    // shadow field. A roof, post or rock never acts as a translucent crown.
    let descent = vec2f(-scene.sky.x,1. - scene.sky.y);
    var veil = 0.;
    for (var h = 3; h <= 28; h += 5) {
        let blocker = at(p + vec2i(round(descent * f32(h)))).shade;
        if ((blocker & 1u) != 0u && (blocker >> 2u) > u32(h)) {
            veil += 1. - f32(h) * .014;
        }
    }
    let under = (at(p).shade & 1u) != 0u;
    if (!under && veil == 0.) { return vec2f(0.); }
    let axis = normalize(descent);
    let crosswind = vec2f(axis.y,-axis.x);
    let crown = world - descent * 42.;
    let sway = scene.wind.xy * gustAt(crown,scene.wind) * 2.4;
    let leaves = crown - sway;
    let gap = aperture(leaves / vec2f(11.,6.)) * .69 + aperture(leaves / vec2f(4.,3.)) * .31;
    let pool = select(0., smoothstep(.54,.77,gap), under);
    // Broader openings send a column of light in the same direction as
    // the cast. The shallow depth attenuation prevents long hard stripes.
    let band = vec2f(dot(leaves,crosswind)/12.,dot(leaves,axis)/61.);
    let shaft = smoothstep(.47,.86,aperture(band)) * veil * .22;
    return vec2f(pool, shaft);
}
fn tone(source: vec3f) -> vec3f {
    var rgb = max(source, vec3f(0.));
    rgb *= 1. + .23 * (rgb - .44) * (1. - rgb);
    let excess = max(rgb - .78, vec3f(0.));
    return min(rgb, vec3f(.78)) + excess / (1. + 4.55 * excess);
}
fn shade(art: vec4f, adjacent: vec3f, illumination: vec3f, open: f32, light: vec4f, uv: vec2f) -> vec4f {
    if (art.a <= 0.) { return art; }
    let night = scene.ambient.a;
    let atmosphere = scene.weather.x;
    let rgb = art.rgb / art.a;
    let value = dot(rgb, luma);
    let ink = smoothstep(.0, .24, value);
    let lowSun = smoothstep(.15, 1.7, abs(scene.sky.x));
    let dark = 1. - smoothstep(.24, .68, value);
    let lit = smoothstep(.24, .87, value);
    let gold = mix(vec3f(1., .84, .51), vec3f(1., .58, .24), lowSun);
    let sky = vec3f(.24, .58, 1.);
    let exposure = max(illumination.r, illumination.g);
    let visible = smoothstep(.015, .18, exposure);
    let moon = night * visible * (1. - smoothstep(.34, .87, exposure));
    let sun = scene.sky.w * smoothstep(.16, .94, exposure);
    let edge = smoothstep(.14, .43, dot(art.rgb - adjacent, luma));
    let rim = edge * (gold * sun * .28 + sky * moon * .17);
    let painted = rgb * illumination;
    var color = painted;
    color += sun * (1. - .48 * smoothstep(.57, .90, value)) * (dark * vec3f(-.085, -.05, .06)
        + lit * mix(vec3f(.14, .072, -.055), vec3f(.25, .085, -.105), lowSun)) * ink;
    color += moon * (sky * (.09 + .24 * value) - rgb * vec3f(.10, .032, .0)) * ink;
    color += mix(.44, 1., light.a) * night * lit * lit * visible * (.15 * rgb + .18 * illumination);
    color += night * vec3f(.21, .078, .008) * max(illumination.r - illumination.b, 0.) * ink;
    color += rim * max(1. - color, vec3f(0.));

    let pos = uv * 2. - 1.;
    let distanceFade = (1. - uv.y) * (1. - uv.y);
    let skyLight = atmosphere * (sun + moon);
    let opening = min(open, open * .79);
    color *= 1. + opening * skyLight * vec3f(.56, .42, .24);
    color += gold * (.35 * sun + .05 * moon) * atmosphere * max(0., opening) * ink;
    let air = mix(sky * .56, gold, sun);
    // Keep atmospheric depth at the far edge. Direct sun already contributes
    // light shafts, so opaque foreground colours need much less sky tint.
    let haze = mix(.23, .037, scene.sunlight.x);
    color = mix(color, air * ink, haze * skyLight * distanceFade);
    color *= 1. - .12 * atmosphere * dot(pos, pos);

    let surface = 1. - light.a;
    let warmth = smoothstep(.015, .23, illumination.r - illumination.b);
    let dusk = smoothstep(.0, .68, night);
    let litY = max(0., dot(color, luma));
    let paintedY = max(0., dot(painted, luma));
    let hue = mix(vec3f(1.), painted / max(.012, paintedY), .89);
    let ambient = max(0., litY - paintedY);
    let weight = surface * (1. - .78 * warmth);
    let lift = weight * mix(.47, .56, dusk);
    color = mix(color, hue * litY, .73 * surface * dusk * mix(.89, .30, warmth));
    color *= 1. - lift * ambient / max(.01, litY);
    color = mix(color, hue * dot(color, luma), weight * sun * .29);
    color *= 1. - weight * sun * .085 * smoothstep(.35, .76, litY);

    if (any(light.rgb > vec3f(0.))) {
        let energy = light.rgb * (1. - .78 * light.a) * visible;
        let brightest = max(energy.r, max(energy.g, energy.b));
        let bounced = energy * ((21. - 18. * sun) / (1. + 14. * brightest));
        let diffuse = pow(max(rgb, vec3f(0.)), vec3f(2.2));
        let linear = pow(max(color, vec3f(0.)), vec3f(2.2));
        let reflected = bounced * (.78 * diffuse + .22 * dot(diffuse, luma));
        let increase = max(vec3f(0.), pow(linear + reflected, vec3f(1./2.2)) - color);
        color += increase / (1. + 2.85 * increase);
    }
    let peak = max(color.r, max(color.g, color.b));
    let excess = max(0., peak - .82);
    let limit = (min(peak, .82) + excess / (1. + 1.45 * excess))
        * (1. - .115 * sun * smoothstep(.35, .8, value));
    color *= mix(limit / max(.001, peak), 1., light.a);
    let mapped = tone(color);
    // Separate sunlit midtones while keeping dark ink and bright foam.
    let chroma = mapped - dot(mapped,luma);
    let contrast = (mapped-.405)*mapped*(1.-mapped);
    let daylight = mapped + .095*chroma + .34*contrast;
    return vec4f(clamp(mix(mapped,daylight,scene.sunlight.x),vec3f(0.),vec3f(1.))*art.a,art.a);
}

@fragment fn fragment(@builtin(position) pos: vec4f) -> @location(0) vec4f {
    var p = vec2i(pos.xy);
    var magma = vec4f(0.);
    if (scene.magma.w > 0.) {
        magma = molten(p);
        p.x = clamp(p.x + i32(magma.w), 0, i32(scene.size.x)-1);
    }
    let actor = textureLoad(actors, p, 0);
    let canopy = textureLoad(high, p, 0);
    let skyActor = textureLoad(above, p, 0);
    let terrain = textureLoad(ground, p, 0);
    let world = pos.xy + scene.camera;
    if (any(world < scene.bounds.xy) || any(world >= scene.bounds.zw)) {
        return over(over(skyActor, canopy), over(actor, terrain));
    }
    var ambient = vec4f(scene.ambient.rgb * scene.ambient.a, scene.ambient.a);
    ambient = over(vec4f(.518, .714, .91, 1.) * scene.weather.w, ambient);
    var cover = 0.;
    if (scene.weather.z > 0.) {
        let node = (pos.xy - scene.cloud.xy) * scene.cloud.z + .5;
        let bank = textureSampleLevel(clouds, bilinear, node / vec2f(textureDimensions(clouds)), 0.).r;
        let shadeLevel = .48 * smoothstep(.14, .96, bank);
        let sun = .22 * (1. - smoothstep(.02, .59, bank));
        let tint = mix(vec3f(1., .847, .56), vec3f(.29, .49, .66), scene.cloud.w);
        ambient = over((vec4f(.071, .122, .216, 1.) * shadeLevel + vec4f(tint, 1.) * sun) * scene.weather.z, ambient);
        cover = bank * scene.weather.z;
    }
    var spillStrength = 0.;
    if (scene.surfaces[0].falloff.x > 0.) {
        spillStrength = surfaceLight(p);
        let pool = vec4f(1., .604, .243, 1.) * spillStrength;
        ambient += pool * (1. - ambient);
    }
    var lamp = textureLoad(lamps, p, 0);
    // Direct light also reaches actors and roofs. Only filter exposed ground.
    if (lamp.a > 0. && actor.a == 0. && canopy.a == 0. && skyActor.a == 0. && at(p).face == 0u) {
        lamp = softGroundLight(lamps, p);
    }
    // The night garden sits above ground drifts and emits its own light.
    var gardenCover = 0.;
    if (scene.snow.w > 0.) { gardenCover = scene.snow.w * textureLoad(garden, p + vec2i(scene.gardenOffset), 0).a; }
    let weight = scene.weather.y * (1. - gardenCover * scene.snow.x);
    let light = (ambient + lamp - ambient * lamp) * weight;
    let factor = 1. - light.a + light.rgb;
    let adjacent = clamp(p + vec2i(i32(round(clamp(scene.sky.x, -1., 1.))), -1), vec2i(0), vec2i(scene.size)-1);
    var opening = skylight(world);
    let direct = scene.sunlight.x * (1. - .94 * cover);
    var canopySun = vec2f(0.);
    if (direct > .001 && scene.snow.y > 0.) {
        // Let the changing sun angle move the broad pools. Local details
        // come from the projected canopy, never from camera coordinates.
        opening = mix(opening, .22 * skylight(world + scene.sky.xy * 48.), direct);
        if (at(p).face < 8u && canopy.a < .99 && skyActor.a < .99) {
            canopySun = canopyLight(p,world) * direct;
        }
    }
    let uv = pos.xy / scene.size;
    let indirect = textureLoad(bounce, p, 0);
    let spill = vec4f(indirect.rgb * indirect.rgb, indirect.a);
    var paint = vec4f(.047, .084, .205, 1.) * (shadow(p, cover) * (1. - .72 * canopySun.x));
    var highPaint = paint;
    if (scene.weather.y < 1. && at(p).face == 0u) {
        let pool = softGroundLight(groundLight, p);
        let prelit = 1. - scene.weather.y;
        // Limit the combined cast where several light pools overlap.
        let shade = min(.44, pool.a * 1.5) * prelit;
        paint = over(vec4f(.023, .039, .1, 1.) * shade, paint);
        let reflected = pool.rgb * (terrain.rgb * .69 + vec3f(.38, .235, .09) * terrain.a);
        paint = vec4f(paint.rgb + reflected * prelit * (1. - shade), paint.a);
    }
    if (scene.snow.x > 0.) {
        let z = i32(at(p).face);
        let packed = materialAt(p);
        let surface = packed & 15;
        // Ground drifts stay behind overhead artwork. Only raised scenery
        // and painted cliff rims receive snow up front.
        if (z > 0 || surface == 2) {
            paint = over(paint, frost(p, z, packed));
            highPaint = paint;
        } else {
            paint = over(paint, groundSnow(p, surface) * (1. - gardenCover));
        }
    }
    let base = over(actor, vec4f(terrain.rgb * (1.-paint.a) + paint.rgb * terrain.a, terrain.a));
    let front = over(skyActor, vec4f(canopy.rgb * (1.-highPaint.a) + highPaint.rgb * canopy.a, canopy.a));
    let nearBase = over(textureLoad(actors, adjacent, 0), textureLoad(ground, adjacent, 0));
    let nearFront = over(textureLoad(above, adjacent, 0), textureLoad(high, adjacent, 0));
    var litBase = shade(base, nearBase.rgb, factor, opening, spill, uv);
    let sunbeam = .084 * canopySun.x + .112 * canopySun.y;
    litBase = vec4f(litBase.rgb + (litBase.a - litBase.rgb) * scene.sunlight.yzw *
        sunbeam * (1. - .76 * actor.a) * smoothstep(.02,.24,dot(base.rgb,luma)), litBase.a);
    let river = litBase.rgb + clamp(magma.rgb, vec3f(0.), vec3f(1.)) * (litBase.a - litBase.rgb);
    let art = over(shade(front, nearFront.rgb, factor, opening, spill, uv), vec4f(river,litBase.a));
    // The second pass in area-emission-worker uses color dodge on solid
    // receivers. Preserve the dark crevices and never relight the lava itself.
    var reflected = art.rgb;
    if (spillStrength > 0. && textureLoad(groundMask,p,0).a >= .5) {
        let tint = vec3f(232.,170.,63.) / 255.;
        let dodge = min(vec3f(art.a), art.rgb / (1. - tint));
        reflected = mix(art.rgb, dodge, spillStrength * (1.-actor.a) * (1.-front.a));
    }
    let glow = textureLoad(glows, p, 0);
    let emission = glow.rgb * (1. - actor.a) * (1. - skyActor.a) * select(1., 1.-canopy.a, glow.a > .001);
    let lit = reflected + emission * (art.a - reflected);
    var surface = vec4f(0.);
    if (scene.emission.x > 0.) { surface = textureLoad(backgroundEmission,p,0) * (1. - textureLoad(groundMask,p,0).a); }
    if (scene.emission.y > 0.) { surface = over(textureLoad(groundEmission,p,0), surface); }
    return vec4f(lit + surface.rgb * (1. - actor.a) * (1. - front.a) * (art.a - lit), art.a);
}`;
    function sourceBounds(scene) {
        if (!(scene?.width > 0 && scene.height > 0) || ![scene.x, scene.y, scene.width, scene.height].every(Number.isFinite)) return null;
        return {left: scene.x * 16, right: (scene.x + scene.width) * 16,
            top: scene.y * 16, bottom: (scene.y + scene.height) * 16};
    }

    // Only the commands in a padded window cross to the device. Cache that
    // window in world coordinates and append moving characters each frame.
    function terrainTiles(map, scene, left, top, width, height, {marginX, marginY, maxHeight}, input, moving) {
        const padX = Math.ceil(marginX / 16) * 16, padY = Math.ceil(marginY / 16) * 16;
        const startX = Math.max(scene.x, Math.floor((left - padX) / 16));
        const startY = Math.max(scene.y, Math.floor((top - padY - maxHeight) / 16));
        const endX = Math.min(scene.x + scene.width, Math.ceil((left + width + padX) / 16));
        const endY = Math.min(scene.y + scene.height, Math.ceil((top + height + padY) / 16));
        const tiles = [];
        // The last word is zero for authored depth, one for a thin silhouette, two for a crown,
        // a packed width/offset for rounded props, or a negative atlas address.
        function append(x,y,id) {
            const profile = input.shadowProfiles?.get(id);
            const stamp = input.shadowHeights && input.stamps?.get(y*map.width+x);
            const shift = input.landscape?.casterOffsets?.get(y*map.width+x);
            if (shift?.gid === id) moving.push({index:tiles.length, left:x*16, motion:shift.motion});
            let shape = 0;
            if (stamp?.gid === id && stamp.shadowY !== undefined) shape = -1 - ((stamp.shadowY << 16) | stamp.x);
            else if (profile) shape = profile.crown ? 2 : profile.thin ? 1 : (profile.width << 8) | profile.offset;
            tiles.push(x*16, y*16, id, shape);
        }
        for (let y = startY; y < endY; y++) {
            for (let x = startX; x < endX; x++) {
                const cell = map.data[y * map.width + x];
                if (!cell) continue;
                if (Array.isArray(cell)) {
                    for (const id of cell) if (id > 0) append(x,y,id);
                } else append(x,y,cell);
            }
        }
        return new Int32Array(tiles);
    }

    function actorTiles(frame, sprites, gpu, sun) {
        const {width, height} = gpu;
        const commands = [];
        // Pack the animated NPC body crops into one native-resolution atlas.
        // A 16px slot edge prevents a workgroup picking up pixels from the
        // next pose. A crowded view can still use the shared actor layer.
        let u = 0, v = 0, row = 0;
        let playerBody;
        const {scale, view, lightOptions} = frame;
        for (const actor of view.entityData) {
            if (actor.globalAlpha < .25 || actor.dissolve?.visible < .5) continue;
            const draw = actor.drawData.find(part => part.shadowBody);
            if (!draw) continue;
            const player = draw.shadowBody === 'player';
            if (lightOptions?.[player ? 'playerShadow' : 'shadows'] === false) continue;
            // Match applyActorTransform, including pixel snapping before sprite offsets.
            const scaleX = (actor.scaleX ?? 1) / scale, scaleY = (actor.scaleY ?? 1) / scale;
            const x = Math.round(actor.translateX / scale - view.cameraX) + draw.dx * scaleX;
            const y = Math.round(actor.translateY / scale - view.cameraY) + draw.dy * scaleY;
            const w = draw.dW * scaleX, h = draw.dH * scaleY;
            const left = Math.floor(Math.min(x, x + w)), top = Math.floor(Math.min(y, y + h));
            const right = Math.min(width, Math.ceil(Math.max(x, x + w)));
            const bottom = Math.min(Math.ceil(Math.max(y, y + h)), Math.round((actor.depthY ?? actor.translateY / scale + 16) - view.cameraY));
            const startX = Math.max(0, left), startY = Math.max(0, top);
            if (startX >= right || startY >= Math.min(height,bottom)) continue;
            let slotWidth = 0;
            if (player || sun) {
                const sprite = sprites[draw.spriteName];
                if (!sprite?.image || sprite.groundAnchorPending || actor.globalAlpha < .68) continue;
                if (player) {
                    playerBody = {image: sprite.image, rect: [x, y, w, h],
                        crop: [sun ? draw.sx : draw.shadowSx ?? draw.sx, draw.sy, draw.sW, draw.sH]};
                } else {
                    const sw = Math.ceil((Math.max(x, x + w) - left)/16)*16;
                    const sh = Math.ceil((Math.max(y, y + h) - top)/16)*16;
                    if (u + sw > width) { u = 0; v += row; row = 0; }
                    if (sw <= width && v + sh <= height) {
                        gpu.draw('sunPoses', sprite.image, draw.sx, draw.sy, draw.sW, draw.sH,
                            u + x - left, v + y - top, w, h);
                        row = Math.max(row, sh);
                        slotWidth = sw;
                    }
                }
            }
            for (let sy = slotWidth ? top : startY; sy < Math.min(bottom, height); sy += 16) {
                for (let sx = slotWidth ? left : startX; sx < right; sx += 16) {
                    const source = slotWidth ? -2 - (((v + sy - top) << 16) | (u + sx - left)) : player ? -1 : 0;
                    commands.push(sx, sy, source, bottom);
                }
            }
            u += slotWidth;
        }
        if (!sun && gpu.layers.has('sunPoses')) gpu.releaseLayer('sunPoses');
        const poses = row || v ? gpu.flush('sunPoses') : gpu.white;
        return {tiles: new Int32Array(commands), playerBody, poses};
    }

    function ambient(frame) {
        const {scene, atmosphere} = frame;
        const night = 1 - frame.lightIntensity;
        const tint = atmosphere?.color || scene?.authoringAtmosphere?.color || '#000000';
        return [...[1, 3, 5].map(i => parseInt(tint.slice(i, i + 2), 16) / 255), Math.max(0, Math.min(1, night))];
    }

    function surfaceLayers(gpu, frame, extensions) {
        const projection = {...frame.view, scale: 1, viewportWidth: gpu.width, viewportHeight: gpu.height,
            lightIntensity: frame.lightIntensity, footsteps: frame.extensions?.footsteps};
        const paint = (layer, painters) => {
            if (!painters?.length) return;
            const batch = new root.GpuActorBatch(gpu, layer);
            for (const draw of painters) draw(batch);
            return gpu.flush(layer);
        };
        const background = paint('backgroundEmission', extensions?.backgroundEmission?.(frame.extensions, projection));
        let ground = paint('groundEmission', extensions?.groundEmission?.(frame.extensions, projection));
        // Use the same roof/actor stencil as the other ground emitters.
        // Don't allocate a target when the painter has no visible particles.
        extensions?.draw?.('lighting', new root.GpuActorBatch(gpu, 'surfaceLights'), frame.extensions,
            {...projection, sources: {maskInCompositor:true}});
        if (gpu.layers.get('surfaceLights')?.count) {
            ground = gpu.flush('surfaceLights', ground || gpu.texture('groundEmission'), !!ground, gpu.screenPipeline);
        }
        const fields = frame.groundMask && frame.lightIntensity < 1 &&
            extensions?.terrainIllumination?.(frame.extensions, projection);
        const magma = extensions?.materialById?.('living-magma', frame.extensions, frame.view, frame.mapId);
        return {background, ground, fields, magma};
    }

    // The local atlas contains only authored glow artwork. The screen-space
    // bloom is composited after shading and occluded by live actor pixels.
    class GlowAtlas {
        constructor(device) {
            this.device = device;
            this.entries = new Map();
            this.texture = device.createTexture({label: 'Glow artwork', size: [glowSize, glowSize, glowLayers],
                format: 'rgba8unorm', usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST | GPUTextureUsage.RENDER_ATTACHMENT});
        }

        get(name) {
            let item = this.entries.get(name);
            if (!item && this.entries.size < glowLayers) {
                item = {index: this.entries.size};
                this.entries.set(name, item);
                this.load(name, item).catch(error => console.warn('Skipping unavailable light texture', name, error));
            }
            return item;
        }

        async load(name, item) {
            const response = await fetch('../img/lighting/' + encodeURIComponent(name) + '.png');
            if (!response.ok) throw new Error('Missing glow image');
            const image = await createImageBitmap(await response.blob());
            try {
                if (image.width !== image.height || image.width > glowSize) return;
                this.device.queue.copyExternalImageToTexture({source: image}, {
                    texture: this.texture, origin: [0, 0, item.index], premultipliedAlpha: true
                }, [image.width, image.height]);
                item.size = image.width;
            } finally {image.close();}
        }
    }

    function lightQuads(frame, input, x, y, width, height, night, atlas) {
        const {lights, tileLights, helpers} = input;
        const {lightOptions: options, view} = frame;
        const bounds = sourceBounds(frame.scene);
        const inside = s => !bounds || (s.x >= bounds.left && s.x < bounds.right && s.y >= bounds.top && s.y < bounds.bottom);
        const animated = options?.dynamicLights !== false && !options?.reducedMotion;
        const time = view.parallaxTime;
        const data = [];
        const bloom = options?.emissiveGlow !== false;
        const exposure = frame.sky ? Math.min(1, Math.max(0, (night - .12) / .7)) : 1;
        const reflected = new Set();

        function append(light, kind, color, intensity, radius, size = 0) {
            const global = kind === -2;
            const left = Math.round(global ? light.x : light.x - radius) - x;
            const top = Math.round(global ? light.y : light.y - radius) - y;
            const w = global ? light.w : 2 * radius, h = global ? light.h : 2 * radius;
            const flame = light.animation === 'fire';
            const shadow = global || (options?.shadows === false && options.playerShadow === false) ? 0 : light.shadow ?? .65;
            const spread = parseInt(light.spread || 0);
            const angle = ((parseInt(light.angle) || 0) + 90) * Math.PI / 180;
            const radians = Math.PI / 360;
            const channel = value => kind === -1 ? 1 - (1 - value / 255) * night : value / 255;
            const rgb = color ? [channel(color.r), channel(color.g), channel(color.b)] : [1, 1, 1];
            data.push(left, top, w, h, ...rgb, intensity, (light.innerRadius || 0) * 16, shadow, +flame,
                +(light.owner === 'player'), kind, size, +!!light.overhead, 0, Math.cos(angle), Math.sin(angle),
                spread < 360 ? spread * radians : 0, (parseInt(light.innerSpread) || 0) * radians);
            const aperture = bloom && exposure && !global && !light.owner && helpers.emitterRadius(light);
            const key = aperture && light.x + ',' + light.y;
            if (aperture && reflected.size < 16 && !reflected.has(key)) {
                const c = light.glowColor || light.color || {r: 255, g: 175, b: 74};
                const energy = .04 * (light.glowIntensity || intensity) * exposure;
                data.push((c.r / 255) ** 2.2 * energy, (c.g / 255) ** 2.2 * energy, (c.b / 255) ** 2.2 * energy, aperture);
                reflected.add(key);
            } else data.push(0, 0, 0, 0);
        }

        function point(source) {
            if ((source.intensity ?? 1) <= 0 || !inside(source) || !helpers.lightIntersectsView(source, x, y, width, height)) return false;
            const lamp = helpers.samplePointLight(source, time, animated);
            append(lamp, lamp.global ? -2 : -1, lamp.color, lamp.intensity ?? 1, (lamp.radius || 1) * 16);
            return true;
        }
        let count = 0;
        for (const light of lights) if (point(light) && ++count >= 100) break;
        for (const light of tileLights) point(light);
        if (view.player) point(helpers.playerLantern());
        if (bloom) {
            let admitted = 0, pixels = 0;
            for (const source of helpers.glowSourcesForTiles(lights, tileLights)) {
                if (!(source.glowIntensity > 0) || source.global || !inside(source) || (source.spread > 0 && source.spread < 360)) continue;
                const radius = Math.max(1, Math.min(64, Math.round(source.glowRadius ?? 16)));
                if (source.x + radius <= x || source.x - radius >= x + width || source.y + radius <= y || source.y - radius >= y + height) continue;
                const power = source.glowTexture ? Math.min(1, (night - .08) / .74) : 1;
                if (power <= 0 || pixels + radius * radius * 4 > 30720) continue;
                const glow = animated ? helpers.animatedGlow(source, time) : source;
                const sprite = source.glowTexture && atlas.get(source.glowTexture);
                if (source.glowTexture && !sprite?.size) continue;
                append(glow, sprite ? sprite.index + 1 : 0, glow.glowColor || glow.color, power * Math.min(1, glow.glowIntensity), radius, sprite?.size);
                pixels += radius * radius * 4;
                if (++admitted === 16) break;
            }
        }
        return new Float32Array(data);
    }

    function group(device, pipeline, resources) {
        return device.createBindGroup({layout: pipeline.getBindGroupLayout(0),
            entries: resources.map((resource, binding) => ({resource, binding}))});
    }

    function renderPipeline(device, label, code, topology = 'triangle-list', targets = [{format: 'rgba8unorm'}]) {
        const module = device.createShaderModule({label, code});
        return device.createRenderPipeline({layout: 'auto', primitive: {topology},
            vertex: {module, entryPoint: 'vertex'}, fragment: {module, entryPoint: 'fragment', targets}});
    }

    class GpuLight {
        constructor(gpu) {
            this.gpu = gpu;
            const {device} = gpu;
            this.projection = device.createComputePipeline({label: 'Height projection', layout: 'auto',
                compute: {module: device.createShaderModule({label: 'Height projection', code: projectShader}), entryPoint: 'project'}});
            const screen = {color: {srcFactor: 'one', dstFactor: 'one-minus-src'},
                alpha: {srcFactor: 'one', dstFactor: 'one-minus-src-alpha'}};
            this.light = renderPipeline(device, 'Light pools', lampShader, 'triangle-strip',
                [0, 1, 2, 3].map(() => ({format: 'rgba8unorm', blend: screen})));
            this.composite = renderPipeline(device, 'World palette', compositeShader);
            this.scene = device.createBuffer({size: sceneFloats * 4, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST});
            this.atlas = new GlowAtlas(device);
            this.bilinear = device.createSampler({minFilter: 'linear', magFilter: 'linear'});
        }

        reserve(name, size) {
            if (!this[name] || this[name].size < size) {
                this[name]?.destroy();
                this[name] = this.gpu.device.createBuffer({label: name, size: Math.max(256, size),
                    usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST});
                return true;
            }
            return false;
        }

        prepareField({maxHeight, marginX, marginY}, sky, uniforms) {
            const {width, height, encoder} = this.gpu;
            // A visible tower wall can receive shade far outside the viewport.
            // Reserve the extra columns on the projected side only, keeping the
            // allocation stable as the sun moves from east to west.
            const tall = maxHeight > actorOnly.maxHeight;
            const side = tall ? marginX : padding;
            const stride = width + padding + side;
            const rows = height + padding + maxHeight + (tall ? marginY : padding);
            uniforms.set([stride, rows, sky?.x > 0 ? side : padding, padding], sceneFloats - 16);
            uniforms[sceneFloats - 1] = maxHeight;
            // Keep the first field entry zero for clipped samples outside the viewport.
            const fieldSize = 16 * (1 + stride * rows);
            this.reserve('field', fieldSize);
            encoder.clearBuffer(this.field, 0, fieldSize);
        }

        project(map, input, x, y, {tiles: actors, playerBody, poses}, margins) {
            const {gpu} = this, {width, height, device, encoder} = gpu;
            const {proxyAtlas, shadowScene: scene} = input;
            const left = Math.floor(x / 48) * 48, top = Math.floor(y / 48) * 48;
            const key = [left, top, width, height, margins.maxHeight, scene?.x, scene?.y, scene?.width, scene?.height].join(',');
            const offsets = input.landscape?.casterOffsets;
            const changed = this.map !== map || this.key !== key || this.stamps !== input.stamps ||
                this.shadowProfiles !== input.shadowProfiles || this.offsets !== offsets;
            if (changed) {
                this.key = key;
                this.map = map;
                this.stamps = input.stamps;
                this.shadowProfiles = input.shadowProfiles;
                this.offsets = offsets;
                this.moving = [];
                this.tiles = map ? terrainTiles(map, scene, left, top, width + 48, height + 48, margins, input, this.moving) : new Int32Array();
            }
            const count = (this.tiles.length + actors.length) / 4;
            if (!count) return;
            const resized = this.reserve('casters', this.tiles.byteLength + Math.max(4096, actors.byteLength));
            // Only the two suspended tiles move. Leave the post and the
            // rest of the terrain cached when the lantern crosses a pixel.
            for (const {index,left,motion} of this.moving) {
                const position = left + motion.offset;
                if (position === this.tiles[index]) continue;
                this.tiles[index] = position;
                if (!resized && !changed) device.queue.writeBuffer(this.casters,index*4,this.tiles.subarray(index,index+1));
            }
            if ((resized || changed) && this.tiles.length) device.queue.writeBuffer(this.casters, 0, this.tiles);
            if (actors.length) device.queue.writeBuffer(this.casters, this.tiles.byteLength, actors);
            const pass = encoder.beginComputePass({label: 'Project shadow casters'});
            pass.setPipeline(this.projection);
            pass.setBindGroup(0, group(device, this.projection, [{buffer: this.scene}, {buffer: this.field}, {buffer: this.casters},
                (map ? gpu.image(proxyAtlas) : gpu.white).createView(), gpu.texture('actors').createView(), gpu.texture('above').createView(),
                (playerBody ? gpu.image(playerBody.image) : gpu.white).createView(),
                (input.shadowHeights || gpu.white).createView(), poses.createView()]));
            pass.dispatchWorkgroups(count);
            pass.end();
        }

        cloudField(cloud) {
            if (!cloud) return this.gpu.white;
            const {width, height, bank} = cloud;
            const {device} = this.gpu;
            if (this.clouds?.width !== width || this.clouds.height !== height) {
                this.clouds?.destroy();
                this.clouds = device.createTexture({label: 'Cloud cover', size: [width, height], format: 'r8unorm',
                    usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST});
            }
            device.queue.writeTexture({texture: this.clouds}, bank, {bytesPerRow: width}, [width, height]);
            return this.clouds;
        }

        snowSurface(patch) {
            if (!patch) {
                this.snow?.destroy();
                this.snow = this.patch = undefined;
                return this.gpu.white;
            }
            if (this.patch === patch) return this.snow;
            const {width, height, data} = patch;
            const {device} = this.gpu;
            if (this.snow?.width !== width || this.snow.height !== height) {
                this.snow?.destroy();
                this.snow = device.createTexture({label: 'Snow materials', size: [width, height], format: 'r8unorm',
                    usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST});
            }
            device.queue.writeTexture({texture:this.snow}, data, {bytesPerRow:width}, [width,height]);
            this.patch = patch;
            return this.snow;
        }

        draw(frame, packet, input, target = 'lit') {
            const {gpu} = this;
            const {device, width, height, encoder} = gpu;
            const {view, sky, weather} = frame;
            const x = -Math.round(-view.cameraX), y = -Math.round(-view.cameraY);
            const ambientColor = ambient(frame);
            const cloud = weather?.cloudLight;
            const atmosphere = sky && view.ambienceEnabled !== false && frame.lightOptions?.ambience !== false;
            const skyShadow = frame.shadowScene && input.proxyAtlas ? sky?.strength || 0 : 0;
            const weight = 1 - (frame.prelit || 0);
            const garden = frame.nightGarden;
            const surface = surfaceLayers(gpu, frame, input.extensions);
            const bounds = sourceBounds(frame.scene);
            const uniforms = new Float32Array(sceneFloats);
            uniforms.set([width, height, x, y, ...ambientColor, sky?.x || 0, sky?.y || 0,
                skyShadow, frame.sunlight || 0, atmosphere ? .75 : 0, weight, (cloud?.strength || 0) / 255,
                .24 * (weather?.snow || 0) * (weather?.opacity ?? 1), (cloud?.x || 0) - x, (cloud?.y || 0) - y,
                1 / (cloud?.step || 1), (cloud?.rain || 0) / 255,
                Math.round((view.snowDepth || 0) * 16) / 16, +(frame.lightOptions?.shadows !== false),
                +!!frame.waterMask, garden && view.snowDepth > 0 ? frame.nightOpacity : 0,
                garden ? x - garden.ox : 0, garden ? y - garden.oy : 0, +!!surface.background, +!!surface.ground,
                bounds?.left ?? x, bounds?.top ?? y, bounds?.right ?? x + width, bounds?.bottom ?? y + height]);
            if (surface.magma) uniforms.set(surface.magma.values, 32);
            for (let i = 0; i < surface.fields?.length && i < maxFields; i++) {
                const field = surface.fields[i];
                uniforms.set([field.x, field.y, field.x + field.w, field.y + field.h, field.radius, field.intensity], 36 + i * 8);
            }
            const sunlight = frame.sunlit && atmosphere && sky.sun && skyShadow && frame.lightOptions?.dynamicLights !== false
                ? (frame.sunlight || 0) * (1 - (weather?.storm || 0)) : 0;
            if (sunlight > 0) {
                const low = Math.min(1, Math.abs(sky.x) / 1.65);
                uniforms.set([sunlight, 1, .91 - .21 * low, .66 - .29 * low], sceneFloats - 24);
                if (!view.reducedMotion && !frame.lightOptions?.reducedMotion) frame.breeze?.write(uniforms, sceneFloats - 20);
            }
            const actors = actorTiles(frame, input.sprites, gpu, sunlight > 0);
            if (actors.playerBody) {
                uniforms.set(actors.playerBody.rect, sceneFloats - 12);
                uniforms.set(actors.playerBody.crop, sceneFloats - 8);
            }
            const patch = frame.snowMaterials;
            if (patch) uniforms.set([x - patch.left, y - patch.top, frame.mapId === 'main' ? 3 : frame.mapId === 'burrwood' ? 2 : 1], sceneFloats - 4);
            const {bodyMap, proxyAtlas, shadowScene} = input;
            const classify = target === 'surfaceSource' && frame.mapId !== 'burrwood';
            const map = bodyMap && bodyMap.mapId === frame.mapId && proxyAtlas && sourceBounds(shadowScene) &&
                (classify || frame.lightOptions?.shadows !== false || view.snowDepth > 0) ? bodyMap : null;
            const margins = map ? root.HeightShadows.terrainMargins(map.profile) : actorOnly;
            this.prepareField(margins, sky, uniforms);
            device.queue.writeBuffer(this.scene, 0, uniforms);
            this.project(map, input, x, y, actors, margins);
            const quadData = lightQuads(frame, input, x, y, width, height, ambientColor[3], this.atlas);
            const lampCount = quadData.length / 24;
            const buffers = [{buffer: this.scene}, {buffer: this.field}];
            const texture = name => gpu.texture(name).createView();
            const output = (label, targets) => encoder.beginRenderPass({label, colorAttachments: targets.map(view =>
                ({view, loadOp: 'clear', clearValue: [0, 0, 0, 0], storeOp: 'store'}))});
            const targets = ['illumination', 'glow', 'bounce'].map(texture);
            const groundLight = texture('groundLight');
            const lights = output('Light pools and glow', [...targets, groundLight]);
            if (lampCount) {
                this.reserve('lamps', Math.max(4096, quadData.byteLength));
                device.queue.writeBuffer(this.lamps, 0, quadData);
                lights.setPipeline(this.light);
                lights.setBindGroup(0, group(device, this.light, [...buffers, {buffer: this.lamps}, this.atlas.texture.createView(),
                    texture('actors'), texture('high'), texture('above')]));
                lights.draw(4, lampCount);
                gpu.draws++;
                gpu.quads += lampCount;
            }
            lights.end();
            const ground = texture('ground'), high = texture('high');
            const water = (frame.waterMask || gpu.white).createView();
            const mask = (frame.groundMask || (surface.background && gpu.texture('backgroundTiles')) || gpu.white).createView();
            const fullscreen = (label, pipeline, destination, resources) => {
                const pass = output(label, [destination]);
                pass.setPipeline(pipeline);
                pass.setBindGroup(0, group(device, pipeline, [...buffers, ground, ...resources]));
                pass.draw(3);
                gpu.draws++;
                pass.end();
            };
            fullscreen('Lit world', this.composite, texture(target), [texture('actors'), high, texture('above'),
                ...targets, this.cloudField(cloud).createView(), this.bilinear, texture('snow'), water,
                (garden?.overlay || gpu.white).createView(), (surface.background || gpu.white).createView(),
                (surface.ground || gpu.white).createView(), mask, this.snowSurface(patch).createView(), groundLight]);
            if (classify) {
                this.materials ??= renderPipeline(device, 'Visible materials', materialShader);
                const visible = gpu.texture('surfaceVisible');
                fullscreen('Visible materials', this.materials, visible.createView(),
                    [high, water, (frame.waterBanks || gpu.white).createView(), mask]);
                frame.surfaceGround = frame.surfaceHigh = visible;
            }
        }
    }

    root.GpuLight = GpuLight;
})(self);
