// The presentation canvas stays 2D so the same extension, photo and UI passes
// can follow either backend, including the frame in which a GPU context is lost.
(function (root) {
    // A single channel at quarter width and height is enough for soft skylight.
    // Its lattice is attached to world coordinates, even while the camera pans.
    const sky = `#version 300 es
    precision highp float;
    uniform vec2 origin;
    uniform float skyX;
    out float openness;
    void main() {
        vec2 p = origin + gl_FragCoord.xy * 4.0;
        vec2 axis = p.x + vec2(-.52, .52) * p.y;
        vec2 light = .52 + .26 * sin(axis * .043 + sin(p.y * .024))
            + .16 * sin(axis * .084 - .4) + .13 * sin(axis * .151 + 1.0);
        openness = mix(light.x, light.y, smoothstep(-.8, .8, skyX));
    }`;

    function skylightPass(gl) {
        const {Pass, Texture} = root.WebGLDevice;
        const pass = new Pass(gl, sky, {}, ['origin', 'skyX']);
        const field = new Texture(gl, 4, gl.R8, gl.LINEAR);
        const target = field.target();
        return (world, x, y, skyX, enabled) => {
            const width = enabled ? Math.ceil((world.width + 3) / 4) : 1;
            const height = enabled ? Math.ceil((world.height + 3) / 4) : 1;
            if (field.resize(width, height)) {
                gl.bindFramebuffer(gl.FRAMEBUFFER, target);
                if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) {
                    throw new Error('Incomplete skylight framebuffer');
                }
            }
            if (!enabled) return;
            const u = pass.begin(width, height, target);
            gl.uniform2f(u.origin, x & ~3, y & ~3);
            gl.uniform1f(u.skyX, skyX);
            pass.draw();
        };
    }

    const fragment = (shader, count) => `#version 300 es
    precision highp float;
    precision highp int;
    uniform sampler2D world, labels, overhead, lighting, openings, cells, probes;
    uniform bool showLabels, placed, radiance;
    uniform float night, sunlight, skyX, atmosphere;
    uniform ivec2 outputSize, offset;
    uniform ivec4 lightBounds;
    const vec3 luma = vec3(.24, .65, .11);
    out vec4 pixel;
    ${shader ? 'uniform vec4 effectData' + (count > 1 ? '[' + count + ']' : '') + ';\n' + shader : ''}

    vec4 over(vec4 front, vec4 back) {
        return front + back * (1.0 - front.a);
    }

    // Work in the painted palette. A gentle S curve and a rational shoulder
    // leave room for warm light above display white without bleaching the ink.
    vec3 tone(vec3 rgb) {
        rgb = max(rgb, 0.0);
        rgb *= 1.0 + .23 * (rgb - .44) * (1.0 - rgb);
        vec3 excess = max(rgb - .78, 0.0);
        return min(rgb, .78) + excess / (1.0 + 4.55 * excess);
    }

    vec4 shade(sampler2D layer, ivec2 p, vec3 illumination, float opening, vec4 light, vec2 uv) {
        vec4 art = texelFetch(layer, p, 0);
        if (art.a == 0.0) return art;
        vec3 rgb = art.rgb / art.a;
        float value = dot(rgb, luma);
        float ink = smoothstep(.0, .24, value);
        float lowSun = smoothstep(.15, 1.7, abs(skyX));
        float shadow = 1.0 - smoothstep(.24, .68, value);
        float lit = smoothstep(.24, .87, value);
        vec3 gold = mix(vec3(1.0, .84, .51), vec3(1.0, .58, .24), lowSun);
        vec3 sky = vec3(.24, .58, 1.0);
        float exposure = max(illumination.r, illumination.g);
        float visible = smoothstep(.015, .18, exposure);
        float moon = night * (placed ? .68 : visible * (1.0 - smoothstep(.34, .87, exposure)));
        float sun = sunlight * smoothstep(.16, .94, exposure);

        // A one-texel rim follows the same east/west direction as the cast
        // shadows. Sample each plane independently to keep roofs over labels.
        ivec2 facing = ivec2(round(clamp(skyX, -1.0, 1.0)), -1);
        if (placed) facing *= max(ivec2(1), outputSize / textureSize(lighting, 0));
        vec3 adjacent = texelFetch(layer, clamp(p + facing, ivec2(0), textureSize(layer, 0) - 1), 0).rgb;
        float edge = smoothstep(.14, .43, dot(art.rgb - adjacent, luma));
        vec3 rim = edge * (gold * sun * .28 + sky * moon * .17);

        // Diffuse sky in crevices, warm direct light on the exposed planes.
        // Authored local lights take over as their pools brighten.
        vec3 painted = rgb * illumination;
        vec3 color = painted;
        color += sun * (1.0 - .48 * smoothstep(.57, .90, value)) * (shadow * vec3(-.085, -.05, .06)
            + lit * mix(vec3(.14, .072, -.055), vec3(.25, .085, -.105), lowSun)) * ink;
        color += moon * (sky * (.09 + .24 * value) - rgb * vec3(.10, .032, .0)) * ink;
        color += mix(.44, 1.0, light.a) * night * lit * lit * visible * (.15 * rgb + .18 * illumination);
        color += night * vec3(.21, .078, .008) * max(illumination.r - illumination.b, 0.0) * ink;
        color += rim * max(1.0 - color, 0.0);

        // The north edge is the far side of the tilted tile plane.
        vec2 pos = uv * 2.0 - 1.0;
        float distanceFade = (1.0 - uv.y) * (1.0 - uv.y);
        float skyLight = atmosphere * (sun + moon);
        opening = min(opening, opening * .79);
        color *= 1.0 + opening * skyLight * vec3(.56, .42, .24);
        color += gold * (.35 * sun + .05 * moon) * atmosphere * max(0.0, opening) * ink;
        vec3 air = mix(sky * .56, gold, sun);
        color = mix(color, air * ink, .23 * skyLight * distanceFade);
        color *= 1.0 - .12 * atmosphere * dot(pos, pos);

        // Keep the material's hue as moonlight rises. Attenuate only the
        // extra ambient light, preserving lamp cores and warm pools of light.
        float surface = 1.0 - light.a;
        float warmth = smoothstep(.015, .23, illumination.r - illumination.b);
        float dusk = smoothstep(.0, .68, night);
        float litY = max(0., dot(color, luma));
        float paintedY = max(0., dot(painted, luma));
        vec3 hue = mix(vec3(1), painted / max(.012, paintedY), .89);
        float ambient = max(0., litY - paintedY);
        float weight = surface * (1. - .78 * warmth);
        float lift = weight * mix(.47, .56, dusk);
        color = mix(color, hue * litY, .73 * surface * dusk * mix(.89, .30, warmth));
        color *= 1. - lift * ambient / max(.01, litY);
        color = mix(color, hue * dot(color, luma), weight * sun * .29);
        color *= 1. - weight * sun * .085 * smoothstep(.35, .76, litY);

        // Only tagged emitters add colour to neighbours. Bound the reflected
        // contribution before the shoulder so bright painted surfaces keep detail.
        if (any(greaterThan(light.rgb, vec3(0)))) {
            vec3 energy = light.rgb * (1.0 - .78 * light.a) * visible;
            float peak = max(energy.r, max(energy.g, energy.b));
            vec3 bounce = energy * ((21.0 - 18.0 * sun) / (1.0 + 14.0 * peak));
            vec3 diffuse = pow(max(rgb, 0.0), vec3(2.2));
            vec3 linear = pow(max(color, 0.0), vec3(2.2));
            vec3 reflected = bounce * (.78 * diffuse + .22 * dot(diffuse, luma));
            vec3 increase = max(vec3(0), pow(linear + reflected, vec3(1./2.2)) - color);
            color += increase / (1.0 + 2.85 * increase);
        }
        float peak = max(color.r, max(color.g, color.b));
        float excess = max(0.0, peak - .82);
        float limit = (min(peak, .82) + excess / (1.0 + 1.45 * excess))
            * (1.0 - .115 * sun * smoothstep(.35, .8, value));
        color *= mix(limit / max(.001, peak), 1.0, light.a);
        return vec4(tone(color) * art.a, art.a);
    }

    void main() {
        ivec2 screen = ivec2(gl_FragCoord.xy);
        screen.y = outputSize.y - 1 - screen.y;
        ivec2 size = textureSize(lighting, 0);
        ivec2 p = screen * size / outputSize;
        ${shader ? 'vec3 emission = placed ? vec3(0) : worldEffect(p);' : ''}
        vec2 uv = (vec2(p) + .5) / vec2(size);
        vec2 cell = (vec2(p + (offset & 3)) + .5) / 4.0;
        float opening = texture(openings, cell / vec2(textureSize(openings, 0))).r - .5;
        // Placed parallax has its own night brightness and smooth motion at
        // display resolution. Only sky light reaches it from this field.
        if (placed) {
            pixel = shade(world, screen, vec3(1), opening, vec4(0), uv);
            return;
        }
        vec4 light = texelFetch(lighting, p, 0);
        vec3 factor = 1.0 - light.a + light.rgb;
        vec4 spill = vec4(0);
        if (radiance && all(greaterThanEqual(p, lightBounds.xy)) && all(lessThan(p, lightBounds.zw))) {
            vec2 grid = vec2(p + offset) + .5;
            vec3 incoming = texture(probes, grid / (4.0 * vec2(textureSize(probes, 0)))).rgb;
            vec3 source = texelFetch(cells, (p + offset) / 2, 0).rgb;
            spill = vec4(incoming * incoming, step(.002, max(source.r, max(source.g, source.b))));
        }
        vec4 base = shade(world, p, factor, opening, spill, uv);
        ${shader ? 'base.rgb += clamp(emission, 0.0, 1.0) * (base.a - base.rgb);' : ''}
        if (showLabels) {
            vec4 text = texelFetch(labels, screen, 0);
            base = over(vec4(text.rgb * factor, text.a), base);
        }
        vec4 art = over(shade(overhead, p, factor, opening, spill, uv), base);
        // Premultiplied multiply includes the light source in uncovered areas.
        pixel = art + light * (1.0 - art.a);
    }`;

    function worldPass(gl) {
        const {Pass, Texture} = root.WebGLDevice;
        const compile = (shader, count) => new Pass(gl, fragment(shader, count), {world: 0, labels: 1, overhead: 2, lighting: 3, openings: 4},
            ['showLabels', 'placed', 'radiance', 'lightBounds', 'cells', 'probes', 'outputSize', 'night', 'sunlight', 'skyX', 'atmosphere', 'offset', 'effectData']);
        const standard = compile(), variants = new Map();
        const world = new Texture(gl, 0), labels = new Texture(gl, 1);
        const overhead = new Texture(gl, 2), lighting = new Texture(gl, 3);
        const lightField = skylightPass(gl);
        let cascades;
        const paintSprites = root.WebGLDevice.spritePass(gl);
        let lastText, program, foreground;
        labels.resize(1, 1);
        function draw(layers, textVersion, night, sunlight, environment = {}) {
            const {material, skyX = 0, cameraX = 0, cameraY = 0, atmosphere = false, bloom = true} = environment;
            const shader = material?.shader;
            if (shader && !variants.has(shader)) {
                try {variants.set(shader, compile(shader, material.values.length / 4));}
                catch (error) {
                    // A broken optional effect must not disable world lighting.
                    variants.set(shader, standard);
                    console.warn('Skipping world material', error);
                }
            }
            program = variants.get(shader) || standard;
            const {width, height} = layers.combined;
            gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
            world.upload(layers.entities);
            if (textVersion != null && textVersion !== lastText) {
                if (environment.labelSprites) paintSprites(labels, environment.labelSprites, width, height);
                else labels.upload(layers.text);
                lastText = textVersion;
            } else labels.bind();
            overhead.upload(layers.highEntities);
            lighting.upload(layers.lighting);
            const x = -Math.round(-cameraX), y = -Math.round(-cameraY);
            lightField(world, x, y, skyX, atmosphere);
            let radiance = null;
            if (bloom && environment.radiance?.sources.length && cascades !== null) {
                try {
                    if (!root.createRadiancePass) importScripts('radiance-cascades-worker.js');
                    cascades ??= root.createRadiancePass(gl);
                    radiance = cascades(world, x, y, environment.radiance);
                } catch (error) {
                    // A missing optional pass must leave the normal compositor usable.
                    cascades = null;
                    console.warn('Skipping radiance cascades', error);
                }
            }
            const u = program.begin(width, height);
            if (program !== standard) gl.uniform4fv(u.effectData, material.values);
            gl.uniform2i(u.offset, x & 15, y & 15);
            gl.uniform1i(u.radiance, !!radiance);
            if (radiance) gl.uniform4iv(u.lightBounds, radiance);
            gl.uniform1i(u.cells, radiance ? 5 : 4);
            gl.uniform1i(u.probes, radiance ? 6 : 4);
            gl.uniform1f(u.skyX, skyX);
            gl.uniform1f(u.atmosphere, atmosphere ? .75 : 0);
            gl.uniform1i(u.placed, false);
            gl.uniform1i(u.showLabels, textVersion != null);
            gl.uniform2i(u.outputSize, width, height);
            gl.uniform1f(u.night, night);
            gl.uniform1f(u.sunlight, sunlight);
            program.draw();
        }

        // Adjacent placed sprites share one group. Reuse this frame's lighting
        // and material program, preserving the world texture for the next draw.
        function drawForeground(canvas, sprites) {
            foreground ??= new Texture(gl, 0);
            gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
            if (sprites) paintSprites(foreground, sprites, canvas.width, canvas.height);
            else foreground.upload(canvas);
            const u = program.begin(canvas.width, canvas.height);
            gl.uniform1i(u.placed, true);
            program.draw();
        }

        return {draw, drawForeground};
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

        shadeForegroundSprites(sprites) {
            return this.shadeForeground(this.canvas, sprites);
        }

        shadeForeground(canvas, sprites) {
            if (this.failed || this.gl.isContextLost()) return;
            try {
                this.passes.world.drawForeground(canvas, sprites);
                if (!this.gl.isContextLost()) return this.canvas;
            } catch (error) {
                this.disable(error);
            }
        }

        draw(ctx, layers, textVersion, night, sunlight, environment) {
            if (this.failed) return false;
            try {
                this.passes.world.draw(layers, textVersion, night, sunlight, environment);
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
