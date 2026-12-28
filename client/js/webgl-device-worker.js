// One worker-owned context. Passes keep their texture storage across frames.
// No framebuffer readback or DOM dependencies.
(function (root) {
    const vertex = `#version 300 es
    void main() {
        vec2 corner = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
        gl_Position = vec4(corner * 2.0 - 1.0, 0.0, 1.0);
    }`;

    function shader(gl, type, source) {
        const handle = gl.createShader(type);
        gl.shaderSource(handle, source);
        gl.compileShader(handle);
        return handle;
    }

    class Pass {
        constructor(gl, fragment, inputs, uniforms, vertexSource = vertex) {
            this.gl = gl;
            const program = this.program = gl.createProgram();
            for (const stage of [shader(gl, gl.VERTEX_SHADER, vertexSource), shader(gl, gl.FRAGMENT_SHADER, fragment)]) {
                gl.attachShader(program, stage);
                gl.deleteShader(stage);
            }
            gl.linkProgram(program);
            if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
                const details = gl.getAttachedShaders(program).map(s => gl.getShaderInfoLog(s));
                throw new Error([gl.getProgramInfoLog(program), ...details].join(' '));
            }
            gl.useProgram(program);
            for (const [name, unit] of Object.entries(inputs)) gl.uniform1i(gl.getUniformLocation(program, name), unit);
            this.uniforms = {};
            for (const name of uniforms) this.uniforms[name] = gl.getUniformLocation(program, name);
        }

        begin(width, height, target = null) {
            const gl = this.gl;
            gl.useProgram(this.program);
            gl.bindFramebuffer(gl.FRAMEBUFFER, target);
            gl.viewport(0, 0, width, height);
            return this.uniforms;
        }

        draw() {
            this.gl.drawArrays(this.gl.TRIANGLES, 0, 3);
        }
    }

    class Texture {
        constructor(gl, unit, format = gl.RGBA8, filter = gl.NEAREST) {
            this.gl = gl;
            this.unit = unit;
            this.format = format;
            this.filter = filter;
            this.texture = gl.createTexture();
            this.bind();
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        }

        bind() {
            const gl = this.gl;
            gl.activeTexture(gl.TEXTURE0 + this.unit);
            gl.bindTexture(gl.TEXTURE_2D, this.texture);
        }

        target() {
            const gl = this.gl;
            const fbo = gl.createFramebuffer();
            gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
            gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.texture, 0);
            return fbo;
        }

        resize(width, height) {
            this.bind();
            if (width === this.width && height === this.height) return false;
            const gl = this.gl;
            this.width = width;
            this.height = height;
            this.channels = this.format === gl.RGBA8 ? gl.RGBA : this.format === gl.R8 ? gl.RED : gl.RED_INTEGER;
            this.type = this.format === gl.R32UI ? gl.UNSIGNED_INT : gl.UNSIGNED_BYTE;
            gl.texImage2D(gl.TEXTURE_2D, 0, this.format, width, height, 0, this.channels, this.type, null);
            if (gl.getError() !== gl.NO_ERROR) throw new Error('Unable to allocate render texture');
            return true;
        }

        upload(source, width = source.width, height = source.height, offset = 0) {
            this.resize(width, height);
            const gl = this.gl;
            if (this.format === gl.RGBA8) {
                gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, source);
            } else {
                gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, width, height, this.channels, this.type, source, offset);
            }
        }
    }

    // Display-sized layers use the same top-down texel coordinates as canvas
    // uploads. Only the final world shader flips Y for presentation.
    const spriteVertex = `#version 300 es
    uniform vec2 size;
    uniform vec4 rect;
    out vec2 uv;
    void main() {
        uv = vec2(gl_VertexID & 1, gl_VertexID >> 1);
        gl_Position = vec4(2.0 * (rect.xy + uv * rect.zw) / size - 1.0, 0.0, 1.0);
    }`;
    const spriteFragment = `#version 300 es
    precision highp float;
    uniform sampler2D sprite;
    uniform float opacity;
    in vec2 uv;
    out vec4 pixel;
    void main() {
        pixel = texture(sprite, uv) * opacity;
    }`;

    // The label and parallax caches own immutable rasters. Keep their GPU
    // copies only while those rasters are reachable, independent of placement.
    function spritePass(gl) {
        const unit = 8;
        const pass = new Pass(gl, spriteFragment, {sprite: unit}, ['size', 'rect', 'opacity'], spriteVertex);
        const images = new WeakMap(), targets = new WeakMap();
        return (layer, sprites, width, height) => {
            const resized = layer.resize(width, height);
            if (!targets.has(layer)) targets.set(layer, layer.target());
            const u = pass.begin(width, height, targets.get(layer));
            if (resized && gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) {
                throw new Error('Incomplete sprite framebuffer');
            }
            gl.clear(gl.COLOR_BUFFER_BIT);
            gl.uniform2f(u.size, width, height);
            gl.enable(gl.BLEND);
            gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
            try {
                for (const {image, x, y, width: w, height: h, opacity, flipX, smooth} of sprites) {
                    if (opacity === 0 || x + w <= 0 || y + h <= 0 || x >= width || y >= height) continue;
                    let texture = images.get(image);
                    if (!texture) {
                        texture = new Texture(gl, unit);
                        texture.upload(image);
                        images.set(image, texture);
                    } else texture.bind();
                    const filter = smooth ? gl.LINEAR : gl.NEAREST;
                    if (texture.filter !== filter) {
                        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
                        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
                        texture.filter = filter;
                    }
                    gl.uniform4f(u.rect, flipX ? x + w : x, y, flipX ? -w : w, h);
                    gl.uniform1f(u.opacity, opacity);
                    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
                }
            } finally {
                gl.disable(gl.BLEND);
            }
        };
    }

    root.WebGLDevice = {Pass, Texture, spritePass};
})(self);
