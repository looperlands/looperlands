// The input world is already in GPU memory. Group 2x2 art pixels into one
// emission / occlusion cell. A bright surface can contribute only inside an
// authored light's aperture. Height data describes solid feet, not tree crowns.
(function (root) {
    const mask = `#version 300 es
    precision highp float;
    precision highp int;
    uniform sampler2D world, overhead;
    uniform highp usampler2D ground;
    uniform ivec2 offset, terrainOrigin;
    uniform ivec4 bounds;
    uniform int count;
    uniform vec4 aperture[16], tint[16];
    out vec4 cell;

    void main() {
        ivec2 p = ivec2(gl_FragCoord.xy) * 2 - offset;
        if (any(lessThan(p, bounds.xy)) || any(greaterThanEqual(p, bounds.zw))) {
            cell = vec4(0,0,0,1);
            return;
        }
        vec3 emission = vec3(0);
        for (int i = 0; i < count; ++i) {
            vec2 d = vec2(p) + 1.0 - aperture[i].xy;
            if (dot(d,d) > aperture[i].z) continue;
            float peak = 0.;
            for (int j = 0; j < 4; ++j) {
                ivec2 q = min(p + ivec2(j & 1, j >> 1), bounds.zw - 1);
                vec4 front = texelFetch(overhead,q,0);
                vec3 rgb = front.rgb + texelFetch(world,q,0).rgb * (1.0 - front.a);
                bool luminous = tint[i].r > tint[i].b
                    ? rgb.r > .69 && rgb.g > .36 && rgb.r > rgb.b + .055
                    : rgb.b > .53 && max(rgb.r,rgb.g) > .38;
                if (luminous) peak = max(peak, max(rgb.r,max(rgb.g,rgb.b)));
            }
            emission = max(emission, tint[i].rgb * (peak * peak));
        }
        ivec2 g = clamp(p + terrainOrigin, ivec2(0), textureSize(ground,0)-1);
        bool solid = texelFetch(ground,g,0).r >= 9u;
        cell = vec4(emission, solid || any(greaterThan(emission,vec3(0.))) ? 1. : 0.);
    }`;

    // Every pass has the same number of texels. Moving out one level doubles
    // the distance between probes, freeing four times the space for directions.
    // Store four rays' mean in each texel, with square-root encoding to preserve
    // dim colours on devices without floating-point render targets.
    function cascade(level) {
        const tiles = 1 << level, directions = 4 * tiles * tiles;
        const start = 4 * (tiles * tiles - 1) / 3;
        const steps = 2 * tiles * tiles;
        const far = level === 2;
        return `#version 300 es
        precision highp float;
        precision highp int;
        uniform sampler2D cells, upper;
        out vec4 result;

        vec3 trace(vec2 center, int ray) {
            float angle = (float(ray) + .5) * ${2 * Math.PI / directions};
            vec2 direction = vec2(cos(angle),sin(angle));
            vec2 size = vec2(textureSize(cells,0));
            vec2 pos = (center + direction * ${start + 1}.0) * .5;
            for (int j = 0; j < ${steps}; ++j) {
                if (any(lessThan(pos,vec2(0))) || any(greaterThanEqual(pos,size))) return vec3(0);
                vec4 hit = texelFetch(cells,ivec2(pos),0);
                if (hit.a > .5) return hit.rgb * exp(-(2. * float(j) + 1.) / 38.);
                pos += direction;
            }
            ${far ? 'return vec3(0);' : `
            // Clamp bilinear reads to this direction's tile in the next atlas.
            vec2 tile = vec2(ray % ${tiles * 2}, ray / ${tiles * 2});
            vec2 extent = vec2(textureSize(upper,0)) / ${tiles * 2}.0;
            vec2 local = clamp(center / ${tiles * 8}.0, vec2(.5), extent - .5);
            vec3 incoming = textureLod(upper, (tile * extent + local) / vec2(textureSize(upper,0)), 0.).rgb;
            return incoming * incoming * ${Math.exp(-2 * steps / 38)};`}
        }

        void main() {
            ivec2 grid = textureSize(cells,0) / ${tiles * 2};
            ivec2 pixel = ivec2(gl_FragCoord.xy);
            ivec2 tile = pixel / grid;
            int first = 4 * (tile.y * ${tiles} + tile.x);
            vec2 center = (vec2(pixel % grid) + .5) * ${tiles * 4}.0;
            vec3 sum = vec3(0);
            for (int j = 0; j < 4; ++j) sum += trace(center, first+j);
            result = vec4(sqrt(sum * .25), 1.);
        }`;
    }

    root.createRadiancePass = gl => {
        const {Pass, Texture} = root.WebGLDevice;
        const seed = new Pass(gl, mask, {world: 0, overhead: 2, ground: 7},
            ['offset', 'terrainOrigin', 'bounds', 'count', 'aperture[0]', 'tint[0]']);
        const traces = [2, 1, 0].map(level => new Pass(gl, cascade(level), {cells: 5, upper: 6}, []));
        const ground = new Texture(gl, 7, gl.R8UI);
        const cells = new Texture(gl, 5);
        const a = new Texture(gl, 6, gl.RGBA8, gl.LINEAR);
        const b = new Texture(gl, 6, gl.RGBA8, gl.LINEAR);
        const cellTarget = cells.target(), far = a.target(), middle = b.target();
        const aperture = new Float32Array(16 * 4), tint = new Float32Array(16 * 4);
        const clip = new Int32Array(4);
        let terrain;
        ground.resize(1, 1);
        return (world, x, y, {field, sources, bounds}) => {
            // The 16px lattice is fixed to the map. A partial cell on either
            // side must not cause a reallocation as the camera scrolls.
            const width = Math.ceil((world.width + 15) / 16) * 4, height = Math.ceil((world.height + 15) / 16) * 4;
            if (cells.resize(width * 2, height * 2)) {
                a.resize(width, height);
                b.resize(width, height);
                for (const target of [cellTarget, far, middle]) {
                    gl.bindFramebuffer(gl.FRAMEBUFFER, target);
                    if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) {
                        throw new Error('Incomplete radiance framebuffer');
                    }
                }
            }
            if (terrain !== field) {
                if (field) {
                    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
                    ground.upload(field.ground, field.width, field.height);
                } else ground.resize(1, 1);
                terrain = field;
            } else ground.bind();
            const count = Math.min(sources.length, aperture.length / 4);
            for (let i = 0; i < count; ++i) {
                const {x: sx, y: sy, radius, color, strength} = sources[i];
                const j = i * 4;
                aperture[j] = sx - x;
                aperture[j+1] = sy - y;
                aperture[j+2] = radius * radius;
                tint[j] = (color.r / 255) ** 2.2 * strength;
                tint[j+1] = (color.g / 255) ** 2.2 * strength;
                tint[j+2] = (color.b / 255) ** 2.2 * strength;
            }
            const u = seed.begin(width * 2, height * 2, cellTarget);
            gl.uniform2i(u.offset, x & 15, y & 15);
            gl.uniform2i(u.terrainOrigin, x - (field?.x || 0), y - (field?.y || 0));
            clip[0] = bounds ? Math.max(0, bounds.x - x) : 0;
            clip[1] = bounds ? Math.max(0, bounds.y - y) : 0;
            clip[2] = bounds ? Math.min(world.width, bounds.x + bounds.width - x) : world.width;
            clip[3] = bounds ? Math.min(world.height, bounds.y + bounds.height - y) : world.height;
            gl.uniform4iv(u.bounds, clip);
            gl.uniform1i(u.count, count);
            gl.uniform4fv(u['aperture[0]'], aperture);
            gl.uniform4fv(u['tint[0]'], tint);
            seed.draw();
            cells.bind();
            // The far atlas is no longer needed once the middle level is done.
            traces[0].begin(width, height, far);
            traces[0].draw();
            a.bind();
            traces[1].begin(width, height, middle);
            traces[1].draw();
            b.bind();
            traces[2].begin(width, height, far);
            traces[2].draw();
            a.bind();
            return clip;
        };
    };
})(self);
