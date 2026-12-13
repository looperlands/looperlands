define(['../../shared/js/taiko-stage', 'band-audio', 'band-view'], function (Stage, BandAudio, BandView) {
    class TaikoBand {
        static get mapId() { return Stage.mapId; }

        constructor(game) {
            this.game = game;
            this.audio = new BandAudio(game, (slot, delay) => {
                this.stands[slot].at = game.currentTime + delay;
                this.view?.pulse(slot, delay);
            });
            this.stands = Stage.instruments.map(({x, y}) => ({x, y}));
            game.renderer.registerExtension('taiko-band-worker.js');
            game.renderer.registerExtension('taiko-show-worker.js');
            game.renderer.setExtensionData('taiko-band', this.stands);
            // The stage uses the arcade prompt. Membership is owned by BAND,
            // independent of quest areas and the TRIGGER protocol.
            game.map.triggers.band = {
                id: 'taiko-band', localOnly: true, minigame: 'band',
                promptAnchor: {x: Stage.center.x, y: Stage.center.y - 1},
                contains: entity => Stage.onStage(entity.gridX, entity.gridY)
            };
            this.quiet();
        }

        // This outdoor scene only frames the camera. A room would clip the
        // surrounding plaza and hide people walking up to the show.
        stageFocus() {
            const {player, renderer} = this.game;
            if (!player || renderer.camera.boundsOverride) return;
            const tile = renderer.tilesize;
            const dx = player.x / tile - (Stage.center.x + .5);
            const dy = player.y / tile - Stage.center.y;
            // Hold the 30 x 14 shot across the stands, runway and front rows.
            // Blend by distance so stopping mid-step never leaves camera drift.
            const edge = Math.max(0, Math.abs(dx) - 8, -1 - dy, dy - 7);
            if (edge >= 8) {
                if (!renderer.wideView) return;
                renderer.setWideView(false);
                return player; // Recenter once before handing back to paged movement.
            }
            renderer.setWideView(true);
            const t = edge / 8;
            const weight = 1 - t * t * (3 - 2 * t);
            // Leave a walkable row beyond the spectator as they head offstage.
            const pan = Math.max(-5, Math.min(5, dy - 2));
            return {x: player.x - dx * tile * weight, y: player.y - pan * tile * weight};
        }

        // Face the audience at the chosen stand without moving the player's
        // collision tile or triggering a door when they change instruments.
        poseFor(entity) {
            const stand = this.stands.find(s => s.playerId != null && s.playerId === entity.id);
            if (!stand || entity.isDead) return;
            const age = this.game.currentTime - stand.at;
            const jump = age >= 0 && age < 260 && !this.game.app.settings.getReducedMotion()
                ? Math.round(3 * Math.sin(Math.PI * age / 260)) : 0;
            return {x: stand.x * 16, y: stand.y * 16 - 11 - jump, hideItem: true,
                orientation: Types.Orientations.DOWN, animation: entity.animations?.idle_down};
        }

        command(action, value = 0, elapsed = 0) {
            this.game.client?.sendMessage([Types.Messages.BAND, action, value, elapsed]);
        }

        open(options) {
            const game = this.game;
            if (game.arcadeSession || game.player.isDead || game.disconnected) return;
            const view = new BandView(this, options);
            view.open();
            this.view = game.arcadeSession = view;
            game.minigameLoaded = true;
            game.keyboardHandler?.handleBlur();
            game.touchListener?.reset();
            game.player.stop();
            game.player.disengage();
            game.player.pathRequestId = (game.player.pathRequestId || 0) + 1;
            if (game.player.isFishing) game.stopFishing();
            game.audioManager?.soundscape?.unlock();
        }

        receive(event) {
            switch (event.type) {
            case 'sync':
                if (event.own >= 0 && !this.view) return this.command('leave');
                this.stands.forEach((stand, slot) => {
                    const member = event.members[slot];
                    if (stand.playerId !== member?.id || this.state.song !== event.song) delete stand.at;
                    stand.playerId = member?.id;
                    stand.name = member && Array.from(member.name || '').slice(0, 14).join('');
                });
                this.state = event;
                this.audio.sync(event);
                this.showStage();
                this.view?.sync();
                break;
            case 'hit':
                this.audio.sound(event.slot, event, event.at);
                break;
            case 'quiet': this.quiet(); break;
            case 'error': this.view?.status(event.message); break;
            }
        }

        showStage() {
            // Derive the show clock from what this listener hears, including late arrivals.
            const song = this.audio.song;
            const show = this.stands.some(stand => stand.playerId != null) ? {
                x: Stage.center.x * 16 + 8, y: Stage.center.y * 16,
                stands: this.stands, title: song?.title ?? 'Free jam',
                startedAt: song ? this.game.currentTime - this.audio.elapsed : null,
                duration: song?.duration ?? 0, beat: song ? song.countIn / 4 : 0
            } : null;
            this.game.renderer.setExtensionData('taiko-crowd', show);
            this.game.renderer.setExtensionData('taiko-screens', show);
        }

        strike(key) {
            const {song, own, members} = this.state;
            if (own < 0 || (song >= 0 && members[own].auto)) return;
            const elapsed = song < 0 ? 0 : this.audio.elapsed;
            const hit = Stage.hit(this.audio.song, own, key, elapsed);
            if (!hit) return;
            this.audio.sound(own, hit);
            this.command('hit', key, elapsed);
            return hit;
        }

        quiet() {
            this.audio.quiet();
            this.state = {own: -1, song: -1, leader: -1, members: Stage.instruments.map(() => null)};
            for (const stand of this.stands) {
                delete stand.playerId;
                delete stand.name;
                delete stand.at;
            }
            this.showStage();
            this.view?.sync();
        }

        close() {
            this.command('leave');
            this.view = null;
            this.state.own = -1;
        }

        destroy() {
            this.quiet();
            this.game.renderer.setWideView(false);
            this.game.renderer.setExtensionData('taiko-band', null);
        }
    }

    return TaikoBand;
});
