let rendererExtensions = null;
let compositor, activeCompositor, reportedBackend;
let requireWebGL2 = false, retryDeviceAt = 0;

// Never request a GL context from the transferred game canvas. A separate
// device lets the worker fall back mid-session without losing the world.
function beginWorldFrame(enabled) {
    activeCompositor = null;
    if (!enabled || typeof WebGL2RenderingContext === 'undefined') return;
    const {width, height} = canvases.combined;
    if (compositor === undefined || (requireWebGL2 && !compositor && performance.now() >= retryDeviceAt)) {
        try {
            if (!self.WorldCompositor) importScripts('webgl-device-worker.js', 'world-compositor-worker.js');
            compositor = self.WorldCompositor.create(width, height);
        } catch (error) {
            compositor = null;
            console.warn('WebGL2 compositor unavailable', error);
        }
        if (!compositor) retryDeviceAt = performance.now() + 2000;
    }
    if (compositor?.begin(width, height)) activeCompositor = compositor;
}
const extensionModules = new Set();
let tileset = undefined;
let tilesetGeneration = 0;
let tilesize = 16;
const worldLayers = ['background', 'high', 'entities', 'highEntities', 'lighting'];
let canvases = {};
let contexes = {};
let cursors = {};
let cursor = undefined;
let sprites = {};

let lightEmittingTiles = {};
let lights = [], frameGlowSources = [];
let obstacles = [];
let bodyMap, heightShadows, proxyAtlasRequest, bakedShadowMask;
let outdoorShadowAreas = [];
let framePointShadows, actorPointShadows;
let emissiveGlowPass, frameEmissionForeground, frameLightTime;
const frameTerrainBounce = [];

let hasLoadedFont = false;
let fontLoadPromise = null;
let GLOBAL_LIGHT_INTENSITY = 0.2;
const MIN_GLOBAL_LIGHT_INTENSITY = 0.08;
const MAX_GLOBAL_LIGHT_INTENSITY = 0.90;
const MAIN_MAP_MIN_LIGHT_INTENSITY = 0.18;
const MAIN_MAP_MAX_LIGHT_INTENSITY = 0.95;
const MAX_LIGHTS_TO_RENDER = 100;
const MAX_SHADOWS_TO_RENDER = 100;
const FULL_SUN_STRENGTH = .33;
const DEFAULT_POINT_SHADOW_STRENGTH = .65;

let OPTION_SHADOWS = true;
let OPTION_DYNAMIC_LIGHTS = true;
let OPTION_PLAYER_SHADOW = true;

// Day/night cycle of 1 hour
const CYCLE_DURATION = 1000 * 60 * 60;
let playerPosition = null;

function transformObstacles(obstacles) {
    let transformedObstacles = [];
    if(!obstacles) {
        return transformedObstacles;
    }

    obstacles.forEach(obstacle => {
        const owner = obstacle.proxyOwner;
        // if we get an object with x, y, width, height, convert it to a polygon
        if (obstacle.width !== undefined && obstacle.height !== undefined) {
            obstacle = [
                {x: obstacle.x, y: obstacle.y},
                {x: obstacle.x + obstacle.width, y: obstacle.y},
                {x: obstacle.x + obstacle.width, y: obstacle.y + obstacle.height},
                {x: obstacle.x, y: obstacle.y + obstacle.height},
            ];
        }

        if (obstacle.polygon) {
            obstacle = obstacle.polygon.points.split(" ").map(point => {
                const [x, y] = point.split(",").map(Number);
                return {x: parseFloat(obstacle.x) + x, y: parseFloat(obstacle.y) + y};
            });
        }

        if (owner) obstacle.proxyOwner = owner;
        transformedObstacles.push(obstacle);
    })

    return transformedObstacles;
}

// A full cycle takes 4.8 seconds. Seed by map position so nearby lights breathe
// independently and the same emitter keeps its phase at every preview zoom.
function pulseBrightness(source, time) {
    const phase = (source.x * 1.7 + source.y * 2.3) / tilesize;
    return .66 + .34 * Math.sin(time * Math.PI / 2400 + phase);
}

function fireAnimation(lightSource, time) {
    // A flame changes over real time. Several rates give each emitter its own
    // irregular rhythm, independent of frame rate and the day/night slider.
    const t = time / 1000, phase = lightSource.x * .37 + lightSource.y * .23;
    const pulse = .53 * Math.sin(t * 5.1 + phase) + .31 * Math.sin(t * 9.7 - phase) +
        .16 * Math.sin(t * 16.3 + phase * .7);
    const sway = Math.sin(t * 6.3 + phase) * .65 + Math.sin(t * 11.1 - phase) * .35;
    lightSource.radius = (lightSource.radius || 1) * (1 + .045 * pulse);
    lightSource.intensity = Math.min(1, (lightSource.intensity ?? 1) * (1 + .09 * pulse));
    lightSource.x += .55 * sway;
    lightSource.y -= .45 * pulse;
    lightSource.flamePulse = pulse;
}

class Sprite {
    constructor(id, src, animationData, width, height, offsetX, offsetY, anchor = {}) {
        this.id = id;
        this.src = src;
        this.animationData = animationData;
        this.width = width;
        this.height = height;
        this.offsetX = offsetX;
        this.offsetY = offsetY;
        this.sourceScale = anchor.sourceScale ?? 1;
        this.requestId = anchor.requestId;
        this.autoGroundAnchor = anchor.autoGroundAnchor === true && Number.isSafeInteger(this.requestId) && this.requestId > 0;
        this.groundAnchorPending = this.autoGroundAnchor;
    }

    load() {
        if (this.image !== undefined) {
            return Promise.resolve(this.image);
        }
        if (!this.loadPromise) {
            this.loadPromise = loadImg(this.src).then((img) => {
                this.image = img;
                if (img && this.autoGroundAnchor) this.resolveGroundAnchor(img);
                return img;
            }).finally(() => {
                this.loadPromise = null;
            });
        }
        return this.loadPromise;
    }

    resolveGroundAnchor(image) {
        let groundOffsetY = 0;
        try {
            if (!self.SpriteGroundAnchor) importScripts('sprite-ground-anchor.js');
            if (self.SpriteGroundAnchor.frameLayout(image.width, image.height, this)) {
                const canvas = new OffscreenCanvas(image.width, image.height);
                const context = canvas.getContext('2d', {willReadFrequently: true});
                context.drawImage(image, 0, 0);
                groundOffsetY = self.SpriteGroundAnchor.inferOffset(context.getImageData(0, 0, image.width, image.height), this);
            }
        } catch (error) {
            // Missing canvas support or unreadable artwork keeps its legacy placement.
        }
        if (sprites[this.id] !== this) return;
        this.groundOffsetY = groundOffsetY;
        self.postMessage({type: 'spriteGroundAnchor', requestId: this.requestId,
            spriteName: this.id, src: this.src, groundOffsetY});
    }
}


async function loadImg(src) {
    try {
        const imgblob = await fetch(src)
            .then(r => r.blob());
        return await createImageBitmap(imgblob);
    } catch (e) {
        console.log(e, src);
    }
}

async function setBodyMap(map) {
    bodyMap = map;
    proxyAtlas = null;
    outdoorShadowAreas = [];
    heightShadows = null;
    bakedShadowMask = null;
    if (!map) {
        self.postMessage({type: 'shadowProxyAtlas', available: false, ready: false});
        return;
    }
    self.postMessage({type: 'shadowProxyAtlas', loading: true, ready: false});
    const {height, paint} = map.profile;
    if (!proxyAtlasRequest || proxyAtlasRequest.height !== height || proxyAtlasRequest.paint !== paint) {
        proxyAtlasRequest?.images.then(images => images.forEach(image => image?.close?.()));
        const base = '../img/common/height-proxies/';
        proxyAtlasRequest = {height, paint, images: Promise.all([loadImg(base + height), paint ? loadImg(base + paint) : null])};
    }
    const [atlas, mask] = await proxyAtlasRequest.images;
    if (map !== bodyMap) return;
    if (!atlas || (paint && !mask)) {
        atlas?.close?.();
        mask?.close?.();
        proxyAtlasRequest = null;
        self.postMessage({type: 'shadowProxyAtlas', ready: false});
        return;
    }
    if (!self.HeightShadows) importScripts('height-shadows-worker.js');
    if (!self.SceneEnvironment) importScripts('sceneenvironment.js');
    const areas = map.profile.outdoors?.[map.mapId] || [];
    outdoorShadowAreas = areas.map((area, index) => ({...area, id: 'shadow-area-' + index,
        weatherExposure: 'outdoor', authoringAtmosphere: {cycle: true, dayDarkness: 0, nightDarkness: 0,
            dayNight: self.SceneEnvironment.defaults.dayNight}}));
    bakedShadowMask = mask;
    proxyAtlas = atlas;
    if (!gpuSession?.native) heightShadows = new self.HeightShadows.Pass(map, atlas);
    self.postMessage({type: 'shadowProxyAtlas', ready: true});
}

async function loadFont() {
    if (self.FontFace) {
        // first declare our font-face
        const fontFace = new FontFace(
            'GraphicPixel',
            "url('../fonts/graphicpixel-webfont.eot') format('embedded-opentype'), url('../fonts/graphicpixel-webfont.eot?#iefix') format('embedded-opentype'), url('../fonts/graphicpixel-webfont.woff') format('woff'), url('../fonts/graphicpixel-webfont.ttf') format('truetype'), url('../fonts/graphicpixel-webfont.svg#GraphicPixelRegular') format('svg')"
        );
        // add it to the list of fonts our worker supports
        self.fonts.add(fontFace);
        await fontFace.load();
    }

    hasLoadedFont = true;
    clearTextCache();
}

var getX = function (id, w, slideOffsetX = 0) {
    if (id == 0) {
        return 0;
    }
    let x = (id % w == 0) ? w - 1 : (id % w) - 1;
    x += slideOffsetX / 16; // Convert slide offset to tiles
    if (x >= w) x = w - 1; // Boundary check
    if (x < 0) x = 0; // Boundary check
    return x;
};

var getY = function (id, w, h, slideOffsetY = 0) {
    if (id == 0) {
        return 0;
    }
    let y = Math.floor((id - 1) / w);
    y += slideOffsetY / 16; // Convert slide offset to tiles
    if (y >= h) y = h - 1; // Boundary check
    if (y < 0) y = 0; // Boundary check
    return y;
};

// Cache object to store scaled images
const imageCache = {};
const cacheKeys = [];
const MAX_CACHE_SIZE = 4096;
const MAX_CACHE_BYTES = 8 * 1024 * 1024;
let cacheBytes = 0;
const imageIds = new WeakMap();
const cutoutRows = new WeakMap();
let nextImageId = 0;

// Function to generate a unique cache key
function getCacheKey(x, y, w, h, scale, colorShift) {
    const colorDiffKey = colorShift ? `${colorShift.colorDifference.r},${colorShift.colorDifference.g},${colorShift.colorDifference.b}` : 'null';
    const progressKey = colorShift ? colorShift.progress : 'null';
    return `${x},${y},${w},${h},${scale},${colorDiffKey},${progressKey}`;
}

function addToImageCache(cacheKey, offCanvas) {
    const bytes = offCanvas.width * offCanvas.height * 4;
    if (bytes > MAX_CACHE_BYTES) return;
    if (imageCache[cacheKey]) {
        const previous = imageCache[cacheKey];
        cacheBytes -= previous.width * previous.height * 4;
        if (previous !== offCanvas) previous.width = previous.height = 0;
        cacheKeys.splice(cacheKeys.indexOf(cacheKey), 1);
    }
    imageCache[cacheKey] = offCanvas;
    cacheBytes += bytes;
    cacheKeys.push(cacheKey);
    while (cacheKeys.length > MAX_CACHE_SIZE || cacheBytes > MAX_CACHE_BYTES) {
        const oldest = cacheKeys.shift(), canvas = imageCache[oldest];
        cacheBytes -= canvas.width * canvas.height * 4;
        delete imageCache[oldest];
        canvas.width = canvas.height = 0;
    }
}

function clearImageCache() {
    for (const key of cacheKeys) imageCache[key].width = imageCache[key].height = 0;
    for (const key of cacheKeys) delete imageCache[key];
    cacheKeys.length = 0;
    cacheBytes = 0;
}

function imageId(image) {
    if (!imageIds.has(image)) imageIds.set(image, ++nextImageId);
    return imageIds.get(image);
}

function drawScaledImage(ctx, image, x, y, w, h, dx, dy, scale, colorShift = null, cutoutColors = [], paint = null) {
    // Paint masks use the native artwork's full width and can end above the tilesheet's last row.
    const ratio = paint ? paint.width / image.width : 0;
    const masked = paint && y * ratio < paint.height;
    const terrainPixels = frameReadsTerrain && image === tileset;
    const cacheKey = imageId(image) + (terrainPixels ? ':pixels:' : ':') + getCacheKey(x, y, w, h, scale, colorShift) + ':' + cutoutColors.join(';') +
        (masked ? ':paint:' + imageId(paint) : '');

    let dxs = dx * scale;
    let dys = dy * scale;
    let dw = w * scale;
    let dh = h * scale;

    // Check if the scaled image is in the cache
    if (imageCache[cacheKey]) {
        // Draw the cached image
        ctx.drawImage(imageCache[cacheKey], dxs, dys);
        if (cutoutColors.length) return cutoutRows.get(imageCache[cacheKey]);
    } else {
        // Palette variants immediately read back each new tile. Keep those
        // small surfaces CPU-readable to avoid a GPU stall per cache miss.
        const offCanvas = new OffscreenCanvas(dw, dh);
        const readsPixels = !!colorShift || cutoutColors.length > 0;
        const offCtx = offCanvas.getContext('2d', readsPixels || terrainPixels ? {willReadFrequently: true} : undefined);

        // Disable image smoothing
        offCtx.imageSmoothingEnabled = false;

        // Clear offscreen canvas then draw the scaled image
        offCtx.clearRect(0, 0, dw, dh);
        offCtx.drawImage(image, x, y, w, h, 0, 0, dw, dh);
        if (masked) {
            offCtx.globalCompositeOperation = 'destination-out';
            offCtx.drawImage(paint, x * ratio, y * ratio, w * ratio, h * ratio, 0, 0, dw, dh);
            offCtx.globalCompositeOperation = 'source-over';
        }

        // Apply color transition if applicable
        if (readsPixels) {
            let imageData = offCtx.getImageData(0, 0, dw, dh);
            // Palette cutouts are sampled once per tile variant, never by reading back a whole frame.
            // Cliff edges, bridges and collision data remain exactly where the map put them.
            if (cutoutColors.length) {
                const pixels = imageData.data;
                // Retain one bit per native tile pixel for precipitation.
                // Reuse the palette pass so rain never reads the frame back.
                const rows = new Uint16Array(tilesize);
                for (let index = 0; index < pixels.length; index += 4) {
                    if (cutoutColors.some(color => color[0] === pixels[index] && color[1] === pixels[index + 1] && color[2] === pixels[index + 2])) pixels[index + 3] = 0;
                    if (pixels[index + 3] >= 128) {
                        const pixel = index / 4;
                        rows[Math.floor(pixel / tilesize)] |= 1 << (pixel % tilesize);
                    }
                }
                cutoutRows.set(offCanvas, rows);
            }
            if (colorShift) imageData = applyColorShift(imageData, colorShift);
            offCtx.putImageData(imageData, 0, 0);
        }

        // Store the scaled image in the cache
        addToImageCache(cacheKey, offCanvas);

        // Draw the scaled image from the offscreen canvas to the main canvas
        ctx.drawImage(offCanvas, dxs, dys);
        if (cutoutColors.length) return cutoutRows.get(offCanvas);
    }
}

function applyColorShift(imageData, colorShift) {
    const {colorDifference, progress} = colorShift;
    const data = imageData.data;
    for (let i = 0; i < data.length; i += 4) {
        data[i] = Math.min(255, Math.max(0, data[i] + Math.round(colorDifference.r * progress))); // Red
        data[i + 1] = Math.min(255, Math.max(0, data[i + 1] + Math.round(colorDifference.g * progress))); // Green
        data[i + 2] = Math.min(255, Math.max(0, data[i + 2] + Math.round(colorDifference.b * progress))); // Blue
        //data[i + 3] = data[i + 3]; // Alpha remains the same as the original
    }

    return imageData;
}

function drawTile(ctx, tileid, tileset, setW, setH, gridW, cellid, scale, slideOffsetX, slideOffsetY, colorShift = null, cutouts = []) {
    if (tileid !== -1) { // -1 when tile is empty in Tiled. Don't attempt to draw it.
        const appearance = frameTileAppearance.size && frameTileAppearance.get((cellid % gridW) + ',' + Math.floor(cellid / gridW) + ',' + (tileid + 1));
        if (appearance) {
            // Retained static tiles only carry the column count.
            const rows = setH ?? tileset.height / tilesize;
            if (appearance.to != null && appearance.to <= setW * rows) tileid = appearance.to - 1;
            if (appearance.colorShift) colorShift = appearance.colorShift;
        }
        const tileX = getX(tileid + 1, setW, slideOffsetX) * tilesize;
        const tileY = getY(tileid + 1, setW, setH, slideOffsetY) * tilesize;
        const destX = getX(cellid + 1, gridW) * tilesize;
        const destY = Math.floor(cellid / gridW) * tilesize;
        const colors = !cutouts.length ? cutouts : cutouts.filter(area => destX >= area.x && destY >= area.y && destX < area.x + area.w && destY < area.y + area.h &&
            !(area.exclude || []).some(hole => destX >= hole.x && destY >= hole.y && destX < hole.x + hole.w && destY < hole.y + hole.h))
            .flatMap(area => area.colors);
        const scene = frameSkyTerrain;
        const x = destX / tilesize, y = destY / tilesize;
        const inSkyScene = scene && x >= scene.x && x < scene.x + scene.width && y >= scene.y && y < scene.y + scene.height;
        return drawScaledImage(ctx, tileset, tileX, tileY, tilesize, tilesize, destX, destY, scale, colorShift, colors,
            inSkyScene ? framePaint : null);
    }
}

const terrainCache = new Map();
const terrainDefinitions = new Map();
let frameSkyTerrain = null, framePaint = null;

function setSkyTerrain(scene) {
    const paint = scene ? bakedShadowMask : null;
    if (framePaint !== paint || frameSkyTerrain?.x !== scene?.x || frameSkyTerrain?.y !== scene?.y ||
        frameSkyTerrain?.width !== scene?.width || frameSkyTerrain?.height !== scene?.height) {
        terrainCache.clear();
    }
    frameSkyTerrain = scene;
    framePaint = paint;
}

