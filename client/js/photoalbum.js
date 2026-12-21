define(['photostore', 'sky-panorama'], function (store, SkyPanorama) {
    const pageSize = 6;

    class PhotoAlbum {
        constructor(panel, signal, game) {
            this.panel = panel;
            this.photos = panel.querySelector('#album-photos');
            this.panorama = new SkyPanorama(panel.querySelector('#album-panorama'), game.app, signal);
            this.photosButton = panel.querySelector('[aria-controls="album-photos"]');
            this.panoramaButton = panel.querySelector('[aria-controls="album-panorama"]');
            this.photosButton.addEventListener('click', () => this.showPanorama(false), {signal});
            this.panoramaButton.addEventListener('click', () => this.showPanorama(true), {signal});
            this.picture = this.photos.querySelector('img');
            this.strip = this.photos.querySelector('.album-strip');
            this.caption = this.photos.querySelector('figcaption');
            this.download = this.photos.querySelector('a');
            this.status = this.photos.querySelector('[role="status"]');
            this.previous = this.photos.querySelector('.album-previous');
            this.next = this.photos.querySelector('.album-next');
            this.previous.addEventListener('click', () => this.select(this.index - 1), {signal});
            this.next.addEventListener('click', () => this.select(this.index + 1), {signal});
            this.strip.addEventListener('click', event => {
                const button = event.target.closest('button');
                if (button) this.select(Number(button.dataset.index));
            }, {signal});
            this.photos.addEventListener('keydown', event => {
                if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
                event.preventDefault();
                this.select(this.index + (event.key === 'ArrowRight' ? 1 : -1));
            }, {signal});
        }

        showPanorama(visible) {
            if (this.photos.hidden === visible) return;
            this.photos.hidden = visible;
            this.photosButton.setAttribute('aria-pressed', String(!visible));
            this.panoramaButton.setAttribute('aria-pressed', String(visible));
            if (visible) return this.panorama.open();
            this.panorama.close();
        }

        async open(storage, pending) {
            this.panel.hidden = false;
            this.photos.querySelector('figure').hidden = true;
            this.status.textContent = 'Opening your photos…';
            const view = this.view = {};
            try {
                await pending;
                const ids = await store.keys(storage);
                if (this.view !== view) return;
                this.ids = ids;
                if (ids.length) this.select(0);
                else this.status.textContent = 'No photos here yet. Use the world camera to take your first shot.';
            } catch (_) {
                if (this.view === view) this.status.textContent = 'Can’t open the album. Check site storage in this browser.';
            }
        }

        async select(index) {
            if (!this.ids || index < 0 || index >= this.ids.length) return;
            this.index = index;
            const view = this.view = {};
            const start = index - index % pageSize;
            if (start !== this.start) {
                try {
                    // Only decode the visible strip, even for a very large album.
                    const records = await store.read(this.ids.slice(start, start + pageSize));
                    if (this.view !== view) return;
                    this.clearPage();
                    this.start = start;
                    this.page = records.map((photo, i) => {
                        const url = URL.createObjectURL(photo.image);
                        const button = document.createElement('button');
                        button.type = 'button';
                        button.dataset.index = start + i;
                        const thumb = document.createElement('img');
                        thumb.src = url;
                        thumb.alt = 'Photo ' + (start + i + 1) + ' at ' + photo.place;
                        button.append(thumb);
                        this.strip.append(button);
                        return {photo, url, button};
                    });
                } catch (_) {
                    if (this.view === view) this.status.textContent = 'Can’t load these photos. Try opening the album again.';
                    return;
                }
            }
            const {photo, url, button} = this.page[index - start];
            for (const item of this.page) item.button.setAttribute('aria-pressed', String(item.button === button));
            this.picture.src = this.download.href = url;
            this.picture.alt = photo.subjects?.join(', ') || 'Photo at ' + photo.place;
            this.download.download = 'looperlands-' + photo.taken + '.png';
            this.caption.textContent = [photo.subjects?.join(' • '), photo.place,
                new Date(photo.taken).toLocaleString(undefined, {dateStyle: 'medium', timeStyle: 'short'})].filter(Boolean).join('  ·  ');
            this.status.textContent = 'Photo ' + (index + 1) + ' of ' + this.ids.length;
            this.previous.disabled = index === 0;
            this.next.disabled = index + 1 === this.ids.length;
            this.photos.querySelector('figure').hidden = false;
        }

        clearPage() {
            for (const item of this.page || []) URL.revokeObjectURL(item.url);
            this.page = this.start = undefined;
            this.picture.removeAttribute('src');
            this.download.removeAttribute('href');
            this.strip.replaceChildren();
        }

        close() {
            this.view = this.ids = null;
            this.showPanorama(false);
            this.panel.hidden = true;
            this.clearPage();
        }
    }

    return PhotoAlbum;
});
