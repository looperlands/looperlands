// The height pass supplies the same world-space rays for both backends. Resolve
// their clearance and the separable penumbra on the GPU at native resolution.
(function (root) {
    const coverage = `#version 300 es
    precision highp float;
    precision highp int;
    precision highp usampler2D;
    uniform usampler2D faces, ground, horizon, crowns;
    uniform ivec2 fieldOrigin;
    uniform vec2 projection;
    uniform bool raised;
    uniform float rise, strength;
    out float alpha;

    // A solid foot blocks the diffuse sky even on the sunward side. Sample
    // the same footprints as the cast rays, leaving air under raised bridges.
    float obstruction(ivec2 p) {
        ivec2 cell = clamp(p, ivec2(0), textureSize(ground, 0) - 1);
        return smoothstep(0.0, 10.0, float(texelFetch(ground, cell, 0).r));
    }

    void main() {
        ivec2 p = ivec2(gl_FragCoord.xy);
        int z = int(texelFetch(faces, p, 0).r);
        ivec2 foot = p + ivec2(0, z);
        uint hit = texelFetch(horizon, foot + ivec2(0, min(1,z)), 0).r;
        float travel = float(hit & 65535u) * rise;
        float clearance = float(hit >> 16) - travel - float(z);
        if (z > 0) {
            float contact = float(texelFetch(ground, foot, 0).r) - float(z);
            clearance -= .5 + clamp(contact, 0.0, 3.0);
        }
        if (raised) {
            // Crowns are column-major. Match the CPU's rounding at negative halves.
            ivec2 q = fieldOrigin + foot + ivec2(floor(projection * float(z) + .5));
            float gap = float(texelFetch(crowns, q.yx, 0).r) - float(z);
            float above = gap - (z > 0 ? 3.5 : 0.0);
            if (above > max(0.0, clearance)) {
                clearance = above;
                travel = gap;
            }
        }
        float fade = min(1.0, travel / 90.0);
        alpha = strength * (1.0 - .28 * fade) * clamp(clearance / (4.0 + 8.0 * fade), 0.0, 1.0);
        if (z == 0) {
            float contact = obstruction(p + ivec2(0,-2)) + obstruction(p + ivec2(0,2))
                + obstruction(p + ivec2(-2,0)) + obstruction(p + ivec2(2,0));
            alpha += (1.0 - alpha) * contact * .22 * strength;
        }
    }`;

    // Coordinates in intermediate targets count rows downwards from zero.
    // Only the final pass flips for the canvas and premultiplies the shadow ink.
    function filter(vertical) {
        return `#version 300 es
        precision highp float;
        precision highp int;
        precision highp usampler2D;
        uniform sampler2D mask;
        uniform usampler2D faces, clouds;
        uniform int border, outputHeight;
        uniform bool cloudy;
        const ivec2 axis = ivec2(${vertical ? '0, 1' : '1, 0'});
        out ${vertical ? 'vec4' : 'float'} result;

        float tent(ivec2 p, ivec2 stepSize) {
            return (texelFetch(mask, p - 2*stepSize, 0).r + texelFetch(mask, p + 2*stepSize, 0).r
                + 4.0 * (texelFetch(mask, p - stepSize, 0).r + texelFetch(mask, p + stepSize, 0).r)
                + 6.0 * texelFetch(mask, p, 0).r) / 16.0;
        }
        bool flatAt(ivec2 q, int offset) {
            return texelFetch(faces, q + offset*axis, 0).r == 0u && texelFetch(faces, q - offset*axis, 0).r == 0u;
        }
        void main() {
            ivec2 pixel = ivec2(gl_FragCoord.xy);
            ${vertical ? 'pixel.y = outputHeight - 1 - pixel.y;' : ''}
            ivec2 p = pixel + axis * border;
            ivec2 q = ${vertical ? 'p + ivec2(border, 0)' : 'p'};
            float cover = cloudy ? float(texelFetch(clouds, ${vertical ? 'p' : 'pixel'}, 0).r) / 255.0 : 0.0;
            float a = texelFetch(mask, p, 0).r;
            if (texelFetch(faces, q, 0).r == 0u && flatAt(q, 2)) {
                a = tent(p, axis);
                if (cover > 0.0 && flatAt(q, 3) && flatAt(q, 6)) a = mix(a, tent(p, 3*axis), cover);
            }
            result = ${vertical ? 'vec4(.047, .084, .205, 1.0) * min(1.0, 1.32*a) * (1.0 - .68*cover)' : 'a'};
        }`;
    }

    root.createSkyPass = gl => {
        const {Pass, Texture} = root.WebGLDevice;
        const trace = new Pass(gl, coverage, {faces: 0, ground: 1, horizon: 2, crowns: 3},
            ['fieldOrigin', 'projection', 'raised', 'rise', 'strength']);
        const blur = vertical => new Pass(gl, filter(vertical), {faces: 0, clouds: 1, mask: 2},
            ['border', 'cloudy', 'outputHeight']);
        const horizontal = blur(false), vertical = blur(true);
        const faces = new Texture(gl, 0, gl.R8UI), ground = new Texture(gl, 1, gl.R8UI);
        const horizon = new Texture(gl, 2, gl.R32UI), crowns = new Texture(gl, 3, gl.R8UI);
        const clouds = new Texture(gl, 1, gl.R8UI);
        const raw = new Texture(gl, 2, gl.R8), soft = new Texture(gl, 2, gl.R8);
        const rawTarget = raw.target(), softTarget = soft.target();
        clouds.resize(1, 1);
        crowns.resize(1, 1);
        return ({field, mask, rays, raised, x, y, border, rise, strength, cover}) => {
            const {width, height} = mask;
            const rows = height + 2 * border;
            gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
            const resized = raw.resize(width + 2 * border, rows);
            soft.resize(width, rows);
            if (resized) {
                for (const buffer of [rawTarget, softTarget]) {
                    gl.bindFramebuffer(gl.FRAMEBUFFER, buffer);
                    if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) {
                        throw new Error('Incomplete shadow framebuffer');
                    }
                }
            }

            // The CPU field includes distant casters. Only upload visible
            // receivers, their filter border and the rows beneath raised faces.
            const offset = y * field.width + x, footRows = rows + field.receiverHeight + 1;
            gl.pixelStorei(gl.UNPACK_ROW_LENGTH, field.width);
            faces.upload(field.face, raw.width, rows, offset);
            ground.upload(field.ground, raw.width, footRows, offset);
            horizon.upload(rays, raw.width, footRows, offset);
            gl.pixelStorei(gl.UNPACK_ROW_LENGTH, 0);
            if (raised) crowns.upload(raised.heights, field.height, field.width);
            else crowns.bind();
            let u = trace.begin(raw.width, rows, rawTarget);
            gl.uniform2i(u.fieldOrigin, x, y);
            gl.uniform1f(u.rise, rise);
            gl.uniform1f(u.strength, strength);
            gl.uniform1i(u.raised, !!raised);
            if (raised) gl.uniform2f(u.projection, raised.lightX / (raised.dx.length - 1), raised.lightY / (raised.dy.length - 1));
            trace.draw();

            if (cover) clouds.upload(cover, width, rows);
            else clouds.bind();
            raw.bind();
            u = horizontal.begin(width, rows, softTarget);
            gl.uniform1i(u.border, border);
            gl.uniform1i(u.cloudy, !!cover);
            horizontal.draw();

            soft.bind();
            u = vertical.begin(width, height);
            gl.uniform1i(u.border, border);
            gl.uniform1i(u.cloudy, !!cover);
            gl.uniform1i(u.outputHeight, gl.drawingBufferHeight);
            // Render into the top-left native-sized portion of the shared canvas.
            gl.viewport(0, gl.drawingBufferHeight - height, width, height);
            vertical.draw();
        };
    };
})(self);