function boundedScene(scene) {
    return scene && [scene.x, scene.y, scene.width, scene.height].every(Number.isFinite) && scene.width > 0 && scene.height > 0;
}
let pendingCanvasSize;
let composingWorld = false;
let waterPainter, waterData, proxyAtlas;
let gpuSession, nativeWorld, comparison;
let frameExtensions;
let frameTerrainLayers;
const terrainPadding = 80;
let frameCutouts = [], frameCutoutKey = '';
let frameReadsTerrain = false;
let frameTileAppearance = new Map(), frameTileAppearanceKey = '';
let framePending = false, nextFrameTime;
let refreshState = 'idle';
let pageVisible = false, pageRefresh = false, useFrameTimer = false, frameTimer;
let frameMeter;
const drawWaiters = [];
let photoRequest;
let weatherHistory, frameWeather, frameWeatherScene, frameSky, nextPanelSample = 0, panelShadow, pendingPanelShadow;
let reportedPreviewWeather;
const FRAME_INTERVAL = 1000 / 60;
// Tolerate small timestamp jitter without moving the next 60 Hz deadline.
const FRAME_SLACK = 1.5;
const REFRESH_TIMEOUT = 250;

function scheduleNextFrame() {
    if (framePending) return;
    framePending = true;
    requestRefresh();
    armFrameTimer();
}

// Keep at most one native request outstanding, even if a WebView accepts it
// but stops delivering refreshes. The next timely refresh takes over again.
function requestRefresh(overlapDraw = false) {
    if (refreshState !== 'idle') return;
    try {
        if (pageRefresh && overlapDraw && !useFrameTimer) {
            // Share the cap in worker time so a fast display can't start a
            // second simulation step on a refresh the worker would reject.
            postMessage({type: 'requestRefresh', origin: performance.timeOrigin,
                earliest: (nextFrameTime ?? 0) - FRAME_SLACK});
        } else if (pageRefresh) postMessage({type: 'requestRefresh'});
        else requestAnimationFrame(onRefresh);
        refreshState = 'pending';
    } catch {
        // Avoid retrying a rejected worker API on every frame.
        refreshState = 'unavailable';
        useFrameTimer = true;
    }
}

function onRefresh(time) {
    refreshState = 'idle';
    if (!framePending) return;
    if (Number.isFinite(time) && nextFrameTime !== undefined && time < nextFrameTime - FRAME_SLACK) {
        // Repeated early or stale timestamps must not restart the timeout.
        requestRefresh();
        return;
    }
    useFrameTimer = false;
    acknowledgeFrame(time);
}

function armFrameTimer() {
    if (!pageVisible || !framePending || frameTimer !== undefined) return;
    const delay = useFrameTimer ? Math.max(0, Math.ceil((nextFrameTime ?? 0) - performance.now())) : REFRESH_TIMEOUT;
    frameTimer = setTimeout(() => {
        useFrameTimer = true;
        acknowledgeFrame(performance.now());
    }, delay);
}

function cancelFrameTimer() {
    if (frameTimer !== undefined) clearTimeout(frameTimer);
    frameTimer = undefined;
}

function acknowledgeFrame(time) {
    cancelFrameTimer();
    framePending = false;
    if (Number.isFinite(time)) {
        if (nextFrameTime === undefined || time - nextFrameTime > 250) nextFrameTime = time;
        // Slack admits an early callback. Using it to discard a future deadline
        // as well makes rounded timestamps repeatedly skip the next refresh.
        do { nextFrameTime += FRAME_INTERVAL; } while (nextFrameTime <= time);
    }
    const message = {type: 'rendered'};
    if (frameMeter && time - frameMeter.start >= 1000) {
        message.fps = Math.round(frameMeter.draws * 1000 / (time - frameMeter.start));
        frameMeter = {start: time, draws: 0};
    }
    if (pendingPanelShadow) {
        message.panelShadow = pendingPanelShadow;
        pendingPanelShadow = null;
    }
    postMessage(message);
}

function finishDraw() {
    // Missing tiles and pending extensions request another tick without presenting a frame.
    if (frameMeter) frameMeter.draws++;
    while (drawWaiters.length) {
        const port = drawWaiters.pop();
        port.postMessage(true);
        port.close();
    }
    scheduleNextFrame();
}

function captureWorldPhoto(mapId, composite, player) {
    if (!photoRequest) return;
    const request = photoRequest;
    const {port, mapId: expectedMap, expiresAt, exposure} = request;
    let pending = false;
    try {
        const now = performance.now();
        if (Date.now() > expiresAt) return;
        if (mapId !== expectedMap) {
            port.postMessage(null);
            return;
        }
        const {width, height} = canvases.combined;
        if (request.sample && (request.sample.width !== width || request.sample.height !== height)) {
            port.postMessage(null);
            return;
        }
        if (request.lastSample !== undefined && now - request.lastSample < 40 && now - request.started < exposure) {
            pending = true;
            return;
        }
        const sample = request.sample || new OffscreenCanvas(width, height);
        const ctx = sample.getContext('2d');
        if (request.sample) ctx.clearRect(0, 0, width, height);
        ctx.imageSmoothingEnabled = false;
        if (!drawWorldComposite(ctx, composite, false)) {
            port.postMessage(null);
            return;
        }
        let photo = sample;
        if (exposure) {
            request.sample = sample;
            request.started ??= now;
            request.lastSample = now;
            request.count = (request.count || 0) + 1;
            photo = request.accumulated ||= new OffscreenCanvas(width, height);
            const acc = photo.getContext('2d');
            acc.globalAlpha = 1 / request.count;
            acc.drawImage(sample, 0, 0);
            if (now - request.started < exposure) {
                pending = true;
                return;
            }
        }
        const bitmap = photo.transferToImageBitmap();
        const {view, scale} = composite;
        const hero = view && player ? {
            x: Math.round(player.x + tilesize / 2 - view.cameraX) * scale,
            y: Math.round(player.y + tilesize / 4 - view.cameraY) * scale
        } : null;
        const focus = view?.photoSubjects?.find(subject => subject.focus)?.focus || hero;
        // Let the receiver close the channel. Closing here can make Firefox
        // discard the ImageBitmap before the queued message is delivered.
        port.postMessage({bitmap, focus, subjects: view?.photoSubjects}, [bitmap]);
    } catch (error) {
        port.postMessage(null);
        console.warn('Unable to capture world photo', error);
    } finally {
        if (!pending) photoRequest = null;
    }
}

function drawWorldComposite(ctx, frame, includeUi) {
    const {width, height} = canvases.combined;
    const text = includeUi && hasLabels ? textFrameKey : null;
    // Combat text shares the glyph cache and can evict a label between frames.
    // The complete 2D text layer still survives for the original upload path.
    if (text && labelSprites?.some(({image}) => !image.width || !image.height)) labelSprites = undefined;
    const night = Math.min(1, Math.max(0, 1 - GLOBAL_LIGHT_INTENSITY));
    if (!activeCompositor?.draw(ctx, canvases, text, night, frame.sunlight, {
        material: frame.material,
        labelSprites: text && labelSprites?.length ? labelSprites : undefined,
        skyX: frameSky?.x,
        cameraX: frame.view?.cameraX, cameraY: frame.view?.cameraY,
        atmosphere: !!frameSky && frame.view?.ambienceEnabled !== false && frame.lightOptions?.ambience !== false,
        bloom: frame.lightOptions?.emissiveGlow !== false,
        radiance: frame.radiance ?? null
    })) {
        activeCompositor = null;
        if (requireWebGL2) return false;
        drawCanvasLayers(ctx, includeUi, width, height);
    }
    drawWorldEffects(ctx, frame, includeUi);
    return true;
}

function drawCanvasLayers(ctx, includeUi, width, height) {
    // World buffers are native pixel art resolution. Text keeps its display resolution.
    ctx.drawImage(canvases.entities, 0, 0, width, height);
    if (includeUi) ctx.drawImage(canvases.text, 0, 0);
    ctx.drawImage(canvases.highEntities, 0, 0, width, height);
    ctx.globalCompositeOperation = 'multiply';
    ctx.drawImage(canvases.lighting, 0, 0, width, height);
    ctx.globalCompositeOperation = 'source-over';
}

// Foreground painters work in world pixels. The camera still measures subject
// bounds and focus in the final, potentially cropped, display coordinates.
function nativeForegroundView(view, displayWidth, displayHeight) {
    return {...view, scale: 1, displayScale: view.scale, displayWidth, displayHeight};
}

let foregroundCanvas;
function drawWorldEffects(ctx, frame, includeUi) {
    const {scale, view, scene, lightOptions, clock, animationClock, extensions, ambience} = frame;
    if (frameTerrainBounce.length && view) {
        ctx.save();
        ctx.scale(scale, scale);
        if (boundedScene(scene)) clipToScene(ctx, scene, view.cameraX, view.cameraY);
        // Color dodge lifts the lit facets of the existing pixels and keeps black crevices dark.
        ctx.globalCompositeOperation = 'color-dodge';
        ctx.imageSmoothingEnabled = true;
        for (const spill of frameTerrainBounce) {
            ctx.globalAlpha = spill.strength;
            ctx.drawImage(spill.image, spill.x, spill.y, spill.width, spill.height);
        }
        ctx.restore();
    }
    drawEmissiveGlow(ctx, frameGlowSources, view?.cameraX || 0, view?.cameraY || 0,
        {...lightOptions, scene, scale, time: frameLightTime, excludeWorld: true});
    drawWorldEmission(ctx, view);
    if (includeUi) {
        framePointShadows = null;
        drawWorldUi(ctx, view);
        composingWorld = false;
    }
    if (!view) return;
    const display = {...view, scene, lightIntensity: GLOBAL_LIGHT_INTENSITY,
        photoSubjects: includeUi ? null : view.photoSubjects};
    if (view.rain) display.rainGroundAt = terrainCache.get('background')?.rainGroundAt;
    // Additive lights need the lit world behind them. Labels use display-sized glyphs.
    rendererExtensions?.draw('overlay', ctx, extensions, display);
    if (!ambience && !frameWeather && (!rendererExtensions || rendererExtensions.hasForeground?.(extensions) === false)) return;

    // Rasterize the entire foreground on the same grid as the actors, including
    // scaled atlas crops, rotated particles and strokes. Only zoom the final pixels.
    const {width, height} = canvases.entities;
    foregroundCanvas ??= new OffscreenCanvas(width, height);
    if (foregroundCanvas.width !== width) foregroundCanvas.width = width;
    if (foregroundCanvas.height !== height) foregroundCanvas.height = height;
    const foreground = foregroundCanvas.getContext('2d');
    foreground.imageSmoothingEnabled = false;
    foreground.clearRect(0, 0, width, height);
    const foregroundView = nativeForegroundView(display, canvases.combined.width, canvases.combined.height);
    if (frameWeather?.cloudLight || (frameSky && activeCompositor?.shadeForeground)) {
        if (!frameWeather?.cloudLight && activeCompositor?.shadeForegroundSprites) {
            foregroundView.shadeForegroundSprites = sprites => activeCompositor.shadeForegroundSprites(sprites);
        }
        foregroundView.shadePlacedForeground = group => {
            if (frameWeather?.cloudLight) drawFrameClouds(group, view.cameraX, view.cameraY, 1, 'source-atop');
            if (frameSky) return activeCompositor?.shadeForeground?.(group.canvas);
        };
    }
    rendererExtensions?.draw('foreground', foreground, extensions, foregroundView);
    drawWorldAmbience(foreground, ambience, foregroundView, width, height, clock, scene);
    if (frameWeather) drawSceneWeather(foreground, frameWeatherScene, foregroundView, clock, animationClock, frameWeather);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(foregroundCanvas, 0, 0, width * scale, height * scale);
}

function resizeWorkerLayers(scale) {
    const output = pendingCanvasSize || canvases.combined;
    const width = Math.ceil(output.width / scale), height = Math.ceil(output.height / scale);
    for (const id of worldLayers) {
        const canvas = canvases[id];
        if (canvas.width !== width || canvas.height !== height) {
            canvas.width = width; canvas.height = height;
            contexes[id].imageSmoothingEnabled = false;
            terrainCache.delete(id);
        }
    }
}

function applyCanvasSize() {
    // Resizing the transferred canvas clears its pixels. Do it in the same
    // worker task as the next draw, after any loading frames have been skipped.
    const {width, height} = pendingCanvasSize;
    pendingCanvasSize = null;
    for (const id of ['combined', 'text']) {
        const canvas = canvases[id];
        if (canvas.width !== width) canvas.width = width;
        if (canvas.height !== height) canvas.height = height;
        contexes[id].imageSmoothingEnabled = false;
    }
    terrainCache.clear();
    textFrameKey = undefined;
    labelSprites = undefined;
}

// Tile artwork and animation frames share one emitter at the center of the map cell.
function tileLightAt(tile, layer) {
    const source = lightEmittingTiles?.[tile.tileid + 1];
    if (!source) return;
    return {...source, overhead: layer === 'high', x: (getX(tile.cellid + 1, tile.gridW) + .5) * tilesize,
        y: (Math.floor(tile.cellid / tile.gridW) + .5) * tilesize};
}

// An authored source at a tile glow's precise anchor can paint that placement's surroundings.
function glowSourcesForTiles(placed, tiles) {
    let result, occupied;
    for (const tile of tiles) {
        if (!tile.glow) continue;
        if (!result) {
            result = placed.slice();
            occupied = new Set(placed.filter(source => source.glowIntensity > 0).map(source => source.x + ',' + source.y));
        }
        const {offsetX = 0, offsetY = 0, ...glow} = tile.glow;
        const x = tile.x + offsetX * tilesize / 16, y = tile.y + offsetY * tilesize / 16;
        const key = x + ',' + y;
        if (occupied.has(key)) continue;
        occupied.add(key);
        result.push({...glow, x, y, animation: tile.animation, color: tile.color, shadow: 0});
    }
    return result || placed;
}

// Restrict emissive pixel sampling to the artwork, not the much larger pool of
// light around it. Ambient fills and the player's lantern have no painted core.
function emitterRadius(source) {
    const texture = typeof source.glowTexture === 'string' ? source.glowTexture : '';
    if (texture.includes('crystal')) return 19;
    if (texture.includes('rim')) return 21;
    if (texture.includes('window') || texture === 'cottage-dormer') return 9;
    if (source.animation === 'fire') return 10;
    if (texture || source.animation === 'pulse' || source.glowIntensity > .53) return 6;
    return 0;
}

const MAX_RADIANCE_SOURCES = 16;
const DEFAULT_EMITTER_COLOR = {r: 255, g: 175, b: 74};

function radianceInputs(frame, tiles) {
    const {view, mapId, scene} = frame;
    if (!view) return null;
    // Let outdoor lamps take over gradually as daylight fades. Indoor lights
    // remain visible even in rooms with a bright ambient fill.
    const exposure = frameSky ? Math.min(1, (.88 - GLOBAL_LIGHT_INTENSITY) / .7) : 1;
    if (!(exposure > 0)) return null;
    const {width, height} = canvases.entities;
    const left = -Math.round(-view.cameraX), top = -Math.round(-view.cameraY);
    const bounded = boundedScene(scene);
    let sources;
    function add(source) {
        const {x, y} = source;
        if (!(x >= left && x < left + width && y >= top && y < top + height) ||
            source.global || source.owner === 'player' || source.kind === 'shadow' ||
            (bounded && !insideScene(scene, x, y))) return;
        const radius = emitterRadius(source);
        const intensity = source.glowIntensity || source.intensity;
        if (!radius || !Number.isFinite(intensity) || intensity <= 0) return;
        const color = source.glowColor || source.color || DEFAULT_EMITTER_COLOR;
        if (!Number.isFinite(color.r) || !Number.isFinite(color.g) || !Number.isFinite(color.b)) return;
        sources ??= [];
        for (const other of sources) if (other.x === x && other.y === y) return;
        // Pulse with the glow but sample the same sprite pixels through the flicker.
        const strength = OPTION_DYNAMIC_LIGHTS && source.animation
            ? animatedGlow(source, frameLightTime).glowIntensity ?? intensity : intensity;
        sources.push({x, y, radius, color, strength: strength * exposure});
    }

    for (const source of frameGlowSources) {
        if (sources?.length === MAX_RADIANCE_SOURCES) break;
        add(source);
    }
    // Tile glow offsets and authored overrides have already been resolved above.
    // Legacy flames can also have only a point light on the tile itself.
    for (const tile of tiles) {
        if (sources?.length === MAX_RADIANCE_SOURCES) break;
        if (!tile.glow) add(tile);
    }
    if (!sources) return null;
    const bounds = bounded ? {x: scene.x * tilesize, y: scene.y * tilesize,
        width: scene.width * tilesize, height: scene.height * tilesize} : null;
    // Both indoor and outdoor maps share the cached static height field. Keep
    // its padded world origin and stride so the GPU can reuse it while scrolling.
    const field = bounded && heightShadows && mapId === bodyMap?.mapId
        ? heightShadows.terrain(left, top, width, height, scene) : null;
    return {field, sources, bounds};
}

// Camera scans replace the tile arrays even when the middle of the layer is
// unchanged. Copy only complete cells with the same ordered artwork. Cutouts
// need their per-pixel rain contacts rebuilt as part of drawing the tiles.
function copyTerrainOverlap(ctx, cached, tiles, x, y) {
    if (!tiles.length || !cached.tiles.length || frameCutouts.length || (cached.x === x && cached.y === y)) return;
    const left = Math.max(x, cached.x), top = Math.max(y, cached.y);
    const right = Math.min(x, cached.x) + Math.floor(cached.canvas.width / tilesize) * tilesize;
    const bottom = Math.min(y, cached.y) + Math.floor(cached.canvas.height / tilesize) * tilesize;
    if (left >= right || top >= bottom) return;
    const inside = (tx, ty) => tx >= left && tx < right && ty >= top && ty < bottom;
    const inOverlap = tile => inside(tile.cellid % tile.gridW * tilesize, Math.floor(tile.cellid / tile.gridW) * tilesize);
    const before = cached.tiles.filter(inOverlap);
    if (!before.length) return;
    const after = tiles.filter(inOverlap);
    if (before.length !== after.length) return;
    for (let i = 0; i < before.length; i++) {
        const a = before[i], b = after[i];
        if (a.cellid !== b.cellid || a.tileid !== b.tileid || a.gridW !== b.gridW ||
            a.setW !== b.setW || a.setH !== b.setH || a.colorShift !== b.colorShift ||
            a.slideOffsetX !== b.slideOffsetX || a.slideOffsetY !== b.slideOffsetY ||
            a.decoration?.tile !== b.decoration?.tile || a.decoration?.turns !== b.decoration?.turns ||
            a.decoration?.mirror !== b.decoration?.mirror) return;
    }
    const w = right - left, h = bottom - top;
    ctx.drawImage(cached.canvas, left - cached.x, top - cached.y, w, h, left, top, w, h);
    return inside;
}

