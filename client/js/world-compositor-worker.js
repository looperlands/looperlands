// The presentation canvas stays 2D so the same extension, photo and UI passes
// can follow either backend, including the frame in which a GPU context is lost.
(function (root) {
    const fragment = shader => `#version 300 es
    precision highp float;
    precision highp int;
    uniform sampler2D world, labels, overhead, lighting;
    uniform bool showLabels;
    uniform float night, sunlight;
    const vec3 moonlight = vec3(.022, .036, .064);
    uniform ivec2 outputSize;
    out vec4 pixel;
    ${shader ? 'uniform vec4 effectData;' + shader : ''}

    vec4 over(vec4 front, vec4 back) {
        return front + back * (1.0 - front.a);
    }

    // Work on authored pixels before compositing labels. Keep true blacks,
    // saturated light pools and transparent gaps intact.
    vec4 palette(vec4 art, vec3 illumination) {
        if (art.a == 0.0) return art;
        vec3 rgb = art.rgb / art.a;
        float value = dot(rgb, vec3(.24, .65, .11));
        float shade = 1.0 - smoothstep(.10, .58, value);
        float highlights = smoothstep(.44, .87, value);
        vec3 bounce = vec3(-.055, -.018, .095) * shade + vec3(.085, .032, -.065) * highlights;
        rgb += sunlight * bounce * (4.0 * value * (1.0 - value));

        // Cool skylight lifts deep midtones as direct light falls away.
        float intensity = max(illumination.r, illumination.g);
        float unlit = smoothstep(.02, .17, intensity) * (1.0 - smoothstep(.30, .88, intensity));
        float moon = night * unlit * smoothstep(.01, .38, value);
        vec3 reflected = moonlight * moon;
        return vec4(clamp(rgb * illumination + reflected, 0.0, 1.0) * art.a, art.a);
    }

    void main() {
        // Canvas uploads start at the top. One integer lookup per layer avoids
        // atlas seams, half-pixel camera shimmer and interpolation of the art.
        ivec2 screen = ivec2(gl_FragCoord.xy);
        screen.y = outputSize.y - 1 - screen.y;
        ivec2 p = screen * textureSize(world, 0) / outputSize;
        ${shader ? 'vec3 emission = worldEffect(p);' : ''}
        vec4 light = texelFetch(lighting, p, 0);
        vec3 factor = 1.0 - light.a + light.rgb;
        vec4 ground = texelFetch(world, p, 0);
        vec4 base = palette(ground, factor);

        // A single art-pixel glint on upward-facing steps. Dark outlines stay
        // crisp and the highlight is occluded by both text and overhead scenery.
        vec3 above = texelFetch(world, max(ivec2(0), p - ivec2(0, 1)), 0).rgb;
        float edge = smoothstep(.16, .43, dot(ground.rgb - above, vec3(.24, .65, .11)));
        vec3 sky = vec3(.16, .11, .047) * sunlight + moonlight * night;
        base.rgb += edge * sky * max(vec3(0.0), base.a - base.rgb) * smoothstep(.03, .2, factor.g);
        ${shader ? 'base.rgb += clamp(emission, 0.0, 1.0) * (base.a - base.rgb);' : ''}
        if (showLabels) {
            vec4 text = texelFetch(labels, screen, 0);
            base = over(vec4(text.rgb * factor, text.a), base);
        }
        vec4 art = over(palette(texelFetch(overhead, p, 0), factor), base);
        // Premultiplied multiply includes the light source in uncovered areas.
        pixel = art + light * (1.0 - art.a);
    }`;

    function worldPass(gl) {
        const {Pass, Texture} = root.WebGLDevice;
        const compile = shader => new Pass(gl, fragment(shader), ['world', 'labels', 'overhead', 'lighting'],
            ['showLabels', 'outputSize', 'night', 'sunlight', 'effectData']);
        const standard = compile(), variants = new Map();
        const world = new Texture(gl, 0), labels = new Texture(gl, 1);
        const overhead = new Texture(gl, 2), lighting = new Texture(gl, 3);
        let lastText;
        labels.resize(1, 1);
        return (layers, textVersion, night, sunlight, material) => {
            const shader = material?.shader;
            if (shader && !variants.has(shader)) {
                try {variants.set(shader, compile(shader));}
                catch (error) {
                    // A broken optional effect must not disable world lighting.
                    variants.set(shader, standard);
                    console.warn('Skipping world material', error);
                }
            }
            const program = variants.get(shader) || standard;
            const {width, height} = layers.combined;
            const u = program.begin(width, height);
            if (program !== standard) gl.uniform4fv(u.effectData, material.values);
            gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
            world.upload(layers.entities);
            if (textVersion != null && textVersion !== lastText) {
                labels.upload(layers.text);
                lastText = textVersion;
            } else labels.bind();
            overhead.upload(layers.highEntities);
            lighting.upload(layers.lighting);
            gl.uniform1i(u.showLabels, textVersion != null);
            gl.uniform2i(u.outputSize, width, height);
            gl.uniform1f(u.night, night);
            gl.uniform1f(u.sunlight, sunlight);
            program.draw();
        };
    }

    class Compositor {
        constructor(canvas, gl) {
            this.canvas = canvas;
            this.gl = gl;
            this.backend = 'canvas';
            canvas.addEventListener('webglcontextlost', event => {
                event.preventDefault();
                this.passes = null;
                this.backend = 'canvas';
            });
            canvas.addEventListener('webglcontextrestored', () => { this.failed = false; });
        }

        begin(width, height) {
            const gl = this.gl;
            if (this.failed || gl.isContextLost()) return false;
            try {
                if (this.canvas.width !== width) this.canvas.width = width;
                if (this.canvas.height !== height) this.canvas.height = height;
                if (!this.passes) {
                    gl.disable(gl.DITHER);
                    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
                    this.passes = {world: worldPass(gl)};
                }
                this.backend = 'webgl2';
                return true;
            } catch (error) {
                this.disable(error);
                return false;
            }
        }

        disable(error) {
            this.failed = true;
            this.backend = 'canvas';
            console.warn('Using Canvas renderer', error);
        }

        shadowMask(frame) {
            try {
                if (!root.createSkyPass) importScripts('sky-pass-worker.js');
                this.passes.sky ??= root.createSkyPass(this.gl);
                this.passes.sky(frame);
                if (!this.gl.isContextLost()) return this.canvas;
            } catch (error) {
                this.disable(error);
            }
        }

        draw(ctx, layers, textVersion, night, sunlight, material) {
            if (this.failed) return false;
            try {
                this.passes.world(layers, textVersion, night, sunlight, material);
                if (this.gl.isContextLost()) return false;
                ctx.drawImage(this.canvas, 0, 0);
                return true;
            } catch (error) {
                this.disable(error);
                return false;
            }
        }
    }

    root.WorldCompositor = {
        create(width, height) {
            const canvas = new OffscreenCanvas(width, height);
            const gl = canvas.getContext('webgl2', {alpha: true, antialias: false, depth: false,
                stencil: false, premultipliedAlpha: true, failIfMajorPerformanceCaveat: true});
            return gl ? new Compositor(canvas, gl) : null;
        }
    };
})(self);
