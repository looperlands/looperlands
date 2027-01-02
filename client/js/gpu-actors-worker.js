// The same world packets, sprite poses and effect timings feed both renderers.
// All draws below append instances. No world layer is rasterised or read back.
(function(root) {
    importScripts('gpu-actors-batch.js', 'gpu-actors-font.js', 'mobhealthbar-worker.js', 'hitfeel-worker.js');
    const {GpuActorBatch: Batch, GpuActorFont: Font} = root;

    // Only profiled terrain can expose patches of soil inside blocked cells.
    const walkableGround = (_x, _y, canWalk) => canWalk;

    function contact(ctx, actor, view) {
        if (actor.waterArea != null || actor.dissolve?.visible === 0 || actor.globalAlpha === 0) return;
        const part = actor.drawData.find(draw => draw.spriteName === 'shadow16');
        if (!part) return;
        const sheet = loadedSprite(part.spriteName)?.image;
        if (!sheet) return;
        const scale = view.scale;
        ctx.save();
        applyActorTransform(ctx, actor, view.cameraX, view.cameraY, scale);
        const opacity = ctx.globalAlpha * (actor.dissolve?.visible ?? 1)
            * (1 - .5 * (view.sunlight || 0)) / (1 + (part.lift || 0) / 8);
        const cx = part.dx + part.dW / 2, cy = part.dy + part.dH - 2*scale;
        ctx.globalAlpha = opacity * .68;
        ctx.drawImage(sheet, part.sx, part.sy, part.sW, part.sH,
            cx - 8*scale, cy - 13*scale, 16*scale, 16*scale);
        ctx.globalAlpha = opacity;
        const falloff = ctx.createRadialGradient();
        falloff.addColorStop(0, 'rgba(14,14,32,.36)');
        ctx.fillStyle = falloff;
        ctx.fillRect(cx-10*scale,cy-4*scale,20*scale,8*scale);
        ctx.restore();
    }

    function waterContact(ctx, actor, view) {
        const x = Math.round(actor.waterX - view.cameraX), y = Math.round(actor.waterY - view.cameraY);
        ctx.save();
        ctx.scale(view.scale, view.scale);
        ctx.globalAlpha = (actor.globalAlpha ?? 1) * Math.min(1, actor.immersion * 3);
        ctx.fillStyle = '#427f8d';
        ctx.fillRect(x-5,y,10,1);
        ctx.fillStyle = '#c0e4d6';
        ctx.fillRect(x-4,y,3,1); ctx.fillRect(x+2,y,3,1);
        ctx.fillRect(x-6,y-1,2,1); ctx.fillRect(x+5,y-1,2,1);
        ctx.restore();
    }

    function sprite(ctx, actor, part, scale) {
        const hit = actor.hitFeel;
        if (!hit?.flash || hit.shatter !== null || part.renderAbove || part.a) {
            // Reuse pose, recoil, rotation, shatter and dissolve from the original packet painter.
            drawEntitySprite(ctx, actor, part, scale);
            return;
        }
        // Flash uses the source alpha directly, avoiding a temporary mask.
        const image = loadedSprite(part.spriteName)?.image;
        if (!image) return;
        const {sx,sy,sW,sH,dx,dy,dW,dH} = part;
        ctx.save();
        ctx.translate(8*scale,16*scale);
        ctx.scale(hit.squashX,hit.squashY);
        ctx.translate(-8*scale,-16*scale);
        ctx.flash = true;
        ctx.quad(image,sx,sy,sW,sH,dx,dy,dW,dH,Batch.rgba(hit.flashColor || '#fff2cf'));
        ctx.flash = false;
        ctx.restore();
    }

    function drawActor(actors, above, actor, view) {
        const {cameraX, cameraY, scale} = view;
        if (view.photoSubjects && actor.photoActor && actor.drawData.length && actor.globalAlpha !== 0) {
            const {id,x,y} = actor.photoActor;
            view.photoSubjects.push({id, points:[(x-cameraX)*scale,(y-cameraY)*scale]});
        }
        actors.save(); above.save();
        applyActorTransform(actors,actor,cameraX,cameraY,scale);
        applyActorTransform(above,actor,cameraX,cameraY,scale);
        for (const part of actor.drawData) {
            if (part.spriteName === 'shadow16') continue;
            sprite(part.renderAbove ? above : actors, actor, part, scale);
        }
        actors.restore(); above.restore();
        if (actor.immersion !== undefined) waterContact(actors,actor,view);
    }

    function labels(ctx, command) {
        if (!command) return;
        const {scale,cameraX,cameraY} = command;
        for (const entry of readySpriteEntries(command.textData)) {
            if (!entry.text || !Number.isFinite(entry.x) || !Number.isFinite(entry.y)) continue;
            const grid = entry.pixelAligned ? scale : 1;
            const x = Math.round((entry.x-cameraX*scale)/grid)*grid;
            const y = Math.round((entry.y-cameraY*scale)/grid)*grid;
            ctx.save();
            ctx.globalAlpha = entry.globalAlpha ?? 1;
            ctx.translate(x,y);
            if (entry.rotation) ctx.rotate(entry.rotation);
            if (entry.textScale !== undefined) ctx.scale(entry.textScale, entry.textScale);
            if (/\p{Extended_Pictographic}/u.test(entry.text)) {
                // Let the browser shape the whole emoji, including variation selectors and skin tones.
                const label = labelBitmap(entry, scale);
                ctx.drawImage(label.canvas, -label.x - (entry.centered ? label.advance / 2 : 0), -label.y);
            } else {
                Font.draw(ctx,entry.text,0,0,labelFontSize(entry, scale),entry.centered,
                    entry.color || 'white',entry.strokeColor || '#373737',entry.fontWeight);
            }
            ctx.restore();
        }
    }

    class GpuActors {
        constructor(gpu) {
            this.gpu = gpu;
            this.bars = new root.MobHealthBars.Bars();
            Font.load(gpu);
            this.uploadPixels = (width, height, rgba, label = 'PixelFX') => {
                // The simulation writes straight alpha. The WebGPU sprite queue
                // blends premultiplied colours just like the bitmap uploads.
                for (let i=0; i<rgba.length; i+=4) {
                    const alpha = rgba[i+3]/255;
                    rgba[i] *= alpha; rgba[i+1] *= alpha; rgba[i+2] *= alpha;
                }
                return Batch.texture(gpu.device,label,width,height,rgba);
            };
        }

        snowGround(frame, inputs) {
            const {view} = frame, {bodyMap, tileset, proxyAtlas} = inputs;
            frame.snowMaterials = undefined;
            if (this.snowMap !== bodyMap) {
                this.snowProfile = undefined;
                this.snowMap = bodyMap;
            }
            if (!(view.snowDepth > 0)) return;
            if (!proxyAtlas || !bodyMap || bodyMap.mapId !== frame.mapId) return walkableGround;
            if (!root.createScenerySnow) importScripts('scenery-snow-worker.js');
            this.snowProfile ??= root.createScenerySnow();
            frame.snowMaterials = this.snowProfile.materials(bodyMap, tileset, -Math.round(-view.cameraX), -Math.round(-view.cameraY),
                this.gpu.width, this.gpu.height);
            return frame.snowMaterials?.groundAt || walkableGround;
        }

        draw(frame, packet, inputs, photoForeground) {
            const {gpu} = this, {view, scale} = frame;
            if (!view) return;
            const {extensions, terrainDefinitions, water, landscape} = inputs;
            // The terrain renderer already handled these sources in its ground pass.
            const data = {...frame.extensions, 'burrwood-night': null, 'burrwood-webgpu': null};
            // The native canopy projects both the gaps on the ground and the
            // shafts in the air. A second screen overlay washes out open water.
            if (frame.sunlit) data['burrwood-sunlit'] = null;
            // The surface pass already draws the persistent snow prints.
            if (frame.persistentTracks && data.footsteps) {
                data.footsteps = data.footsteps.filter(step => step.surface !== 'snow');
            }
            const terrain = terrainDefinitions?.get('background');
            // Keep ground decals out of the actor silhouette used by the
            // shadow pass. Heat and puddles need the animated ground, including
            // the fire itself, before the details are applied.
            const snow = new Batch(gpu,'snow');
            snow.translate(Math.round(-view.cameraX), Math.round(-view.cameraY));
            const ground = new Batch(gpu,'groundDetails');
            extensions?.draw('ground', ground, data, {...view, scale:1,
                sources:{background:gpu.texture('ground'), uploadPixels:this.uploadPixels, snow,
                    terrainLayers:landscape, groundAt:this.snowGround(frame,inputs), materialAt:frame.snowMaterials?.materialAt, sweepAt:frame.snowMaterials?.sweepAt,
                    tiles:terrain?.tiles, tileset:inputs.tileset, walkable:terrain?.walkable, getSprite:loadedSprite},
                fireLights:inputs.lights?.concat(inputs.tileLights || [])});
            // The roots cover ground decorations while actors can still pass in front.
            if (landscape?.trunks) ground.drawImage(landscape.trunks, 0, 0);
            gpu.flush('groundDetails',gpu.texture('ground'),true);
            gpu.flush('snow');

            const actors = new Batch(gpu,'actors',1/scale), above = new Batch(gpu,'above',1/scale);
            for (const actor of view.entityData) contact(actors,actor,view);
            const scenery = extensions?.sorted(data, {...view, terrainLayers:landscape,
                viewportWidth:gpu.width, viewportHeight:gpu.height,
                uploadEffect:this.uploadPixels, waterArea:id => water?.wet.find(area => area.id === id)}) || [];
            let next = 0;
            const emitUntil = depth => {
                while (next < scenery.length && scenery[next].y <= depth) {
                    const item = scenery[next++];
                    item.draw(item.renderAbove ? above : actors);
                }
            };
            const bars = [];
            for (const actor of view.entityData) {
                if (!actor.groundEffect) emitUntil(actor.depthY ?? actor.translateY/scale + 16);
                drawActor(actors,above,actor,view);
                if (actor.healthBar) bars.push(actor.healthBar);
            }
            emitUntil(Infinity);

            const ui = new Batch(gpu,'ui'), {combatFeedback:feedback, renderData} = packet;
            if (feedback?.shake) ui.translate(feedback.shake.x*scale, feedback.shake.y*scale);
            if (!frame.captureOnly) {
                labels(ui, renderData.find(c => c?.type === 'text'));
                this.bars.draw(ui,bars,view,view.healthTime || 0,view.reducedMotion);
            }
            const display = photoForeground || ui;
            const projection = {...view, scene:frame.scene, uploadEffect:this.uploadPixels, lightIntensity:frame.lightIntensity ?? 1};
            extensions?.draw('overlay', display, data, projection);
            extensions?.draw('foreground', new Batch(gpu,'foreground'), data,
                nativeForegroundView(projection, gpu.outputWidth, gpu.outputHeight));
            if (frame.captureOnly) return display;
            const hud = new Batch(gpu,'uiHud');
            if (feedback?.shake) hud.translate(feedback.shake.x*scale,feedback.shake.y*scale);
            drawCombatFeedback(hud,feedback);
            if (feedback?.hitFeel?.length) root.HitFeelRenderer.drawImpacts(hud,feedback);
            labels(hud,renderData.find(c => c?.type === 'combatText'));
            const cursor = renderData.find(c => c?.cursor !== undefined);
            if (cursor) gpu.draw('uiHud',inputs.cursors[cursor.name],0,0,14*cursor.os,14*cursor.os,
                cursor.mx,cursor.my,14*cursor.s,14*cursor.s);
            return display;
        }
    }
    root.GpuActors = GpuActors;
})(self);