function drawStaticTerrain(id, tiles, cameraX, cameraY, revision, animation, frame) {
    const mapId = frame?.mapId;
    const ctx = contexes[id], canvas = canvases[id];
    const key = revision === undefined ? JSON.stringify(tiles) : revision;
    let cached = terrainCache.get(id);
    const compatible = cached && cached.layers === frameTerrainLayers && cached.tileset === tileset && cached.readable === frameReadsTerrain &&
        cached.cutoutKey === frameCutoutKey && cached.appearanceKey === frameTileAppearanceKey &&
        cached.width === canvas.width && cached.height === canvas.height;
    if (!compatible || cached.key !== key ||
        cameraX < cached.x || cameraY < cached.y ||
        cameraX + canvas.width > cached.x + cached.canvas.width ||
        cameraY + canvas.height > cached.y + cached.canvas.height) {
        const x = Math.floor(cameraX / 16) * 16 - 32, y = Math.floor(cameraY / 16) * 16 - 32;
        const buffer = new OffscreenCanvas(canvas.width + terrainPadding, canvas.height + terrainPadding);
        // Keep both the source tiles and their assembled raster on the same side
        // of the GPU boundary. A CPU raster fed by GPU tiles stalls once per tile.
        const bufferCtx = buffer.getContext('2d', frameReadsTerrain ? {willReadFrequently: true} : undefined);
        bufferCtx.imageSmoothingEnabled = false;
        bufferCtx.translate(-x, -y);
        const copied = compatible && copyTerrainOverlap(bufferCtx, cached, tiles, x, y);
        const tileSources = [];
        let contacts;
        if (id === 'background' && frameCutouts.length && tiles.length) {
            if (!self.SceneWeather) importScripts('weather-worker.js');
            contacts = self.SceneWeather.rainContacts(mapId, tiles[0].gridW);
        }
        for (const tile of tiles) {
            // A map decoration shares the base tile's position but has its own artwork.
            const replaced = frameTerrainLayers?.replaces(tile);
            if (replaced && !tile.decoration) continue;
            const tx = getX(tile.cellid + 1, tile.gridW) * tilesize;
            const ty = Math.floor(tile.cellid / tile.gridW) * tilesize;
            const source = !replaced && tileLightAt(tile, id);
            if (source) tileSources.push(source);
            if (copied && copied(tx, ty)) continue;
            if (tx + 16 > x && ty + 16 > y && tx < x + buffer.width && ty < y + buffer.height) {
                const rows = !replaced && drawTile(bufferCtx, tile.tileid, tileset, tile.setW, tile.setH, tile.gridW, tile.cellid, 1, tile.slideOffsetX, tile.slideOffsetY, tile.colorShift, id === 'background' ? frameCutouts : []);
                if (tile.decoration && !frameTileAppearance.has(tx / tilesize + ',' + ty / tilesize + ',' + (tile.tileid + 1))) {
                    const {tile: sprite, turns, mirror} = tile.decoration;
                    bufferCtx.save();
                    bufferCtx.translate(tx + tilesize / 2, ty + tilesize / 2);
                    bufferCtx.rotate(turns * Math.PI / 2);
                    bufferCtx.scale(mirror ? -1 : 1, 1);
                    bufferCtx.drawImage(tileset, sprite % tile.setW * tilesize, Math.floor(sprite / tile.setW) * tilesize,
                        tilesize, tilesize, -tilesize / 2, -tilesize / 2, tilesize, tilesize);
                    bufferCtx.restore();
                }
                if (rows) contacts.add(tile.cellid, tile.tileid + 1, rows);
            }
        }
        if (cached) cached.canvas.width = cached.canvas.height = 0;
        cached = {key, tiles, tileset, layers: frameTerrainLayers, readable: frameReadsTerrain, cutoutKey: frameCutoutKey, appearanceKey: frameTileAppearanceKey, x, y, width: canvas.width, height: canvas.height, canvas: buffer, lights: tileSources};
        cached.rainGroundAt = contacts?.has;
        terrainCache.set(id, cached);
    }
    const dx = Math.round(cached.x - cameraX), dy = Math.round(cached.y - cameraY);
    const variant = composingWorld && rendererExtensions?.terrainVariant?.(frameExtensions, {
        mapId, scene: frame.scene, worldTime: frame.clock, daylight: frame.atmosphere?.daylight, snowDepth: frame.view?.snowDepth,
        layer: id, canvas: cached.canvas, x: cached.x, y: cached.y, tiles, lights, tileLights: cached.lights,
        emissiveGlow: frame.lightOptions?.emissiveGlow !== false, terrainLayers: frameTerrainLayers
    });
    cached.prelit = variant?.prelit;
    const paletteChanged = cached.variant !== variant?.image || cached.opacity !== variant?.opacity;
    if (paletteChanged) {
        cached.variant = variant?.image;
        cached.opacity = variant?.opacity;
        updateTerrainBlend(cached);
    }
    // The target already contains both tile layers until the pixel-aligned
    // camera, static raster or animation snapshot changes. Lights still emit.
    if (!animation || cached.animation !== animation || cached.dx !== dx || cached.dy !== dy || paletteChanged) {
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(terrainImage(cached), dx, dy);
        cached.dx = dx;
        cached.dy = dy;
        cached.animation = animation;
        cached.animationLights = null;
    }
    tileLights.push(...cached.lights);
}

function terrainImage(cached) {
    return cached.blend?.canvas ?? cached.variant ?? cached.canvas;
}

// Blend once per step in world coordinates, shared by scrolling and water banks.
function updateTerrainBlend(cached) {
    if (!cached.variant || cached.opacity === 1) {
        cached.blend = null;
        return;
    }
    const {width, height} = cached.canvas;
    const ctx = cached.blend ??= new OffscreenCanvas(width, height).getContext('2d');
    // Sum premultiplied colours so translucent canopy edges keep their coverage.
    ctx.clearRect(0, 0, width, height);
    ctx.globalAlpha = 1 - cached.opacity;
    ctx.drawImage(cached.canvas, 0, 0);
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = cached.opacity;
    ctx.drawImage(cached.variant, 0, 0);
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
}

// Water effects cover whole cells. Restore just the bank artwork, including
// gaps between reeds, in the same padded coordinates and palette as the ground.
function restoreBanks(ctx, banks, cameraX, cameraY) {
    const cached = terrainCache.get('background');
    if (!cached?.variant) {
        drawTileAnimation('background', banks, cameraX, cameraY, ctx);
        return;
    }
    const {width, height} = cached.canvas;
    if (cached.banks?.tiles !== banks) {
        const mask = new OffscreenCanvas(width, height);
        drawTileAnimation('background', banks, cached.x, cached.y, mask.getContext('2d'));
        cached.banks = {tiles: banks, mask, image: new OffscreenCanvas(width, height)};
    }
    const layer = cached.banks;
    if (layer.variant !== cached.variant || layer.opacity !== cached.opacity) {
        const paint = layer.image.getContext('2d');
        paint.clearRect(0, 0, width, height);
        paint.drawImage(terrainImage(cached), 0, 0);
        paint.globalCompositeOperation = 'destination-in';
        paint.drawImage(layer.mask, 0, 0);
        paint.globalCompositeOperation = 'source-over';
        layer.variant = cached.variant;
        layer.opacity = cached.opacity;
    }
    ctx.drawImage(layer.image, cached.dx, cached.dy);
}

let tileLights = [];

function drawTileAnimation(id, tiles, cameraX, cameraY, ctx = contexes[id]) {
    const sources = [];
    ctx.save();
    ctx.translate(Math.round(-cameraX), Math.round(-cameraY));
    for (const tile of tiles) {
        if (tile.tileid === -1 || frameTerrainLayers?.replaces(tile)) continue;
        drawTile(ctx, tile.tileid, tileset, tile.setW, tile.setH, tile.gridW, tile.cellid, 1,
            tile.slideOffsetX, tile.slideOffsetY, tile.colorShift, id === 'background' ? frameCutouts : []);
        const source = tileLightAt(tile, id);
        if (source) sources.push(source);
    }
    ctx.restore();
    return sources;
}

function render(command, frame) {
    const {id, cameraX, cameraY, clear, tiles, options, revision, terrainRevision} = command;
    if (id === 'lights') {
        renderLightOverlay(lights, cameraX, cameraY, 1, frame.serverTime, frame.scene, tileLights, options,
            frame.mapId, frame.clock, frame.atmosphere);
        if (composingWorld && options?.emissiveGlow !== false) {
            frameGlowSources = glowSourcesForTiles(lights, tileLights);
            if (activeCompositor && !options?.inspectShadowProxies) frame.radiance = radianceInputs(frame, tileLights);
        }
        tileLights = [];
        return;
    }
    if (clear) {
        const definition = tiles === undefined ? terrainDefinitions.get(id) : null;
        if (tiles === undefined && (!definition || definition.revision !== revision)) {
            contexes[id].clearRect(0, 0, canvases[id].width, canvases[id].height);
            terrainCache.delete(id);
            return;
        }
        drawStaticTerrain(id, tiles ?? definition.tiles, cameraX, cameraY, revision, definition?.animation, frame);
        return;
    }
    if (terrainRevision === undefined) {
        tileLights.push(...drawTileAnimation(id, tiles, cameraX, cameraY));
        return;
    }
    const cached = terrainCache.get(id);
    if (!cached?.animation || cached.key !== terrainRevision) return;
    cached.animationLights ??= drawTileAnimation(id, cached.animation, cameraX, cameraY);
    tileLights.push(...cached.animationLights);
}

// A packet may be skipped while a tilesheet or an extension is loading.
// Its animation data must survive until the next drawable frame.
function retainAnimations(commands) {
    for (const command of commands) {
        if (command?.terrainRevision === undefined || !command.tiles) continue;
        const layer = terrainDefinitions.get(command.id);
        if (layer?.revision === command.terrainRevision) layer.animation = command.tiles;
    }
}

// Only a fully presented frame can fulfil a photo or draw waiter. A skipped
// frame still has to acknowledge the game loop and retain incoming tile data.
function renderFrame(packet) {
    // Let the page request the next display refresh while the worker draws.
    // Its reply cannot run until this packet has finished synchronously.
    if (pageRefresh) requestRefresh((reportedBackend?.backend === 'webgl2' || reportedBackend?.backend === 'webgpu') && !packet.captureOnly);
    retainAnimations(packet.renderData);
    if (!tileset) {
        scheduleNextFrame();
        return;
    }
    const frameTime = performance.now();
    const actors = packet.renderData.find(data => data?.type === 'entities');
    const view = actors && {...filterReadyActors(actors), mapId: packet.mapId, player: packet.player,
        players: packet.ambience?.fx?.players, parallaxTime: frameTime, worldTime: packet.worldTime};
    const native = !!(gpuSession && !gpuSession.failed && packet.backend === 'webgpu' && view);
    if (gpuSession) {
        // The two backends accumulate exposures in incompatible targets.
        if (native !== gpuSession.native && (photoRequest?.sample || photoRequest?.photo)) {
            photoRequest.release?.();
            photoRequest.port.postMessage(null);
            photoRequest = null;
        }
        gpuSession.native = native;
        if (native && !nativeWorld) {
            scheduleNextFrame();
            return;
        }
        if (!native) {
            rendererExtensions?.releaseGpu?.();
            if (!contexes.combined) initOriginalLayers(gpuSession.canvas);
            if (!heightShadows && proxyAtlas) heightShadows = new self.HeightShadows.Pass(bodyMap, proxyAtlas);
            if (!waterPainter && waterData?.wet.length) waterPainter = new self.WaterPainter(waterData);
        }
    }
    if (!native && view && waterPainter) waterPainter.prepare(view, sprites);
    if (view && photoRequest?.trackSubjects) view.photoSubjects = [];
    const scale = view?.scale || 1;
    if (!native) resizeWorkerLayers(scale);
    const output = pendingCanvasSize || canvases.combined || gpuSession?.canvas;
    const viewport = native ? {width: Math.ceil(output.width / scale), height: Math.ceil(output.height / scale)} : canvases.background;
    if (rendererExtensions?.ready?.(packet.extensions, {...view,
        viewportWidth: native ? viewport.width : viewport.width / scale,
        viewportHeight: native ? viewport.height : viewport.height / scale}) === false) {
        scheduleNextFrame();
        return;
    }
    if (!native && pendingCanvasSize) applyCanvasSize();
    composingWorld = true;
    frameEmissionForeground = null;
    frameTerrainBounce.length = 0;
    frameGlowSources = lights;
    // Never use an extension backed by a lost device during fallback, even
    // if the next game packet was sent before the failure notification.
    frameExtensions = gpuSession?.failed ? {...packet.extensions, 'burrwood-webgpu': null} : packet.extensions;
    const scene = packet.scene;
    const lightOptions = packet.renderData.find(layer => layer?.id === 'lights')?.options;
    playerPosition = packet.player;
    const animationClock = (packet.serverTime ?? 0) + frameTime;
    const clock = packet.worldTime ?? animationClock;
    const frame = {view, scale, scene, lightOptions, clock, animationClock, captureOnly: packet.captureOnly, atmosphere: authoredLightAt(scene, clock),
        serverTime: packet.serverTime, mapId: packet.mapId, extensions: frameExtensions, ambience: packet.ambience};
    const shadows = prepareEnvironment(frame, packet, native, viewport);
    frame.graphics = graphicsForFrame(frame, packet, native);
    if (view) view.graphics = frame.graphics;
    if (native) {
        activeCompositor = null;
        try {
            const inputs = {tileset: gpuSession.art || tileset, sprites, cursors, terrainDefinitions, lightEmittingTiles, water: waterData,
                hasLoadedFont, proxyAtlas, bakedShadowMask: shadows.bakedShadowMask, lights, obstacles, bodyMap, extensions: rendererExtensions,
                width: output.width, height: output.height, shadowScene: shadows.shadowScene,
                tileAppearance: rendererExtensions?.tileAppearance?.(frameExtensions) || [],
                cutouts: rendererExtensions?.terrainCutouts?.(frameExtensions, {...view,
                    viewportWidth: viewport.width, viewportHeight: viewport.height}) || [],
                helpers: {lightIntersectsView, glowSourcesForTiles, animatedGlow, samplePointLight,
                    emitterRadius, playerLantern, drawWorldAmbience, drawSceneWeather}};
            inputs.landscape = rendererExtensions?.terrainLayers?.(frameExtensions, {
                ...view, viewportWidth: viewport.width, viewportHeight: viewport.height, scene, tileset: inputs.tileset,
                tileAppearance: inputs.tileAppearance, lightEmittingTiles, terrainPadding, footsteps: frameExtensions?.footsteps,
                sky: frameSky, weather: frameWeather, gpu: nativeWorld.gpu, simulation: packet.simulation
            });
            const pending = nativeWorld.draw(frame, packet, inputs, photoRequest);
            if (comparison) reportArtwork(!!inputs.landscape);
            if (!pending) photoRequest = null;
            reportSnowCover(view);
            if (!packet.captureOnly && reportedBackend?.backend !== 'webgpu') {
                reportedBackend = {type: 'renderBackend', backend: 'webgpu', unavailable: false};
                self.postMessage(reportedBackend);
            }
        } catch (error) {
            nativeFailed(error);
            scheduleNextFrame();
            return;
        } finally {
            composingWorld = false;
        }
        if (comparison) recordComparison(frameTime, 'webgpu', frame, output, packet.simulation);
        finishDraw();
        return;
    }
    if (activeCompositor) frame.material = rendererExtensions?.material?.(frame.extensions, view, frame.mapId);
    if (activeCompositor || !requireWebGL2) {
        prepareTerrain(view, scene);
        const overlays = drawWorldLayers(packet.renderData, frame, shadows);
        presentFrame(frame, shadows, overlays, packet.player, packet.combatFeedback);
    }
    if (activeCompositor || !requireWebGL2) reportSnowCover(view);
    if (!packet.captureOnly && (!shadows.inspect || gpuSession)) {
        reportBackend(!shadows.inspect && (requireWebGL2 || packet.enhancedLighting));
    }
    if (requireWebGL2 && !activeCompositor) {
        composingWorld = false;
        framePointShadows = null;
        if (photoRequest) {
            photoRequest.port.postMessage(null);
            photoRequest = null;
        }
        scheduleNextFrame();
        return;
    }
    if (comparison) {
        reportArtwork(!!frameTerrainLayers);
        recordComparison(frameTime, reportedBackend?.backend, frame, output);
    }
    finishDraw();
}

// Reuse the exact tile coverage computed during accumulation. The worker
// only sends a new set after the ground layer changes, never per actor.
let lastSnowCover;
function reportSnowCover(view) {
    const cells = view?.groundWeather?.covered;
    if (lastSnowCover?.cells === cells && (!cells ||
        (lastSnowCover.mapId === view.mapId && lastSnowCover.sceneId === view.sceneId))) return;
    lastSnowCover = cells && {mapId: view.mapId, sceneId: view.sceneId, cells};
    self.postMessage({type: 'snowCover', cover: lastSnowCover});
}

// Send only audible changes in the resolved forecast, including the end of a shower.
let lastRain;
function reportRain(mapId, sceneId, rain) {
    const intensity = Math.round((rain || 0) * 40) / 40;
    if (!intensity && !lastRain) return;
    if (lastRain && lastRain.intensity === intensity && lastRain.mapId === mapId && lastRain.sceneId === sceneId) return;
    lastRain = intensity ? {mapId, sceneId, intensity} : undefined;
    self.postMessage({type: 'rainfall', rain: lastRain});
}

// Read the backend that actually started, including mid-session fallback.
// Keep a single policy for all extensions and both water renderers.
function graphicsForFrame(frame, packet, native) {
    const {view, lightOptions} = frame;
    const backend = native ? 'webgpu' : activeCompositor?.backend || 'canvas';
    const lowGraphics = !!packet.lowGraphics;
    const water = nativeWorld?.terrain?.water;
    const painter = native ? (water?.data === waterData && water?.painter) : waterPainter;
    const adaptive = !view?.waterEffects && !view?.reducedMotion && painter?.quality?.low === true;
    return Object.freeze({
        backend, lowGraphics, compute: native, shader: native || backend === 'webgl2',
        // Scene effects can follow the world clock without turning on sky lighting.
        daylight: view?.daylight ?? (frame.scene?.gpuEffects ? sceneDaylight(frame.scene, frame.clock, frame.mapId) : undefined),
        timestamps: native && !!nativeWorld?.gpu.device.features?.has('timestamp-query'),
        ambience: view?.ambienceEnabled !== false && lightOptions?.ambience !== false,
        reducedMotion: !!view?.reducedMotion,
        quality: lowGraphics || adaptive ? 'low' : 'high'
    });
}

