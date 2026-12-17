define(['photostore', 'wallprint'], function (album, print) {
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
        used: 'That frame has already been used.',
        full: 'The wall and waiting list are full.',
        reconnect: 'Start a new game session from the lobby to refresh wall access.',
        access: 'Stand beside the wall with clubhouse access.'
    };

    const displays = new WeakMap();
    function clearPrints(renderer) {
        renderer.worker.postMessage({type: 'wallPrints', images: []});
    }
    return class PhotoWall {
        // Negative request IDs keep room updates independent of dialog replies.
        static syncDisplay(renderer, client, revision) {
            const previous = displays.get(renderer);
            if (previous && client === previous.client && revision === previous.revision) return;
            if (previous) {
                delete previous.client.wallDisplayReply;
                displays.delete(renderer);
                if (previous.client !== client || !client?.photoWall || !Number.isSafeInteger(revision)) clearPrints(renderer);
            }
            if (!client?.photoWall || !Number.isSafeInteger(revision)) return;

            const id = client.wallDisplayRequest = (client.wallDisplayRequest || 0) - 1;
            displays.set(renderer, {client, revision, id});
            client.wallDisplayReply = (replyId, result) => {
                if (replyId !== id || displays.get(renderer)?.id !== id) return;
                delete client.wallDisplayReply;
                if (!Array.isArray(result?.prints)) return clearPrints(renderer);
                const images = result.prints.slice(0, 6).map(pixels => {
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

        close() {
            if (this.present()) this.game.showTileActionBubble(this.tile, this.tile.inspection);
            clearInterval(this.watch);
            clearTimeout(this.timeout);
            if (this.client) delete this.client.wallReply;
            this.pending = false;
            this.wall = null;
            this.dialog.close();
            this.dialog.replaceChildren();
            this.dialog.remove();
        }

        page(title, ...nodes) {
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
                this.show();
            };
            this.timeout = setTimeout(() => this.client.wallReply?.(id, {error: 'timeout'}), 10000);
            this.client.sendMessage([Types.Messages.PHOTO_WALL, id, args]);
        }

        show() {
            const {slots, waitingCount, capacity, mine, books} = this.wall;
            const grid = element('div'), actions = element('div');
            grid.className = 'wall-grid';
            for (let i = 0; i < 6; i++) {
                const slot = slots[i], frame = element('figure');
                frame.append(slot ? print.draw(slot.pixels) : element('div'), element('figcaption', slot?.label || 'Open spot'));
                grid.append(frame);
            }
            const queue = element('p', waitingCount + ' / ' + (capacity - 6) + ' waiting · First in, first shown');
            if (this.wall.readOnly) {
                actions.append(element('p', 'Use your own persistent Looper to hang a print.'));
            } else if (mine) {
                actions.append(element('p', mine.position <= 6 ? 'Your print is on display.' : 'Your place in line · ' + (mine.position - 6)),
                    button('Withdraw my print', () => this.page('Withdraw your print?',
                        element('p', 'Your original stays in your album. The frame won’t be returned.'),
                        button('Withdraw', () => this.request('withdraw', mine.id)), button('Cancel', () => this.show()))));
            } else if (waitingCount + slots.length >= capacity) {
                actions.append(element('p', errors.full));
            } else if (!books.length) {
                actions.append(element('p', 'Bring an empty wooden frame from Iris to hang a print.'));
            } else {
                actions.append(element('p', 'Choose a frame from Iris'));
                for (const book of books) actions.append(button(book.name, () => this.choose(book)));
            }
            this.page('The Long Table · Photo wall', grid, queue, actions, button('Refresh', () => this.request('view')));
        }

        async choose(book) {
            const list = element('div');
            list.textContent = 'Opening your album…';
            this.page(book.name, list, button('Back', () => this.show()));
            try {
                const photos = await album.prints(this.game.storage, book.book);
                if (!list.isConnected) return;
                list.textContent = photos.length ? '' : 'No verified shots for this book in this browser.';
                if (photos.length) list.className = 'wall-grid';
                for (const photo of photos) {
                    const select = button('', () => this.preview(book, photo));
                    select.append(print.draw(photo.pixels), element('span', photo.subjects?.join(', ') || new Date(photo.taken).toLocaleString()));
                    list.append(select);
                }
            } catch {
                list.textContent = 'Could not open your album on this device.';
            }
        }

        preview(book, photo) {
            const consent = element('input'), label = element('label');
            consent.type = 'checkbox';
            label.append(consent, ' Share this print and my avatar name with clubhouse visitors.');
            const submit = button(this.wall.slots.length < 6 ? 'Hang print' : 'Join waiting list', () => {
                if (consent.checked) this.request('submit', book.book, photo.proof, photo.pixels, true);
            });
            submit.disabled = true;
            consent.addEventListener('change', () => {submit.disabled = !consent.checked;});
            this.page(book.name, print.draw(photo.pixels),
                element('p', 'Uses one wooden frame when accepted. Your original stays private in your album.'),
                label, submit, button('Cancel', () => this.show()));
        }
    };
});
