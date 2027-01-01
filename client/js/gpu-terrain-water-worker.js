// Use the same authored shoreline, shoals, glints and wake timings as the
// original. Only the wet pixels accept reflections, light and surface motion.
(function (root) {
    'use strict';
    const maxSplashes = 6;
    const tideOffset = 4 + maxSplashes * 4;
    const shoreOffset = tideOffset + 4;
    const shader = `
        struct Surface {
            camera: vec2f, time: f32, refract: f32,
            splashes: array<vec4f,${maxSplashes}>,
            tide: vec4f,
            shores: array<vec4f>
        }
        @group(0) @binding(0) var<storage, read> scene: Surface;
        @group(0) @binding(1) var mask: texture_2d<f32>;
        @group(0) @binding(2) var banks: texture_2d<f32>;
        @group(0) @binding(3) var fish: texture_2d<f32>;
        @group(0) @binding(4) var details: texture_2d<f32>;
        @group(0) @binding(5) var net: texture_2d<f32>;
        @group(0) @binding(6) var base: texture_2d<f32>;
        @group(0) @binding(7) var shelf: texture_2d<f32>;
        @vertex fn vertex(@builtin(vertex_index) v: u32) -> @builtin(position) vec4f {
            return vec4f(f32(v & 1u) * 4.0 - 1.0,f32(v >> 1u) * 4.0 - 1.0,0,1);
        }
        fn over(top: vec4f, under: vec4f) -> vec4f {
            return top + under * (1.0 - top.a);
        }
        fn shallows(world: vec2f) -> vec4f {
            var nearest = f32(textureDimensions(shelf).x - 1u);
            for (var i = 0u; i < u32(scene.tide.y); i++) {
                let beach = scene.shores[i];
                let foot = vec2f(clamp(world.x, beach.x, beach.y), beach.z);
                nearest = min(nearest, distance(world, foot));
            }
            return textureLoad(shelf, vec2i(i32(round(nearest)), 0), 0);
        }
        fn light(world: vec2i, flow: vec2f) -> vec4f {
            let time = scene.time;
            let y = f32(world.y & -2);
            let d = vec2f(2*sin(.27*y+time*2) + 3*cos(.12*y-time),2*sin(.18*y+time)) + time*flow;
            let n = vec2i(textureDimensions(net));
            let p = ((world-vec2i(round(d)))%n + n)%n;
            let intensity = textureLoad(net,p,0).a * (.32 + .23*cos(.14*y + time));
            return vec4f(.667,1,1,1) * intensity;
        }
        @fragment fn fragment(@builtin(position) pos: vec4f) -> @location(0) vec4f {
            let p = vec2i(pos.xy);
            let world = p + vec2i(scene.camera);
            if (any(world < vec2i(0)) || any(world/16 >= vec2i(textureDimensions(mask)))) { return vec4f(0); }
            let water = textureLoad(mask,world/16,0);
            let coast = water.b > 0 && scene.tide.x > 0;
            if (water.a == 0 && !coast) { return vec4f(0); }
            let coverage = 1.0 - textureLoad(banks,p,0).a;
            let flow = round(water.rg*255.0) - 128;
            var surface = textureLoad(fish,p,0);
            if (coast) { surface = over(surface, shallows(vec2f(world) + .5)); }
            if (scene.refract > 0) {
                if (scene.refract == 2) { surface = over(light(world,flow),surface); }
                for (var i = 0u; i < ${maxSplashes}u; i++) {
                    let splash = scene.splashes[i];
                    if (splash.w <= 0) { break; }
                    let offset = (vec2f(world)-splash.xy)*vec2f(1,2);
                    let edge = abs(length(offset)-splash.z);
                    if (edge < 3) {
                        let displaced = p - vec2i(sign(offset)*vec2f(2,1));
                        let other = textureLoad(mask,(displaced+vec2i(scene.camera))/16,0);
                        if (other.a > 0 && textureLoad(banks,displaced,0).a < .05) {
                            let ripple = textureLoad(base,displaced,0);
                            surface = mix(surface,ripple,(1.0 - edge/3.0)*splash.w);
                        }
                    }
                }
            }
            return over(textureLoad(details,p,0),surface) * coverage;
        }`;

    function shoreMask(gpu, surfaces) {
        const width = Math.max(1,...surfaces.map(s => s.area.x + s.area.width));
        const height = Math.max(1,...surfaces.map(s => s.area.y + s.area.height));
        const bytes = new Uint8Array(width * height * 4);
        for (const {area, mask} of surfaces) {
            const direction = root.WaterSurfaces.currents[area.flow];
            const [dx,dy] = direction ? direction.map(v => v * root.WaterSurfaces.currentSpeed) : [3,-2];
            // Blue extends only the tide artwork onto the beach. Alpha stays
            // the authored water footprint used by other passes and swimmers.
            const coast = area.edges?.length ? 255 : 0;
            for (const {x,y} of area.edges || []) {
                const p = 4*(y*width+x);
                bytes[p] = 128+dx;
                bytes[p+1] = 128+dy;
                bytes[p+2] = coast;
            }
            for (let y = 0; y < area.height; y++) {
                const spans = mask.rows?.[y] || [0,area.width];
                for (let j = 0; j < spans.length; j += 2) {
                    for (let x = spans[j]; x < spans[j+1]; x++) {
                        const p = 4*((area.y+y)*width + area.x+x);
                        bytes[p] = 128+dx;
                        bytes[p+1] = 128+dy;
                        bytes[p+2] = coast;
                        bytes[p+3] = 255;
                    }
                }
            }
        }
        return root.GpuActorBatch.texture(gpu.device,'Water currents',width,height,bytes);
    }

    // Sample the original shelf gradient once for each distance from shore.
    // This replaces the full-size Canvas depth image with a single colour row.
    function shelfTexture(gpu) {
        const {shelfColors, shelfRadius, deepWater} = root.Ocean.art;
        const deep = root.GpuActorBatch.rgba(deepWater);
        const bytes = new Uint8ClampedArray((shelfRadius+1)*4);
        for (let i = 1; i < shelfColors.length; i++) {
            const [start, a] = shelfColors[i-1], [end, b] = shelfColors[i];
            const first = root.GpuActorBatch.rgba(a), last = root.GpuActorBatch.rgba(b);
            for (let x = Math.ceil(start*shelfRadius); x <= end*shelfRadius; x++) {
                const t = (x/shelfRadius-start)/(end-start);
                const alpha = first[3]*(1-t)+last[3]*t;
                for (let c = 0; c < 3; c++) {
                    const value = first[c]*(1-t)+last[c]*t;
                    bytes[x*4+c] = 255*(deep[c]+alpha*Math.max(0,value-deep[c]));
                }
                bytes[x*4+3] = 255;
            }
        }
        return root.GpuActorBatch.texture(gpu.device,'Tide colours',shelfRadius+1,1,bytes);
    }

    // Sprite-like effects in the original renderer are built from native
    // pixel strokes. Bake the same strokes into small WebGPU atlases once.
    function atlas(gpu) {
        const {drawFishSheet, writeFishHalo, writeLightNet, netWidth, netHeight} = root.Ocean.art;
        const {drawGlint, drawSplash, splashWidth, splashHeight} = root.WaterPainter.art;
        const make = (name,w,h,draw) => {
            const batch = new root.GpuActorBatch(gpu,name);
            batch.scale(gpu.width/w,gpu.height/h);
            draw(batch);
            return gpu.flush(name,gpu.allocate(name,w,h));
        };
        const halo = new Uint8ClampedArray(25 * 17 * 4);
        writeFishHalo(halo);
        for (let i = 0; i < halo.length; i += 4) {
            const a = halo[i+3]/255;
            halo[i] *= a; halo[i+1] *= a; halo[i+2] *= a;
        }
        const net = new Uint8ClampedArray(netWidth * netHeight * 4);
        writeLightNet(net);
        return {
            fish:make('Fish',120,8,drawFishSheet),
            halo:root.GpuActorBatch.texture(gpu.device,'Glow',25,17,halo),
            sun:make('Sun',40,14,ctx => drawGlint(ctx,'#fff6bf')),
            moon:make('Moon',40,14,ctx => drawGlint(ctx,'#b1e4ff')),
            splash:make('Splash',splashWidth,splashHeight,drawSplash),
            net:root.GpuActorBatch.texture(gpu.device,'Caustics',netWidth,netHeight,net)
        };
    }

    const reflected = {tint:[.66,.66,.66], shift:[10,32,40]};
    function scenery(gpu, sheet, source, columns, screen, tick, roughness) {
        const {area, cells, box} = source;
        const size = sheet.width / columns;
        for (const cell of cells) {
            const x = box.x + cell.x*16, y = box.y + (area.height-1-cell.y)*8;
            for (const gid of cell.layers) {
                const sx = (gid-1)%columns*size, sy = Math.floor((gid-1)/columns)*size;
                for (let i = 0; i < 8; i += 2) {
                    const row = y-box.y+i;
                    const shift = root.WaterPainter.art.reflectionShift(y+i,row,tick,roughness);
                    const band = row > 6 && (y+i)%10 === 0 ? 1 : 2;
                    const alpha = (.84 - .5*row/box.h) * (1-.42*roughness);
                    gpu.draw('waterDetails',sheet,sx,sy+size*(8-i-band)/8,size,size*band/8,
                        x+shift-screen.x,y+i+band-screen.y,16,-band,{...reflected,alpha});
                }
            }
        }
    }

    function mirror(gpu, actor, view, sprites, tick, roughness, reflect) {
        const {scale} = view;
        const anchor = Math.round(actor.waterY-view.cameraY);
        const length = reflect ? Math.round(14*(1-.65*(actor.immersion || 0))) : 0;
        const alpha = (actor.globalAlpha ?? 1)*(.48-.32*(actor.immersion || 0))*(1-.42*roughness);
        for (const part of actor.submerged || actor.drawData) {
            if (part.renderAbove || part.spriteName === 'shadow16') continue;
            const source = sprites[part.spriteName]?.image;
            if (!source) continue;
            const fx = (actor.scaleX || 1)/scale, fy = (actor.scaleY || 1)/scale;
            const x = Math.round(actor.translateX/scale + part.dx*fx - view.cameraX);
            const y = actor.translateY/scale + part.dy*fy - actor.waterY;
            const z = part.sH/(part.dH*fy);
            const rows = actor.submerged ? 12 : 0;
            for (let i = -rows; i < length; i++) {
                if (i > 5 && i%4 === 1) continue;
                const src = (-i*(i < 0 ? 1 : 2)-1-y)*z;
                if (src < 0 || src >= part.sH) continue;
                const offset = i < 0 ? Math.round(Math.sin(-i*.72+tick*.6)*(1-i*.12)) :
                    root.WaterPainter.art.reflectionShift(actor.waterY+i,i,tick,roughness);
                const opacity = i < 0 ? (actor.globalAlpha ?? 1)*(.58+(i+1)*.045) : alpha*(1-i/length);
                gpu.draw('waterDetails',source,part.sx,part.sy+src,part.sW,1,x+offset,anchor+Math.max(i,-i-1),
                    part.dW*fx,1,{...reflected,alpha:opacity});
            }
        }
    }

    class GpuTerrainWater {
        constructor(gpu, data) {
            this.gpu = gpu;
            this.data = data;
            this.painter = new root.WaterPainter(data);
            this.ocean = new root.Ocean();
            this.mask = shoreMask(gpu,this.painter.surfaces);
            let count = 0;
            for (const surface of this.painter.surfaces) if (surface.area.edges?.length) {
                surface.banks = root.Ocean.art.beaches(surface.area);
                count += surface.banks.length;
            }
            this.params = new Float32Array(shoreOffset + 4 * Math.max(1, count));
            this.buffer = gpu.device.createBuffer({label:'Water surface', size:this.params.byteLength,
                usage:GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST});
            const module = gpu.device.createShaderModule({label:'Water',code:shader});
            this.pipeline = gpu.device.createRenderPipeline({layout:'auto',vertex:{module,entryPoint:'vertex'},
                fragment:{module,entryPoint:'fragment',targets:[{format:'rgba8unorm'}]}});
        }

        immerse(view) {
            for (const actor of view.entityData) if (actor.immersion !== undefined) {
                const bob = !view.reducedMotion && actor.immersion > .75 && Math.sin(view.healthTime / 290) > .4 ? 1 : 0;
                if (view.waterEffects?.refraction !== false) actor.submerged = [];
                root.WaterSurfaces.immerse(actor,actor.immersion,view.scale,bob,10,actor.submerged);
            }
        }

        destroy() {
            this.mask.destroy();
            this.buffer.destroy();
            for (const texture of Object.values(this.art || {})) texture.destroy();
        }

        draw(frame, input, x, y, banks) {
            const {gpu,painter} = this, {view} = frame;
            const {width:w, height:h} = gpu;
            const screen = {x,y,w,h};
            const visible = box => box.x < x+w && box.y < y+h && box.x+box.w > x && box.y+box.h > y;
            const wet = painter.surfaces.filter(({box, wetPixels}) => visible(box) && (!wetPixels || wetPixels(x,y,w,h)));
            if (!wet.length) {
                painter.quality = null;
                painter.actors.clear();
                painter.marks.length = 0;
                return;
            }
            const art = this.art ||= atlas(gpu);
            const options = view.waterEffects || {};
            const coasts = options.tide === false ? [] : wet.filter(surface => surface.banks);
            if (coasts.length) art.shelf ||= shelfTexture(gpu);
            // Landscape supplies its own surface and fish. Swimmers, stone
            // splashes and reflected scenery use the shared water mask.
            const externalOcean = input.landscape?.ocean;
            const reflect = options.reflections !== false;
            const now = view.healthTime, tick = view.reducedMotion ? 0 : Math.floor(now/125);
            const time = view.reducedMotion ? 0 : view.parallaxTime;
            const seconds = Math.floor(time/50)*.05;
            const sun = view.sunlight || 0, moon = (1-(view.daylight ?? 1))*(view.clearSky ?? 1);
            const sky = reflect && view.ambienceEnabled !== false && (sun > moon ?
                {glint:art.sun,strength:sun} : moon && {glint:art.moon,strength:.8*moon});
            painter.track(options.wakes === false ? [] : view.entityData,now,view.reducedMotion);
            const stones = view.stones || [];
            const active = new Set(stones.map(([id]) => id));
            for (const id of painter.stoneImpacts.keys()) if (!active.has(id)) painter.stoneImpacts.delete(id);
            const flying = stones.map(([id, arcs]) => painter.stone(arcs,now,view.reducedMotion,id));

            // Measure only visible detail preparation, never wait on the device.
            const clock = !view.waterEffects && !view.reducedMotion && root.performance;
            const start = clock && clock.now();
            const low = frame.graphics?.quality === 'low';
            const fish = new root.GpuActorBatch(gpu,'waterFish');
            const batch = new root.GpuActorBatch(gpu,'waterDetails');
            fish.translate(-x,-y);
            batch.translate(-x,-y);
            for (const surface of wet) {
                const {area, box, wetPixels} = surface;
                if (externalOcean && area.kind === 'ocean') continue;
                if (area.kind === 'ocean') this.ocean.drawFish(fish,surface,screen,view,painter.marks,low,art);
                if (options.tide !== false && surface.banks) for (const bank of surface.banks) {
                    if (bank.y+44 >= y && bank.y < y+h) root.Ocean.art.breakers(batch,bank,x,x+w,seconds);
                }
                painter.surfaceDetails(batch,area,box,screen,tick,time,wetPixels,low,sky);
            }
            if (clock) painter.sampleOcean(time, clock.now() - start);
            else painter.quality = null;
            const roughness = Math.min(1,view.rain || 0);
            if (reflect) for (const source of painter.sources) {
                if (visible(source.box)) scenery(gpu,input.tileset,source,this.data.columns || input.tileset.width/16,screen,tick,roughness);
            }
            for (const actor of view.entityData) {
                if (actor.waterMirror && reflect || actor.submerged?.length) mirror(gpu,actor,view,input.sprites,tick,roughness,reflect);
            }
            for (const mark of painter.marks) {
                const surface = wet.find(s => !s.wetPixels || s.wetPixels(mark.x,mark.y,1,1));
                if (surface) painter.drawMark(batch,mark,surface.area,now,art.splash);
            }
            const {params,buffer,pipeline} = this;
            params.fill(0);
            // 0 disables refraction, 1 draws splash rings, 2 adds the moving light net.
            params.set([x,y,seconds,options.refraction === false ? 0 : externalOcean || low ? 1 : 2]);
            let bankCount = 0;
            for (const {area,banks: beaches} of coasts) {
                for (const bank of beaches) params.set([bank.left,bank.right,bank.y], shoreOffset + 4 * bankCount++);
                this.ocean.drawEdges(batch,area.edges,screen,input.tileset,this.data.columns || input.tileset.width/16,view);
            }
            params.set([coasts.length, bankCount], tideOffset);
            let offset = 4;
            for (let i = painter.marks.length-1; i >= 0 && offset < tideOffset; i--) {
                const m = painter.marks[i];
                if (m.type !== 'splash') continue;
                const progress = (now-m.now)/950;
                params.set([m.x,m.y,4+30*progress,1-progress],offset);
                offset += 4;
            }
            gpu.device.queue.writeBuffer(buffer,0,params);
            const output = gpu.texture('waterFx');
            frame.waterMask = this.mask;
            frame.waterBanks = banks();
            const base = externalOcean ? input.landscape.ground : gpu.texture('backgroundTiles');
            const textures = [frame.waterMask,frame.waterBanks,gpu.flush('waterFish'),gpu.flush('waterDetails'),art.net,base,art.shelf || gpu.white];
            const group = gpu.device.createBindGroup({layout:pipeline.getBindGroupLayout(0), entries:[
                {binding:0,resource:{buffer}},...textures.map((t,i) => ({binding:i+1,resource:t.createView()}))
            ]});
            const pass = gpu.encoder.beginRenderPass({label:'Water surface',colorAttachments:[{
                loadOp:'clear',storeOp:'store',view:output.createView(),clearValue:[0,0,0,0]}]});
            pass.setPipeline(pipeline);
            pass.setBindGroup(0,group);
            pass.draw(3);
            pass.end();
            gpu.draws++;
            gpu.draw('ground',output,0,0,w,h,0,0,w,h);
            for (const stone of flying) if (stone) {
                const u = stone.x-x, v = stone.y-y;
                gpu.rect('ground',u-2,v,5,1,[.08,.22,.41,.6]);
                gpu.rect('ground',u-2,v-stone.height-2,5,3,[.16,.19,.28,1]);
                gpu.rect('ground',u-1,v-stone.height-2,3,1,[.98,.96,.82,1]);
            }
        }
    }
    root.GpuTerrainWater = GpuTerrainWater;
})(self);