function prepareEnvironment(frame, packet, native, viewport) {
    const {scene, view, lightOptions, clock, animationClock, atmosphere} = frame;
    // Legacy maps can pack an outdoor town and its interiors onto the same sheet
    // without defining gameplay scenes. Limit only the shadow pass to their authored areas.
    const shadowScene = boundedScene(scene) ? scene : packet.mapId === bodyMap?.mapId && outdoorShadowAreas.find(area =>
        insideScene(area, packet.player.x, packet.player.y));
    const profileOptions = (native ? proxyAtlas : heightShadows) && view && packet.mapId === bodyMap?.mapId && shadowScene ? lightOptions : null;
    const skyOptions = profileOptions && self.SceneEnvironment.outdoors(shadowScene) ? profileOptions : null;
    const inspect = profileOptions?.inspectShadowProxies === true;
    const activeScene = shadowScene || scene;
    frameWeatherScene = resolveWeatherScene(activeScene, packet);
    const config = sceneForecast(frameWeatherScene, packet.mapId);
    const previewDefault = packet.previewWeather === '';
    const weatherTime = previewDefault ? animationClock : clock;
    frameWeather = sampleSceneWeather(frameWeatherScene, view, clock, lightOptions, config, weatherTime);
    reportRain(packet.mapId, scene?.id, frameWeather?.rain);
    if (previewDefault) {
        const phase = frameWeatherScene?.weatherExposure === 'indoor' ? 'indoor' : frameWeather?.phase || 'clear';
        if (phase !== reportedPreviewWeather) self.postMessage({type: 'previewWeather', phase});
        reportedPreviewWeather = phase;
    } else reportedPreviewWeather = undefined;
    if (view) {
        if (frameWeather && boundedScene(frameWeatherScene)) {
            if (!self.createWeatherHistory) importScripts('weather-history-worker.js');
            weatherHistory ||= self.createWeatherHistory(self.SceneWeather.sample);
            view.groundWeather = weatherHistory(packet.mapId, config, frameWeather, weatherTime, view.parallaxTime, view.sceneId);
            // A fixed comparison starts at the selected conditions. A seasonal
            // frame during login must not leave snow on the rainy comparison.
            if (comparison && packet.previewWeather && config.mode === 'fixed') {
                view.groundWeather = {wet: frameWeather.rain > 0 ? 1 : 0, snow: frameWeather.snow > 0 ? 1 : 0};
            }
            if (packet.extensions?.['living-ground']?.snowCover) view.snowDepth = view.groundWeather.snow;
            view.weatherBounds = frameWeatherScene;
        }
        view.rain = frameWeather?.rain || 0;
        view.snowfall = frameWeather?.snow || 0;
        // Puddles still need the static surface after rain stops and when
        // reduced motion suppresses the falling drops.
        const wetGround = view.groundWeather?.wet > 0 && packet.extensions?.['living-ground']?.puddles;
        if (!native && (wetGround || view.rain && !view.reducedMotion) && heightShadows && packet.mapId === bodyMap?.mapId && boundedScene(frameWeatherScene)) {
            const {width, height} = canvases.background;
            view.rainSurface = heightShadows.terrain(-Math.round(-view.cameraX), -Math.round(-view.cameraY), width, height, frameWeatherScene);
        }
        view.storm = frameWeather?.storm || 0;
        view.clearSky = frameWeather?.clearSky ?? 1;
        view.emissiveGlow = lightOptions?.emissiveGlow !== false;
        if (view.emissiveGlow && scene?.authoringAtmosphere?.bioluminescentFish) {
            view.fishGlow = Math.max(0, 1 - 2 * atmosphere.daylight);
        }
    }
    const cloudy = frameWeather && (frameWeather.cloudy || frameWeather.rain);
    const hasSky = activeScene?.weatherExposure || activeScene?.dn_cycle;
    if ((hasSky || cloudy) && !self.SceneEnvironment) importScripts('sceneenvironment.js');
    const outdoorClouds = cloudy && boundedScene(frameWeatherScene) && self.SceneEnvironment.outdoors(frameWeatherScene);
    frameSky = null;
    // Maps without height proxies still receive the same sky colour and direction.
    if (inspect || outdoorClouds || (hasSky && self.SceneEnvironment.outdoors(activeScene))) {
        if (!self.HeightShadows) importScripts('height-shadows-worker.js');
        const skyScene = shadowScene || scene, mapId = packet.mapId;
        const skyAtmosphere = skyScene === scene ? atmosphere : authoredLightAt(skyScene, clock);
        const daylight = skyAtmosphere?.daylight ?? cycleDaylight(mapId, clock);
        if (view) view.daylight = daylight;
        const legacyCycle = !skyAtmosphere && mapId !== 'main';
        const cycle = legacyCycle ? {dawn: 0, dusk: 12, duskDuration: 0} : skyScene.authoringAtmosphere?.dayNight;
        frameSky = self.HeightShadows.skyLight(clock, cycle, daylight);
        if (frameSky.sun && frameWeather) frameSky.strength *= 1 - .45 * (frameWeather.rain + frameWeather.snow);
        if (outdoorClouds && frameSky.sun && daylight > 0) {
            const cloudView = {x: -Math.round(-view.cameraX), y: -Math.round(-view.cameraY),
                width: viewport.width, height: viewport.height};
            frameWeather.cloudLight = self.SceneWeather.prepareCloudLight(cloudView, frameWeather, daylight, animationClock, view.reducedMotion);
            frameSky.cloudField = frameWeather.cloudLight;
        }
    }
    frame.sunlight = frameSky?.sun ? Math.min(1, frameSky.strength / FULL_SUN_STRENGTH) * (frameWeather?.directLight ?? 1) : 0;
    if (frameSky && view) view.sunlight = frame.sunlight;
    if (native) {
        frame.weather = frameWeather;
        frame.weatherScene = frameWeatherScene;
        frame.sky = frameSky;
        frame.shadowScene = shadowScene;
        frame.lightIntensity = sceneLightIntensity(scene, packet.mapId, clock, atmosphere, lightOptions, frameWeather);
        return {shadowScene, bakedShadowMask: skyOptions && skyOptions.shadows !== false ? bakedShadowMask : null};
    }
    beginWorldFrame(!inspect && (requireWebGL2 || packet.enhancedLighting !== false));
    const shadowSurface = (inspect || skyOptions) && renderSkyShadows(view, shadowScene, frameSky, profileOptions);
    framePointShadows = !inspect && view && lightOptions && (lightOptions.shadows !== false || lightOptions.playerShadow !== false)
        ? {view, scene, mapId: packet.mapId, options: lightOptions, pass: skyOptions ? heightShadows : null} : null;
    setSkyTerrain(bakedShadowMask && skyOptions && skyOptions.shadows !== false ? shadowScene : null);
    return {skyOptions, inspect, shadowSurface, shadowScene};
}

function prepareTerrain(view, scene) {
    frameReadsTerrain = rendererExtensions?.readsTerrain?.(frameExtensions) === true;
    // WebKit can defer decoding each crop of an ImageBitmap until the night
    // palette reads its pixels. Rasterize the sheet once for pixel-reading maps.
    if (frameReadsTerrain && !(tileset instanceof OffscreenCanvas)) {
        const sheet = new OffscreenCanvas(tileset.width, tileset.height);
        sheet.getContext('2d', {willReadFrequently: true}).drawImage(tileset, 0, 0);
        // Keep the decoded atlas for WebGPU if the original renderer starts first.
        if (gpuSession && !gpuSession.failed) gpuSession.art = tileset;
        else tileset.close();
        tileset = sheet;
    }
    const tileAppearance = rendererExtensions?.tileAppearance?.(frameExtensions) || [];
    const appearanceKey = JSON.stringify(tileAppearance);
    if (appearanceKey !== frameTileAppearanceKey) {
        frameTileAppearance = new Map(tileAppearance.map(tile => [tile.x + ',' + tile.y + ',' + tile.from, tile]));
        frameTileAppearanceKey = appearanceKey;
    }
    const viewport = {...view, viewportWidth: canvases.background.width, viewportHeight: canvases.background.height};
    frameTerrainLayers = rendererExtensions?.terrainLayers?.(frameExtensions, {...viewport, scene, tileset, tileAppearance, lightEmittingTiles, terrainPadding,
        footsteps: frameExtensions?.footsteps});
    if (frameTerrainLayers?.lights) tileLights.push(...frameTerrainLayers.lights);
    frameCutouts = rendererExtensions?.terrainCutouts?.(frameExtensions, viewport) || [];
    frameCutoutKey = JSON.stringify(frameCutouts);
}

function drawWorldLayers(commands, frame, {skyOptions, inspect, shadowSurface, shadowScene}) {
    const {view} = frame;
    let cursorCommand, combatTextCommand;
    for (const renderData of commands) {
        if (!renderData) continue;
        if (renderData.cursor !== undefined) {
            cursorCommand = renderData;
        } else if (renderData.type === 'combatText') {
            combatTextCommand = renderData;
        } else if (renderData.type === "text") {
            drawText(renderData);
        } else if (renderData.type === "entities") {
            drawEntities(view, skyOptions, inspect ? null : shadowSurface, shadowScene);
        } else {
            render(renderData, frame);
        }
    }

    return {cursorCommand, combatTextCommand};
}

// Sample one immutable copy so shifted rows never feed back into the next band.
let shimmerSource;
function drawVisionShimmer(ctx, view, scale, time) {
    if (!(view?.shimmerMs > 0)) {
        shimmerSource = null;
        return;
    }
    const {width, height} = ctx.canvas;
    const strength = Math.min(1, view.shimmerMs / 1000);
    ctx.save();
    ctx.resetTransform();
    if (!view.reducedMotion) {
        if (!shimmerSource || shimmerSource.width !== width || shimmerSource.height !== height) {
            shimmerSource = new OffscreenCanvas(width, height);
        }
        const copy = shimmerSource.getContext('2d');
        copy.globalCompositeOperation = 'copy';
        copy.drawImage(ctx.canvas, 0, 0);
        const band = Math.max(2 * scale, Math.ceil(height / 180));
        for (let y = 0; y < height; y += band) {
            const row = y / scale;
            const wave = 2.4 * Math.sin(row / 12 + time / 320) + 1.2 * Math.sin(row / 4 - time / 180);
            const dx = Math.round(wave * strength) * scale;
            if (!dx) continue;
            const h = Math.min(band, height - y);
            ctx.drawImage(shimmerSource, 0, y, width, h, dx, y, width, h);
        }
    }
    ctx.fillStyle = 'rgba(255, 125, 35, ' + strength * (view.reducedMotion ? 0.13 : 0.06) + ')';
    ctx.fillRect(0, 0, width, height);
    ctx.restore();
}

function presentFrame(frame, {inspect, shadowSurface}, {cursorCommand, combatTextCommand}, player, combatFeedback) {
    const {scale} = frame;
    const combinedCanvas = canvases.combined, combinedCtx = contexes.combined;

    if (inspect && shadowSurface) {
        framePointShadows = null;
        composingWorld = false;
        combinedCtx.drawImage(shadowSurface, 0, 0, combinedCanvas.width, combinedCanvas.height);
        if (cursorCommand) renderCursor({...cursorCommand, id: 'combined'}, false);
        return;
    }

    captureWorldPhoto(frame.mapId, frame, player);
    if (frame.captureOnly) {
        framePointShadows = null;
        composingWorld = false;
        return;
    }
    if (requireWebGL2 && !activeCompositor) return;
    combinedCtx.clearRect(0, 0, combinedCanvas.width, combinedCanvas.height);
    combinedCtx.save();
    const shake = combatFeedback?.shake;
    if (shake) combinedCtx.translate(shake.x * scale, shake.y * scale);
    if (!drawWorldComposite(combinedCtx, frame, true)) {
        combinedCtx.restore();
        return;
    }
    drawVisionShimmer(combinedCtx, frame.view, scale, frame.animationClock);
    drawCombatFeedback(combinedCtx, combatFeedback);
    if (combatFeedback?.hitFeel?.length) {
        if (!self.HitFeelRenderer) importScripts('hitfeel-worker.js');
        self.HitFeelRenderer.drawImpacts(combinedCtx, combatFeedback);
    }
    // Combat labels stay above scenery, overhead sprites, lighting and feature overlays.
    if (combatTextCommand) drawText({...combatTextCommand, id: 'combined'}, false);
    combinedCtx.restore();
    // Cursor and DOM HUD do not participate in the camera shake.
    if (cursorCommand) renderCursor({...cursorCommand, id: 'combined'}, false);
}

function reportBackend(requested) {
    const backend = activeCompositor?.backend || (requireWebGL2 ? 'none' : 'canvas');
    const unavailable = requested === true && backend !== 'webgl2';
    if (requested === undefined || (backend === reportedBackend?.backend && unavailable === reportedBackend.unavailable)) return;
    reportedBackend = {type: 'renderBackend', backend, unavailable};
    self.postMessage(reportedBackend);
}

function reportArtwork(landscape) {
    if (comparison.landscape === landscape) return;
    comparison.landscape = landscape;
    comparison.samples = [];
    self.postMessage({type: 'comparisonArtwork', landscape});
}

function recordComparison(start, backend, frame, output, simulation) {
    if (frame.captureOnly) return;
    const end = performance.now();
    // Batch samples to avoid a worker message on every draw. Count only
    // completed frames and never pool numbers across renderer switches.
    const scope = [frame.mapId, frame.view?.sceneId, output.width, output.height, frame.scale].join('/');
    const key = [backend, scope, simulation?.focus].join('/');
    if (comparison.last !== key) {
        comparison.last = key;
        comparison.samples = [];
    }
    const sample = [end, end - start];
    if (backend === 'webgpu') {
        const {draws, quads, uploads} = nativeWorld.gpu;
        sample.push(Object.assign(frame.profile || {}, {draws, quads, uploads}));
    }
    comparison.samples.push(sample);
    if (comparison.samples.length >= 15) {
        self.postMessage({type: 'rendererSamples', backend, scope, focus: simulation?.focus, samples: comparison.samples});
        comparison.samples = [];
    }
}

function nativeFailed(error) {
    if (gpuSession.failed) return;
    gpuSession.failed = true;
    if (comparison) console.warn('WebGPU renderer unavailable', error);
    self.postMessage({type: 'gpuUnavailable', message: error?.message || 'WebGPU could not render this scene'});
    if (self.GpuWorld) self.GpuWorld.deviceReady = Promise.resolve(null);
    rendererExtensions?.releaseGpu?.();
    nativeWorld?.gpu.device.destroy();
    nativeWorld = null;
}

function initWebGPU(nativeCanvas) {
    try {
        importScripts('gpu-world-worker.js');
        // Optional world extensions can share the same device without
        // acquiring another adapter or owning its lifetime.
        self.GpuWorld.deviceReady = self.GpuWorld.open(nativeCanvas, nativeFailed, !!comparison).then(world => {
            if (gpuSession.failed) {
                world.gpu.device.destroy();
                return null;
            }
            nativeWorld = world;
            self.postMessage({type: 'gpuReady'});
            return world.gpu.device;
        }).catch(nativeFailed);
    } catch (error) {
        nativeFailed(error);
    }
}

function initOriginalLayers(canvas) {
    attachLayer('combined', canvas);
    for (const id of [...worldLayers, 'text']) attachLayer(id, new OffscreenCanvas(1, 1));
}

function attachLayer(id, canvas) {
    canvases[id] = canvas;
    const ctx = canvas.getContext('2d');
    ctx.imageSmoothingEnabled = false;
    contexes[id] = ctx;
}

onmessage = (e) => {
    if (e.data.type === 'pageRefresh') {
        if (pageRefresh && refreshState === 'pending' && Number.isFinite(e.data.time)) {
            onRefresh(e.data.time - performance.timeOrigin);
        }
        return;
    }
    if (e.data.type === 'visibility') {
        pageVisible = e.data.visible;
        if (!pageVisible) cancelFrameTimer();
        else {
            if (refreshState === 'unavailable') refreshState = 'idle';
            armFrameTimer();
        }
        return;
    }
    if (e.data.type === 'requireWebGL2') {
        requireWebGL2 = true;
        return;
    }
    if (e.data.type === 'measureFrameRate') {
        frameMeter = e.data.enabled ? {start: performance.now(), draws: 0} : null;
        // The meter module can finish loading after the first frame was presented.
        if (requireWebGL2 && reportedBackend && frameMeter) self.postMessage(reportedBackend);
        return;
    }
    if (e.data.type === 'setWaterSurfaces') {
        waterPainter = null;
        if (gpuSession) waterData = e.data;
        if (e.data.wet.length) {
            if (!self.WaterSurfaces) importScripts('watersurfaces.js');
            if (!self.WaterPainter) importScripts('ocean-worker.js', 'water-renderer-worker.js');
            if (!gpuSession?.native) waterPainter = new self.WaterPainter(e.data);
        }
        return;
    }
    if (e.data.type === 'setTerrain') {
        const {id, tiles, revision} = e.data;
        if ((id === 'background' || id === 'high') && Array.isArray(tiles)) {
            terrainDefinitions.set(id, {tiles, revision, walkable: e.data.walkable});
        }
        return;
    }
    if (e.data.type === 'registerExtension') {
        const name = e.data.module;
        if (!/^[a-z][a-z0-9-]*-worker\.js$/.test(name) || extensionModules.has(name)) return;
        if (!rendererExtensions) {
            importScripts('render-extensions-worker.js');
            rendererExtensions = self.RendererExtensions;
        }
        importScripts(name);
        extensionModules.add(name);
        return;
    }

    if (!hasLoadedFont && !fontLoadPromise) {
        fontLoadPromise = loadFont().catch((error) => {
            console.log('Unable to load renderer font', error);
        }).finally(() => {
            fontLoadPromise = null;
        });
    }

    if (e.data.type === 'notifyOnDraw') {
        drawWaiters.push(e.ports[0]);
    } else if (e.data.type === 'captureWorldPhoto') {
        photoRequest?.release?.();
        photoRequest?.port.close();
        photoRequest = {port: e.ports[0], mapId: e.data.mapId, expiresAt: e.data.expiresAt,
            trackSubjects: e.data.trackSubjects, exposure: e.data.longExposure === true ? 200 : 0};
    } else if (e.data.type === "setTileset") {
        const generation = ++tilesetGeneration;
        const {requestId, src} = e.data;
        const previousTileset = tileset;
        if (gpuSession?.art) {
            gpuSession.art.close();
            gpuSession.art = null;
        }
        scenerySnow = null;
        tileset = undefined;
        clearImageCache();
        terrainCache.clear();
        terrainDefinitions.clear();
        if (previousTileset && previousTileset instanceof OffscreenCanvas) previousTileset.width = 0;
        else previousTileset?.close?.();
        loadImg(src).then((img) => {
            if (generation !== tilesetGeneration) {
                img?.close?.();
                return;
            }
            tileset = img;
            self.postMessage({type: 'tilesetReady', requestId, ...(img ? {} : {error: 'Map tileset could not be loaded'})});
        });
    } else if (e.data.type === "loadCursor") {
        loadImg(e.data.src).then((img) => {
            cursors[e.data.name] = img;
            console.log("loaded cursor", e.data.name);
        });
    } else if (e.data.type === "render") {
        renderFrame(e.data);
    } else if (e.data.type === "setCanvasSize") {
        pendingCanvasSize = e.data;
    } else if (e.data.type === 'initRenderer') {
        pageVisible = e.data.visible;
        pageRefresh = e.data.pageRefresh === true;
        if (e.data.compareRenderers) comparison = {};
        if (e.data.nativeCanvas) {
            gpuSession = {canvas: e.data.canvas, native: true};
            initWebGPU(e.data.nativeCanvas);
        } else initOriginalLayers(e.data.canvas);
    } else if (e.data.type === 'setCanvas') {
        attachLayer(e.data.id, e.data.canvas);
    } else if (e.data.type === "loadSprite") {
        sprites[e.data.spriteName] = new Sprite(e.data.spriteName, e.data.src, e.data.animationData, e.data.width, e.data.height, e.data.offsetX, e.data.offsetY, e.data);
    } else if (e.data.type === 'spriteGroundAnchorApplied') {
        const sprite = sprites[e.data.spriteName];
        if (sprite && sprite.autoGroundAnchor && sprite.image && sprite.requestId === e.data.requestId && sprite.src === e.data.src) {
            sprite.groundAnchorPending = false;
        }
    }  else if (e.data.type === "setLights") {
        lights = e.data.lights ?? [];
    } else if (e.data.type === "setObstacles") {
        obstacles = e.data.obstacles;
        obstacles = transformObstacles(obstacles);
        obstacleRevision++;
        return setBodyMap(e.data.bodyMap);
    } else if (e.data.type === 'retryShadowProxyAtlas') {
        if (bodyMap && !heightShadows) return setBodyMap(bodyMap);
    }  else if (e.data.type === "setLightEmittingTiles") {
        lightEmittingTiles = e.data.lightEmittingTiles || {};
        terrainCache.clear();
    } else if (e.data.type === "idle") {
        scheduleNextFrame();
    }
};

