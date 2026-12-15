define(['christmaspostcard-art', 'mapnames', 'memoryhandoff', 'photostore', 'photoalbum', 'wallprint'], function (Art, mapNames, MemoryHandoff, PhotoStore, PhotoAlbum, WallPrint) {
    const defaultGreeting = 'Warm wishes this Christmas!';
    const preparingExports = 'Preparing downloads…';
    const filename = 'looperlands-christmas-postcard';
    const christmasCaption = 'My Christmas postcard from ';
    const xCaption = christmasCaption + '@LooperLands ❄️';

    function photoPlace(game, mapId) {
        if (Object.prototype.hasOwnProperty.call(mapNames, mapId)) return mapNames[mapId];
        const sceneName = game.getViewScene()?.name?.trim();
        return sceneName && sceneName !== mapId ? sceneName : 'LooperLands';
    }

    const platforms = {
        instagram: {
            name: 'Instagram', url: 'https://www.instagram.com/', format: 'png',
            caption: christmasCaption + '@looperlands ❄️'
        },
        x: {
            name: 'X', url: 'https://x.com/intent/tweet?' + new URLSearchParams({text: xCaption}), format: 'gif'
        },
        discord: {
            name: 'Discord', url: 'https://discord.com/app', format: 'gif',
            caption: christmasCaption + 'LooperLands ❄️ https://discord.gg/xePD9bFTNH'
        }
    };

    function loadLogo() {
        const image = new Image();
        image.src = 'img/common/looperlands-postcard-logo.png';
        return image.decode().then(() => image, () => null);
    }

    function setLink(link, url) {
        if (url) link.href = url;
        else link.removeAttribute('href');
        link.setAttribute('aria-disabled', String(!url));
    }

    class ChristmasPostcards {
        constructor(game) {
            this.game = game;
            this.trigger = document.getElementById('christmas-postcard-button');
            this.dialog = document.getElementById('christmas-postcard');
            this.title = document.getElementById('christmas-postcard-title');
            this.preview = document.getElementById('christmas-postcard-preview');
            this.viewfinder = document.getElementById('christmas-postcard-shutter');
            this.socials = Array.from(this.dialog.querySelectorAll('[data-postcard-platform]'));
            this.greeting = document.getElementById('christmas-postcard-greeting');
            this.png = document.getElementById('christmas-postcard-png');
            this.gif = document.getElementById('christmas-postcard-gif');
            this.share = document.getElementById('christmas-postcard-share');
            this.status = document.getElementById('christmas-postcard-status');
            this.photoResult = document.getElementById('postcard-photo-result');
            this.memory = document.getElementById('postcard-share-memory');
            this.memoryStatus = document.getElementById('postcard-memory-status');
            this.motionPreference = window.matchMedia('(prefers-reduced-motion: reduce)');
            this.base = document.createElement('canvas');
            this.base.width = this.preview.width = Art.width;
            this.base.height = this.preview.height = Art.height;
            this.listeners = new AbortController();
            const options = {signal: this.listeners.signal};
            this.album = new PhotoAlbum(document.getElementById('photo-album'), options.signal);
            this.albumToggle = document.getElementById('postcard-album-toggle');
            this.albumStatus = document.getElementById('postcard-album-status');
            this.cameraBody = document.getElementById('postcard-camera-body');
            this.albumToggle.addEventListener('click', () => {
                if (this.cameraBody.hidden) this.closeAlbum();
                else this.openAlbum();
            }, options);
            this.trigger.addEventListener('click', event => {
                event.stopPropagation();
                void this.takePhoto();
            }, options);
            this.trigger.addEventListener('keydown', event => {
                if (event.key === 'Enter' || event.key === ' ') event.stopPropagation();
            }, options);
            for (const type of ['click', 'mousemove', 'touchstart', 'keydown']) {
                this.dialog.addEventListener(type, event => event.stopPropagation(), options);
            }
            this.dialog.addEventListener('close', () => {
                if (this.dialog.open) return;
                this.clearDraft();
                if (!this.trigger.hidden && !this.trigger.disabled) this.opener?.focus();
            }, options);
            this.bindLens(options);
            this.greeting.addEventListener('input', () => this.updateCard(), options);
            this.share.addEventListener('click', () => void this.shareCard(), options);
            this.memory.addEventListener('click', () => this.shareMemory(), options);
            for (const link of this.socials) {
                link.addEventListener('click', event => this.shareOnPlatform(event, link), options);
            }
            this.png.download = filename + '.png';
            this.gif.download = filename + '.gif';
        }

        bindLens(options) {
            this.lensFields = Object.fromEntries(['zoom', 'light', 'depth'].map(name =>
                [name, document.getElementById('postcard-' + name)]));
            this.shutterMode = document.getElementById('postcard-shutter-mode');
            this.retake = document.getElementById('postcard-retake');
            this.retake.addEventListener('click', () => void this.retakePhoto(), options);
            this.scratch = document.createElement('canvas');
            this.scratch.width = 120;
            this.scratch.height = 65;
            for (const [name, input] of Object.entries(this.lensFields)) {
                input.addEventListener('change', () => {
                    this.settings = {...this.settings, [name]: name === 'zoom' ? Number(input.value) : input.value};
                    this.updateCard();
                }, options);
            }
            document.getElementById('postcard-reset').addEventListener('click', () => {
                this.resetLens();
                this.shutterMode.value = 'instant';
                this.updateCard();
            }, options);
            for (const button of this.dialog.querySelectorAll('[data-postcard-pan]')) {
                const [x, y] = button.dataset.postcardPan.split(',').map(Number);
                button.addEventListener('click', () => this.pan(x * .1, y * .1), options);
            }
            this.preview.addEventListener('pointerdown', event => {
                if (!event.isPrimary || event.button !== 0 || !this.photo) return;
                const rect = this.preview.getBoundingClientRect();
                const y = (event.clientY - rect.top) / rect.height * Art.height;
                const x = (event.clientX - rect.left) / rect.width * Art.width;
                if (y < Art.photo.y || y > Art.photo.y + Art.photo.height ||
                    x < Art.photo.x || x > Art.photo.x + Art.photo.width) return;
                this.drag = {x: event.clientX, y: event.clientY, id: event.pointerId, settings: this.settings};
                this.preview.setPointerCapture(event.pointerId);
            }, options);
            this.preview.addEventListener('pointermove', event => {
                if (this.drag?.id !== event.pointerId) return;
                const rect = this.preview.getBoundingClientRect();
                this.pan((this.drag.x - event.clientX) / (rect.width * Art.photo.width / Art.width),
                    (this.drag.y - event.clientY) / (rect.height * Art.photo.height / Art.height), this.drag.settings);
            }, options);
            this.preview.addEventListener('lostpointercapture', event => {
                if (this.drag?.id === event.pointerId) this.drag = null;
            }, options);
        }

        resetLens() {
            const zoom = this.photo?.focus ? Art.defaultFraming.zoom : 0;
            this.settings = {...Art.defaultFraming, zoom};
            for (const [name, field] of Object.entries(this.lensFields)) field.value = this.settings[name];
        }

        pan(dx, dy, start = this.settings) {
            if (!this.photo) return;
            const {image, focus} = this.photo;
            const next = Art.panPhoto(image, focus, start, dx, dy);
            if (next.x === this.settings.x && next.y === this.settings.y) return;
            this.settings = next;
            this.updateCard();
        }

        setAvailable(available, seasonal = false) {
            this.available = available;
            this.seasonal = seasonal;
            this.trigger.setAttribute('aria-label', seasonal ? 'Christmas postcard' : 'World camera');
            this.trigger.title = seasonal ? 'Take a Christmas postcard photo (P)' : 'Take a world photo (P)';
            this.trigger.hidden = !available;
            if (available && seasonal && !this.logoLoad) {
                this.logoLoad = loadLogo().then(logo => {
                    this.logo = logo;
                    if (logo && this.dialog.open && !this.listeners.signal.aborted) this.updateCard();
                });
            }
        }

        isOpen() {
            return this.dialog.open;
        }

        openAlbum(opener) {
            if (opener) {
                if (!this.available || this.dialog.open) return;
                this.opener = opener;
                this.game.keyboardHandler?.handleBlur();
                this.game.touchListener?.reset();
                this.dialog.classList.add('postcard-photo-only');
                this.dialog.showModal();
            }
            this.title.textContent = 'Photo album';
            this.cameraBody.hidden = true;
            this.albumToggle.hidden = !this.photo;
            this.albumToggle.textContent = 'Back to shot';
            this.dialog.scrollTop = 0;
            this.album.open(this.game.storage, this.saving);
        }

        closeAlbum() {
            this.album.close();
            this.albumToggle.hidden = this.cameraBody.hidden = false;
            this.albumToggle.textContent = 'Album';
            this.title.textContent = this.photo?.seasonal ? 'Christmas postcard' : 'World camera';
            this.dialog.scrollTop = 0;
        }

        canCapture() {
            const game = this.game;
            return this.available && game.started && game.playerPositionReady && !game.player?.isDead &&
                !game.mapTransition?.active && !game.minigameLoaded && !game.arcadeSession &&
                !game.scriptedSequence?.cameraActive && !game.renderer.inspectShadowProxies;
        }

        async takePhoto(opener = this.trigger) {
            if (this.trigger.disabled || this.dialog.open || this.listeners.signal.aborted) return;
            if (!this.canCapture()) {
                this.game.showNotification('Return to the world to take a photo.');
                return;
            }
            const {game} = this;
            const {map, sessionId} = game;
            const seasonal = this.seasonal;
            const place = photoPlace(game, map.mapId);
            this.opener = opener;
            this.trigger.disabled = true;
            this.viewfinder.classList.add('framing');
            try {
                const {bitmap: image, focus, subjects} = await game.renderer.captureWorldPhoto(map.mapId);
                if (game.map !== map || game.sessionId !== sessionId || !this.canCapture() || this.listeners.signal.aborted) {
                    image.close();
                    return;
                }
                const sender = game.player.title?.trim() || game.player.name?.trim() || 'A Looper';
                this.photo = {image, focus, sender, place, seasonal};
                this.dialog.classList.toggle('postcard-photo-only', !seasonal);
                this.title.textContent = seasonal ? 'Christmas postcard' : 'World camera';
                this.png.download = (seasonal ? filename : 'looperlands-photo') + '.png';
                this.preview.setAttribute('aria-label', seasonal ?
                    'Christmas postcard from ' + sender + ' at ' + place : 'Photo at ' + place);
                await this.playShutter();
                if (this.photo?.image !== image) return;
                if (game.map !== map || game.sessionId !== sessionId || !this.canCapture()) {
                    this.clearDraft();
                    return;
                }
                this.resetLens();
                this.shutterMode.value = 'instant';
                this.greeting.value = defaultGreeting;
                game.keyboardHandler?.handleBlur();
                game.touchListener?.reset();
                this.dialog.showModal();
                this.finishCapture(subjects);
                this.previewStarted = performance.now();
                if (seasonal) this.animation = requestAnimationFrame(time => this.animate(time));
            } catch (error) {
                this.clearDraft();
                if (this.dialog.open) this.dialog.close();
                if (!this.listeners.signal.aborted) game.showNotification('The photo could not be taken. Try again.');
            } finally {
                if (!this.listeners.signal.aborted) {
                    this.resetViewfinder();
                    this.trigger.disabled = false;
                    if (!this.dialog.open && !this.trigger.hidden) this.opener?.focus();
                }
            }
        }

        async retakePhoto() {
            if (this.retake.disabled || !this.dialog.open || !this.photo || !this.canCapture()) return;
            const {game} = this;
            const {map, sessionId} = game;
            const previous = this.photo;
            const slow = this.shutterMode.value === 'motion';
            this.retake.disabled = true;
            this.status.textContent = 'Taking a new photo…';
            try {
                const {bitmap: image, focus, subjects} = await game.renderer.captureWorldPhoto(map.mapId, slow);
                if (game.map !== map || game.sessionId !== sessionId || !this.canCapture() ||
                    !this.dialog.open || this.photo !== previous || this.listeners.signal.aborted) {
                    image.close();
                    if (this.photo === previous && this.dialog.open) {
                        this.status.textContent = 'The world changed before the photo was ready.';
                    }
                    return;
                }
                previous.image.close();
                this.photo = {...previous, image, focus, place: photoPlace(game, map.mapId)};
                game.audioManager.playSound('postcard-shutter');
                this.finishCapture(subjects);
            } catch (_) {
                if (this.dialog.open && this.photo === previous) this.status.textContent = 'Retake failed. Your previous photo is still here.';
            } finally {
                this.retake.disabled = false;
            }
        }

        finishCapture(subjects) {
            this.updateCard();
            this.dialog.scrollTop = 0;
            this.photoResult.textContent = '';
            this.photoResult.className = '';
            const shot = this.shot = (this.shot || 0) + 1;
            // Freeze the shutter crop before panning, sharing or closing can change the draft.
            const picture = this.worldPhotoCanvas();
            const image = this.draft.image = this.encodeWorldPhoto(picture);
            this.albumStatus.textContent = '';
            this.saving = PhotoStore.save(this.game.storage, this.photo.place, image).catch(() => {
                if (this.shot === shot && this.photo) {
                    this.albumStatus.textContent = 'Album save failed. Download the PNG to keep this shot.';
                }
            });
            if (!subjects || !this.game.client?.supportsPhotoQuests) return;
            this.reportPhoto(subjects, picture);
        }

        reportPhoto(subjects, picture) {
            const {image, focus} = this.photo;
            const [x, y, width, height] = Art.framePhoto(image.width, image.height, focus, this.settings).crop;
            // Test the lens at shutter time. Panning or exporting an old print is not a new sighting.
            const framed = subjects.filter(({points}) => {
                let inside = 0;
                for (let i = 0; i < points.length; i += 2) {
                    if (points[i] >= x && points[i] < x + width && points[i + 1] >= y && points[i + 1] < y + height) inside++;
                }
                // Each point has two coordinates. Require a quarter of the silhouette.
                return inside > 0 && inside >= points.length / 2 * .25;
            });
            const ownId = this.game.player && String(this.game.player.id);
            // Do not lose the photographer when a crowded frame is capped.
            const ids = framed.filter(subject => subject.id !== ownId).map(subject => subject.id);
            if (framed.some(subject => subject.id === ownId)) ids.unshift(ownId);
            const client = this.game.client, shot = this.shot, framedIds = ids.slice(0, 64);
            if (!client.photoWall || !window.crypto?.subtle) return client.sendWorldPhoto(shot, framedIds);
            const saving = this.saving;
            WallPrint.prepare(picture).then(({pixels, digest}) => {
                if (client !== this.game.client) return;
                this.prints ||= new Map();
                this.prints.set(shot, {saving, pixels});
                setTimeout(() => this.prints.delete(shot), 30000);
                client.sendMessage([Types.Messages.WORLD_PHOTO_PRINT, shot, framedIds, digest]);
            }).catch(() => client.sendWorldPhoto(shot, framedIds));
        }

        showPhotoResult(shot, result) {
            if (result.added?.length) this.game.initAchievements?.();
            const pending = this.prints?.get(shot);
            this.prints?.delete(shot);
            if (pending && result.print) {
                const labelled = pending.saving.then(id => id && PhotoStore.label(id, result.added,
                    {...result.print, pixels: pending.pixels})).catch(() => {});
                if (shot === this.shot) this.saving = labelled;
            }
            if (shot !== this.shot) return;
            if (result.added?.length && !result.print) {
                this.saving = this.saving.then(id => id && PhotoStore.label(id, result.added)).catch(() => {
                    // A missing caption does not undo a saved picture or a confirmed sighting.
                });
            }
            if (!this.photo || !this.dialog.open) return;
            if (result.failed) {
                this.photoResult.textContent = 'Couldn’t save your Journal entry. Try Retake photo.';
                return;
            }
            const count = result.added.length;
            const heading = count ? (count === 1 ? 'New portrait!' : count + ' new portraits!') :
                result.duplicate ? 'Already in your journal' : 'No new subject in frame';
            const progress = result.done + '/' + result.total;
            this.photoResult.className = count ? 'portrait-added' : '';
            this.photoResult.textContent = heading + '   ' + progress;
            const detail = document.createElement('span');
            detail.textContent = [result.added.join('  •  '), result.returnHint ||
                (!count && !result.duplicate ? 'Get closer and retake the photo.' : '')].filter(Boolean).join(' — ');
            if (detail.textContent) this.photoResult.append(detail);
            if (count) this.game.audioManager?.playSound('achievement');
        }

        reducedMotion() {
            return this.motionPreference.matches || this.game.app.settings.getReducedMotion();
        }

        playShutter() {
            this.game.audioManager.playSound('postcard-shutter');
            const reduced = this.reducedMotion();
            this.viewfinder.classList.toggle('quiet', reduced);
            this.dialog.classList.toggle('quiet-capture', reduced);
            this.viewfinder.classList.add('snapped');
            return new Promise(resolve => setTimeout(resolve, reduced ? 85 : 215));
        }

        resetViewfinder() {
            this.viewfinder.classList.remove('framing', 'snapped', 'quiet');
        }

        updateCard() {
            if (!this.photo) return;
            const greeting = this.greeting.value.trim() || defaultGreeting;
            Art.drawCard(this.base.getContext('2d'), {...this.photo, settings: this.settings, scratch: this.scratch, logo: this.logo}, greeting);
            this.paintPreview(.18);
            this.clearExports();
            this.memory.disabled = false;
            this.status.textContent = preparingExports;
            const draft = this.draft = {};
            this.exportTimer = setTimeout(() => this.prepareExports(draft), 300);
        }

        paintPreview(offset) {
            const ctx = this.preview.getContext('2d');
            ctx.drawImage(this.base, 0, 0);
            if (this.photo?.seasonal) Art.drawMotion(ctx, offset);
        }

        animate(time) {
            if (!this.dialog.open || !this.photo) return;
            if (this.lastPreview === undefined || time - this.lastPreview >= 32) {
                this.lastPreview = time;
                this.paintPreview(this.reducedMotion() ? .18 : ((time - this.previewStarted) % Art.loopMilliseconds) / Art.loopMilliseconds);
            }
            this.animation = requestAnimationFrame(next => this.animate(next));
        }

        prepareExports(draft) {
            if (!this.photo.seasonal) {
                this.prepareWorldPng(draft);
                return;
            }
            this.paintPreview(.18);
            this.preview.toBlob(blob => this.readyFile(draft, blob, 'png'));
            this.encodeGif(draft);
        }

        shareMemory() {
            if (!this.photo || this.memory.disabled) return;
            const source = this.worldPhotoCanvas();
            this.memoryTransfer?.abort();
            this.memoryTransfer = new AbortController();
            this.memoryStatus.textContent = 'Opening Memories…';
            MemoryHandoff.share(window, () => this.encodeWorldPhoto(source),
                message => { this.memoryStatus.textContent = message; }, this.memoryTransfer.signal, this.photo.place);
        }

        worldPhotoCanvas() {
            const picture = document.createElement('canvas');
            const {x, y, width, height} = Art.photo;
            picture.width = width;
            picture.height = height;
            picture.getContext('2d').drawImage(this.base, x, y, width, height, 0, 0, width, height);
            return picture;
        }

        async encodeWorldPhoto(picture) {
            const encode = canvas => new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
            const limit = 1024 * 1024;
            const original = await encode(picture);
            if (!original || original.size <= limit) return original;
            const smaller = document.createElement('canvas');
            smaller.width = Math.floor(picture.width * .75);
            smaller.height = Math.floor(picture.height * .75);
            const ctx = smaller.getContext('2d');
            ctx.imageSmoothingEnabled = false;
            ctx.drawImage(picture, 0, 0, smaller.width, smaller.height);
            const blob = await encode(smaller);
            return blob && blob.size <= limit ? blob : null;
        }

        async prepareWorldPng(draft) {
            const blob = await (draft.image || this.encodeWorldPhoto(this.worldPhotoCanvas()));
            if (this.draft !== draft) return;
            if (blob) {
                draft.pngUrl = URL.createObjectURL(blob);
                setLink(this.png, draft.pngUrl);
                this.status.textContent = '';
            } else {
                this.status.textContent = 'The photo could not be exported. Retake to retry.';
            }
        }

        async encodeGif(draft) {
            let bitmap;
            try {
                bitmap = await createImageBitmap(this.base);
                if (this.draft !== draft) {
                    bitmap.close();
                    return;
                }
                const worker = this.worker = new Worker('js/christmaspostcard-gif-worker.mjs', {type: 'module'});
                const finish = blob => {
                    worker.terminate();
                    if (this.worker === worker) this.worker = null;
                    this.readyFile(draft, blob, 'gif');
                };
                worker.onmessage = event => finish(event.data);
                worker.onerror = () => finish(null);
                worker.postMessage(bitmap, [bitmap]);
            } catch (error) {
                bitmap?.close();
                if (this.draft === draft) {
                    this.worker?.terminate();
                    this.worker = null;
                }
                this.readyFile(draft, null, 'gif');
            }
        }

        readyFile(draft, blob, format) {
            if (this.draft !== draft) return;
            draft[format] = blob;
            if (blob) {
                draft[format + 'Url'] = URL.createObjectURL(blob);
                setLink(this[format], draft[format + 'Url']);
            }
            this.updateSocialLinks(draft);
            if (draft.gif === undefined || draft.png === undefined) return;
            for (const type of ['gif', 'png']) {
                if (!draft[type]) continue;
                const file = new File([draft[type]], filename + '.' + type, {type: draft[type].type});
                if (navigator.share && navigator.canShare?.({files: [file]})) {
                    draft.shareFile = file;
                    this.share.hidden = false;
                    break;
                }
            }
            if (this.status.textContent === preparingExports) {
                this.status.textContent = draft.gif && draft.png ? '' :
                    draft.gif ? 'PNG export is unavailable. You can still download the GIF.' :
                        draft.png ? 'GIF export is unavailable. You can still download the PNG.' :
                            'The card could not be exported. Take another photo to retry.';
            }
        }

        updateSocialLinks(draft) {
            for (const link of this.socials) {
                const platform = platforms[link.dataset.postcardPlatform];
                const format = draft?.[platform.format + 'Url'] ? platform.format :
                    platform.format === 'gif' && draft?.gif === null && draft.pngUrl ? 'png' : null;
                if (format) link.dataset.fileFormat = format;
                else delete link.dataset.fileFormat;
                setLink(link, format ? platform.url : null);
            }
        }

        shareOnPlatform(event, link) {
            const format = link.dataset.fileFormat;
            if (!format) {
                event.preventDefault();
                return;
            }
            const {name, caption} = platforms[link.dataset.postcardPlatform];
            const instructions = 'Attach the downloaded ' + format.toUpperCase() + ' in ' + name + '.';
            this.status.textContent = instructions;
            if (caption) void this.copyCaption(caption, instructions);
            this[format].click();
        }

        async copyCaption(caption, instructions) {
            let copied = false;
            try {
                await navigator.clipboard.writeText(caption);
                copied = true;
            } catch (_) {
                // In browsers without clipboard access, leave the caption visible for manual copying.
            }
            if (this.status.textContent === instructions) {
                this.status.textContent += copied ? ' Caption copied.' : ' Caption to paste: ' + caption;
            }
        }

        async shareCard() {
            const draft = this.draft;
            if (!draft?.shareFile) return;
            try {
                await navigator.share({
                    files: [draft.shareFile],
                    text: christmasCaption + 'LooperLands ❄️ https://looperlands.io/'
                });
            } catch (error) {
                if (error.name !== 'AbortError' && this.draft === draft) {
                    this.status.textContent = 'Download the card and attach it in the app you want to share to.';
                }
            }
        }

        clearExports() {
            clearTimeout(this.exportTimer);
            this.worker?.terminate();
            this.worker = null;
            for (const type of ['png', 'gif']) {
                if (this.draft?.[type + 'Url']) URL.revokeObjectURL(this.draft[type + 'Url']);
                setLink(this[type], null);
            }
            this.share.hidden = true;
            this.updateSocialLinks(null);
            this.draft = null;
        }

        clearDraft() {
            this.closeAlbum();
            this.albumStatus.textContent = '';
            cancelAnimationFrame(this.animation);
            this.lastPreview = undefined;
            this.photo?.image.close();
            this.photo = null;
            this.photoResult.textContent = '';
            this.drag = null;
            this.memoryTransfer?.abort();
            this.memory.disabled = true;
            this.memoryStatus.textContent = '';
            this.clearExports();
        }

        destroy() {
            this.listeners.abort();
            this.resetViewfinder();
            if (this.dialog.open) this.dialog.close();
            this.clearDraft();
            this.trigger.disabled = false;
            this.setAvailable(false);
        }
    }
    return ChristmasPostcards;
});
