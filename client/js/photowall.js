define(['photostore', 'wallprint', 'photo-wall-layout-worker'], function (album, print, frames) {
    function element(tag, text) {
        const node = document.createElement(tag);
        if (text) node.textContent = text;
        return node;
    }

    function button(label, action) {
        const control = element('button', label);
        control.type = 'button';
        control.addEventListener('click', action);
        return control;
    }

    const errors = {
        invalid: 'This print or frame could not be verified.',
        active: 'You already have a print on display or in line.',
        missing: 'You need an empty photo frame to hang a new photo.',
        refresh: 'This frame is no longer on the wall.',
        full: 'The wall and waiting list are full.',
        reconnect: 'Start a new game session from the lobby to refresh wall access.',
        access: 'Stand beside the wall with clubhouse access.'
    };

    function enlarge(canvas, title, parent) {
        const viewer = element('dialog');
        viewer.className = 'photo-wall wall-viewer';
        viewer.setAttribute('aria-label', title);
        viewer.append(canvas, element('p', title), button('Close photo', () => viewer.close()));
        viewer.addEventListener('click', event => {
            event.stopPropagation();
            if (event.target === viewer || event.target === canvas) viewer.close();
        });
        viewer.addEventListener('keydown', event => event.stopPropagation());
        viewer.addEventListener('close', () => viewer.remove(), {once: true});
        parent.append(viewer);
        viewer.showModal();
        return viewer;
    }

    const displays = new WeakMap();
    function clearPrints(renderer) {
        renderer.worker.postMessage({type: 'wallPrints', images: []});
    }
    return class PhotoWall {
        static inspect(game) {
            const {renderer, mouse, map} = game;
            const display = displays.get(renderer);
            if (!display?.prints?.length || display.client !== game.client) return false;
            const x = mouse.x / renderer.scale + renderer.camera.x - map.photoWallTile.x * 16;
            const y = mouse.y / renderer.scale + renderer.camera.y - map.photoWallTile.y * 16;
            const index = frames.findIndex(r => x >= r.x && x < r.x + r.width && y >= r.y && y < r.y + r.height);
            if (!display.prints[index]) return false;
            game.keyboardHandler?.handleBlur();
            display.viewer = enlarge(print.draw(display.prints[index]), 'Clubhouse photo', document.body);
            return true;
        }

        // Negative request IDs keep room updates independent of dialog replies.
        static syncDisplay(renderer, client, revision) {
            const previous = displays.get(renderer);
            if (previous && client === previous.client && revision === previous.revision) return;
            if (previous) {
                previous.viewer?.close();
                delete previous.client.wallDisplayReply;
                displays.delete(renderer);
                if (previous.client !== client || !client?.photoWall || !Number.isSafeInteger(revision)) clearPrints(renderer);
            }
            if (!client?.photoWall || !Number.isSafeInteger(revision)) return;

            const id = client.wallDisplayRequest = (client.wallDisplayRequest || 0) - 1;
            const display = {client, revision};
            displays.set(renderer, display);
            client.wallDisplayReply = (replyId, result) => {
                if (replyId !== id || displays.get(renderer) !== display) return;
                delete client.wallDisplayReply;
                if (!Array.isArray(result?.prints)) return clearPrints(renderer);
                display.prints = result.prints.slice(0, 6);
                const images = display.prints.map(pixels => {
                    const surface = new OffscreenCanvas(30, 16);
                    const ctx = surface.getContext('2d');
                    // The captured print already contains scene lighting. Compensate
                    // once before the indoor lighting pass shades the wall again.
                    ctx.filter = 'brightness(1.65) saturate(1.15)';
                    ctx.imageSmoothingQuality = 'high';
                    ctx.drawImage(print.draw(pixels), 0, 0, 30, 16);
                    return surface.transferToImageBitmap();
                });
                renderer.worker.postMessage({type: 'wallPrints', images}, images);
            };
            client.sendMessage([Types.Messages.PHOTO_WALL, id, ['display']]);
        }

        constructor(game) {
            this.game = game;
            this.dialog = element('dialog');
            this.dialog.className = 'photo-wall';
            this.dialog.setAttribute('aria-label', 'The Long Table photo wall');
            for (const type of ['click', 'mousemove', 'touchstart', 'keydown', 'keyup']) {
                this.dialog.addEventListener(type, event => event.stopPropagation());
            }
            this.dialog.addEventListener('cancel', event => {
                event.preventDefault();
                if (!this.pending) this.close();
            });
        }

        open(tile) {
            if (this.dialog.open) return;
            if (!this.game.client.photoWall) {
                this.game.showNotification('Photo wall unavailable in this session. Start a new game from the lobby.');
                return;
            }
            this.tile = tile;
            this.client = this.game.client;
            this.game.keyboardHandler?.handleBlur();
            document.body.append(this.dialog);
            this.dialog.showModal();
            this.watch = setInterval(() => {
                if (!this.present()) this.close();
            }, 150);
            this.request('view');
        }

        present() {
            return this.dialog.open && this.client === this.game.client && this.client.connection?.connected &&
                this.game.map?.mapId === 'burrwood' && this.game.player && !this.game.player.isDead && this.game.isNearTileAction(this.tile);
        }

        releasePhotos() {
            for (const url of this.urls || []) URL.revokeObjectURL(url);
            this.urls = [];
        }

        close() {
            this.releasePhotos();
            if (this.present()) this.game.showTileActionBubble(this.tile, this.tile.inspection);
            clearInterval(this.watch);
            clearTimeout(this.timeout);
            if (this.client) delete this.client.wallReply;
            this.pending = false;
            this.wall = null;
            this.selectedPrintId = null;
            this.dialog.close();
            this.dialog.replaceChildren();
            this.dialog.remove();
        }

        page(title, ...nodes) {
            this.releasePhotos();
            const heading = element('h2', title);
            heading.tabIndex = -1;
            this.dialog.replaceChildren(heading, ...nodes);
            if (!this.pending) this.dialog.append(button('Close', () => this.close()));
            heading.focus();
            this.dialog.scrollTop = 0;
        }

        request(...args) {
            if (this.pending || !this.present()) return;
            this.pending = true;
            this.page('The Long Table', element('p', 'Checking the wall…'));
            const id = this.client.wallRequest = (this.client.wallRequest || 0) + 1;
            this.client.wallReply = (replyId, result) => {
                if (id !== replyId) return;
                clearTimeout(this.timeout);
                delete this.client.wallReply;
                this.pending = false;
                if (!this.present()) return this.close();
                if (result.error) {
                    this.page('Photo wall', element('p', errors[result.error] || 'Unable to confirm. Check the wall before trying again.'),
                        button('Check wall', () => this.request('view')));
                    return;
                }
                this.wall = result;
                if (args[0] === 'hang') this.selectedPrintId = result.myEntries.at(-1)?.id;
                this.show();
            };
            this.timeout = setTimeout(() => this.client.wallReply?.(id, {error: 'timeout'}), 10000);
            this.client.sendMessage([Types.Messages.PHOTO_WALL, id, args]);
        }

        show() {
            const {slots, waitingCount, capacity, myEntries = [], books} = this.wall;
            const grid = element('div'), actions = element('div');
            grid.className = 'wall-grid';
            for (let i = 0; i < 6; i++) {
                const slot = slots[i];
                if (slot) {
                    const photo = button('', () => enlarge(print.draw(slot.pixels), slot.label, this.dialog));
                    const own = myEntries.find(entry => entry.position === i + 1);
                    photo.append(print.draw(slot.pixels), element('span', own ? 'Your print #' + own.id : slot.label));
                    grid.append(photo);
                } else {
                    const empty = element('figure');
                    empty.append(element('div'), element('figcaption', 'Open spot'));
                    grid.append(empty);
                }
            }
            const queue = element('p', waitingCount + ' / ' + (capacity - 6) + ' waiting · First in, first shown');
            if (this.wall.readOnly) {
                actions.append(element('p', 'Use your own persistent Looper to hang a print.'));
            } else {
                if (waitingCount >= capacity - 6) {
                    actions.append(element('p', errors.full));
                } else if (!books.length) {
                    actions.append(element('p', errors.missing));
                } else {
                    const count = books.reduce((total, book) => total + book.quantity, 0);
                    const balance = element('span', count + (count === 1 ? ' empty frame' : ' empty frames'));
                    balance.className = 'wall-balance';
                    actions.append(button(myEntries.length ? 'Hang another photo' : 'Choose from album', () => this.choose()), balance);
                }
                if (myEntries.length) actions.append(this.printControls(myEntries, grid));
            }
            this.page('The Long Table · Photo wall', grid, queue, actions, button('Refresh', () => this.request('view')));
        }

        printControls(entries, grid) {
            const controls = element('div');
            controls.className = 'wall-print-controls';
            const label = entry => 'Print #' + entry.id + (entry.position <= 6 ? ' · On display' : ' · In line at ' + (entry.position - 6));
            let selected = entries.find(entry => entry.id === this.selectedPrintId) || entries[0];
            if (entries.length === 1) {
                controls.append(element('span', label(selected)));
            } else {
                const select = element('select');
                select.setAttribute('aria-label', 'Your print');
                const selectPrint = entry => {
                    selected = entry;
                    this.selectedPrintId = entry.id;
                    select.value = entry.id;
                    Array.from(grid.children).forEach((photo, i) => photo.classList.toggle('wall-selected', i + 1 === entry.position));
                };
                for (const entry of entries) {
                    const option = element('option', label(entry));
                    option.value = entry.id;
                    select.append(option);
                    grid.children[entry.position - 1]?.addEventListener('click', () => selectPrint(entry));
                }
                select.addEventListener('change', () => selectPrint(entries[select.selectedIndex]));
                selectPrint(selected);
                controls.append(select);
            }
            controls.append(button('Change photo · Free', () => this.choose(selected)),
                button('Withdraw', () => this.confirmWithdrawal(selected)));
            return controls;
        }

        confirmWithdrawal(entry) {
            const slot = this.wall.slots[entry.position - 1];
            this.page('Withdraw print #' + entry.id + '?',
                slot ? print.draw(slot.pixels) : element('p', 'In line at ' + (entry.position - 6)),
                element('p', 'You’ll lose this frame. Choose Change photo to reuse it for free.'),
                button('Withdraw', () => this.request('withdraw', entry.id)), button('Cancel', () => this.show()));
        }

        async choose(entry, page = 0, ids) {
            const list = element('div', 'Opening your album…');
            const nav = element('div');
            this.page(entry ? 'Change print #' + entry.id : 'Choose a photo', list, nav, button('Back to wall', () => this.show()));
            try {
                ids ||= await album.keys(this.game.storage);
                if (!list.isConnected) return;
                if (!ids.length) {
                    list.textContent = 'No photos here yet. Use the camera to take one in this browser.';
                    return;
                }
                const size = 6, start = page * size;
                const photos = await album.read(ids.slice(start, start + size));
                if (!list.isConnected) return;
                list.textContent = '';
                list.className = 'wall-grid';
                for (const photo of photos) {
                    const image = element('img');
                    image.alt = photo.subjects?.join(', ') || '';
                    image.src = URL.createObjectURL(photo.image);
                    this.urls.push(image.src);
                    const select = button('', () => this.preview(image, entry, page, ids));
                    select.disabled = true;
                    image.onload = () => {select.disabled = false;};
                    image.onerror = () => {image.alt = 'Photo unavailable';};
                    select.append(image, element('span', photo.place));
                    list.append(select);
                }
                const previous = button('Previous', () => this.choose(entry, page - 1, ids));
                const next = button('Next', () => this.choose(entry, page + 1, ids));
                previous.disabled = !page;
                next.disabled = start + size >= ids.length;
                nav.append(previous, element('span', 'Page ' + (page + 1) + ' of ' + Math.ceil(ids.length / size)), next);
            } catch {
                if (list.isConnected) list.textContent = 'Could not open your album on this device.';
            }
        }

        preview(image, entry, page, ids) {
            const {books, slots} = this.wall;
            const pixels = print.prepare(image);
            const controls = element('div');
            const back = button('Back to album', () => this.choose(entry, page, ids));
            if (entry) {
                controls.append(button('Change photo · Free', () => this.request('replace', entry.id, pixels, true)));
            } else {
                const frame = element('select');
                frame.setAttribute('aria-label', 'Frame to spend');
                for (const {book, name, quantity} of books) {
                    const option = element('option', name + ' × ' + quantity);
                    option.value = book;
                    frame.append(option);
                }
                const label = slots.length < 6 && !this.wall.waitingCount ? 'Hang photo' : 'Join waiting list';
                const key = Array.from(crypto.getRandomValues(new Uint8Array(16)), n => n.toString(16).padStart(2, '0')).join('');
                if (books.length > 1) controls.append(frame);
                controls.append(button(label + ' · 1 frame', () => this.request('hang', frame.value, key, pixels, true)));
            }
            this.page(entry ? 'Replace print #' + entry.id + '?' : 'Photo preview', print.draw(pixels),
                element('p', 'Clubhouse visitors will see this photo and your avatar name.'),
                controls, back);
        }
    };
});