function renderCursor(renderData, clear = true) {
    let mx = renderData.mx;
    let my = renderData.my;
    let s = renderData.s;
    let os = renderData.os;
    let cursorImg = cursors[renderData.name];
    let ctx = contexes[renderData.id];
    if (clear) ctx.clearRect(0, 0, canvases[renderData.id].width, canvases[renderData.id].height);
    if (!cursorImg) return;
    ctx.save();
    ctx.drawImage(cursorImg, 0, 0, 14 * os, 14 * os, mx, my, 14 * s, 14 * s);
    ctx.restore();
}

const labelCache = new Map();
const MAX_LABEL_BYTES = 2 * 1024 * 1024;
let labelMetrics;
let labelBytes = 0, textFrameKey, labelSprites, hasLabels = false;
function clearTextCache() {
    for (const label of labelCache.values()) label.canvas.width = label.canvas.height = 0;
    labelCache.clear(); labelBytes = 0; textFrameKey = undefined;
    labelSprites = undefined;
}

function cachedLabel(text, fontSize, strokeSize, color, strokeColor, fontWeight = 'normal') {
    const key = JSON.stringify([text, fontSize, strokeSize, color, strokeColor, fontWeight, hasLoadedFont]);
    let label = labelCache.get(key);
    if (label) return label;
    // WebGPU can start before the original renderer creates its text layer.
    const metricsCtx = contexes.text || (labelMetrics ??= new OffscreenCanvas(1, 1).getContext('2d'));
    metricsCtx.font = `${fontWeight} ${fontSize}px GraphicPixel`;
    const metrics = metricsCtx.measureText(text);
    const left = Math.max(0, metrics.actualBoundingBoxLeft || 0);
    const right = Math.max(metrics.width, metrics.actualBoundingBoxRight || 0);
    const ascent = Math.ceil(metrics.actualBoundingBoxAscent || fontSize);
    const descent = Math.ceil(metrics.actualBoundingBoxDescent || fontSize * 0.3);
    const pad = Math.ceil(strokeSize / 2) + 2;
    const canvas = new OffscreenCanvas(Math.max(1, Math.ceil(left + right + pad * 2)), Math.max(1, ascent + descent + pad * 2));
    const ctx = canvas.getContext('2d');
    ctx.font = metricsCtx.font; ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
    ctx.strokeStyle = strokeColor; ctx.lineWidth = strokeSize;
    ctx.lineJoin = fontWeight === 'bold' ? 'round' : 'miter';
    ctx.strokeText(text, left + pad, ascent + pad);
    ctx.fillStyle = color; ctx.fillText(text, left + pad, ascent + pad);
    label = {canvas, x: left + pad, y: ascent + pad, advance: metrics.width};
    const bytes = canvas.width * canvas.height * 4;
    if (bytes <= MAX_LABEL_BYTES) {
        label.cached = true;
        labelCache.set(key, label); labelBytes += bytes;
        while (labelCache.size > 256 || labelBytes > MAX_LABEL_BYTES) {
            const oldest = labelCache.keys().next().value, value = labelCache.get(oldest);
            labelBytes -= value.canvas.width * value.canvas.height * 4;
            labelCache.delete(oldest);
            value.canvas.width = value.canvas.height = 0;
        }
    }
    return label;
}

function labelFontSize(entry, scale) {
    return entry.title ? [0, 5, 10, 15][scale] : entry.fontSize || [0, 10, 13, 20][scale];
}

function labelBitmap(entry, scale) {
    return cachedLabel(entry.text, labelFontSize(entry, scale), scale === 3 ? 5 : 3,
        entry.color || 'white', entry.strokeColor || '#373737', entry.fontWeight);
}

function drawText(renderData, clear = true) {
    const ctx = contexes[renderData.id], canvas = canvases[renderData.id];
    const {cameraX, cameraY, scale} = renderData;
    const textData = readySpriteEntries(renderData.textData);
    if (clear) {
        const key = JSON.stringify([cameraX, cameraY, scale, textData, canvas.width, canvas.height, hasLoadedFont]);
        if (key === textFrameKey) return;
        textFrameKey = key;
        hasLabels = textData.length > 0;
        labelSprites = hasLabels ? [] : undefined;
        ctx.clearRect(0, 0, canvas.width, canvas.height);
    }
    ctx.save();
    for (const entry of textData) {
        const {text, x, y} = entry;
        if (!text || !Number.isFinite(x) || !Number.isFinite(y)) continue;
        const grid = entry.pixelAligned ? scale : 1;
        const screenX = Math.round((x - cameraX * scale) / grid) * grid;
        const screenY = Math.round((y - cameraY * scale) / grid) * grid;
        const label = labelBitmap(entry, scale);
        ctx.globalAlpha = entry.globalAlpha ?? 1;
        if (entry.textScale !== undefined || entry.rotation) {
            if (clear) labelSprites = undefined;
            // Transform the cached bitmap so animation never allocates a label per frame.
            ctx.save();
            ctx.translate(screenX, screenY);
            ctx.rotate(entry.rotation || 0);
            ctx.scale(entry.textScale ?? 1, entry.textScale ?? 1);
            ctx.drawImage(label.canvas, -label.x - (entry.centered ? label.advance / 2 : 0), -label.y);
            ctx.restore();
        } else {
            const dx = screenX - label.x - (entry.centered ? label.advance / 2 : 0), dy = screenY - label.y;
            ctx.drawImage(label.canvas, dx, dy);
            if (clear && labelSprites) {
                if (!label.cached) labelSprites = undefined;
                else labelSprites.push({image: label.canvas, x: Math.round(dx), y: Math.round(dy),
                    width: label.canvas.width, height: label.canvas.height, opacity: ctx.globalAlpha});
            }
        }
    }
    ctx.restore();
}

let mobHealthBars;
const worldUiScratch = {}, healthBarScratch = {};

function drawWorldUi(ctx, view) {
    const healthBars = (view?.entityData || []).map(entity => entity.healthBar).filter(Boolean);
    const nativeWidth = canvases.entities.width, nativeHeight = canvases.entities.height;
    let bars;
    if (healthBars.length || mobHealthBars) {
        bars = scratchCanvas(healthBarScratch, nativeWidth, nativeHeight);
        if (!mobHealthBars) {
            importScripts('mobhealthbar-worker.js');
            mobHealthBars = new self.MobHealthBars.Bars();
        }
        // Retain the original native-pixel rasterization and damage-trail clock.
        bars.ctx.save();
        bars.ctx.scale(1 / (view?.scale || 1), 1 / (view?.scale || 1));
        mobHealthBars.draw(bars.ctx, healthBars, view || {}, view?.healthTime || 0, view?.reducedMotion);
        bars.ctx.restore();
    }
    if (!healthBars.length) return;

    const {width, height} = canvases.combined;
    const ui = scratchCanvas(worldUiScratch, width, height);
    ui.ctx.drawImage(bars.canvas, 0, 0, nativeWidth, nativeHeight, 0, 0, width, height);
    // Health bars remain readable after lighting, but overhead scenery still occludes them.
    ui.ctx.globalCompositeOperation = 'destination-out';
    ui.ctx.drawImage(canvases.highEntities, 0, 0, width, height);
    ui.ctx.globalCompositeOperation = 'source-over';
    // Scratch surfaces grow on demand, so only copy the current viewport.
    ctx.drawImage(ui.canvas, 0, 0, width, height, 0, 0, width, height);
}

// Draw sprite-colored pixel fragments without reading back a canvas or adding a
// full-screen effect. Stable cell ranks make repeated frames dissolve coherently.
function drawDissolvingSprite(ctx, image, sx, sy, sw, sh, dx, dy, dw, dh, dissolve) {
    const visible = Math.max(0, Math.min(1, dissolve.visible));
    if (visible === 0) return;
    if (visible === 1) {
        ctx.drawImage(image, sx, sy, sw, sh, dx, dy, dw, dh);
        return;
    }
    const pixel = Math.max(1, dissolve.pixelSize);
    for (let y = 0; y < dh; y += pixel) {
        for (let x = 0; x < dw; x += pixel) {
            const cx = Math.floor((dx + x) / pixel), cy = Math.floor((dy + y) / pixel);
            const rank = (((cx * 374761393) ^ (cy * 668265263)) >>> 0) % 997 / 997;
            if (rank >= visible) continue;
            const edge = dissolve.scatter ? Math.max(0, 1 - (visible - rank) / 0.22) : 0;
            const driftX = Math.round((rank - 0.5) * edge * pixel * 18);
            const driftY = -Math.round(edge * pixel * 14);
            const w = Math.min(pixel, dw - x), h = Math.min(pixel, dh - y);
            ctx.drawImage(image, sx + x * sw / dw, sy + y * sh / dh, w * sw / dw, h * sh / dh,
                dx + x + driftX, dy + y + driftY, w, h);
        }
    }
}

function clipToScene(ctx, scene, cameraX, cameraY) {
    ctx.beginPath();
    ctx.rect(Math.round(scene.x * tilesize - cameraX), Math.round(scene.y * tilesize - cameraY), scene.width * tilesize, scene.height * tilesize);
    ctx.clip();
}

let scenerySnow;
function snowOnScenery(view, scene, canvas) {
    if (!heightShadows || view.mapId !== bodyMap?.mapId || !(view.snowDepth > 0) || !boundedScene(scene)) return;
    if (!self.createScenerySnow) importScripts('scenery-snow-worker.js');
    scenerySnow ||= self.createScenerySnow();
    const x = -Math.round(-view.cameraX), y = -Math.round(-view.cameraY);
    const field = heightShadows.terrain(x, y, canvas.width, canvas.height, scene);
    return scenerySnow(field, x, y, canvas.width, canvas.height, view.snowDepth, bodyMap, tileset,
        terrainDefinitions.get('background')?.animation);
}

function shadeTerrain(ctx, surface, scene, cameraX, cameraY, snow) {
    ctx.save();
    clipToScene(ctx, scene, cameraX, cameraY);
    // Keep gaps in overhead art open to actors beneath. Snow receives
    // the same daylight and shadows as the surface under it.
    ctx.globalCompositeOperation = 'source-atop';
    if (snow) ctx.drawImage(snow.canvas, snow.left + Math.round(-cameraX), snow.top + Math.round(-cameraY));
    if (surface && surface === activeCompositor?.canvas) {
        const {width, height} = canvases.background;
        ctx.drawImage(surface, 0, 0, width, height, 0, 0, width, height);
    } else if (surface) ctx.drawImage(surface, 0, 0);
    ctx.restore();
}

function groundAnchorReady(entity) {
    const body = sprites[entity.bodySpriteName];
    if (!body?.autoGroundAnchor) return true;
    if (body.image === undefined) body.load();
    return body.image !== undefined && !body.groundAnchorPending && (entity.groundOffsetY || 0) === body.groundOffsetY;
}

function readySpriteEntries(entries) {
    const firstPending = entries.findIndex(entry => !groundAnchorReady(entry));
    if (firstPending === -1) return entries;
    const ready = entries.slice(0, firstPending);
    for (let i = firstPending + 1; i < entries.length; i++) {
        if (groundAnchorReady(entries[i])) ready.push(entries[i]);
    }
    return ready;
}

function filterReadyActors(data) {
    const entityData = readySpriteEntries(data.entityData);
    return entityData === data.entityData ? data : {...data, entityData};
}

// Bake the painted footprint and its softer penumbra once at art resolution.
// The 16px sprite's contact is centered on (8, 13). Leave two pixels at the
// sides and below the feet so the falloff reaches transparent before the edge.
function contactTexture(image, contact) {
    const canvas = new OffscreenCanvas(20, 8);
    const ctx = canvas.getContext('2d');
    ctx.globalAlpha = .68;
    ctx.drawImage(image, contact.sx, contact.sy, contact.sW, contact.sH, 2, -9, 16, 16);
    ctx.globalAlpha = 1;
    ctx.translate(10, 4);
    ctx.scale(1, .4);
    const shade = ctx.createRadialGradient(0, 0, 0, 0, 0, 10);
    shade.addColorStop(0, 'rgba(14, 14, 32, .36)');
    shade.addColorStop(.55, 'rgba(14, 14, 32, .17)');
    shade.addColorStop(1, 'rgba(14, 14, 32, 0)');
    ctx.fillStyle = shade;
    ctx.fillRect(-10, -10, 20, 20);
    return canvas;
}

function drawEntities(drawEntitiesData, skyOptions, shadowSurface, scene) {
    // The main thread applies the inferred baseline to body, gear and labels together.
    // Until its acknowledgement, withhold the whole actor rather than paint one stale frame.
    drawEntitiesData = filterReadyActors(drawEntitiesData);
    let id = drawEntitiesData.id;
    let ctx = contexes[id];
    let canvas = canvases[id];
    let highCtx = contexes["highEntities"];
    let highCanvas = canvases["highEntities"];

    const cameraX = drawEntitiesData.cameraX;
    const cameraY = drawEntitiesData.cameraY;
    const scale = drawEntitiesData.scale;
    const snow = composingWorld && snowOnScenery(drawEntitiesData, scene, canvas);

    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.save();
    if (composingWorld) {
        rendererExtensions?.draw('background', ctx, frameExtensions, {...drawEntitiesData, scale: 1});
        if (frameTerrainLayers) {
            // The retained terrain can supply its lighting during palette preparation.
            frameTerrainLayers.render?.();
            ctx.drawImage(frameTerrainLayers.ground, 0, 0);
        }
        ctx.drawImage(canvases.background, 0, 0);
        waterPainter?.ground(ctx, drawEntitiesData, tileset, drawEntitySprite, frameTerrainLayers?.ocean);
        const terrain = terrainDefinitions.get('background');
        const banks = terrain?.walkable?.bankTiles;
        if (waterPainter && banks?.length) restoreBanks(ctx, banks, cameraX, cameraY);
        // Low foliage sits behind harvestable plants and ground decorations.
        if (frameTerrainLayers?.plants) ctx.drawImage(frameTerrainLayers.plants, 0, 0);
        rendererExtensions?.draw('ground', ctx, frameExtensions, {...drawEntitiesData, scale: 1,
            sources: {background: canvases.background, tiles: terrain?.tiles, tileset, getSprite: loadedSprite,
                walkable: terrain?.walkable, groundAt: snow?.groundAt, materialAt: snow?.materialAt, sweepAt: snow?.sweepAt, terrainLayers: frameTerrainLayers},
            fireLights: lights.concat(tileLights)});
        // Flowers and grass belong at the roots, behind the trunks.
        if (frameTerrainLayers?.trunks) ctx.drawImage(frameTerrainLayers.trunks, 0, 0);
        if (snow?.animatedProps?.length) drawTileAnimation('background', snow.animatedProps, cameraX, cameraY, ctx);
        if (shadowSurface || snow) shadeTerrain(ctx, shadowSurface, scene, cameraX, cameraY, snow);
        ctx.scale(1 / scale, 1 / scale);
    }
    highCtx.clearRect(0, 0, highCanvas.width, highCanvas.height);
    highCtx.save();
    if (composingWorld) {
        if (frameTerrainLayers?.canopy) highCtx.drawImage(frameTerrainLayers.canopy, 0, 0);
        highCtx.drawImage(canvases.high, 0, 0);
        if (shadowSurface || snow) shadeTerrain(highCtx, shadowSurface, scene, cameraX, cameraY, snow);
        highCtx.scale(1 / scale, 1 / scale);
    }

    const entityCount = drawEntitiesData.entityData.length;
    for (const entity of drawEntitiesData.entityData) {
        const contact = entity.drawData.find(part => part.spriteName === 'shadow16');
        if (!contact || entity.waterArea != null || entity.dissolve?.visible === 0 || entity.globalAlpha === 0) continue;
        const sprite = loadedSprite(contact.spriteName);
        if (!sprite) continue;
        const texture = sprite.contactTexture ??= contactTexture(sprite.image, contact);
        const cast = contactCastStrength(entity, drawEntitiesData, shadowSurface && skyOptions, scene, framePointShadows);
        ctx.save();
        applyActorTransform(ctx, entity, cameraX, cameraY, scale);
        // Keep contact as the projected shadow swings around the feet. Its
        // density drops with height, while fading actors leave no floating pixels.
        ctx.globalAlpha = (entity.globalAlpha ?? 1) * (entity.dissolve?.visible ?? 1) *
            (1 - .5 * Math.min(1, cast / FULL_SUN_STRENGTH)) / (1 + (contact.lift || 0) / 8);
        const width = texture.width * scale, height = texture.height * scale;
        ctx.drawImage(texture, contact.dx + (contact.dW - width) / 2, contact.dy + contact.dH - 6 * scale, width, height);
        ctx.restore();
    }

    const scenery = composingWorld ? rendererExtensions?.sorted?.(frameExtensions, {
        ...drawEntitiesData, viewportWidth: canvas.width, viewportHeight: canvas.height,
        waterArea: id => waterPainter?.byId.get(id)?.area, terrainLayers: frameTerrainLayers
    }) || [] : [];
    let foreground;
    const foregroundSurface = () => foreground ??= pointForeground(drawEntitiesData, scenery);
    if (framePointShadows) framePointShadows.foreground = foregroundSurface;
    if (composingWorld) frameEmissionForeground = foregroundSurface;
    let sceneryIndex = 0;
    const drawSceneryUntil = depth => {
        while (sceneryIndex < scenery.length && scenery[sceneryIndex].y <= depth) {
            const entry = scenery[sceneryIndex++];
            entry.draw(entry.renderAbove ? highCtx : ctx);
        }
    };

    for (let i = 0; i < entityCount; i++) {
        const entityData = drawEntitiesData.entityData[i];
        if (drawEntitiesData.photoSubjects && entityData.photoActor && entityData.drawData.length && entityData.globalAlpha !== 0) {
            const {id, x, y} = entityData.photoActor;
            drawEntitiesData.photoSubjects.push({id, points: [(x - cameraX) * scale, (y - cameraY) * scale]});
        }
        if (!entityData.groundEffect) drawSceneryUntil(entityData.depthY ?? entityData.translateY / scale + 16);
        ctx.save();
        highCtx.save();

        applyActorTransform(ctx, entityData, cameraX, cameraY, scale);
        applyActorTransform(highCtx, entityData, cameraX, cameraY, scale);
        for (const drawData of entityData.drawData) {
            if (drawData.spriteName === 'shadow16') continue;
            drawEntitySprite(drawData.renderAbove ? highCtx : ctx, entityData, drawData, scale);
        }
        ctx.restore();
        highCtx.restore();
        if (entityData.immersion !== undefined) waterPainter?.contact(ctx, entityData, drawEntitiesData);
    }
    drawSceneryUntil(Infinity);
    ctx.restore();
    highCtx.restore();
}

