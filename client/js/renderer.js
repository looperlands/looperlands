
define(['camera', 'item', 'character', 'player', 'timer', 'mob', 'npc', 'cursorcontroller', 'fishingcast', 'gpueffects'],
    function(Camera, Item, Character, Player, Timer, Mob, Npc, CursorController, FishingCast, GpuEffects) {

        // Map art uses 16px tiles; fade idle enemy labels between four and eight tiles.
        const MOB_NAME_FADE_START = 64;
        const MOB_NAME_FADE_END = 128;
        const BURRWOOD_EFFECTS = {focus: 'all'};
        const CONTRAST_HP_COLORS = {
            green: '#a3ffdb', forestgreen: '#98efab', greenyellow: '#ccff77', yellow: '#ffef86',
            orange: '#ffbe6b', orangered: '#ff956e', red: '#ff787c', black: '#ffc0cb'
        };

        // Native pixels from the standard melee grip to the Woodland Folk paw.
        // Follow the forward paw in side views. The actor transform mirrors left-facing poses.
        const WOODLAND_GRIP = {
            idle_down:  [[-3, 0], [-3, -2]],
            walk_down:  [[-2, 0], [-4, 1], [-3, -2], [-5, 1]],
            atk_down:   [[-2, 1], [2, -1], [-1, 2], [3, 5], [1, 3]],
            idle_right: [[2, 0], [2, 0]],
            walk_right: [[4, -1], [-3, 4], [1, -1], [1, 1]],
            atk_right:  [[0, 8], [-1, 4], [6, 1], [4, 0], [0, -1]],
            idle_up:    [[0, 1], [0, -1]],
            walk_up:    [[0, -1], [0, 3], [-1, 1], [2, 3]],
            atk_up:     [[0, 0], [0, 0], [0, 0], [0, 0], [-2, 3]]
        };

        var Renderer = Class.extend({
            init: function(game, canvas, background, foreground) {
                this.game = game;
    
                // Keep the backend and lighting policy fixed for the lifetime of these canvases.
                this.lowGraphics = !game.compareRenderers && !game.forceOriginalRenderer && game.app.settings.getLowGraphics();
                const tryWebGPU = !this.lowGraphics && !game.forceOriginalRenderer && !!globalThis.navigator?.gpu;
                this.context = !tryWebGPU && canvas?.getContext ? canvas.getContext('2d') : null;
                this.foreground = !tryWebGPU && foreground?.getContext ? foreground.getContext('2d') : null;
    
                this.background = background;
    
                this.canvas = canvas;
                this.backcanvas = background;
                this.forecanvas = foreground;
                this.cursorController = new CursorController(document.getElementById('canvas'));
    
                this.initFPS();
                this.tilesize = 16;
    
                this.upscaledRendering = true;
                this.supportsSilhouettes = true;
                this.worker = new Worker("js/renderer-webworker.js");
                this.extensionData = {};
    
                this.lastTime = new Date();
                this.frameCount = 0;
                this.maxFPS = this.FPS;
                this.realFPS = 0;
                this.frameTime = 1000 / this.FPS;
                this.isDebugInfoVisible = false;
    
                this.animatedTileCount = 0;
                this.highTileCount = 0;
    
                this.syncedLights = false;
    
                this.tablet = Detect.isTablet(window.innerWidth);
    
                this.fixFlickeringTimer = new Timer(100);
    
                // Only the presentation surface belongs to the page. Allocate
                // native art and high-resolution text layers inside the worker.
                const output = background.transferControlToOffscreen();
                // Safari's worker refresh callbacks drift independently of display
                // refreshes. The worker still owns the frame cap and recovery timer.
                const init = {type: 'initRenderer', canvas: output, visible: !document.hidden, pageRefresh: Detect.isSafari()};
                if (game.compareRenderers) init.compareRenderers = true;
                // A canvas cannot change context type. Keep the original surface
                // available until the worker has presented its first WebGPU frame.
                if (tryWebGPU) {
                    const surface = document.createElement('canvas');
                    surface.id = 'webgpu-world';
                    surface.style.cssText = 'width:100%;height:100%;visibility:hidden;pointer-events:none';
                    try {
                        const nativeCanvas = surface.transferControlToOffscreen();
                        background.after(surface);
                        this.worker.postMessage({...init, nativeCanvas}, [output, nativeCanvas]);
                        this.webgpu = {surface, enabled: true, ready: false};
                    } catch (error) {
                        surface.remove();
                        this.webgpu = {enabled: false, error: error.message};
                    }
                } else if (game.compareRenderers) {
                    this.webgpu = {enabled: false, error: 'WebGPU is unavailable in this browser'};
                }
                if (!this.webgpu?.surface) this.worker.postMessage(init, [output]);
                document.addEventListener('visibilitychange', () => {
                    this.worker.postMessage({type: 'visibility', visible: !document.hidden});
                });

                this.rescale(this.getScaleFactor());
    
                const self = this;
                let pendingRefresh;
                this.worker.addEventListener("message", (e) => {
                    if (self.webgpu && e.data.type === 'gpuReady') {
                        self.webgpu.ready = true;
                    } else if (self.webgpu && e.data.type === 'renderBackend') {
                        const native = e.data.backend === 'webgpu';
                        self.webgpu.backend = e.data.backend;
                        if (self.webgpu.surface) self.webgpu.surface.style.visibility = native ? 'visible' : 'hidden';
                        canvas.style.visibility = native ? 'hidden' : 'visible';
                    } else if (self.webgpu && e.data.type === 'gpuUnavailable') {
                        self.webgpu.enabled = self.webgpu.ready = false;
                        self.webgpu.error = e.data.message;
                    } else if (e.data.type === "rendered") {
                        if (e.data.panelShadow) {
                            const style = document.body.style;
                            style.setProperty('--panel-shadow-x', e.data.panelShadow.x + 'px');
                            style.setProperty('--panel-shadow-y', e.data.panelShadow.y + 'px');
                        }
                        const started = pendingRefresh?.started;
                        pendingRefresh = undefined;
                        if (!started) self.game.tick();
                    } else if (e.data.type === 'requestRefresh') {
                        // Prepare at most one packet while WebGL finishes the
                        // preceding draw. A timer acknowledgement retires the
                        // request even if its display callback arrives later.
                        const request = {started: false};
                        pendingRefresh = request;
                        requestAnimationFrame(time => {
                            const stamp = performance.timeOrigin + time;
                            self.worker.postMessage({type: 'pageRefresh', time: stamp});
                            if (pendingRefresh === request && e.data.earliest !== undefined && stamp - e.data.origin >= e.data.earliest) {
                                request.started = true;
                                self.game.tick();
                            }
                        });
                    } else if (e.data.type === 'tilesetReady') {
                        self.handleTilesetReady(e.data);
                    } else if (e.data.type === 'snowCover') {
                        self.game.snowCover = e.data.cover;
                    } else if (e.data.type === 'rainfall') {
                        self.game.rainfall = e.data.rain;
                    } else if (e.data.type === 'thunder') {
                        self.game.audioManager?.playThunder(e.data);
                    }
                });
            },
    
            // Features register worker modules and send their own serialisable data.
            registerExtension: function(module) {
                if (!/^[a-z][a-z0-9-]*-worker\.js$/.test(module)) throw new Error('Invalid renderer extension module');
                this.worker.postMessage({type: 'registerExtension', module});
            },

            setExtensionData: function(id, data) {
                if (data == null) delete this.extensionData[id];
                else this.extensionData[id] = data;
            },

            getWidth: function() {
                return this.canvas.width;
            },
    
            getHeight: function() {
                return this.canvas.height;
            },

            getCanvasPosition: function(x, y) {
                return {
                    x: (x - this.camera.x) * this.scale,
                    y: (y - this.camera.y) * this.scale
                };
            },

            getScreenPosition: function(x, y) {
                const bounds = this.canvas.getBoundingClientRect();
                const position = this.getCanvasPosition(x, y);
                return {
                    x: bounds.left + position.x * bounds.width / this.canvas.width,
                    y: bounds.top + position.y * bounds.height / this.canvas.height
                };
            },
    
            setTileset: function(tileset) {
                this.tilesetLoad?.reject(new Error('Tileset replaced'));
                this.tileset = tileset;
                this.staticTileData = null;
                const requestId = this.tilesetRequestId = (this.tilesetRequestId || 0) + 1;
                const load = {requestId};
                load.promise = new Promise((resolve, reject) => {
                    load.resolve = resolve;
                    load.reject = reject;
                });
                // A failed decode can precede the wait for the first frame.
                load.promise.catch(() => {});
                this.tilesetLoad = load;
                this.worker.postMessage({type: "setTileset", src: tileset.src, requestId});
            },

            whenTilesetReady: function() {
                return this.tilesetLoad?.promise || Promise.resolve(this.tileset);
            },

            whenNextFrameDrawn: function() {
                // A regular 'rendered' tick can also mean the worker skipped drawing
                // while assets were loading. Wait for a composite after this request.
                const {port1, port2} = new MessageChannel();
                return new Promise((resolve, reject) => {
                    const timer = setTimeout(() => {
                        port1.close();
                        reject(new Error('Timed out waiting for a rendered frame'));
                    }, 20000);
                    port1.onmessage = () => {
                        clearTimeout(timer);
                        port1.close();
                        resolve();
                    };
                    this.worker.postMessage({type: 'notifyOnDraw'}, [port2]);
                });
            },

            captureWorldPhoto: function(mapId, longExposure = false) {
                const {port1, port2} = new MessageChannel();
                const timeout = 4000;
                const focus = this.mobile && this.scale > 1 && this.game.photoFocus?.();
                if (focus) this.photoView = {mapId, focus};
                let timer;
                return new Promise((resolve, reject) => {
                    timer = setTimeout(() => reject(new Error('Timed out waiting for a world photo')), timeout);
                    port1.onmessage = ({data}) => {
                        if (data) resolve(data);
                        else reject(new Error('World photo unavailable'));
                    };
                    port1.onmessageerror = () => reject(new Error('World photo transfer failed'));
                    this.worker.postMessage({type: 'captureWorldPhoto', mapId, longExposure,
                        trackSubjects: this.game.client?.supportsPhotoQuests, expiresAt: Date.now() + timeout}, [port2]);
                }).finally(() => {
                    if (this.photoView?.focus === focus) this.photoView = null;
                    clearTimeout(timer);
                    port1.close();
                });
            },

            handleTilesetReady: function(data) {
                const load = this.tilesetLoad;
                if (!load || load.requestId !== data.requestId) return;
                if (data.error) load.reject(new Error(data.error));
                else load.resolve(this.tileset);
            },
    
            getScaleFactor: function() {
                var w = window.innerWidth,
                    h = window.innerHeight,
                    scale;
    
                this.mobile = false;
    
                if(w <= 1000) {
                    scale = 2;
                    this.mobile = true;
                }
                else if(w <= 1500 || h <= 870) {
                    scale = 2;
                }
                else {
                    scale = 3;
                }
    
                return scale;
            },
    
            // A wide shot fits the desktop grid into the existing mobile canvas
            // at native pixel size. Keep HUD layout and pointer coordinates intact.
            setWideView: function(enabled) {
                if (!!this.wideView === enabled) return;
                this.wideView = enabled;
                if (this.mobile) this.rescale();
            },

            getCameraMode: function() {
                if (this.mobile) return 'standard';
                return this.cameraMode ?? this.game.app?.settings?.getCameraMode?.() ?? 'smooth';
            },

            rescale: function(factor) {
                const displayScale = this.getScaleFactor();
                this.scale = displayScale;
                // Native fullscreen can reset page zoom. Keep a wide shot in
                // landscape even when the phone now uses the 480px canvas.
                const landscape = this.viewportHeight && window.innerWidth > window.innerHeight;
                if (this.mobile && (this.wideView || landscape)) this.scale = 1;
                if (this.getCameraMode() === 'wide') this.scale--;
                // Fit more tiles in the same canvas when drawing smaller sprites.
                this.gridZoom = displayScale / this.scale;
    
                this.createCamera();
    
                if (this.context) this.context.imageSmoothingEnabled = false;
                this.background.imageSmoothingEnabled  = false;
                if (this.foreground) this.foreground.imageSmoothingEnabled = false;
    
                this.initFont();
                this.initFPS();
    
                if(!this.upscaledRendering && this.game.map && this.game.map.tilesets) {
                    this.setTileset(this.game.map.tilesets[this.scale - 1]);
                }
                if(this.game.renderer && this.game.spritesets) {
                    this.game.setSpriteScale(this.scale);
                }
            },
    
            createCamera: function() {
                if (this.camera) {
                    this.camera.rescale();
                } else {
                    this.camera = new Camera(this);
                }
    
                var width = this.camera.gridW * this.tilesize * this.scale,
                    height = this.viewportHeight || this.camera.gridH * this.tilesize * this.scale;
                // Setting canvas dimensions clears every layer, even when unchanged.
                if (this.canvasSizeInitialized && this.canvas.width === width && this.canvas.height === height) return;
                this.canvas.width = width;
                this.canvas.height = height;
                console.debug("#entities set to "+this.canvas.width+" x "+this.canvas.height);
    
                this.worker.postMessage({type: "setCanvasSize", width: this.canvas.width, height: this.canvas.height});
                this.canvasSizeInitialized = true;
                console.debug("#background set to "+this.backcanvas.width+" x "+this.backcanvas.height);
    
                this.forecanvas.width = this.canvas.width;
                this.forecanvas.height = this.canvas.height;
                console.debug("#foreground set to "+this.forecanvas.width+" x "+this.forecanvas.height);
            },
    
            initFPS: function() {
                this.FPS = 60;
            },
    
            initFont: function() {
                var fontsize;
    
                switch(this.scale) {
                    case 1:
                        fontsize = 10; break;
                    case 2:
                        fontsize = Detect.isWindows() ? 10 : 13; break;
                    case 3:
                        fontsize = 20;
                }
                this.setFontSize(fontsize);
            },
    
            setFontSize: function(size) {
                var font = size+"px GraphicPixel";
    
                if (this.context) this.context.font = font;
                this.background.font = font;
            },
    
            drawCellRect: function(x, y, color) {
                if (this.gpuOverlay) {
                    this.gpuOverlay.push({outline: color, dx: x + 2, dy: y + 2, size: this.tilesize * this.scale - 4});
                    return;
                }
                this.context.save();
                this.context.lineWidth = 2*this.scale;
                this.context.strokeStyle = color;
                this.context.translate(x+2, y+2);
                this.context.strokeRect(0, 0, (this.tilesize * this.scale) - 4, (this.tilesize * this.scale) - 4);
                this.context.restore();
            },
    
            drawCellHighlight: function(x, y, color) {
                var s = this.scale,
                    ts = this.tilesize,
                    tx = x * ts * s,
                    ty = y * ts * s;
    
                this.drawCellRect(tx, ty, color);
            },
    
            drawTargetCell: function() {
                var mouse = this.game.getMouseGridPosition();
    
                if( this.game.targetCellVisible
                    && !(mouse.x === this.game.selectedX && mouse.y === this.game.selectedY)
                    && this.game.app.settings.getHighlightTargetTiles()
                    ) {
                    this.drawCellHighlight(mouse.x, mouse.y, this.game.targetColor);
                }
            },
    
            drawAttackTargetCell: function() {
                var mouse = this.game.getMouseGridPosition(),
                    entity = this.game.getEntityAt(mouse.x, mouse.y),
                    s = this.scale;
    
                if(entity) {
                    this.drawCellRect(entity.x * s, entity.y * s, "rgba(255, 0, 0, 0.5)");
                }
            },
    
            drawOccupiedCells: function() {
                var positions = this.game.entityGrid;
    
                if(positions) {
                    for(var i=0; i < positions.length; i += 1) {
                        for(var j=0; j < positions[i].length; j += 1) {
                            if(!_.isNull(positions[i][j])) {
                                this.drawCellHighlight(i, j, "rgba(50, 50, 255, 0.5)");
                            }
                        }
                    }
                }
            },
    
            drawPathingCells: function() {
                var grid = this.game.pathingGrid;
    
                if(grid && this.game.debugPathing) {
                    for(var y=0; y < grid.length; y += 1) {
                        for(var x=0; x < grid[y].length; x += 1) {
                            if(grid[y][x] !== 0 && this.game.camera.isVisiblePosition(x, y)) {
                                this.drawCellHighlight(x, y, "rgba(50, 50, 255, 0.5)");
                            }
                        }
                    }
                }
            },
    
            drawSelectedCell: function() {
                if (this.game.keyboardMovement === true) {
                    return;
                }
                var sprite = this.game.cursors["target"],
                    anim = this.game.targetAnimation,
                    os = this.upscaledRendering ? 1 : this.scale,
                    ds = this.upscaledRendering ? this.scale : 1;
    
                if(this.game.selectedCellVisible) {
                    if(sprite && anim) {
                        var	frame = anim.currentFrame,
                            s = this.scale,
                            x = frame.x * os,
                            y = frame.y * os,
                            w = sprite.width * os,
                            h = sprite.height * os,
                            ts = 16,
                            dx = this.game.selectedX * ts * s,
                            dy = this.game.selectedY * ts * s,
                            dw = w * ds,
                            dh = h * ds;
    
                        if (this.gpuOverlay) {
                            this.gpuOverlay.push({target: true, x, y, w, h, dx, dy, dw, dh});
                            return;
                        }
                        this.context.save();
                        this.context.translate(dx, dy);
                        this.context.drawImage(sprite.image, x, y, w, h, 0, 0, dw, dh);
                        this.context.restore();
                    }
                }
            },
    
            clearScaledRect: function(ctx, x, y, w, h) {
                var s = this.scale;
    
                ctx.clearRect(x * s, y * s, w * s, h * s);
            },
    
            drawCursor: function() {
                var mx = this.game.mouse.x,
                    my = this.game.mouse.y,
                    s = this.scale,
                    os = this.upscaledRendering ? 1 : this.scale;
    
                return {"type": "render", id: "aboveLight", mx: mx, my: my, s: s, os: os, cursor : true, name: this.game.currentCursorName};
            },
    
            drawScaledImage: function(ctx, image, x, y, w, h, dx, dy, colorShift = null) {
                var s = this.upscaledRendering ? 1 : this.scale;
    
                // Validate required arguments
                [x, y, w, h, dx, dy].forEach((arg) => {
                    if (arg === undefined || isNaN(arg) || arg === null || arg < 0) {
                        console.error("x:" + x + " y:" + y + " w:" + w + " h:" + h + " dx:" + dx + " dy:" + dy, true);
                        throw new Error("A problem occurred when trying to draw on the canvas");
                    }
                });
    
                let sx = x * s;
                let sy = y * s;
                let sw = w * s;
                let sh = h * s;
                let dxs = dx * this.scale;
                let dys = dy * this.scale;
                let dw = w * this.scale;
                let dh = h * this.scale;
    
                if (colorShift) {
                    // Create an offscreen canvas
                    const offscreenCanvas = document.createElement('canvas');
                    offscreenCanvas.width = dw;
                    offscreenCanvas.height = dh;
                    const offscreenCtx = offscreenCanvas.getContext('2d');
    
                    // Clear the offscreen canvas before drawing
                    offscreenCtx.clearRect(0, 0, dw, dh);
                    offscreenCtx.drawImage(image, sx, sy, sw, sh, 0, 0, dw, dh);
    
                    if (colorShift) {
                        let imageData = offscreenCtx.getImageData(0, 0, dw, dh);
                        imageData = this.applyColorShift(imageData, colorShift);
                        offscreenCtx.putImageData(imageData, 0, 0);
                    }
    
                    // Draw the scaled image from the offscreen canvas to the main canvas
                    ctx.drawImage(offscreenCanvas, 0, 0, dw, dh, dxs, dys, dw, dh);
                } else {
                    ctx.drawImage(image, sx, sy, sw, sh, dxs, dys, dw, dh);
                }
            },
    
            applyColorShift: function(imageData, colorShift) {
                const { colorDifference, progress } = colorShift;
                const data = imageData.data;
    
                for (let i = 0; i < data.length; i += 4) {
                    data[i] = Math.min(255, Math.max(0, data[i] + Math.round(colorDifference.r * progress))); // Red
                    data[i + 1] = Math.min(255, Math.max(0, data[i + 1] + Math.round(colorDifference.g * progress))); // Green
                    data[i + 2] = Math.min(255, Math.max(0, data[i + 2] + Math.round(colorDifference.b * progress))); // Blue
                    //data[i + 3] = data[i + 3]; // Alpha remains the same as the original
                }
    
                return imageData;
            },
    
            drawTile: function(ctx, tileid, tileset, setW, setH, gridW, cellid, scale, slideOffsetX, slideOffsetY, colorShift = null) {
                if (tileid !== -1) { // -1 when tile is empty in Tiled. Don't attempt to draw it.
                    const tileX = getX(tileid + 1, (setW / scale), slideOffsetX) * this.tilesize;
                    const tileY = getY(tileid + 1, (setW / scale), (setH / scale), slideOffsetY) * this.tilesize;
                    const destX = getX(cellid + 1, gridW) * this.tilesize;
                    const destY = Math.floor(cellid / gridW) * this.tilesize;
    
                    if (this.gpuOverlay) {
                        const size = this.tilesize * this.scale;
                        this.gpuOverlay.push({x: tileX, y: tileY, w: this.tilesize, h: this.tilesize,
                            dx: destX * this.scale, dy: destY * this.scale, dw: size, dh: size, colorShift});
                        return;
                    }
                    this.drawScaledImage(ctx, tileset, tileX, tileY, this.tilesize, this.tilesize, destX, destY, colorShift);
                }
            },
    
            clearTile: function(ctx, gridW, cellid) {
                var s = this.scale,
                    ts = this.tilesize,
                    x = getX(cellid + 1, gridW) * ts * s,
                    y = Math.floor(cellid / gridW) * ts * s,
                    w = ts * s,
                    h = w;
    
                ctx.beginPath();
                ctx.fillStyle = "rgba(0, 0, 0, 255)";
                ctx.fillRect(x, y, h, w);
                ctx.stroke();
            },
    
            drawEntity: function(entity, pose) {
                pose = entity.surfPose || pose || this.game.band?.poseFor(entity);
                const worldX = pose?.x ?? entity.x, worldY = pose?.y ?? entity.y;
                const projectedAnimation = pose?.animation;
                const orientation = projectedAnimation ? pose.orientation : entity.orientation;
                const flipSpriteX = projectedAnimation ? orientation === Types.Orientations.LEFT : entity.flipSpriteX;
                const flipSpriteY = !projectedAnimation && entity.flipSpriteY;
                let textData = undefined;
                let entityData = {drawData: [], depthY: worldY + this.tilesize, groundEffect: Types.isFieldEffect(entity.kind)};
                if (this.game.client?.supportsPhotoQuests && (entity instanceof Npc || Types.isMob(entity.kind) || entity === this.game.player)) {
                    entityData.photoActor = {id: String(entity.id), x: worldX + 8, y: worldY + 4};
                }
    
                const brew = this.game.brewActors?.[entity.id];
                const brewing = brew && entity instanceof Player && !entity.isDead && !entity.isDying && brew.expiresAt > Date.now();
                const costume = brewing && (!pose || pose.keepCostume) && !entity.invincible && brew.costume;
                const suit = costume?.sprite && this.game.sprites[costume.sprite];
                const anim = projectedAnimation || entity.currentAnimation;
                const suitAnimation = suit?.isLoaded && suit.animationData?.[anim?.name?.replace('_left', '_right')];
                var sprite = suitAnimation ? suit : entity.sprite,
                    shadow = this.game.shadows["small"],
                    os = this.upscaledRendering ? 1 : this.scale,
                    ds = this.upscaledRendering ? this.scale : 1;
                const groundOffsetY = sprite?.groundOffsetY || 0;
                // The worker verifies the sprite's fixed ground anchor separately from animated lift.
                const motion = !pose && this.game.worldFx?.motion?.get(entity);
                if (motion?.height || pose?.airborne || entity.surfPose || (entity.path && entity.path === entity.glidePath)) {
                    entityData.skipFootprints = true;
                }
                const offsetY = groundOffsetY - (motion?.height || 0) + (pose?.sink || 0);
                if (sprite?.groundAnchorSpriteName) {
                    entityData.bodySpriteName = sprite.groundAnchorSpriteName;
                    entityData.groundOffsetY = groundOffsetY;
                }
    
                if(anim && sprite) {
                    const healthTargetId = this.game.combatPrototype?.getHealthTargetId() ?? this.game.player?.target?.id;
                    if (this.game.app?.settings?.getMobHealthBarsEnabled?.() !== false && entity instanceof Mob && entity.id === healthTargetId && !entity.isDead && entity.id !== this.game.combatPrototype?.state?.mob?.id) {
                        entityData.healthBar = {id:entity.id,x:entity.x+8,y:entity.y+sprite.offsetY+offsetY+3,
                            hp:entity.hitPoints,maxHp:entity.maxHitPoints};
                    }
                    const frozenFrame = !projectedAnimation && this.game.combatFeedback?.hitFeel?.pose(entity, anim, this.game.currentTime);
                    const poseIndex = suitAnimation && anim.currentFrame.index % suitAnimation.length;
                    let frame = suitAnimation ? {index: poseIndex, x: poseIndex * sprite.width, y: suitAnimation.row * sprite.height} :
                            frozenFrame || anim.currentFrame,
                        s = this.scale,
                        x = frame.x * os,
                        y = frame.y * os,
                        w = sprite.width * os,
                        h = sprite.height * os,
                        ox = sprite.offsetX * s,
                        oy = sprite.offsetY * s,
                        dx = worldX * s,
                        dy = worldY * s,
                        dw = w * ds,
                        dh = h * ds,
                        a = entity.angle;
    
                    const dissolve = pose?.dissolve || entity.pixelDissolve;
                    if (dissolve) {
                        const progress = Math.max(0, Math.min(1, (this.game.currentTime - dissolve.startedAt) / dissolve.duration));
                        const visible = dissolve.incoming ? progress : 1 - progress;
                        if (this.game.app.settings.getReducedMotion()) entityData.globalAlpha = visible;
                        else entityData.dissolve = {visible, pixelSize: s, scatter: !dissolve.incoming};
                        if (dissolve === entity.pixelDissolve && dissolve.incoming && progress === 1) entity.pixelDissolve = null;
                    }

                    if (costume?.opacity && !dissolve) entityData.globalAlpha = costume.opacity;
                    if(entity.isFading && !dissolve) {
                        entityData.globalAlpha = entity.fadingAlpha;
                    }
    
                    if(!pose && !dissolve && !(entity instanceof Mob && (entity.nameless || (entity.isFriendly && !entity.exitingCombat)))) { // friendly mobs render nameless by default, make sure mob is actually friendly and not just exiting combat
                        textData = this.drawEntityName(entity, sprite.offsetY + offsetY, offsetY);
                        if (entityData.bodySpriteName) {
                            for (const text of textData) {
                                text.bodySpriteName = entityData.bodySpriteName;
                                text.groundOffsetY = groundOffsetY;
                            }
                        }
                    }
    
                    if(flipSpriteX) {
                        entityData.translateX = dx + this.tilesize*s;
                        entityData.translateY = dy;
                        entityData.scaleX = -1;
                        entityData.scaleY = 1;
                    }
                    else if(flipSpriteY) {
                        entityData.translateX = dx;
                        entityData.translateY = dy + dh;
                        entityData.scaleX = 1;
                        entityData.scaleY = -1;
                    }
                    else {
                        entityData.translateX = dx;
                        entityData.translateY = dy;
                    }
    
                    const canHoldItem = !suitAnimation && !pose?.hideItem && !entity.surfPose && entity instanceof Character && (!entity.isDead || entity.pixelDissolve) && entity.canHoldWeapon !== false;
                    const itemName = canHoldItem && (entity.actionToolName || (entity.hasWeapon() && entity.getWeaponName()));
                    const item = itemName && this.game.sprites[itemName];
                    const itemAnimations = item?.animationData;
                    const itemAnimation = itemAnimations?.[anim.name] || itemAnimations?.idle ||
                        (projectedAnimation && anim.name === 'idle_left' ? itemAnimations?.idle_right : null);
                    const itemBehindBody = item && orientation === Types.Orientations.UP && !Types.alwaysOnTop(itemName);
                    const heldItem = itemAnimation && {
                        id: item.id, spriteName: itemName,
                        sx: item.width * (frame.index % itemAnimation.length) * os,
                        sy: item.height * itemAnimation.row * os,
                        sW: item.width * os, sH: item.height * os,
                        dx: item.offsetX * ds, dy: item.offsetY * ds,
                        dW: item.width * os * ds, dH: item.height * os * ds
                    };

                    if (heldItem && sprite.weaponGrip === 'woodland' && !entity.actionToolName &&
                        Types.getTypeFromString(itemName) === 'weapon') {
                        const poseName = anim.name === 'idle_left' ? 'idle_right' : anim.name;
                        const grip = WOODLAND_GRIP[poseName]?.[frame.index];
                        if (grip) {
                            heldItem.dx += grip[0] * s;
                            heldItem.dy += grip[1] * s;
                        }
                    }

                    if(entity.isVisible()) {
                        if (entity === this.game.player && !entity.isDead && !entity.isDying) {
                            entityData.localPlayer = {x: worldX, y: worldY + offsetY};
                        }
                        if (brewing) entityData.brewActor = {id: entity.id, x: worldX, y: worldY + offsetY};
                        const hasContactShadow = !pose?.airborne && !entity.surfPose && entity.hasShadow();
                        if(hasContactShadow) {
                            entityData.drawData.push({
                                "id": shadow.id,
                                "spriteName": "shadow16",
                                "sx": 0,
                                "sy": 0,
                                "sW": shadow.width * os,
                                "sH": shadow.height * os,
                                "dx": entity.shadowOffsetX * s,
                                "dy": entity.shadowOffsetY * s,
                                "dW": shadow.width * os * ds,
                                "dH": shadow.height * os * ds,
                                "lift": motion?.height || 0
                            });
                        }
    
    
                        if (heldItem && itemBehindBody) entityData.drawData.push(heldItem);

                        // Airborne actors keep their contact shadow on the tile, including under point lights.
                        const castsBodyShadow = !motion && !a && !entity.isDead &&
                            (entity instanceof Character ? hasContactShadow : Types.isChest(entity.kind) && sprite.hasShadow !== false);
                        const shadowBody = entity === this.game.player ? 'player' : entity instanceof Player ? 'remotePlayer' : 'scenery';
                        entityData.drawData.push({
                            "id": sprite.id,
                            "spriteName": sprite.name,
                            ...(castsBodyShadow ? {shadowBody} : {}),
                            // Breathing changes the visible frame while the standing body keeps its footprint.
                            ...(castsBodyShadow && entity instanceof Player && anim.name?.startsWith('idle') ? {shadowSx: 0} : {}),
                            "sx": x,
                            "sy": y,
                            "sW": w,
                            "sH": h,
                            "dx": ox,
                            "dy": oy,
                            "dW": dw,
                            "dH": dh,
                            "a": a
                        });
    
                        if(entity instanceof Item && !entity.nosparks && (entity.kind !== Types.Entities.CAKE || entity.nosparks === false)) {
                            let sparks = this.game.sprites["sparks"],
                                anim = this.game.sparksAnimation,
                                frame = anim.currentFrame,
                                sx = sparks.width * frame.index * os,
                                sy = sparks.height * anim.row * os,
                                sw = sparks.width * os,
                                sh = sparks.width * os;
    
                            entityData.drawData.push({
                                "id": sparks.id,
                                "spriteName": "sparks",
                                "sx": sx,
                                "sy": sy,
                                "sW": sw,
                                "sH": sh,
                                "dx": sparks.offsetX * ds,
                                "dy": sparks.offsetY * ds,
                                "dW": sw * ds,
                                "dH": sh * ds
                            });
                        }
                    }
    
                    if (heldItem && !itemBehindBody) entityData.drawData.push(heldItem);

                    if (entity instanceof Npc) {
                       if(entity.showIndicator) {
                           let indicator = this.game.sprites["indicator"],
                               anim = this.game.indicatorAnimation,
                               frame = anim.currentFrame,
                               sx = indicator.width * frame.index * os,
                               sy = indicator.height * anim.row * os,
                               sw = indicator.width * os,
                               sh = indicator.width * os;
    
                           entityData.drawData.push({
                               "id": indicator.id,
                               "spriteName": "indicator",
                               "renderAbove": true,
                               "sx": sx,
                               "sy": sy,
                               "sW": sw,
                               "sH": sh,
                               "dx": indicator.offsetX * ds,
                               "dy": indicator.offsetY * ds,
                               "dW": sw * ds,
                               "dH": sh * ds
                           });
                       }
                    }
                }
                // Align the visible actor and attachments without moving its ground footprint.
                if (offsetY) {
                    const dy = offsetY * this.scale * (entityData.scaleY === -1 ? -1 : 1);
                    for (const draw of entityData.drawData) {
                        if (draw.spriteName !== 'shadow16') draw.dy += dy;
                    }
                }
                if (entity instanceof Character) {
                    const recoil = this.game.combatFeedback?.getOffset(entity, this.game.currentTime);
                    if (recoil && (recoil.x || recoil.y)) {
                        for (const draw of entityData.drawData) {
                            if (draw.spriteName === 'shadow16' || draw.renderAbove) continue;
                            draw.dx += recoil.x * this.scale * (flipSpriteX ? -1 : 1);
                            draw.dy += recoil.y * this.scale * (flipSpriteY ? -1 : 1);
                        }
                    }
                }
                this.game.worldFx?.decorate?.(entity, entityData, this.scale);
                this.game.combatFeedback?.hitFeel?.decorate(entity, entityData, this.scale, this.game.currentTime);
                const water = this.game.map?.waterSurfaces;
                if (water && !pose?.airborne && !entity.surfPose && entity instanceof Character && anim && sprite && entity.isVisible() && !entity.isDead && !entityData.groundEffect) {
                    const x = worldX + 8, y = worldY + 15;
                    // Use the authored pose even while the mob is highlighted or hurt.
                    const waterPose = entity instanceof Mob ? (entity.normalSprite || sprite).waterPose : undefined;
                    const swimmer = entity instanceof Player || (entity instanceof Mob && waterPose !== 'airborne');
                    const mirror = this.game.map.waterReflections.reflectsActor(x, y);
                    if (mirror) entityData.waterMirror = true;
                    if (swimmer || mirror) {
                        entityData.waterX = x;
                        entityData.waterY = y;
                    }
                    if (swimmer) {
                        entityData.waterActor = entity.id;
                        const wet = water.sample(x, y);
                        if (wet) {
                            entityData.waterArea = wet.area.id;
                            if (waterPose !== 'surface') {
                                entityData.immersion = wet.depth;
                                entityData.waterBody = sprite.name;
                            }
                        }
                    }
                }
                return [textData, entityData];
            },
    
            drawEntities: function(dirtyOnly) {
                let textData = [];
                let entities = [];
    
                var self = this;
                const player = this.game.player;
                const dive = this.game.arcadeSession?.scene ? null : this.game.cliffDive;
                const divers = dive?.activeActors;
                const projections = divers || this.playerRenderPose ? new Map() : null;
                if (divers) {
                    for (const actor of divers) {
                        const pose = dive.poseFor(actor);
                        if (pose) projections.set(actor, pose);
                    }
                }
                if (this.playerRenderPose && player) projections.set(player, this.playerRenderPose);

                function handleDrawingEntity(entity) {
                    let stuckEntity = entity.lastUpdate !== undefined ? self.game.currentTime - entity.lastUpdate > 1000 : false;
                    if (stuckEntity) {
                        self.game.unregisterEntityPosition(entity);
                        return;
                    }
                    if(entity.isLoaded) {
                        let [newTextData, entityData] = self.drawEntity(entity, projections?.get(entity));
                        if (newTextData !== undefined) {
                            textData = textData.concat(newTextData);
                        }
    
                        if (entityData !== undefined) {
                            entities.push(entityData);
                        }
                    }
                }
    
                let drawAfter =[];
    
                if (!this.game.arcadeSession?.scene) this.game.forEachVisibleEntityByDepth(function(entity){
                    if (projections?.has(entity)) return;
                    if (Types.isFieldEffect(entity.kind)) { //draw FieldEffects first
                        handleDrawingEntity(entity);
                    } else {
                        drawAfter.push(entity); //push the other entities to draw next
                    }
                });
    
                // A diver's landing tile can already be outside the camera at takeoff.
                if (projections) for (const [actor, pose] of projections) {
                    if (pose.hidden) continue;
                    const index = drawAfter.findIndex(entity => (projections.get(entity)?.y ?? entity.y) > pose.y);
                    drawAfter.splice(index < 0 ? drawAfter.length : index, 0, actor);
                }
                drawAfter.forEach((entity) => handleDrawingEntity(entity));
                return [textData, entities];
            },
    
            clearDirtyRect: function(r) {
                this.context?.clearRect(r.x, r.y, r.w, r.h);
            },
    
            clearDirtyRects: function() {
                var self = this,
                    count = 0;
    
                this.game.forEachVisibleEntityByDepth(function(entity) {
                    if(entity.isDirty && entity.oldDirtyRect) {
                        self.clearDirtyRect(entity.oldDirtyRect);
                        count += 1;
                    }
                });
    
                let animatedTileUpdate = function(tile) {
                    if(tile.isDirty) {
                        self.clearDirtyRect(tile.dirtyRect);
                        count += 1;
                    }
                }
                this.game.forEachAnimatedTile(animatedTileUpdate);
                this.game.forEachHighAnimatedTile(animatedTileUpdate);
    
                if(this.game.clearTarget && this.lastTargetPos) {
                    var last = this.lastTargetPos;
                        rect = this.getTargetBoundingRect(last.x, last.y);
    
                    this.clearDirtyRect(rect);
                    this.game.clearTarget = false;
                    count += 1;
                }
    
                if(count > 0) {
                    //console.debug("count:"+count);
                }
            },
    
            getEntityBoundingRect: function(entity) {
                var rect = {},
                    s = this.scale,
                    spr;
    
                if(entity instanceof Player && entity.canHoldWeapon !== false && entity.hasWeapon()) {
                    var weapon = this.game.sprites[entity.getWeaponName()];
                    spr = weapon;
                } else {
                    spr = entity.sprite;
                }
    
                if(spr) {
                    const offsetX = entity.flipSpriteX ? this.tilesize - spr.offsetX - spr.width : spr.offsetX;
                    rect.x = (entity.x + offsetX - this.camera.x) * s;
                    const lift = this.game.worldFx?.lift?.(entity) || 0;
                    rect.y = (entity.y + spr.offsetY + (entity.sprite?.groundOffsetY || 0) - lift - this.camera.y) * s;
                    rect.w = spr.width * s;
                    rect.h = spr.height * s;
                    rect.left = rect.x;
                    rect.right = rect.x + rect.w;
                    rect.top = rect.y;
                    rect.bottom = rect.y + rect.h;
                }
                return rect;
            },
    
            getTileBoundingRect: function(tile) {
                var rect = {},
                    gridW = this.game.map.width,
                    s = this.scale,
                    ts = this.tilesize,
                    cellid = tile.index;
    
                rect.x = ((getX(cellid + 1, gridW) * ts) - this.camera.x) * s;
                rect.y = ((Math.floor(cellid / gridW) * ts) - this.camera.y) * s;
                rect.w = ts * s;
                rect.h = ts * s;
                rect.left = rect.x;
                rect.right = rect.x + rect.w;
                rect.top = rect.y;
                rect.bottom = rect.y + rect.h;
    
                return rect;
            },
    
            getTargetBoundingRect: function(x, y) {
                var rect = {},
                    s = this.scale,
                    ts = this.tilesize,
                    tx = x || this.game.selectedX,
                    ty = y || this.game.selectedY;
    
                rect.x = ((tx * ts) - this.camera.x) * s;
                rect.y = ((ty * ts) - this.camera.y) * s;
                rect.w = ts * s;
                rect.h = ts * s;
                rect.left = rect.x;
                rect.right = rect.x + rect.w;
                rect.top = rect.y;
                rect.bottom = rect.y + rect.h;
    
                return rect;
            },
    
            isIntersecting: function(rect1, rect2) {
                return !((rect2.left > rect1.right) ||
                         (rect2.right < rect1.left) ||
                         (rect2.top > rect1.bottom) ||
                         (rect2.bottom < rect1.top));
            },
    
            getMobNameDistanceOpacity: function(entity) {
                // Keep relevant threats visible even when the local player is far away.
                const targetId = this.game.combatPrototype?.getHealthTargetId?.() ?? this.game.player?.target?.id;
                if (entity.id === targetId || entity.inCombat || entity.attackingMode || entity.followingMode ||
                    (Number.isFinite(entity.maxHitPoints) && Number.isFinite(entity.hitPoints) &&
                        entity.hitPoints < entity.maxHitPoints)) return 1;
                const player = this.game.player;
                // Missing world coordinates should not suppress names in previews or spectator mode.
                if (!player || !Number.isFinite(player.x) || !Number.isFinite(player.y) ||
                    !Number.isFinite(entity.x) || !Number.isFinite(entity.y)) return 1;

                const dx = entity.x - player.x, dy = entity.y - player.y;
                const distanceSquared = dx * dx + dy * dy;
                if (distanceSquared <= MOB_NAME_FADE_START * MOB_NAME_FADE_START) return 1;
                if (distanceSquared >= MOB_NAME_FADE_END * MOB_NAME_FADE_END) return 0;
                const t = (Math.sqrt(distanceSquared) - MOB_NAME_FADE_START) /
                    (MOB_NAME_FADE_END - MOB_NAME_FADE_START);
                // Smoothstep avoids a visible cutoff as the camera or enemy moves.
                return 1 - t * t * (3 - 2 * t);
            },

            drawEntityName: function(entity, oy, offsetY = entity.sprite?.groundOffsetY || 0) {
                let textData = [];
    
                if (entity.id === this.game.combatPrototype?.state?.mob?.id) return textData;
                if(entity.name && (entity instanceof Player || entity instanceof Mob)) {
                    const distanceOpacity = entity instanceof Mob ? this.getMobNameDistanceOpacity(entity) : 1;
                    if (distanceOpacity === 0) return textData;
                    let color = (entity.id === this.game.playerId) ? "#fcda5c" : this.getHpIndicatorColor(entity);
                    let opacity = (entity.id === this.game.playerId || entity.attackingMode || entity.followingMode || entity.inCombat) ? 1.0 : 0.5;
                    const contrast = entity instanceof Mob && entity.highContrastName;
                    let entityData = entity.name;
                    
                    let renderThisText = (entity.id === this.game.playerId) ? this.game.app.settings.getRenderMyText() : this.game.app.settings.getRenderText();
                    if(!renderThisText){return textData;} // if player's setting selections say don't render this, skip entity
    
                    if (entity.level !== undefined && entity.level !== null) { //currently it's null on revive, as the player doesn't get welcome message from the server
                        let level = entity.level > 0 ? entity.level : 1;
                        entityData = level + " " + entityData;
                    }                
                    textData.push({
                        "id": "text",
                        "type": "text",
                        "text": entityData,
                        "x": (entity.x + 8) * this.scale,
                        "y": (entity.y + oy) * this.scale,
                        "pixelAligned": true,
                        "centered": true,
                        "color": contrast ? CONTRAST_HP_COLORS[color] || '#fff5d5' : color,
                        "globalAlpha": (contrast ? 1 : opacity) * distanceOpacity,
                        ...(contrast ? {strokeColor: '#110e23', fontSize: [0, 10, 16, 23][this.scale]} : {})
                    });
    
                    if (entity.title !== undefined && (!(entity instanceof Player) || entity.title !== entity.name)) {
                        if (entity instanceof Player){
                            textData.push({
                                "id": "text",
                                "type": "text",
                                "text": entity.title,
                                "x": (entity.x + 8) * this.scale,
                                "y": (entity.y + entity.nameOffsetY + offsetY + 5) * this.scale,
                                "pixelAligned": true,
                                "centered": true,
                                "color": "white",
                                "title": true
                            });
                        } else {
                            textData.push({
                                "id": "text",
                                "type": "text",
                                "text": entity.title,
                                "x": (entity.x + 8) * this.scale,
                                "y": (entity.y + oy + 6) * this.scale,
                                "pixelAligned": true,
                                "centered": true,
                                "color": "orange",
                                "globalAlpha": distanceOpacity,
                                "title" : true
                            });
                        }
                    }
                }
                return textData;
            },
    
            getHpIndicatorColor: function(entity) {
                if (entity.maxHitPoints !== undefined && entity.hitPoints !== undefined) {
                    const lifePercentage = entity.hitPoints/entity.maxHitPoints * 100;
    
                    if (lifePercentage >= 95) {
                        return "green";
                    } else if (lifePercentage >= 90) {
                        return "forestgreen";
                    } else if (lifePercentage >= 80) {
                        return "greenyellow"
                    } else if (lifePercentage >= 50) {
                        return "yellow";
                    } else if (lifePercentage >= 25) {
                        return "orange";
                    } else if (lifePercentage >= 10) {
                        return "orangered";
                    } else if (lifePercentage >= 5) {
                        return "red";
                    } else if (lifePercentage >= 0) {
                        return "black";
                    }
                }
            },
    
            drawTerrain: function() {
                return this.staticTileCommand('background', this.game.visibleTerrainTiles, false);
            },

            staticTileCommand: function(id, visibleTiles, high) {
                if (!this.staticTileData) this.staticTileData = {};
                let cached = this.staticTileData[id];
                const revision = this.game.terrainRevision || 0;
                if (!cached || cached.visibleTiles !== visibleTiles || cached.revision !== revision
                    || cached.map !== this.game.map || cached.tileset !== this.tileset) {
                    cached = this.staticTileData[id] = {
                        visibleTiles, revision, map: this.game.map, tileset: this.tileset,
                        tiles: this.drawTileStages(visibleTiles || [], high, false),
                        version: this.staticTileVersion = (this.staticTileVersion || 0) + 1
                    };
                    // Retain each static layer in the worker instead of cloning its tiles every frame.
                    const walkable = high ? undefined : this.walkableTerrain(cached.tiles);
                    this.worker.postMessage({type: 'setTerrain', id, tiles: cached.tiles, revision: cached.version, walkable});
                }
                return {type: 'render', id, revision: cached.version,
                    cameraX: this.camera.x, cameraY: this.camera.y, scale: this.scale, clear: true};
            },
    
            // Only refresh the ground mask when the retained terrain changes.
            // A traversable pond or ocean tile still isn't dry land.
            walkableTerrain: function(tiles) {
                const map = this.game.map, land = new Set(), banks = new Set();
                const bankTiles = [], trim = map.waterTrim;
                const include = (cell, tile) => {
                    const x = cell % map.width, y = Math.floor(cell / map.width);
                    if (land.has(cell) || map.grid?.[y]?.[x] == null) return;
                    const water = map.renderedWater?.sample(x * 16 + 8, y * 16 + 8);
                    if (water) {
                        if (!trim || !tile || water.area.kind !== 'ocean') return;
                        const id = tile.tileid + 1;
                        if ((id >= trim.first && id <= trim.last) || trim.foreground?.has(id)) {
                            // Restore banks and vegetation in stack order over water effects.
                            banks.add(cell);
                            bankTiles.push(tile);
                        } else if (trim.overhangs?.some(([first, last]) => id >= first && id <= last)) {
                            // Snow can reach the overhang without making the channel dry.
                            banks.add(cell);
                        }
                        return;
                    }
                    // A blocked bank can expose dry ground around the obstacle.
                    // It may catch snow, but never admits a puddle or a slide.
                    if (map.grid[y][x] === 0) land.add(cell);
                    else banks.add(cell);
                };
                for (const tile of tiles) include(tile.cellid, tile);
                // Entire beaches can be one-frame tiles on the animation layer.
                // Moving props can expose soil (e.g. swaying flowers), but
                // exclude the whole tile from puddles and sliding.
                const animated = this.game.visibleAnimatedTiles || [];
                for (const tile of animated) if (tile.frames === 1) include(tile.index);
                for (const tile of animated) if (tile.frames !== 1) {
                    if (land.delete(tile.index)) banks.add(tile.index);
                }
                return {columns: map.width, cells: land, banks, bankTiles};
            },

            // Match animation snapshots to the static layer that owns their
            // viewport. Only changed poses cross the worker boundary.
            animatedTileCommand: function(id, visibleTiles, high) {
                const layer = this.staticTileData[id];
                const command = {type: 'render', id, terrainRevision: layer.version,
                    cameraX: this.camera.x, cameraY: this.camera.y, scale: this.scale, clear: false};
                const previous = layer.animation;
                const stages = this.drawTileStages([], high, true);
                const count = visibleTiles.length;
                let changed = !previous || previous.length !== count + stages.length;
                if (!changed) {
                    changed = stages.some((stage, i) => stage.tileid !== previous[count + i].tileid ||
                        stage.cellid !== previous[count + i].cellid);
                }
                const map = this.game.map;
                for (let i = 0; i < count && !changed; i++) {
                    const tile = visibleTiles[i], last = previous[i];
                    const {x, y} = tile.getCurrentOffset();
                    const shift = tile.getColorShiftForFrame();
                    changed = tile.index !== last.cellid || tile.id !== last.tileid ||
                        last.slideOffsetX !== x || last.slideOffsetY !== y ||
                        last.colorShift?.progress !== shift?.progress ||
                        last.colorShift?.colorDifference !== shift?.colorDifference;
                }
                if (changed) {
                    const setW = this.tileset.width / map.tilesize, setH = this.tileset.height / map.tilesize;
                    const tiles = visibleTiles.map(tile => {
                        const {x, y} = tile.getCurrentOffset();
                        return {tileid: tile.id, cellid: tile.index, gridW: map.width, setW, setH,
                            slideOffsetX: x, slideOffsetY: y, colorShift: tile.getColorShiftForFrame()};
                    });
                    layer.animation = command.tiles = tiles.concat(stages);
                }
                return command;
            },

            drawHighTiles: function() {
                return this.staticTileCommand('high', this.game.visibleHighTiles, true);
            },

            drawToggledLayers: function(ctx, highTile, animated) {
                if(highTile === undefined) {
                    highTile = false;
                }
                var self = this,
                    m = this.game.map,
                    visbileTiles = self.game.visibleAnimatedTiles;
                    tilesetwidth = this.tileset.width / m.tilesize;
                    tilesetheight = this.tileset.height / m.tilesize;
                    var scale = this.upscaledRendering ? 1 : this.scale;
    
                _.forEach(Object.keys(self.game.map.hiddenLayers), function(layerName) {
                    if(self.game.toggledLayers[layerName] === true) {
                        let layer = self.game.map.hiddenLayers[layerName];
                        self.game.forEachVisibleTileIndex(function(tileIndex) {
                            if(layer[tileIndex] === null || layer[tileIndex] === undefined) {
                                return;
                            }
                            if(highTile === m.isHighTile(layer[tileIndex]) && animated === m.isAnimatedTile(layer[tileIndex])) {
                                let tile = visbileTiles.find(t => t.id === layer[tileIndex] - 1);
                                let slideOffset = tile ? tile.getCurrentOffset() : { x: 0, y: 0 };
                                let colorShift = tile ? tile.getColorShiftForFrame() : null;
                                self.drawTile(ctx, layer[tileIndex] - 1, self.tileset, tilesetwidth, tilesetheight, m.width, tileIndex, scale, slideOffset.x, slideOffset.y, colorShift);
                            }
                        }, 1);
                    }
                });
            },

            drawTileStages: function(tiles, highTile, animated) {
                // Visible static tiles survive between frames. Never append stages to them.
                tiles = tiles.slice();
                const self = this, m = this.game.map;
                const tilesetwidth = this.tileset.width / m.tilesize;
                const tilesetheight = this.tileset.height / m.tilesize;

                _.forEach(Object.keys(self.game.tileStages), function(stageKey) {
                    let stage = self.game.tileStages[stageKey];
                    let tileIndex = m.GridPositionToTileIndex(stage.x - 1, stage.y)

                    if(stage.tile === null || stage.tile === undefined) {
                        return;
                    }

                    if(highTile === m.isHighTile(stage.tile) && animated === m.isAnimatedTile(stage.tile)) {
                        let tileId = stage.tile;
                        if(stage.animatedTile) {
                            stage.animatedTile.animate(self.game.currentTime);
                            tileId += stage.stage * stage.animatedTile.currentFrame;
                        } else {
                            tileId += stage.stage;
                        }

                        tiles.push({tileid: tileId, setW: tilesetwidth, setH: tilesetheight, gridW: m.width, cellid: tileIndex, slideOffsetX: 0, slideOffsetY: 0, colorShift: 0});
                    }
                });

                return tiles;
            },

            drawBackground: function(ctx, color) {
                ctx.fillStyle = color;
                ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);
            },
    
            drawFPS: function() {
                var nowTime = new Date(),
                    diffTime = nowTime.getTime() - this.lastTime.getTime();
    
                if (diffTime >= 1000) {
                    this.realFPS = this.frameCount;
                    console.debug('FPS', this.realFPS);
                    this.frameCount = 0;
                    this.lastTime = nowTime;
                }
                this.frameCount++;
    
                //this.drawText("FPS: " + this.realFPS + " / " + this.maxFPS, 30, 30, false);
                //this.drawText("FPS: " + this.realFPS, 30, 30, false);
            },
    
            drawDebugInfo: function() {
                if(this.isDebugInfoVisible) {
                    this.drawFPS();
                    //this.drawText("A: " + this.animatedTileCount, 100, 30, false);
                    //this.drawText("H: " + this.highTileCount, 140, 30, false);
                }
            },
    
            drawCombatInfo: function() {
                let combatTextData = [];
                let self = this;
    
                const fontSize = 10 * this.scale;
    
                this.game.infoManager.forEachInfo(function(info) {
                    if (self.game.app?.settings?.isCombatInfoVisible?.(info.type) === false) return;
                    let textData = {
                        "id": "text",
                        "type": "text",
                        "text": info.value,
                        "x": (info.x + 8) * self.scale,
                        "y": Math.floor(info.y * self.scale),
                        "centered": true,
                        "color": info.fillColor,
                        "strokeColor": info.strokeColor,
                        "globalAlpha": info.opacity,
                        "fontSize": info.fontSize ? info.fontSize * self.scale : fontSize
                    }
                    if (info.combat) {
                        textData.fontWeight = 'bold';
                        textData.textScale = info.textScale;
                        textData.rotation = info.rotation;
                    }
                    combatTextData.push(textData);
                });
                return combatTextData;
            },
    
            updateFishingCasts: function() {
                const casts = [];
                const {sprites, currentTime} = this.game;
                this.game.forEachFloat(float => {
                    if (!this.camera.isVisiblePosition(float.gridX, float.gridY, 2)) return;
                    const caster = this.game.getEntityById(float.id);
                    if (caster && (caster.isDead || !caster.isVisible() ||
                        Math.abs(caster.gridX - float.gridX) + Math.abs(caster.gridY - float.gridY) > 2)) return;
                    const bobber = sprites[float.floatSprite] || sprites['float-' + float.rodName] || sprites[float.spriteName];
                    casts.push(FishingCast.frame(float, caster, sprites[float.rodName], bobber?.name, this.tilesize, currentTime));
                });
                if (casts.length && !this.fishingRegistered) {
                    this.registerExtension('fishing-renderer-worker.js');
                    this.fishingRegistered = true;
                }
                this.setExtensionData('fishing', casts.length ? {casts, size: this.tilesize, now: currentTime} : null);
            },

            drawLights: function() {
              return {
                  "type": "render",
                  "id":"lights",
                  "tiles": [],
                  "cameraX": this.camera.x,
                  "cameraY": this.camera.y,
                  "scale": this.scale,
                  "clear": false,
                  "options": {
                      'shadows': !this.lowGraphics && this.game.app.settings.getRenderShadows(),
                      'playerShadow': !this.lowGraphics && this.game.app.settings.getRenderPlayerShadow(),
                      inspectShadowProxies: this.inspectShadowProxies === true,
                      'dynamicLights': !this.lowGraphics && this.game.app.settings.getEnableDynamicLights(),
                      emissiveGlow: !this.lowGraphics && this.game.app.settings.getEmissiveGlowEnabled?.() !== false,
                      reducedMotion: this.game.app.settings.getReducedMotion?.() === true,
                      'ambience': this.game.worldFx?.enabled('ambience', false) !== false,
                  }
              };
            },
    
            setCameraView: function(ctx) {
                ctx.translate(Math.round(-this.camera.x) * this.scale, Math.round(-this.camera.y) * this.scale);
            },
    
            clearScreen: function(ctx) {
                ctx?.clearRect(0, 0, this.canvas.width, this.canvas.height);
            },
    
            renderStaticCanvases: function() {
                this.redrawTerrain = true;
                this.staticTileData = null;
            },
    
            renderFrame: function() {
                // A composition can span more than seven rows on a phone. Only
                // the shutter sees this wider view. Input keeps the live camera.
                const shot = this.photoView;
                if (!shot || shot.mapId !== this.game.map.mapId || !this.mobile || this.scale === 1) {
                    return this.drawWorldFrame();
                }
                const {x, y} = this.camera;
                try {
                    this.setWideView(true);
                    this.camera.lookAt(shot.focus);
                    this.game.findVisibleTiles();
                    this.drawWorldFrame(true);
                } finally {
                    this.setWideView(false);
                    this.camera.setPosition(x, y);
                }
            },

            queueSurfaceClick: function() {
                if (!this.webgpu?.ready || !this.webgpu.enabled) return;
                const scene = this.game.getViewScene();
                if (this.game.map.mapId !== 'burrwood' && scene?.gpuEffects?.waves !== true) return;
                this.clickMap = this.game.map;
                this.clickScene = scene?.id;
                // Use the camera at the instant of the click or tap, before follow can move it.
                const {mouse} = this.game;
                this.surfaceClickId = (this.surfaceClickId ?? 0) + 1;
                this.surfaceClick = [this.camera.x + mouse.x / this.scale, this.camera.y + mouse.y / this.scale, this.surfaceClickId];
            },

            drawWorldFrame: function(captureOnly = false) {
    
                const field = this.game.map?.renderedWater;
                if (field !== this.syncedWater || (field && this.waterSession !== this.game.sessionId)) {
                    this.worker.postMessage({type: 'setWaterSurfaces', wet: field?.wet || [], dry: field?.dry || [],
                        sources: this.game.map?.waterReflections?.sources || [], columns: this.game.map?.tilesetColumns});
                    this.syncedWater = field;
                    this.waterSession = this.game.sessionId;
                }
                if(this.game.map && !this.syncedLights) {
                    this.worker.postMessage({"type": "setLights", "lights": this.game.map.lights})
                    const map = this.game.map;
                    this.worker.postMessage({type: 'setObstacles', obstacles: map.shadows,
                        bodyMap: map.shadowProfile ? {mapId: map.mapId, width: map.width, data: map.data,
                            profile: map.shadowProfile, waterTrim: map.waterTrim,
                            sceneBounds: map.mapId === 'main' ? map.sceneOrder?.map(({id,x,y,width,height})=>({id,x,y,width,height})) : undefined} : null});
                    this.worker.postMessage({"type": "setLightEmittingTiles", "lightEmittingTiles": this.game.map.lightTiles})
                    this.syncedLights = true;
                }
    
                const renderText = this.game.app.settings.getRenderText();
                const scene = this.game.getViewScene() || {dn_cycle: false, darkness: 0};
                const renderData = [
                    this.drawHighTiles(),
                    this.drawTerrain(),
                    this.animatedTileCommand('high', this.game.visibleAnimatedHighTiles || [], true),
                    this.animatedTileCommand('background', this.game.visibleAnimatedTiles || [], false)
                ];
                this.redrawTerrain = false;

                const worldInput = this.game.started && !this.game.arcadeSession && !this.game.scriptedSequence?.locked && !$("#minigame").hasClass("active");
                const enhancedLighting = !this.lowGraphics && this.previewEnhancedLighting !== false;
                const webgpu = enhancedLighting && this.webgpu?.ready && this.webgpu.enabled && !this.inspectShadowProxies;
                this.gpuOverlay = webgpu ? [] : undefined;
                if (!captureOnly) {
                    if (!this.gpuOverlay) {
                        if (!this.context) {
                            this.context = this.canvas.getContext('2d');
                            this.context.imageSmoothingEnabled = false;
                            this.initFont();
                        }
                        this.clearScreen(this.context);
                        this.context.save();
                        this.setCameraView(this.context);
                    }
                    this.drawToggledLayers(this.context, false, false);
                    this.drawToggledLayers(this.context, false, true);
                    if (worldInput) {
                        this.drawSelectedCell();
                        this.drawTargetCell();
                    }
                    this.drawPathingCells();
                }
                const combatFeedback = {
                    ...(!$("#minigame").hasClass("active")
                        ? this.game.combatFeedback.getFrame(this.game.currentTime)
                        : {target: null, impacts: []}),
                    cameraX: this.camera.x, cameraY: this.camera.y, scale: this.scale
                };
                let [entityTextData, entityDrawData] = this.drawEntities();
                let drawEntitiesData = {
                    "type": "entities",
                    "id": "entities",
                    "entityData": entityDrawData,
                    "healthTime": this.game.currentTime,
                    shimmerMs: worldInput && !this.game.player?.isDead ? this.game.app.consumableHud?.remainingMs('shimmer') : 0,
                    waterEffects: this.waterEffects,
                    stones: this.game.stoneSkipping?.forScene(scene.id),
                    "reducedMotion": this.game.app.settings.getReducedMotion(),
                    "ambienceEnabled": this.game.worldFx?.enabled('ambience', false) !== false,
                    "sceneId": scene.id,
                    "cameraX": this.camera.x,
                    "cameraY": this.camera.y,
                    "scale": this.scale
                }
                if (scene.gpuEffects || this.activeGpuEffects) GpuEffects.sync(this, scene, drawEntitiesData);
                renderData.push(drawEntitiesData);
    
                this.updateFishingCasts();
    
                let combatInfoTextData = this.drawCombatInfo();
                let textData = []
                if (renderText) {
                    textData = entityTextData;
                }
    
                let textDataCmd = {
                    "type": "text",
                    "id": "text",
                    "textData": textData,
                    "cameraX": this.camera.x,
                    "cameraY": this.camera.y,
                    "scale": this.scale
                }
                renderData.push(textDataCmd);
                renderData.push({...textDataCmd, type: 'combatText', textData: renderText ? combatInfoTextData : []});
    
                if (!captureOnly) {
                    this.drawToggledLayers(this.context, true, false);
                    this.drawToggledLayers(this.context, true, true);
                    if (!this.gpuOverlay) this.context.restore();
                }
                // Overlay UI elements
                const worldCursor = this.cursorController.update(worldInput && !this.mobile && !this.tablet && this.game.app.settings.getCursor());
                if (worldCursor) renderData.push(this.drawCursor());
    
                renderData.push(this.drawLights());
    
                if (!captureOnly) this.drawDebugInfo();
                const player = this.game.player;
                const ambience = this.game.worldAmbience.getRenderState();
                // All native worlds use the live pass. Only the local Burrwood
                // comparison can select the material and normal maps or bypass it.
                const burrwood = this.game.map.mapId === 'burrwood';
                const compareSurfaces = this.game.compareRenderers && burrwood;
                const surfaceMode = webgpu && (compareSurfaces ? this.surfaceMode ?? 1 : 1);
                const burrwoodEffects = scene.gpuEffects ? {...BURRWOOD_EFFECTS, effects:scene.gpuEffects} : BURRWOOD_EFFECTS;
                const simulation = burrwood && surfaceMode === 1 && (compareSurfaces ? this.simulation : burrwoodEffects);
                if (surfaceMode === 1) {
                    // Match FootstepFeedback's setting for the short-lived prints.
                    drawEntitiesData.footstepsEnabled = !drawEntitiesData.reducedMotion && this.game.app.settings.getCombatEffectsEnabled();
                }
                const surfaceInput = surfaceMode === 1 && worldInput && !captureOnly && !player?.isDead &&
                    drawEntitiesData.ambienceEnabled && !drawEntitiesData.reducedMotion;
                const surfacePointer = surfaceInput && worldCursor
                    ? [this.game.mouse.x / this.scale, this.game.mouse.y / this.scale] : null;
                const waves = burrwood ? (simulation?.focus === 'all' || simulation?.focus === 'waves') &&
                    simulation.effects?.waves !== false : this.extensionData?.['world-waves'];
                const surfaceClick = surfaceInput && waves && this.clickMap === this.game.map &&
                    this.clickScene === scene.id && this.surfaceClick;
                this.surfaceClick = this.clickMap = null;
                this.worker.postMessage({
                    type: "render", renderData, combatFeedback, captureOnly,
                    ...(webgpu ? {backend: 'webgpu', gpuOverlay: this.gpuOverlay} : {}),
                    ...(surfaceMode ? {surfaceMode, surfacePointer} : {}),
                    ...(simulation && {simulation}),
                    ...(surfaceClick && {surfaceClick}),
                    enhancedLighting, lowGraphics: !!this.lowGraphics,
                    player: {x: player?.x ?? 0, y: player?.y ?? 0},
                    serverTime: this.game.serverTime,
                    worldTime: this.game.getWorldTime(),
                    previewWeather: this.game.localWorldTimeOverride && this.game.localPreviewWeather,
                    christmasWeather: this.game.christmasWeather,
                    ambience: this.game.worldFx?.ambience?.(ambience) ?? ambience,
                    mapId: this.game.map.mapId, scene: scene.darkness ? scene : {...scene, darkness: 0}, extensions: this.extensionData
                });
            }
        });
    
        var getX = function(id, w, slideOffsetX = 0) {
            if (id == 0) {
                return 0;
            }
            let x = (id % w == 0) ? w - 1 : (id % w) - 1;
            x += slideOffsetX / 16; // Convert slide offset to tiles
            if (x >= w) x = w - 1; // Boundary check
            if (x < 0) x = 0; // Boundary check
            return x;
        };
    
        var getY = function(id, w, h, slideOffsetY = 0) {
            if (id == 0) {
                return 0;
            }
            let y = Math.floor((id - 1) / w);
            y += slideOffsetY / 16; // Convert slide offset to tiles
            if (y >= h) y = h - 1; // Boundary check
            if (y < 0) y = 0; // Boundary check
            return y;
        };

        return Renderer;
    });
