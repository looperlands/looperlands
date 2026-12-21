define(['burrwoodsky-worker', 'burrwood-sky'], function (Sky, SkyEffects) {
    // The first of the nine frames in sky-panorama.png is the pencil drawing.
    // The next eight are full-colour views of exactly the same landscape.
    const pieces = [
        'crown', 'kites', 'balloon', 'glider', 'telescope', 'falls', 'bridge', 'inn',
        'market', 'friends', 'conker', 'dive', 'frogs', 'dam', 'blue', 'tea'
    ];

    function description(quest) {
        if (!quest) return 'Meet Iris on the north bank of Stump Pond in Burrwood to start your sketchbook.';
        if (quest.status === 'IRIS_PAUSED') return 'Visit Iris at Stump Pond to resume this sketchbook.';
        if (quest.status === 'COMPLETED') return 'All sixteen scenes of Burrwood are alive.';
        if (quest.readyToReport) return quest.desc;
        return 'Each photo that matches a sketch in your Journal brings another scene to life.';
    }

    class SkyPanorama {
        constructor(panel, app, signal) {
            this.panel = panel;
            this.app = app;
            this.canvas = panel.querySelector('canvas');
            this.status = panel.querySelector('[role="status"]');
            this.note = panel.querySelector('.panorama-note');
            this.companion = panel.querySelector('.panorama-butterfly');
            this.toggle = this.companion.querySelector('input');
            this.toggle.addEventListener('change', () => {
                if (!this.companion.hidden && this.session === this.app.sessionId) {
                    SkyEffects.setButterflyVisible(this.app.game, this.toggle.checked);
                }
            }, {signal});
            this.button = panel.querySelector('button');
            this.motion = window.matchMedia('(prefers-reduced-motion: reduce)');
            this.motion.addEventListener('change', () => this.play(!this.motion.matches), {signal});
            this.button.addEventListener('click', () => this.play(!this.timer), {signal});
        }

        async open() {
            this.panel.hidden = false;
            this.status.textContent = 'Opening your panorama…';
            const session = this.session = this.app.sessionId;
            const request = this.request = new AbortController();
            const current = () => !request.signal.aborted && this.app.sessionId === session;
            try {
                const image = new Image();
                image.src = 'img/journal/sky-panorama.png';
                const url = '/session/' + encodeURIComponent(session) + '/quests?includePaused=1';
                const [response] = await Promise.all([axios.get(url, {signal: request.signal}), image.decode()]);
                if (!current()) return;
                const quest = response.data.find(item => item.id === Sky.id);
                this.companion.hidden = quest?.status !== 'COMPLETED';
                if (!this.companion.hidden) {
                    SkyEffects.restore(this.app.game, response.data);
                    this.toggle.checked = this.app.game.blueButterfly;
                }
                const done = new Set(quest?.objectives?.filter(step => step.done).map(step => step.id));
                this.painted = pieces.flatMap((id, i) => done.has(id) ? [i] : []);
                this.status.textContent = Sky.title + ' · ' + this.painted.length + ' / ' + pieces.length;
                this.note.textContent = description(quest);
                this.canvas.hidden = false;
                this.image = image;
                this.frame = 1;
                const {width, height} = this.canvas;
                this.canvas.getContext('2d').drawImage(image, 0, 0, width, height, 0, 0, width, height);
                this.paint();
                this.play(true);
            } catch (_) {
                if (current()) this.status.textContent = 'Can’t load your panorama. Switch to Photos and try again.';
            }
        }

        paint() {
            const ctx = this.canvas.getContext('2d');
            const {width, height} = this.canvas;
            const w = width / 8, h = height / 2;
            const left = this.frame % 3 * width, top = Math.floor(this.frame / 3) * height;
            for (const index of this.painted) {
                const x = index % 8 * w, y = Math.floor(index / 8) * h;
                ctx.drawImage(this.image, left + x, top + y, w, h, x, y, w, h);
            }
            this.frame = this.frame % 8 + 1;
        }

        play(enabled) {
            clearInterval(this.timer);
            this.timer = null;
            this.button.hidden = !this.image || !this.painted.length || this.motion.matches || this.app.settings.getReducedMotion();
            if (this.button.hidden) return;
            this.button.textContent = enabled ? 'Pause' : 'Play';
            if (enabled) this.timer = setInterval(() => this.paint(), 200);
        }

        close() {
            this.request?.abort();
            this.image = null;
            this.play(false);
            this.panel.hidden = this.canvas.hidden = this.companion.hidden = true;
            this.canvas.getContext('2d').clearRect(0, 0, this.canvas.width, this.canvas.height);
            this.note.textContent = this.status.textContent = '';
        }
    }
    return SkyPanorama;
});