function applyActorTransform(ctx, entity, cameraX, cameraY, scale) {
    if (entity.globalAlpha !== undefined && !Number.isNaN(entity.globalAlpha)) ctx.globalAlpha = entity.globalAlpha;
    // All layers align to the same native-art pixel, including flipped or moving actors.
    ctx.translate(Math.round(entity.translateX / scale - cameraX) * scale,
        Math.round(entity.translateY / scale - cameraY) * scale);
    if (entity.scaleX !== undefined && entity.scaleY !== undefined) ctx.scale(entity.scaleX, entity.scaleY);
}

function pointForeground(view, scenery) {
    const {width, height} = canvases.entities;
    const {ctx, canvas} = scratchCanvas(pointForegroundScratch, width, height);
    ctx.save();
    ctx.scale(1 / view.scale, 1 / view.scale);
    // Depth-sorted scenery and all visible actor parts sit above ground casts.
    // Drawing the sprite alpha here also preserves recoil, gear, and dissolution.
    for (const entry of scenery) if (!entry.renderAbove) entry.draw(ctx);
    // Extensions can paint outside their sprite metadata. Preserve their whole stencil.
    let regions = scenery.length ? null : [];
    function drawActors(overhead) {
        for (const actor of view.entityData) {
            if (actor.groundEffect) continue;
            ctx.save();
            applyActorTransform(ctx, actor, view.cameraX, view.cameraY, view.scale);
            let transform;
            for (const draw of actor.drawData) {
                if (draw.spriteName === 'shadow16' || !!draw.renderAbove !== overhead) continue;
                drawEntitySprite(ctx, actor, draw, view.scale);
                if (!regions) continue;
                if (draw.a || actor.hitFeel) { regions = null; continue; }
                transform ??= ctx.getTransform();
                const x = transform.e + draw.dx * transform.a, y = transform.f + draw.dy * transform.d;
                const right = x + draw.dW * transform.a, bottom = y + draw.dH * transform.d;
                regions.push({left: Math.min(x, right), top: Math.min(y, bottom),
                    right: Math.max(x, right), bottom: Math.max(y, bottom)});
            }
            ctx.restore();
        }
    }
    drawActors(false);
    ctx.globalCompositeOperation = 'destination-out';
    ctx.drawImage(canvases.high, 0, 0, width * view.scale, height * view.scale);
    ctx.globalCompositeOperation = 'source-over';
    for (const entry of scenery) if (entry.renderAbove) entry.draw(ctx);
    drawActors(true);
    ctx.restore();
    return {canvas, regions};
}

function loadedSprite(spriteName) {
    const sprite = sprites[spriteName];
    if (!sprite) {
        if (spriteName) console.log('no sprite', spriteName);
        return;
    }
    if (sprite.image === undefined) {
        sprite.load();
        return;
    }
    if (!sprite.groundAnchorPending) return sprite;
}

function drawEntitySprite(ctx, entity, draw, scale) {
    const {spriteName, sx, sy, sW, sH, dx, dy, dW, dH, a, renderAbove} = draw;
    const sprite = loadedSprite(spriteName);
    if (!sprite) return;
    try {
        if (entity.hitFeel && !renderAbove && !a) {
            if (!self.HitFeelRenderer) importScripts('hitfeel-worker.js');
            self.HitFeelRenderer.drawSprite(ctx, sprite.image, draw, entity.hitFeel, scale);
        } else if (entity.dissolve) {
            drawDissolvingSprite(ctx, sprite.image, sx, sy, sW, sH, dx, dy, dW, dH, entity.dissolve);
        } else if (a) {
            const centerX = dW / 2, centerY = dH / 2;
            ctx.translate(centerX, centerY);
            ctx.rotate(a);
            ctx.drawImage(sprite.image, sx, sy, sW, sH, Math.cos(a) * dx - centerX,
                Math.cos(a) * dy - centerX, dW, dH);
            ctx.rotate(-a);
            ctx.translate(-centerX, -centerY);
        } else {
            ctx.drawImage(sprite.image, sx, sy, sW, sH, dx, dy, dW, dH);
        }
    } catch (e) {
        console.log('exception', e);
    }
}

lastTime = null;

let worldClock = null;
function cycleDaylight(mapId, time) {
    if (mapId !== 'main') return .5 + .5 * Math.sin(time % CYCLE_DURATION / CYCLE_DURATION * Math.PI * 2);
    if (!worldClock) {
        importScripts('worldtime-worker.js');
        worldClock = self.WorldTime;
    }
    return worldClock.mainDaylight(time);
}

// The spot gradient starts half a spread to either side of its heading.
// The extrema of a sector lie at its center, its ends, or a cardinal axis.
function beamBounds(light) {
    const spread = parseInt(light.spread);
    if (!(spread > 0 && spread < 360) || light.global) return null;
    const heading = toRad((parseInt(light.angle) || 0) + 90), half = toRad(spread / 2);
    const start = heading - half, end = heading + half, limit = Math.cos(half);
    const dx = Math.cos(heading), dy = Math.sin(heading);
    const radius = (light.radius || 1) * tilesize * (light.animation ? 1.045 : 1);
    return {
        x: Math.floor(light.x + radius * (dx <= -limit ? -1 : Math.min(0, Math.cos(start), Math.cos(end)))) - 1,
        right: Math.ceil(light.x + radius * (dx >= limit ? 1 : Math.max(0, Math.cos(start), Math.cos(end)))) + 1,
        y: Math.floor(light.y + radius * (dy <= -limit ? -1 : Math.min(0, Math.sin(start), Math.sin(end)))) - 1,
        bottom: Math.ceil(light.y + radius * (dy >= limit ? 1 : Math.max(0, Math.sin(start), Math.sin(end)))) + 1,
    };
}

function lightIntersectsView(light, cameraX, cameraY, width, height) {
    const dx = light.x - cameraX, dy = light.y - cameraY;
    if (light.global) return dx + light.w >= 0 && dy + light.h >= 0 && dx <= width && dy <= height;
    const radius = (light.radius || 1) * tilesize * (light.animation ? 1.045 : 1) + 1;
    if (dx + radius < 0 || dy + radius < 0 || dx - radius > width || dy - radius > height) return false;
    if (dx >= 0 && dx <= width && dy >= 0 && dy <= height) return true;
    const bounds = beamBounds(light);
    return !bounds || bounds.right >= cameraX && bounds.bottom >= cameraY &&
        bounds.x <= cameraX + width && bounds.y <= cameraY + height;
}

function authoredLightAt(scene, clock) {
    if (!scene?.authoringAtmosphere) return;
    if (!worldClock) {importScripts('worldtime-worker.js');worldClock = self.WorldTime;}
    return worldClock.atmosphereLight(scene.authoringAtmosphere, clock);
}

function renderSkyShadows(view, scene, sky, options) {
    const inspect = options.inspectShadowProxies === true;
    const shadows = options.shadows !== false, playerShadow = options.playerShadow !== false;
    if (!inspect && !shadows && !playerShadow) return;
    const canvas = canvases.background;
    const scenery = frameShadowBodies(view, canvas);
    return heightShadows.draw(canvas, view, scene, sky, view.entityData, sprites, {shadows, playerShadow}, scenery, inspect, activeCompositor);
}

function frameShadowBodies(view, canvas) {
    return rendererExtensions?.shadowBodies?.(frameExtensions, {...view,
        viewportWidth: canvas.width, viewportHeight: canvas.height,
        casterClip: self.HeightShadows.casterClip(canvas.width, canvas.height)}) || [];
}

function playerLantern() {
    return {
        id: 9999,
        x: playerPosition.x + 8,
        y: playerPosition.y + 6,
        radius: 4,
        innerRadius: 0,
        intensity: 0.2,
        shadow: .45,
        owner: 'player',
    };
}

function lightInScene(light, scene) {
    return !boundedScene(scene) || insideScene(scene, light.x, light.y);
}

function insideScene(scene, x, y) {
    return x >= scene.x * tilesize && x < (scene.x + scene.width) * tilesize &&
        y >= scene.y * tilesize && y < (scene.y + scene.height) * tilesize;
}

// Broad radial lights fill a room. Reduce the cast in proportion to the
// lit area beyond a five-tile lantern, before flicker changes the radius.
function pointShadowStrength(source) {
    const strength = source.shadow ?? DEFAULT_POINT_SHADOW_STRENGTH;
    if (source.owner || (source.spread > 0 && source.spread < 360)) return strength;
    const radius = Math.max(5, source.radius || 0);
    return strength * (5 / radius) ** 2;
}

function samplePointLight(source, time, animated) {
    const light = animated && source.animation ? updateAnimatedLightSource(source, time) : source;
    if (source.global) return light;
    const shadow = pointShadowStrength(source);
    return shadow === light.shadow ? light : {...light, shadow};
}

function pointContribution(light, x, y) {
    const dx = x - light.x, dy = y - light.y, range = (light.radius || 1) * tilesize;
    const spread = Number(light.spread);
    if (spread > 0 && spread < 360) {
        const angle = Math.atan2(dy, dx) - ((Number(light.angle) || 0) + 90) * Math.PI / 180;
        if (Math.cos(angle) < Math.cos(spread * Math.PI / 360)) return 0;
    }
    return Math.max(0, 1 - Math.hypot(dx, dy) / range) * (light.intensity ?? 1) * pointShadowStrength(light);
}

function contactCastStrength(entity, view, skyOptions, scene, state) {
    if (!skyOptions && !state) return 0;
    const x = entity.translateX / view.scale + (entity.scaleX === -1 ? -8 : 8);
    const y = entity.depthY ?? entity.translateY / view.scale + tilesize;
    const sky = skyOptions && insideScene(scene, x, y);
    const options = sky ? skyOptions : state?.options;
    const draw = entity.drawData.find(part => part.shadowBody);
    if (!options || !draw || options[draw.shadowBody === 'player' ? 'playerShadow' : 'shadows'] === false) return 0;
    if (sky) return self.HeightShadows.casterDraw(entity, sprites, view.scale) ? frameSky.strength : 0;

    state.contactLights ??= lights.concat(tileLights, playerLantern()).filter(light =>
        !light.global && light.shadow !== 0 && lightInScene(light, state.scene) &&
        lightIntersectsView(light, view.cameraX, view.cameraY, canvases.entities.width, canvases.entities.height));
    let strength = 0;
    for (const light of state.contactLights) {
        if (light.owner === 'player' && draw.shadowBody === 'player') continue;
        strength = Math.max(strength, pointContribution(light, x, y));
        if (strength >= FULL_SUN_STRENGTH) break;
    }
    if (!strength) return 0;
    if (!self.HeightShadows) importScripts('height-shadows-worker.js');
    return self.HeightShadows.casterDraw(entity, sprites, view.scale) ? strength : 0;
}

function preparePointShadows(state) {
    if (!state) return;
    if (!state.pass) {
        if (!self.HeightShadows) importScripts('height-shadows-worker.js');
        state.pass = (state.mapId === bodyMap?.mapId && heightShadows) || (actorPointShadows ??= new self.HeightShadows.Pass());
        const {view, scene, options} = state, canvas = canvases.background;
        state.pass.prepare(canvas, view, scene, view.entityData, sprites,
            {shadows: options.shadows !== false, playerShadow: options.playerShadow !== false}, frameShadowBodies(view, canvas));
    }
    state.pass.pointFrame.foreground = state.foreground;
    return state.pass;
}

function drawFrameClouds(ctx, cameraX, cameraY, scale, operation) {
    const x = -Math.round(-cameraX), y = -Math.round(-cameraY);
    ctx.save();
    if (scale !== 1) ctx.scale(scale, scale);
    clipToScene(ctx, frameWeatherScene, x, y);
    self.SceneWeather.drawCloudLight(ctx, frameWeather.cloudLight, x, y, operation);
    ctx.restore();
}

// Build the receiver field only when the padded static terrain cache changes.
// The *visible cutout*, not the parallax bitmap underneath solid rock, emits light.
// A small, softly upscaled field can illuminate nearby walls, bridges and actors.
function terrainSpillRaster(cached, setting, areas) {
    const step = 4, width = Math.ceil(cached.canvas.width / step), height = Math.ceil(cached.canvas.height / step);
    const raster = new OffscreenCanvas(width, height);
    const rasterCtx = raster.getContext('2d', {willReadFrequently: true});
    rasterCtx.imageSmoothingEnabled = false;
    rasterCtx.drawImage(cached.canvas, 0, 0, width, height);
    let pixels;
    try {pixels = rasterCtx.getImageData(0, 0, width, height);}
    catch (error) {raster.width = raster.height = 0; return null;}
    const mask = new Uint8Array(width * height);
    let sources = 0;
    for (let y = 0; y < height; y++) {
        const worldY = cached.y + (y + .5) * cached.canvas.height / height;
        for (let x = 0; x < width; x++) {
            const i = y * width + x;
            if (pixels.data[i * 4 + 3] >= 64) continue;
            const worldX = cached.x + (x + .5) * cached.canvas.width / width;
            if (!areas.some(area => worldX >= area.x && worldY >= area.y &&
                worldX < area.x + area.w && worldY < area.y + area.h &&
                !(area.exclude || []).some(hole => worldX >= hole.x && worldY >= hole.y &&
                    worldX < hole.x + hole.w && worldY < hole.y + hole.h))) continue;
            mask[i] = 1;
            sources++;
        }
    }
    if (!sources) {raster.width = raster.height = 0; return null;}
    if (!self.AreaEmission) importScripts('area-emission-worker.js');
    const field = self.AreaEmission.build(mask, width, height, setting.radius / step);
    pixels.data.set(field.light);
    rasterCtx.putImageData(pixels, 0, 0);
    const bounce = new OffscreenCanvas(width, height);
    pixels.data.set(field.bounce);
    bounce.getContext('2d').putImageData(pixels, 0, 0);
    return {light: raster, bounce};
}

function drawTerrainIllumination(ctx, setting, cameraX, cameraY) {
    if (!(setting?.intensity > 0) || !(GLOBAL_LIGHT_INTENSITY < 1)) return;
    const cached = terrainCache.get('background');
    if (!cached) return;
    const areas = frameCutouts.filter(area => area?.colors?.length &&
        area.x < setting.x + setting.w && area.x + area.w > setting.x &&
        area.y < setting.y + setting.h && area.y + area.h > setting.y);
    if (!areas.length) return;
    const key = JSON.stringify([setting, frameCutoutKey]);
    cached.spillFields ??= new Map();
    if (!cached.spillFields.has(key)) {
        if (cached.spillFields.size >= 4) {
            const oldest = cached.spillFields.keys().next().value;
            const previous = cached.spillFields.get(oldest);
            if (previous) {
                previous.light.width = previous.light.height = 0;
                previous.bounce.width = previous.bounce.height = 0;
            }
            cached.spillFields.delete(oldest);
        }
        cached.spillFields.set(key, terrainSpillRaster(cached, setting, areas));
    }
    const field = cached.spillFields.get(key);
    if (!field) return;
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    const strength = Math.min(1, setting.intensity) * (1 - GLOBAL_LIGHT_INTENSITY);
    ctx.globalAlpha *= strength;
    ctx.imageSmoothingEnabled = true;
    const x = Math.round(cached.x - cameraX), y = Math.round(cached.y - cameraY);
    const {width, height} = cached.canvas;
    ctx.drawImage(field.light, 0, 0, field.light.width, field.light.height, x, y, width, height);
    frameTerrainBounce.push({image: field.bounce, strength, x, y, width, height});
    ctx.restore();
}

function sceneLightIntensity(scene, mapId, clock, atmosphereLight, options, state) {
    let intensity;
    if (atmosphereLight) {
        intensity = 1 - atmosphereLight.darkness;
    } else if (scene?.dn_cycle && scene.dn_cycle !== 'false') {
        const daylight = cycleDaylight(mapId, clock);
        const min = mapId === 'main' ? MAIN_MAP_MIN_LIGHT_INTENSITY : MIN_GLOBAL_LIGHT_INTENSITY;
        const max = mapId === 'main' ? MAIN_MAP_MAX_LIGHT_INTENSITY : MAX_GLOBAL_LIGHT_INTENSITY;
        intensity = min + daylight * (max - min);
    } else {
        intensity = 1 - (parseFloat(scene?.darkness) || 0);
    }
    if (state && options?.ambience !== false) {
        // Night haze gives way to the spatial daylight pass through dawn and dusk.
        const haze = 1 - (state.cloudLight?.daylight || 0);
        intensity = Math.max(0, intensity - state.darkness * haze);
    }
    return intensity;
}

