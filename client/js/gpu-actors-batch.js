// Adapt the existing scenery and feedback painters to the WebGPU sprite queue.
// A batch holds transform/paint state only. It never acquires a canvas context.
(function (root) {
    const named = {black:'#000', white:'#fff', green:'#008000', forestgreen:'#228b22', greenyellow:'#adff2f',
        yellow:'#ff0', orange:'#ffa500', orangered:'#ff4500', red:'#f00', transparent:'#0000'};
    const colors = new Map();
    function rgba(value) {
        const color = colors.get(value);
        if (color) return color;
        const css = named[value] || value;
        if (css?.startsWith?.('#')) {
            const hex = css.length < 6 ? css.slice(1).replace(/./g, '$&$&') : css.slice(1);
            const rgb = parseInt(hex.slice(0, 6), 16);
            const result = [(rgb >> 16 & 255) / 255, (rgb >> 8 & 255) / 255, (rgb & 255) / 255,
                hex.length === 8 ? parseInt(hex.slice(6), 16) / 255 : 1];
            if (colors.size < 512) colors.set(value, result);
            return result;
        }
        // Animated particle colours have continuously varying alpha.
        const parts = css?.match?.(/[\d.]+(?:e[+-]?\d+)?/gi);
        return parts?.length >= 3 ? [parts[0]/255, parts[1]/255, parts[2]/255, +(parts[3] ?? 1)] : [1,1,1,1];
    }

    function texture(device, label, width, height, pixels) {
        const image = device.createTexture({label, size: [width, height], format: 'rgba8unorm',
            usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST});
        device.queue.writeTexture({texture: image}, pixels, {bytesPerRow: width * 4}, [width, height]);
        return image;
    }

    // One immutable strip of masks for dots, soft halos, shafts and line segments.
    const masks = new WeakMap(), size = 64;
    function maskAtlas(gpu) {
        if (masks.has(gpu)) return masks.get(gpu);
        const pixels = new Uint8Array(size * size * 4 * 5);
        for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
            const radius = Math.hypot(x + .5 - size/2, y + .5 - size/2) * 2 / size;
            // Canvas interpolates spark colours to transparent black before
            // premultiplication. Retain the sharper falloff of that transition.
            const radial = Math.max(0, 1 - radius);
            const coverage = [1, radius < 1 ? 1 : 0, radial, Math.sin(Math.PI * x / size) ** 2, radial * radial];
            for (let i = 0; i < coverage.length; ++i) {
                const offset = ((y + i * size) * size + x) * 4;
                pixels.fill(Math.round(255 * coverage[i]), offset, offset + 4);
            }
        }
        const image = texture(gpu.device, 'Sprite primitives', size, size * 5, pixels);
        masks.set(gpu, image);
        return image;
    }

    class Gradient {
        constructor(mask) {this.mask = mask; this.color = rgba('transparent');}
        addColorStop(at, css) {
            const color = rgba(css);
            if (color[3] > this.color[3]) this.color = color;
        }
    }

    class GpuActorBatch {
        constructor(gpu, layer, scale = 1) {
            this.gpu = gpu;
            this.layer = layer;
            this.canvas = layer.startsWith('ui') ? {width: gpu.outputWidth, height: gpu.outputHeight}
                : {width: gpu.width, height: gpu.height};
            this.stack = [];
            this.a = this.d = scale;
            this.b = this.c = this.e = this.f = 0;
            this.globalAlpha = this.lineWidth = 1;
            this.globalCompositeOperation = 'source-over';
            this.fillStyle = this.strokeStyle = '#000';
        }
        save() {
            this.stack.push([this.a, this.b, this.c, this.d, this.e, this.f, this.globalAlpha,
                this.fillStyle, this.strokeStyle, this.lineWidth, this.bounds, this.globalCompositeOperation,
                this.font, this.textAlign, this.textBaseline, this.imageTint]);
        }
        restore() {
            if (this.stack.length) [this.a, this.b, this.c, this.d, this.e, this.f, this.globalAlpha,
                this.fillStyle, this.strokeStyle, this.lineWidth, this.bounds, this.globalCompositeOperation,
                this.font, this.textAlign, this.textBaseline, this.imageTint] = this.stack.pop();
        }
        getTransform() {
            const {a,b,c,d,e,f} = this;
            return {a,b,c,d,e,f};
        }
        translate(x, y) {
            this.e += x * this.a + y * this.c;
            this.f += x * this.b + y * this.d;
        }
        scale(x, y) {this.a *= x; this.b *= x; this.c *= y; this.d *= y;}
        rotate(angle) {
            const s = Math.sin(angle), c = Math.cos(angle);
            this.transform(c,s,-s,c,0,0);
        }
        transform(a,b,c,d,e,f) {
            this.translate(e, f);
            const {a:x, b:y, c:u, d:v} = this;
            this.a = a*x + b*u; this.b = a*y + b*v;
            this.c = c*x + d*u; this.d = c*y + d*v;
        }

        drawImage(source, sx, sy, sw, sh, dx, dy, dw, dh) {
            if (!source || !source.width || !source.height) return;
            if (dx === undefined) {
                dx = sx; dy = sy; dw = sw ?? source.width; dh = sh ?? source.height;
                sx = sy = 0; sw = source.width; sh = source.height;
            }
            this.quad(source, sx, sy, sw, sh, dx, dy, dw, dh, this.imageTint);
        }

        quad(source, sx, sy, sw, sh, dx, dy, dw, dh, color) {
            const alpha = this.globalAlpha * (color?.[3] ?? 1);
            if (!(alpha > 0) || !dw || !dh) return;
            let x = this.e + this.a*dx + this.c*dy, y = this.f + this.b*dx + this.d*dy;
            let w = this.a * dw, h = this.d * dh, angle = 0, shear = 0;
            if (this.b || this.c) {
                // Express a rotated, optionally mirrored local frame as a centre-rotated quad.
                const axis = Math.hypot(this.a, this.b);
                angle = Math.atan2(this.b, this.a);
                w = dw * axis;
                h = dh * (this.a * this.d - this.b * this.c) / axis;
                shear = dh * (this.a * this.c + this.b * this.d) / axis;
                x += (this.a * dw + this.c * dh - w) / 2;
                y += (this.b * dw + this.d * dh - h) / 2;
            } else if (this.bounds) {
                // Reflections are clipped to disjoint one-pixel runs. Slice the
                // input (including UVs), so an irregular bank stays pixel sharp.
                for (const clip of this.bounds) {
                    if (Math.max(y,y+h) <= clip.top || Math.min(y,y+h) >= clip.bottom) continue;
                    this.cropped(source,sx,sy,sw,sh,x,y,w,h,clip,alpha,color);
                }
                return;
            }
            this.emit(source,sx,sy,sw,sh,x,y,w,h,angle,alpha,color,shear);
        }
        cropped(source,sx,sy,sw,sh,x,y,w,h,clip,alpha,color) {
            const {left, top, right, bottom} = clip;
            const x0 = Math.max(0, ((w > 0 ? left : right) - x) / w);
            const x1 = Math.min(1, ((w > 0 ? right : left) - x) / w);
            const y0 = Math.max(0, ((h > 0 ? top : bottom) - y) / h);
            const y1 = Math.min(1, ((h > 0 ? bottom : top) - y) / h);
            if (x1 <= x0 || y1 <= y0) return;
            x += x0 * w; y += y0 * h; w *= x1 - x0; h *= y1 - y0;
            sx += x0 * sw; sy += y0 * sh; sw *= x1 - x0; sh *= y1 - y0;
            this.emit(source,sx,sy,sw,sh,x,y,w,h,0,alpha,color);
        }
        emit(source,sx,sy,sw,sh,x,y,w,h,angle,alpha,color,shear) {
            if (!source && !angle) {
                this.gpu.rect(this.layer,x,y,w,h,[color[0],color[1],color[2],alpha]);
                return;
            }
            this.gpu.draw(this.layer, source || maskAtlas(this.gpu), sx,sy,sw,sh,x,y,w,h,
                {alpha, angle, shear, tint:color, silhouette:this.flash});
        }
        fillRect(x, y, w, h) {
            const style = this.fillStyle;
            if (style instanceof Gradient) {
                this.quad(maskAtlas(this.gpu),0,style.mask * size,size,size,x,y,w,h,style.color);
            } else this.quad(null,0,0,1,1,x,y,w,h,rgba(style));
        }
        createRadialGradient() { return new Gradient(this.globalCompositeOperation === 'lighter' ? 4 : 2); }
        createLinearGradient() { return new Gradient(3); }

        // Rectangular scenery clips are applied to source and destination together.
        beginPath() { this.path = []; this.boxes = []; this.oval = null; }
        rect(x, y, w, h) {
            const left = this.e + this.a*x, top = this.f + this.d*y;
            this.boxes.push({left, top, right:left + this.a*w, bottom:top + this.d*h});
        }
        clip(rule) {
            if (!this.boxes.length) return;
            const clips = this.boxes.slice();
            if (rule === 'evenodd' && clips.length === 2) {
                const [box,hole] = clips.splice(0,2);
                clips.push({...box, bottom:hole.top}, {...box, top:hole.bottom},
                    {...hole, left:box.left, right:hole.left}, {...hole, left:hole.right, right:box.right});
            }
            if (!this.bounds) { this.bounds = clips; return; }
            const result = [];
            for (const a of this.bounds) for (const b of clips) {
                const left = Math.max(a.left,b.left), top = Math.max(a.top,b.top);
                const right = Math.min(a.right,b.right), bottom = Math.min(a.bottom,b.bottom);
                if (right > left && bottom > top) result.push({left,top,right,bottom});
            }
            this.bounds = result;
        }
        fontSize() { return parseInt(this.font?.match(/(\d+)px/)?.[1] || 10); }
        measureText(text) {
            return {width: root.GpuActorFont.measure(this, text, this.fontSize())};
        }
        fillText(text,x,y,maxWidth) {
            const size = this.fontSize();
            if (this.textBaseline === 'middle') y += Math.round(.35 * size);
            if (this.textBaseline === 'bottom') y -= Math.round(.2 * size);
            root.GpuActorFont.draw(this,text,x,y,size,this.textAlign === 'center',this.fillStyle,this.textStroke,undefined,maxWidth);
            this.textStroke = null;
        }
        strokeText() { this.textStroke = this.strokeStyle; }
        arc(x, y, r, start, end) { this.ellipse(x,y,r,r,0,start,end); }
        ellipse(x, y, rx, ry, rotation, start, end) { this.oval = {x,y,rx,ry,start,end}; }
        fill() {
            // Puddle masks are paths of disjoint horizontal runs. Their boxes
            // are already in target coordinates from rect().
            if (this.boxes.length) {
                this.save();
                this.a = this.d = 1;
                this.b = this.c = this.e = this.f = 0;
                for (const {left,top,right,bottom} of this.boxes) this.fillRect(left,top,right-left,bottom-top);
                this.restore();
            }
            if (!this.oval) return;
            const {x,y,rx,ry} = this.oval;
            this.quad(maskAtlas(this.gpu),0,size,size,size,x-rx,y-ry,rx*2,ry*2,rgba(this.fillStyle));
        }
        moveTo(x, y) { this.px = x; this.py = y; }
        lineTo(x, y) {
            this.path.push(this.px, this.py, x, y);
            this.moveTo(x, y);
        }
        quadraticCurveTo(cx, cy, x, y) {
            const {px,py} = this;
            for (let i = 1; i <= 12; i++) {
                const t = i / 12, u = 1 - t;
                this.lineTo(px*u*u + cx*2*u*t + x*t*t, py*u*u + cy*2*u*t + y*t*t);
            }
        }
        stroke() {
            if (this.oval && !this.path.length) {
                const {x,y,rx,ry,start,end} = this.oval;
                const segments = Math.ceil(Math.abs(end-start)*5);
                this.moveTo(x+Math.cos(start)*rx, y+Math.sin(start)*ry);
                for (let i = 1; i <= segments; i++) {
                    const t = start+(end-start)*i/segments;
                    this.lineTo(x+Math.cos(t)*rx,y+Math.sin(t)*ry);
                }
            }
            const color = rgba(this.strokeStyle), thickness = this.lineWidth;
            for (let i = 0; i < this.path.length; i += 4) {
                const x = this.path[i], y = this.path[i+1], dx = this.path[i+2]-x, dy = this.path[i+3]-y;
                this.save();
                this.translate(x, y); this.rotate(Math.atan2(dy, dx));
                this.quad(null,0,0,1,1,0,-thickness/2,Math.hypot(dx,dy),thickness,color);
                this.restore();
            }
        }
    }
    GpuActorBatch.rgba = rgba;
    GpuActorBatch.texture = texture;
    root.GpuActorBatch = GpuActorBatch;
})(self);
