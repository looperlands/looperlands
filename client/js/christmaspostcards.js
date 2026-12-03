define(['christmaspostcard-art'], function (Art) {
    const defaultGreeting = 'Warm wishes this Christmas!';
    const preparingExports = 'Preparing downloads…';
    const names = {main: 'Main', duckville: 'Duckville', m88n2: 'M88N2'};
    const filename = 'looperlands-christmas-postcard';
    const christmasCaption = 'My Christmas postcard from ';
    const xCaption = christmasCaption + '@LooperLands ❄️';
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
            this.preview = document.getElementById('christmas-postcard-preview');
            this.viewfinder = document.getElementById('christmas-postcard-shutter');
            this.socials = Array.from(this.dialog.querySelectorAll('[data-postcard-platform]'));
            this.greeting = document.getElementById('christmas-postcard-greeting');
            this.png = document.getElementById('christmas-postcard-png');
            this.gif = document.getElementById('christmas-postcard-gif');
            this.share = document.getElementById('christmas-postcard-share');
            this.status = document.getElementById('christmas-postcard-status');
            this.motionPreference = window.matchMedia('(prefers-reduced-motion: reduce)');
            this.base = document.createElement('canvas');
            this.base.width = this.preview.width = Art.width;
            this.base.height = this.preview.height = Art.height;
            this.listeners = new AbortController();
            const options = {signal: this.listeners.signal};
            this.trigger.addEventListener('click', event => {
                event.stopPropagation();
                void this.takePhoto();
            }, options);
            this.trigger.addEventListener('keydown', event => event.stopPropagation(), options);
            for (const type of ['click', 'mousemove', 'touchstart', 'keydown']) {
                this.dialog.addEventListener(type, event => event.stopPropagation(), options);
            }
            this.dialog.addEventListener('close', () => {
                if (this.dialog.open) return;
                this.clearDraft();
                if (!this.trigger.hidden && !this.trigger.disabled) this.trigger.focus();
            }, options);
            this.greeting.addEventListener('input', () => this.updateCard(), options);
            this.share.addEventListener('click', () => void this.shareCard(), options);
            for (const link of this.socials) {
                link.addEventListener('click', event => this.shareOnPlatform(event, link), options);
            }
            this.png.download = filename + '.png';
            this.gif.download = filename + '.gif';
        }

        setAvailable(available) {
            this.available = available;
            this.trigger.hidden = !available;
            if (available && !this.logoLoad) {
                this.logoLoad = loadLogo().then(logo => {
                    this.logo = logo;
                    if (logo && this.dialog.open && !this.listeners.signal.aborted) this.updateCard();
                });
            }
        }

        isOpen() {
            return this.dialog.open;
        }

        canCapture() {
            const game = this.game;
            return this.available && game.started && game.playerPositionReady && !game.player?.isDead &&
                !game.mapTransition?.active && !game.minigameLoaded && !game.arcadeSession &&
                !game.scriptedSequence?.cameraActive && !game.renderer.inspectShadowProxies;
        }

        async takePhoto() {
            if (this.trigger.disabled || this.dialog.open || this.listeners.signal.aborted) return;
            if (!this.canCapture()) {
                this.game.showNotification('Return to the world to take a Christmas photo.');
                return;
            }
            const {game} = this;
            const {map, sessionId} = game;
            const place = game.getViewScene()?.name || names[map.mapId] || map.mapId;
            this.trigger.disabled = true;
            this.viewfinder.classList.add('framing');
            try {
                const {bitmap: image, focus} = await game.renderer.captureWorldPhoto(map.mapId);
                if (game.map !== map || game.sessionId !== sessionId || !this.canCapture() || this.listeners.signal.aborted) {
                    image.close();
                    return;
                }
                const sender = game.player.title?.trim() || game.player.name?.trim() || 'A Looper';
                this.photo = {image, focus, sender, place};
                this.preview.setAttribute('aria-label', 'Christmas postcard from ' + sender + ' at ' + place);
                await this.playShutter();
                if (this.photo?.image !== image) return;
                if (game.map !== map || game.sessionId !== sessionId || !this.canCapture()) {
                    this.clearDraft();
                    return;
                }
                this.greeting.value = defaultGreeting;
                game.keyboardHandler?.handleBlur();
                game.touchListener?.reset();
                this.dialog.showModal();
                this.updateCard();
                this.previewStarted = performance.now();
                this.animation = requestAnimationFrame(time => this.animate(time));
            } catch (error) {
                this.clearDraft();
                if (this.dialog.open) this.dialog.close();
                if (!this.listeners.signal.aborted) game.showNotification('The photo could not be taken. Try again.');
            } finally {
                if (!this.listeners.signal.aborted) {
                    this.resetViewfinder();
                    this.trigger.disabled = false;
                    if (!this.dialog.open && !this.trigger.hidden) this.trigger.focus();
                }
            }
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
            Art.drawCard(this.base.getContext('2d'), {...this.photo, logo: this.logo}, greeting);
            this.paintPreview(.18);
            this.clearExports();
            this.status.textContent = preparingExports;
            const draft = this.draft = {};
            this.exportTimer = setTimeout(() => this.prepareExports(draft), 300);
        }

        paintPreview(offset) {
            const ctx = this.preview.getContext('2d');
            ctx.drawImage(this.base, 0, 0);
            Art.drawMotion(ctx, offset);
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
            this.paintPreview(.18);
            this.preview.toBlob(blob => this.readyFile(draft, blob, 'png'));
            this.encodeGif(draft);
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
            cancelAnimationFrame(this.animation);
            this.lastPreview = undefined;
            this.photo?.image.close();
            this.photo = null;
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