function renderLightOverlay(lightSources, cameraX, cameraY, scale, serverTime, scene, tileLights, options, mapId, worldTime,
    atmosphereLight = authoredLightAt(scene, worldTime ?? serverTime + performance.now())) {

    OPTION_SHADOWS = options?.shadows ?? true;
    OPTION_PLAYER_SHADOW = options?.playerShadow ?? true;
    OPTION_DYNAMIC_LIGHTS = options?.dynamicLights !== false && options?.reducedMotion !== true;

    const weather = !composingWorld && sceneForecast(scene, mapId);
    let state = composingWorld ? frameWeather : null;
    if (weather && options?.ambience !== false) {
        if (!self.SceneWeather) importScripts('weather-worker.js');
        state = self.SceneWeather.sample(weather, worldTime ?? serverTime + performance.now());
    }
    GLOBAL_LIGHT_INTENSITY = sceneLightIntensity(scene, mapId, worldTime ?? serverTime + performance.now(), atmosphereLight, options, state);
    // Clear the light canvas
    let canvas = canvases['lighting'];
    let ctx = contexes['lighting'];

    ctx.save();
    ctx.globalCompositeOperation = 'source-over';
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    const bounded = boundedScene(scene);
    const inScene = light => lightInScene(light, scene);
    if (bounded) {
        // Clip the entire pass, including ambient tint, tile lights, flicker and the player's lantern.
        clipToScene(ctx, scene, cameraX, cameraY);
    }

    // Add global light
    const tint = atmosphereLight?.color || scene.authoringAtmosphere?.color || '#000000';
    const rgb = [1,3,5].map(i => parseInt(tint.slice(i,i+2),16));
    ctx.fillStyle = `rgba(${rgb.join(',')}, ${1 - GLOBAL_LIGHT_INTENSITY})`;
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // Local emitters add their light after the patches of sunlight and cloud shade.
    if (state?.snow) {
        ctx.fillStyle = `rgba(132, 182, 232, ${.24 * state.snow * state.opacity})`;
        if (composingWorld && !bounded && boundedScene(frameWeatherScene)) {
            const {x, y, width, height} = frameWeatherScene;
            ctx.fillRect(x * tilesize - cameraX, y * tilesize - cameraY, width * tilesize, height * tilesize);
        } else ctx.fillRect(0, 0, canvas.width, canvas.height);
    }
    if (state?.cloudLight) drawFrameClouds(ctx, cameraX, cameraY, 1, 'source-over');
    // Lava outlines already exist as transparent static terrain cutouts. Reuse
    // their cached geometry to light the entire nearby world, not isolated tile
    // centers, without regenerating a blur texture for every animated frame.
    if (composingWorld && rendererExtensions?.terrainIllumination) {
        const surfaceView = {cameraX, cameraY, scale: 1, viewportWidth: canvas.width,
            viewportHeight: canvas.height, sceneId: scene?.id};
        for (const setting of rendererExtensions.terrainIllumination(frameExtensions, surfaceView)) {
            drawTerrainIllumination(ctx, setting, cameraX, cameraY);
        }
    }


    const time = performance.now();
    frameLightTime = time;
    // Panels share one screen-space direction sampled at the player's feet.
    // Reuse the visible emitters and the sky direction that this frame already drew.
    const samplePanels = composingWorld && time >= nextPanelSample;
    let panelX = 3, panelY = 6, brightest = .02;
    if (samplePanels && frameSky?.strength > .02) {
        const cover = frameSky.cloudField ? self.SceneWeather.cloudCoverAt(frameSky.cloudField, playerPosition.x + 8, playerPosition.y + tilesize) : 0;
        brightest = 3 * (cover ? self.HeightShadows.coveredSunStrength(frameSky.strength, cover) : frameSky.strength);
        panelX = -frameSky.x * 7;
        panelY = -frameSky.y * 12;
    }
    const weight = composingWorld && terrainCache.get('background')?.prelit;
    const ground = weight && {ctx: contexes.entities, weight};
    if (ground) {
        ground.ctx.save();
        if (bounded) clipToScene(ground.ctx, scene, cameraX, cameraY);
    }
    function drawSource(source) {
        if (samplePanels && !source.global && !source.owner) {
            const x = playerPosition.x + 8, y = playerPosition.y + tilesize;
            const strength = pointContribution(source, x, y);
            if (strength > brightest) {
                brightest = strength;
                const dx = x - source.x, dy = y - source.y, distance = Math.max(tilesize, Math.hypot(dx, dy));
                panelX = 9 * dx / distance;
                panelY = 9 * dy / distance;
            }
        }
        const light = samplePointLight(source, time, OPTION_DYNAMIC_LIGHTS);
        const pointPass = !light.global && light.shadow > 0 ? preparePointShadows(framePointShadows) : null;
        drawLightSource(ctx, light, cameraX, cameraY, pointPass, source, ground);
    }

    if(lightSources) {
        // Draw each light source on the light canvas
        lightSources.filter((lightSource) => {
            // Light source in camera view
            // Glow-only companions do not consume the ordinary-light budget.
            return (lightSource.intensity ?? 1) > 0 && inScene(lightSource) &&
                lightIntersectsView(lightSource, cameraX, cameraY, canvas.width, canvas.height);
        }).slice(0, MAX_LIGHTS_TO_RENDER).forEach(drawSource);
    }

    // Draw tile lights
    for(let i = 0; i < tileLights.length; i++) {
        const lightSource = tileLights[i];
        if (lightSource.intensity === 0 || !inScene(lightSource)) continue;
        if (!lightIntersectsView(lightSource, cameraX, cameraY, canvas.width, canvas.height)) continue;
        drawSource(lightSource);
    }

    const lantern = playerLantern();
    if (inScene(lantern) && lightIntersectsView(lantern, cameraX, cameraY, canvas.width, canvas.height)) drawSource(lantern);
    if (ground) ground.ctx.restore();
    if (samplePanels) {
        nextPanelSample = time + 200;
        const x = Math.round(panelX), y = Math.round(panelY);
        if (x !== panelShadow?.x || y !== panelShadow?.y) {
            panelShadow = pendingPanelShadow = {x, y};
        }
    }
    if (composingWorld) {
        rendererExtensions?.draw('lighting', ctx, frameExtensions, {cameraX, cameraY, scale: 1,
            sources: {overhead: canvases.highEntities}});
    }
    ctx.restore();
}

function animatedGlow(source, time) {
    const intensity = source.glowIntensity || source.intensity;
    if (source.animation === 'pulse') {
        return {...source, glowIntensity: intensity * pulseBrightness(source, time)};
    }
    if (source.animation !== 'fire') return source;
    const flame = {...source};
    fireAnimation(flame, time);
    // Emission is independent of ordinary intensity: an existing tile light
    // can opt into a local glow with a zero-intensity authored companion.
    flame.glowIntensity = intensity * (1 + .2 * flame.flamePulse);
    return flame;
}

// The preview uses the same source-only pass on a transparent surface. Its
// coordinates and tilesize are resolution-scaled; glowRadius stays in art pixels.
function drawEmissiveGlow(ctx, sources, cameraX, cameraY, options = {}) {
    if (options.emissiveGlow === false || !Array.isArray(sources)) return 0;
    const scene = options.scene;
    const visible = sources.filter(source => source?.glowIntensity > 0 && lightInScene(source, scene));
    if (!visible.length) return 0;
    if (!self.EmissiveGlow) importScripts('emissive-glow-worker.js');
    emissiveGlowPass ??= new self.EmissiveGlow.Pass();
    const time = options.time ?? performance.now();
    const animated = options.dynamicLights !== false && options.reducedMotion !== true;
    const emitters = animated ? visible.map(source => animatedGlow(source, time)) : visible;
    const scale = options.scale || 1;
    ctx.save();
    if (scale !== 1) ctx.scale(scale, scale);
    if (boundedScene(scene)) clipToScene(ctx, scene, cameraX, cameraY);
    const drawn = emissiveGlowPass.draw(ctx, emitters, {
        cameraX, cameraY, width: ctx.canvas.width / scale, height: ctx.canvas.height / scale,
        pixelScale: tilesize / 16, darkness: 1 - GLOBAL_LIGHT_INTENSITY, onTexturePending: options.onTexturePending,
        emberTime: animated && options.ambience !== false && activeCompositor?.backend === 'webgl2' ? time : null,
        mask: (mask, source, region) => subtractEmissiveOcclusion(mask, source, region, options)
    });
    ctx.restore();
    return drawn;
}

function drawWorldEmission(ctx, view) {
    if (!view || !rendererExtensions?.backgroundEmission) return;
    const width = canvases.entities.width, height = canvases.entities.height;
    const projection = {...view, scale: 1, viewportWidth: width, viewportHeight: height,
        lightIntensity: GLOBAL_LIGHT_INTENSITY, footsteps: frameExtensions?.footsteps};
    const background = rendererExtensions.backgroundEmission(frameExtensions, projection);
    const ground = rendererExtensions.groundEmission?.(frameExtensions, projection) || [];
    if (!background.length && !ground.length) return;
    const emission = scratchCanvas(worldEmissionScratch, width, height);
    if (background.length) {
        for (const paint of background) paint(emission.ctx);
        emission.ctx.globalCompositeOperation = 'destination-out';
        emission.ctx.drawImage(canvases.background, 0, 0, width, height);
        emission.ctx.globalCompositeOperation = 'source-over';
    }
    // Ground reflections sit on the terrain. Both layers share the actor and roof stencil.
    for (const paint of ground) paint(emission.ctx);
    emission.ctx.globalCompositeOperation = 'destination-out';
    emission.ctx.drawImage(canvases.highEntities, 0, 0, width, height);
    const foreground = frameEmissionForeground?.();
    if (foreground) emission.ctx.drawImage(foreground.canvas, 0, 0, width, height);
    emission.ctx.globalCompositeOperation = 'source-over';
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    ctx.drawImage(emission.canvas, 0, 0, width, height, 0, 0, ctx.canvas.width, ctx.canvas.height);
    ctx.restore();
}

function subtractEmissiveOcclusion(ctx, source, region, options) {
    const shadow = source.shadow ?? DEFAULT_POINT_SHADOW_STRENGTH;
    if (shadow > 0 && (options.shadows !== false || options.playerShadow !== false)) {
        const pointPass = preparePointShadows(framePointShadows);
        const radius = region.width / 2;
        if (pointPass) {
            // A glow may extend beyond a tiny ordinary light. Reuse its mask
            // whenever that mask already covers the authored emission radius.
            const shadowSource = radius > (source.radius || 1) * tilesize
                ? {...source, radius: radius / tilesize} : source;
            const mask = pointPass.pointMask(shadowSource, beamBounds(shadowSource));
            if (mask) {
                ctx.globalCompositeOperation = 'destination-out';
                ctx.globalAlpha = Math.min(1, shadow);
                ctx.drawImage(mask.canvas, mask.x - region.worldX, mask.y - region.worldY);
                ctx.globalAlpha = 1;
            }
        }
        if (options.shadows !== false) {
            const frame = pointPass?.pointFrame;
            const independent = frame ? (frame.obstacles ??= obstacles.filter(p =>
                !p.proxyOwner || !pointPass.ownsPointBlocker(p.proxyOwner, frame.scenery))) : obstacles;
            const blockers = independent.filter(p => polygonIntersectsLight(p, source, radius));
            if (blockers.length) {
                ctx.save();
                ctx.translate(source.x - radius - region.worldX, source.y - radius - region.worldY);
                subtractShadows(ctx, {...source, radius: radius / tilesize, innerRadius: 0,
                    intensity: 1, shadow, animation: undefined}, blockers, region.width, region.height);
                ctx.restore();
            }
        }
    }
    if (!options.excludeWorld) return;
    ctx.globalCompositeOperation = 'destination-out';
    ctx.globalAlpha = 1;
    const foreground = frameEmissionForeground?.();
    const overlaps = !foreground?.regions || foreground.regions.some(r =>
        r.left < region.x + region.width && r.right > region.x && r.top < region.y + region.height && r.bottom > region.y);
    const erase = canvas => {
        if (!canvas) return;
        ctx.drawImage(canvas, region.x, region.y, region.width, region.height,
            0, 0, region.width, region.height);
    };
    if (overlaps) erase(foreground?.canvas);
    // A painted light includes its static receivers (e.g. both rows of a tall tent).
    // The foreground stencil above already covers visible actors and their overhead gear.
    if (!source.glowTexture) erase(canvases.highEntities);
}

function updateAnimatedLightSource(lightSource, time) {
    // Both renderers gate animation on this frame's settings. Canvas state
    // may belong to a previous frame when WebGPU samples the same map light.
    lightSource = {...lightSource};
    if (lightSource.animation instanceof Function) {
        lightSource.animation(lightSource, time);
    } else {
        switch (lightSource.animation) {
            case 'pulse':
                lightSource.intensity = (lightSource.intensity ?? 1) * pulseBrightness(lightSource, time);
                break;
            case 'fire':
                fireAnimation(lightSource, time);
                break;
            default:
                break
        }
    }
    return lightSource
}

const lightScratch = {}, shadowScratch = {}, gradientScratch = {}, worldEmissionScratch = {};
const pointForegroundScratch = {}, pointMaskScratch = {};
let obstacleRevision = 0;
function scratchCanvas(scratch, width, height) {
    if (!scratch.canvas) scratch.canvas = new OffscreenCanvas(width, height);
    if (scratch.canvas.width < width) scratch.canvas.width = width;
    if (scratch.canvas.height < height) scratch.canvas.height = height;
    const ctx = scratch.canvas.getContext('2d');
    ctx.imageSmoothingEnabled = false;
    ctx.globalCompositeOperation = 'source-over';
    ctx.clearRect(0, 0, width, height);
    return {canvas: scratch.canvas, ctx};
}

// The background palette doesn't contain emitters from the high layer.
// Square the gradient falloff and keep the warm pool behind the actors.
function lightPrelitGround(ground, gradient, {x, y, width, height}) {
    const pool = scratchCanvas(pointMaskScratch, width, height);
    pool.ctx.drawImage(gradient, 0, 0);
    pool.ctx.globalCompositeOperation = 'destination-in';
    pool.ctx.drawImage(gradient, 0, 0);
    const foreground = frameEmissionForeground?.();
    if (foreground) {
        pool.ctx.globalCompositeOperation = 'destination-out';
        pool.ctx.drawImage(foreground.canvas, -x, -y);
    }
    ground.ctx.globalCompositeOperation = 'screen';
    ground.ctx.globalAlpha = .68 * ground.weight;
    ground.ctx.drawImage(pool.canvas, 0, 0, width, height, x, y, width, height);
}

function drawLightSource(ctx, light, cameraX, cameraY, pointPass, source = light, ground) {
    const innerRadius = (light.innerRadius || 0) * tilesize;
    const outerRadius = (light.radius || 1) * tilesize;
    // Blit the active rectangle of shared scratch canvases on the terrain's pixel grid.
    // At half a pixel, nearest-neighbour sampling can pick up the previous light's edge.
    const offsetX = Math.round(-cameraX), offsetY = Math.round(-cameraY);
    const screenX = Math.round(light.global ? light.x : light.x - outerRadius) + offsetX;
    const screenY = Math.round(light.global ? light.y : light.y - outerRadius) + offsetY;
    const intensity = light.intensity ?? 1;
    let color = light.color || {r: 255, g: 255, b: 255};
    if (light.color && !light.global) {
        // On a translucent multiply lightmap the unpainted portion is white daylight.
        // Lift each channel to that floor so a colored point light cannot darken a sunny field.
        const channel = value => Math.round(value + (255 - value) * GLOBAL_LIGHT_INTENSITY);
        color = {r: channel(color.r), g: channel(color.g), b: channel(color.b)};
    }
    const flameCore = !!light.color && light.animation === 'fire';
    const spread = parseInt(light.spread || 0), innerSpread = parseInt(light.innerSpread || 0);
    const angle = parseInt(light.angle || 0);
    const width = Math.max(1, Math.ceil(light.global ? light.w : outerRadius * 2));
    const height = Math.max(1, Math.ceil(light.global ? light.h : outerRadius * 2));
    const gradientKey = ['gradient', width, height, outerRadius, innerRadius, intensity,
        color.r, color.g, color.b, spread, innerSpread, angle, !!light.global, flameCore].join(',');
    let gradientCanvas = imageCache[gradientKey];
    if (!gradientCanvas) {
        // Animated lights use one growing scratch surface instead of retaining each flicker.
        const scratch = light.animation && OPTION_DYNAMIC_LIGHTS
            ? scratchCanvas(gradientScratch, width, height)
            : {canvas: new OffscreenCanvas(width, height)};
        gradientCanvas = scratch.canvas;
        const gradientCtx = scratch.ctx || gradientCanvas.getContext('2d');
        gradientCtx.imageSmoothingEnabled = false;
        if (spread > 0) {
            const radians = toRad(angle + 90);
            const arc = gradientCtx.createConicGradient(radians - toRad(spread / 2), outerRadius, outerRadius);
            arc.addColorStop(0, `rgba(${color.r},${color.g},${color.b},0)`);
            arc.addColorStop(toPerc(spread / 2) - toPerc(innerSpread) / 2, `rgba(${color.r},${color.g},${color.b},${intensity})`);
            arc.addColorStop(toPerc(spread / 2) + toPerc(innerSpread) / 2, `rgba(${color.r},${color.g},${color.b},${intensity})`);
            arc.addColorStop(toPerc(spread), `rgba(${color.r},${color.g},${color.b},0)`);
            gradientCtx.fillStyle = arc;
            gradientCtx.beginPath();
            gradientCtx.arc(outerRadius, outerRadius, outerRadius, radians, spread, false);
            gradientCtx.closePath(); gradientCtx.fill();
            gradientCtx.globalCompositeOperation = 'destination-in';
        }
        if (light.global) {
            gradientCtx.fillStyle = `rgba(${color.r},${color.g},${color.b},${intensity})`;
        } else {
            const gradient = gradientCtx.createRadialGradient(outerRadius, outerRadius, innerRadius, outerRadius, outerRadius, outerRadius);
            if (flameCore && outerRadius > innerRadius) {
                // Let the actual animated flame keep its white-hot pixels inside the amber pool.
                const core = Math.min(1, tilesize / (outerRadius - innerRadius));
                gradient.addColorStop(0, `rgba(255,255,255,${intensity})`);
                gradient.addColorStop(core, `rgba(${color.r},${color.g},${color.b},${intensity * (1 - core)})`);
            } else {
                gradient.addColorStop(0, `rgba(${color.r},${color.g},${color.b},${intensity})`);
            }
            gradient.addColorStop(1, `rgba(${color.r},${color.g},${color.b},0)`);
            gradientCtx.fillStyle = gradient;
        }
        gradientCtx.fillRect(0, 0, width, height);
        gradientCtx.globalCompositeOperation = 'source-over';
        if (!light.animation || !OPTION_DYNAMIC_LIGHTS) addToImageCache(gradientKey, gradientCanvas);
    }

    let output = gradientCanvas;
    const region = {x: screenX, y: screenY, width, height};
    if (ground && light.overhead) lightPrelitGround(ground, gradientCanvas, region);
    if (pointPass && !light.global && light.shadow > 0 && (OPTION_SHADOWS || OPTION_PLAYER_SHADOW)) {
        const mask = pointPass.pointMask(source, beamBounds(source));
        const frame = pointPass.pointFrame;
        const independent = OPTION_SHADOWS ? (frame.obstacles ??= obstacles.filter(p =>
            !p.proxyOwner || !pointPass.ownsPointBlocker(p.proxyOwner, frame.scenery))) : [];
        const blockers = independent.filter(p => polygonIntersectsLight(p, source, outerRadius));
        if (mask || blockers.length) {
            region.x = Math.max(0, screenX);
            region.y = Math.max(0, screenY);
            region.width = Math.min(screenX + width, ctx.canvas.width) - region.x;
            region.height = Math.min(screenY + height, ctx.canvas.height) - region.y;
            if (region.width <= 0 || region.height <= 0) return;
            const cropX = region.x - screenX, cropY = region.y - screenY;
            const scratch = scratchCanvas(lightScratch, region.width, region.height);
            scratch.ctx.drawImage(gradientCanvas, cropX, cropY, region.width, region.height, 0, 0, region.width, region.height);
            if (blockers.length) {
                scratch.ctx.save();
                scratch.ctx.translate(-cropX, -cropY);
                subtractShadows(scratch.ctx, light, blockers, width, height);
                scratch.ctx.restore();
            }
            if (mask) {
                const cast = subtractPointMask(scratch.ctx, mask, frame, light, region, offsetX, offsetY, ground && !light.owner);
                if (cast) {
                    // Reuse the clipped mask and the real beam falloff, without
                    // tracing the light again or reading pixels from the canvas.
                    const {canvas, ctx, x, y, w, h} = cast;
                    ctx.globalCompositeOperation = 'destination-in';
                    ctx.drawImage(gradientCanvas, screenX - x, screenY - y);
                    ground.ctx.globalCompositeOperation = 'multiply';
                    ground.ctx.globalAlpha = ground.weight * Math.min(.7, light.shadow * 1.5);
                    ground.ctx.drawImage(canvas, 0, 0, w, h, x, y, w, h);
                }
            }
            output = scratch.canvas;
        }
    } else if (light.shadow > 0 && (OPTION_SHADOWS || OPTION_PLAYER_SHADOW)) {
        const staticShadow = !light.animation || !OPTION_DYNAMIC_LIGHTS;
        const shadowKey = [gradientKey, 'shadow', light.x, light.y, light.shadow, OPTION_SHADOWS, obstacleRevision].join(',');
        if (staticShadow && OPTION_SHADOWS && obstacles.length) {
            output = imageCache[shadowKey];
            if (!output) {
                const scratch = scratchCanvas(lightScratch, width, height);
                scratch.ctx.drawImage(gradientCanvas, 0, 0, width, height, 0, 0, width, height);
                subtractShadows(scratch.ctx, light, obstacles, width, height);
                output = new OffscreenCanvas(width, height);
                output.getContext('2d').drawImage(scratch.canvas, 0, 0, width, height, 0, 0, width, height);
                addToImageCache(shadowKey, output);
            }
        }
        // Buildings stay cached even while the player's shadow moves.
        const movingPolygons = !staticShadow && OPTION_SHADOWS ? obstacles.slice() : [];
        if (OPTION_PLAYER_SHADOW && playerPosition && source.owner !== 'player') {
            const playerPolygon = transformObstacles([{
                x: playerPosition.x + 6, y: playerPosition.y + 6, width: 6, height: 6
            }])[0];
            if (polygonIntersectsLight(playerPolygon, light, outerRadius)) movingPolygons.push(playerPolygon);
        }
        if (movingPolygons.length) {
            const scratch = scratchCanvas(lightScratch, width, height);
            scratch.ctx.drawImage(output, 0, 0, width, height, 0, 0, width, height);
            subtractShadows(scratch.ctx, light, movingPolygons, width, height);
            output = scratch.canvas;
        }
    }
    ctx.globalCompositeOperation = 'screen';
    ctx.drawImage(output, 0, 0, region.width, region.height,
        region.x, region.y, region.width, region.height);
}

function subtractPointMask(ctx, mask, frame, light, region, offsetX, offsetY, retainCast) {
    // The mask includes elevated receivers such as tree crowns. Keep those pixels
    // registered to the artwork while the flame changes radius, position and opacity.
    const x = mask.x + offsetX - region.x, y = mask.y + offsetY - region.y;
    const left = Math.max(0, x), top = Math.max(0, y);
    const right = Math.min(region.width, x + mask.canvas.width), bottom = Math.min(region.height, y + mask.canvas.height);
    if (right <= left || bottom <= top) return;

    const foreground = frame.foregroundSurface ??= frame.foreground?.();
    const screenLeft = region.x + left, screenTop = region.y + top;
    const cw = right - left, ch = bottom - top;
    const overlap = foreground && (!foreground.regions || foreground.regions.some(r =>
        r.left < screenLeft + cw && r.right > screenLeft && r.top < screenTop + ch && r.bottom > screenTop));
    const flameOpacity = light.animation === 'fire' ? .78 + .055 * (light.flamePulse || 0) : 1;
    ctx.globalCompositeOperation = 'destination-out';
    ctx.globalAlpha = Math.min(1, light.shadow * flameOpacity);
    let cast;
    if (overlap || retainCast) {
        const clipped = scratchCanvas(pointMaskScratch, cw, ch);
        clipped.ctx.drawImage(mask.canvas, left - x, top - y, cw, ch, 0, 0, cw, ch);
        if (overlap) {
            clipped.ctx.globalCompositeOperation = 'destination-out';
            clipped.ctx.drawImage(foreground.canvas, screenLeft, screenTop, cw, ch, 0, 0, cw, ch);
        }
        ctx.drawImage(clipped.canvas, 0, 0, cw, ch, left, top, cw, ch);
        if (retainCast) cast = {...clipped, x: screenLeft, y: screenTop, w: cw, h: ch};
    } else {
        ctx.drawImage(mask.canvas, left - x, top - y, cw, ch, left, top, cw, ch);
    }
    ctx.globalAlpha = 1;
    return cast;
}

function polygonIntersectsLight(polygon, light, radius) {
    return polygon.some(point => hypot(point.x - light.x, point.y - light.y) < radius);
}

function subtractShadows(ctx, light, polygons, width, height) {
    const outerRadius = (light.radius || 1) * tilesize, innerRadius = (light.innerRadius || 0) * tilesize;
    const mask = scratchCanvas(shadowScratch, width, height);
    const shade = mask.ctx.createRadialGradient(outerRadius, outerRadius, innerRadius, outerRadius, outerRadius, outerRadius);
    shade.addColorStop(0, `rgba(0,0,0,${(light.intensity ?? 1) * light.shadow})`);
    shade.addColorStop(1, 'rgba(0,0,0,0)');
    let drawn = 0;
    for (const polygon of polygons) {
        if (!polygonIntersectsLight(polygon, light, outerRadius)) continue;
        if (drawn++ >= MAX_SHADOWS_TO_RENDER) break;
        const shadow = calculateShadow(light.x, light.y, outerRadius, polygon, 0, 0, light.animation);
        if (!shadow.length) continue;
        mask.ctx.globalCompositeOperation = 'source-out';
        mask.ctx.fillStyle = shade;
        mask.ctx.beginPath();
        mask.ctx.moveTo(shadow[0].x - light.x + outerRadius, shadow[0].y - light.y + outerRadius);
        for (const point of shadow) mask.ctx.lineTo(point.x - light.x + outerRadius, point.y - light.y + outerRadius);
        mask.ctx.closePath(); mask.ctx.fill();
        mask.ctx.globalCompositeOperation = 'destination-out';
        mask.ctx.fillStyle = 'black'; mask.ctx.beginPath();
        mask.ctx.moveTo(polygon[0].x - light.x + outerRadius, polygon[0].y - light.y + outerRadius);
        for (const point of polygon) mask.ctx.lineTo(point.x - light.x + outerRadius, point.y - light.y + outerRadius);
        mask.ctx.closePath(); mask.ctx.fill();
        ctx.globalCompositeOperation = 'destination-out';
        ctx.drawImage(mask.canvas, 0, 0, width, height, 0, 0, width, height);
    }
}

function calculateShadow(lightX, lightY, lightRadius, polygon, cameraX, cameraY, animation) {
    const shadowPolygon = [];

    let firstShadowVertex = null;
    let lastShadowVertex = null;
    let hasSeenLight = false;
    let hasSeenShadow = false;
    let startInShadow = false;

    for (let i = 0; i < polygon.length; i++) {
        const currentVertex = polygon[i];
        const nextVertex = polygon[(i + 1) % polygon.length];

        // Calculate vectors from the light to the current and next vertices
        const currentDx = currentVertex.x - cameraX - lightX;
        const currentDy = currentVertex.y - cameraY - lightY;
        const nextDx = nextVertex.x - cameraX - lightX;
        const nextDy = nextVertex.y - cameraY - lightY;

        // Determine if the edge is facing the light source
        const isFacingLight = (currentDx * nextDy - currentDy * nextDx) < 0;

        if (i === 0 && !isFacingLight) {
            startInShadow = true;
        }

        if (isFacingLight) {
            hasSeenLight = true;
        } else {
            hasSeenShadow = true;
        }

        if (!isFacingLight) {
            if (startInShadow) {
                if (!hasSeenLight) {
                    lastShadowVertex = currentVertex;
                }
                if (hasSeenLight && firstShadowVertex === null) {
                    firstShadowVertex = currentVertex;
                }
            } else {
                if (!firstShadowVertex) {
                    firstShadowVertex = currentVertex;
                }
                lastShadowVertex = currentVertex;
            }
        }
    }

    if (!firstShadowVertex) {
        firstShadowVertex = polygon[0];
    }

    if (firstShadowVertex && lastShadowVertex) {

        let firstX = firstShadowVertex.x - cameraX;
        let firstY = firstShadowVertex.y - cameraY;
        let lastX = lastShadowVertex.x - cameraX;
        let lastY = lastShadowVertex.y - cameraY;

        // project the first and last shadow vertex to the light source
        const lengthFirst = Math.min(50, hypot(firstX - lightX, firstY - lightY));
        const directionFirstX = (firstX - lightX) / lengthFirst;
        const directionFirstY = (firstY - lightY) / lengthFirst;
        let firstShadowVertex2 = {
            x: lightX + directionFirstX * lightRadius * 3,
            y: lightY + directionFirstY * lightRadius * 3,
        };

        const lengthLast = Math.min(50, hypot(lastX - lightX, lastY - lightY));
        const directionLastX = (lastX - lightX) / lengthLast;
        const directionLastY = (lastY - lightY) / lengthLast;
        let lastShadowVertex2 = {
            x: lightX + directionLastX * lightRadius * 3,
            y: lightY + directionLastY * lightRadius * 3,
        };

        shadowPolygon.push({x: firstX, y: firstY});
        shadowPolygon.push(firstShadowVertex2);
        shadowPolygon.push(lastShadowVertex2);
        shadowPolygon.push({x: lastX, y: lastY});
    }

    return shadowPolygon;
}

function hypot(x, y) {
    return Math.sqrt(x * x + y * y);
}

function toPerc(angle) {
    return angle / 360;
}

function toRad(angle) {
    return angle * Math.PI / 180;
}

const IMPACT_RAYS = [
    [1, 0], [-1, 0], [0, 1], [0, -1],
];

// Short pixel bursts and steady target brackets, composed above scene lighting.
function drawCombatFeedback(ctx, feedback) {
    if (!feedback) return;
    ctx.save();
    const scale = feedback.scale;
    const rect = (x, y, width, height) => ctx.fillRect(
        Math.round(x - feedback.cameraX) * scale, Math.round(y - feedback.cameraY) * scale,
        width * scale, height * scale);
    const corners = (target, thickness, extension) => {
        const {x, y, width, height} = target;
        for (const [cx, cy, dx, dy] of [
            [x, y, 1, 1], [x + width, y, -1, 1],
            [x, y + height, 1, -1], [x + width, y + height, -1, -1],
        ]) {
            rect(cx - extension + (dx < 0 ? -4 : 0), cy - extension, 4 + extension * 2, thickness);
            rect(cx - extension, cy - extension + (dy < 0 ? -4 : 0), thickness, 4 + extension * 2);
        }
    };
    if (feedback.target) {
        ctx.fillStyle = '#231b24';
        corners(feedback.target, 3, 1);
        ctx.fillStyle = '#ffd66b';
        corners(feedback.target, 1, 0);
    }
    for (const impact of feedback.impacts) {
        const progress = impact.progress;
        const distance = 3 + Math.round((1 - Math.pow(1 - progress, 2)) * 7);
        const size = progress < 0.5 ? 2 : 1;
        ctx.globalAlpha = 1 - progress;
        for (const [dx, dy] of IMPACT_RAYS) {
            const x = impact.x + Math.round(dx * distance) - 1;
            const y = impact.y + Math.round(dy * distance) - 1;
            ctx.fillStyle = '#593526';
            rect(x - 1, y - 1, size + 2, size + 2);
            ctx.fillStyle = '#ffb13b';
            rect(x, y, size, size);
            ctx.fillStyle = '#fff2bf';
            rect(x, y, 1, 1);
        }
        if (progress < 0.25) {
            ctx.globalAlpha = 0.85 * (1 - progress / 0.25);
            ctx.fillStyle = '#593526';
            rect(impact.x - 4, impact.y - 2, 9, 5);
            rect(impact.x - 2, impact.y - 4, 5, 9);
            ctx.fillStyle = '#fff2bf';
            rect(impact.x - 3, impact.y - 1, 7, 3);
            rect(impact.x - 1, impact.y - 3, 3, 7);
        }
    }
    ctx.restore();
}

// World particles are composited in the same frame and camera as the map.
function drawWorldAmbience(context, ambience, view, width, height, worldTime, scene) {
    if (!ambience || !view || ambience.reducedMotion) return;
    if (!self.WorldParticles) importScripts('worldparticles-worker.js');
    const elapsed = (Date.now() - (ambience.epoch || 0)) / 1000;
    const daylight = sceneDaylight(scene, worldTime);
    context.save();
    if (ambience.bounds) {
        const {x, y, width: w, height: h} = ambience.bounds;
        context.beginPath(); context.rect((x - view.cameraX) * view.scale, (y - view.cameraY) * view.scale, w * view.scale, h * view.scale); context.clip();
    }
    for (const effect of ambience.effects || [{type: ambience.particles, count: ambience.particleCount}]) {
        for (const point of ambienceParticlePositions({particles: effect.type, particleCount: effect.count, design: effect.design}, view, elapsed, width, height)) {
            const reacted = self.WorldParticles.react(point, effect.type, elapsed, view, ambience.fx);
            self.WorldParticles.drawEffect(context, reacted, effect, elapsed, daylight);
        }
    }
    context.restore();
}
function ambienceParticlePositions(config, view, elapsed, width, height) {
    return self.WorldParticles.positions(config.particles, config.particleCount, elapsed,
        {x: view.cameraX, y: view.cameraY, scale: view.scale}, width, height, config.design);
}

function sceneDaylight(scene, time, mapId = 'main') {
    if (scene?.authoringAtmosphere) {
        if (!worldClock) {importScripts('worldtime-worker.js'); worldClock = self.WorldTime;}
        const config = scene.authoringAtmosphere;
        return config.cycle ? worldClock.atmosphereLight(config, time).daylight : 1 - config.dayDarkness;
    }
    return cycleDaylight(mapId, time);
}
function christmasWeatherScene(scene, forecast, player) {
    if (!forecast || scene?.weatherExposure === 'indoor') return;
    const {type, wind, intensity, outdoorSceneIds, indoorSceneIds, areas} = forecast;
    const id = String(scene?.id);
    if (scene?.weatherExposure !== 'outdoor' && indoorSceneIds?.includes(id)) return;
    const region = boundedScene(scene) && (scene.weatherExposure === 'outdoor' || outdoorSceneIds?.includes(id))
        ? scene
        : player && areas?.find(area => insideScene(area, player.x, player.y));
    if (!region) return;
    const authored = scene?.weather || scene?.authoringAtmosphere?.weather || self.SceneEnvironment.defaults.weather;
    return {...scene, ...region, weatherExposure: 'outdoor',
        weather: {...authored, mode: 'fixed', type, wind, intensity}};
}

function resolveWeatherScene(scene, {mapId, previewWeather: preset, christmasWeather, player, extensions}) {
    const seasonal = extensions?.['seasonal-foreground']?.weather;
    if (!preset && !christmasWeather && !seasonal?.length) return scene;
    if (!self.SceneEnvironment) importScripts('sceneenvironment.js');
    const environment = self.SceneEnvironment;
    const allowed = environment.typesForMap(mapId);
    // Forecasts and preview controls can outlive a map transition.
    const christmas = christmasWeather && allowed.includes(christmasWeather.type)
        ? christmasWeatherScene(scene, christmasWeather, player) : undefined;
    if (christmas) scene = christmas;
    if (!boundedScene(scene)) return scene;
    const override = !christmas && seasonal?.length ? environment.seasonalWeather(scene, seasonal, mapId) : undefined;
    const preview = allowed.includes(preset) && (override || environment.outdoors(scene));
    if (!override && !preview) return scene;
    const authored = scene.weather || scene.authoringAtmosphere?.weather || environment.defaults.weather;
    return {...scene, weather: {...authored, mode: 'fixed', ...(override || {}),
        ...(preview ? {type: preset, intensity: .85} : {})}};
}

function sceneForecast(scene, mapId) {
    const config = scene?.weather !== undefined ? scene.weather : scene?.authoringAtmosphere?.weather;
    if (!config) return null;
    if (!self.SceneEnvironment) importScripts('sceneenvironment.js');
    return self.SceneEnvironment.forecastForMap(config, mapId);
}

function sampleSceneWeather(scene, view, time, options, config = sceneForecast(scene, view?.mapId), weatherTime = time) {
    if (!config || scene.weatherExposure === 'indoor' || !view || view.ambienceEnabled === false || options?.ambience === false) return;
    if (!self.SceneWeather) importScripts('weather-worker.js');
    return self.SceneWeather.sample(config, weatherTime, sceneDaylight(scene, time, view.mapId));
}

function drawSceneWeather(context, scene, view, time, animationClock, state = sampleSceneWeather(scene, view, time)) {
    if (!state) return;
    self.SceneWeather.draw(context, state, {...view,
        bounds: {x: scene.x * 16, y: scene.y * 16, w: scene.width * 16, h: scene.height * 16}}, animationClock);
}
