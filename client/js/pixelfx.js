define(['../../shared/js/placedfxconfig', 'new-year-showtime-worker', 'burrwood-trout-sprites'], function (Config, ShowTime, placeTrout) {
    // Match the playable PixelFX preview's cropped, game-sized impact animations.
    const hitAppearance = {
        'pickups/collect-burst': {duration:320, end:1150, scale:.27, palette:'gold'},
        'impacts/crit-hit': {duration:340, end:600, scale:.3},
        'impacts/hit-spark': {duration:240, end:450, scale:.4, palette:'electric'},
        'ice/snowflake-burst': {duration:400, end:1000, scale:.35},
        'seasonal/first-snow': {duration:750, end:750, scale:1},
        'shadow/dark-explosion': {duration:450, end:1300, scale:.25},
    };
    class PixelFx {
        constructor(game) {this.game=game;this.geyserCycles=new Map();this.clear();}
        clear() {this.rows=[];this.activations={};this.hits=[];this.fireworks=[];this.seen=new Set();this.mapId=this.game.mapId;this.game.renderer?.setExtensionData('pixel-fx',null);this.game.renderer?.setExtensionData('pixel-fx-tiles',null);this.game.renderer?.setExtensionData('invincibility-aura',null);}
        pause() {this.hits=[];this.fireworks=[];this.game.renderer?.setExtensionData('pixel-fx',null);this.game.renderer?.setExtensionData('pixel-fx-tiles',null);this.game.renderer?.setExtensionData('invincibility-aura',null);}
        launchMidnightFirework(entity) {
            if (this.mapId !== this.game.mapId) this.clear();
            if (!entity || !Number.isFinite(entity.x) || !Number.isFinite(entity.y) || this.game.app?.settings?.getReducedMotion?.()) return;
            this.fireworks.push({x:entity.x + 8, y:entity.y + 4 + (entity.sprite?.groundOffsetY || 0), started:performance.now()});
            if (this.fireworks.length > 32) this.fireworks.shift();
        }
        receive(packet) {
            if (packet.mapId?.replace(/^world_/,'')!==this.game.mapId?.replace(/^world_/,'')) return;
            if(this.mapId!==this.game.mapId)this.clear();
            if(packet.type==='map') {
                try {Config.validate(packet.rows);} catch (_) {return;}
                if (packet.epoch !== this.epoch) this.geyserCycles.clear();
                this.rows=packet.rows;this.seed=packet.seed || 0;this.epoch=packet.epoch;this.activations=packet.activations || {};this.serverTimeAtSync=packet.now;this.syncedAt=performance.now();
            } else if(packet.type==='hit' && hitAppearance[packet.effect] && !this.seen.has(packet.id)) {
                this.seen.add(packet.id);if(this.seen.size>256)this.seen.delete(this.seen.values().next().value);
                this.playHit(packet.effect,packet.x,packet.y,packet.seed);
            }
        }
        playHit(effect, x, y, seed) {
            if (this.mapId !== this.game.mapId) this.clear();
            if (!hitAppearance[effect]) return;
            this.hits.push({effect,x,y,seed,started:performance.now()});
            if (this.hits.length > 32) this.hits.shift();
        }
        render(renderer) {
            if(this.mapId!==this.game.mapId)this.clear();
            if(!this.game.started || this.game.isStopped)return;
            if(this.renderer!==renderer){renderer.registerExtension('pixelfx-renderer-worker.js');renderer.registerExtension('invincibility-aura-worker.js');this.renderer=renderer;}
            const now=performance.now(), reduced=!!this.game.app?.settings?.getReducedMotion?.();
            this.hits=this.hits.filter(h=>now-h.started<hitAppearance[h.effect].duration);
            const serverTime=this.serverTimeAtSync+now-this.syncedAt;
            const rows=this.rows.map(row=>{
                const epoch=row.attackingMob===undefined?this.epoch:this.activations[row.id];
                const phase=Config.phase(row,Number.isFinite(epoch)?serverTime-epoch:null);
                if (row.id === 'wheel0' && this.game.map?.mill?.jammed) {
                    const beat = Math.floor(now / 100) % 24;
                    // The paddles catch, strain against the brake and fall back.
                    phase.effectMs = [0, 84, 167, 250, 167, 84][beat] || 0;
                }
                const region=Config.hitRegion(row,phase.cycle,this.seed);
                if (row.effect === 'water/geyser' && phase.kind === 'active') {
                    const start = epoch + phase.cycle * Config.cycleDuration(row);
                    if (this.geyserCycles.get(row.id) !== start) {
                        this.geyserCycles.set(row.id, start);
                        this.game.audioManager?.playGeyser(region);
                    }
                }
                return {...row,...region,seed:Config.effectSeed(row,phase.cycle,this.seed,epoch),phase};
            });
            const effects=rows.map(row=>({effect:row.effect,sprite:row.sprite,x:(row.x+row.width/2)*16,y:(row.y+row.height/2)*16,scale:row.scale,palette:row.palette,seed:row.seed,options:row.options,hue:row.hue || 0,removeBackdrop:row.background!=='original',time:reduced?200:row.phase.effectMs}));
            const player = this.game.player;
            let visitor;
            if (!reduced && player && !player.isDead && !player.surfPose && effects.some(e => e.sprite?.avoid)) {
                const x = player.x + 8, y = player.y + 15;
                const wet = this.game.map?.waterSurfaces?.sample(x, y);
                // Tile-based water has no area.depth. The sampled depth already caps wading at .3.
                if (!wet || wet.depth > .3) visitor = {x, y, waterArea: wet?.area.id};
            }
            const burrwood = this.mapId === 'burrwood' || this.mapId === 'world_burrwood';
            effects.forEach((effect, index) => {
                if (!effect.sprite) return;
                effect.id = rows[index].id;
                if (burrwood && !rows[index].hazard) placeTrout(effect, reduced ? 0 : effect.seed);
                if (effect.sprite.avoid && !reduced) {
                    effect.react = true;
                    if (visitor && (visitor.waterArea != null) === (effect.sprite.avoid === 'swim') &&
                        Math.abs(visitor.x - effect.x) < 160 && Math.abs(visitor.y - effect.y) < 160) effect.visitor = visitor;
                }
            });
            if(!reduced && this.game.app?.settings?.getCombatEffectsEnabled?.()!==false) for(const h of this.hits) {
                const appearance=hitAppearance[h.effect];
                effects.push({effect:h.effect,x:h.x*16+8,y:h.y*16+8,scale:appearance.scale,palette:appearance.palette,seed:h.seed,time:(now-h.started)/appearance.duration*appearance.end});
            }
            this.fireworks = reduced ? [] : this.fireworks.filter(shot => now - shot.started < ShowTime.openingRocket.duration);
            for (const shot of this.fireworks) {
                effects.push({...ShowTime.openingRocket, x:shot.x, y:shot.y, time:now - shot.started});
            }
            const players=new Set([...Object.values(this.game.entities || {}),this.game.player]);
            const auras=[];
            for (const player of players) {
                if (!player?.invincible || player.isDead || player.isDying) continue;
                auras.push({x:player.x+8,y:player.y+16,time:reduced?600:now});
            }
            renderer.setExtensionData('invincibility-aura',auras);
            // Warning tiles and countdowns are never disabled by reduced motion.
            renderer.setExtensionData('pixel-fx',effects.filter((e,i)=>i>=rows.length || rows[i].phase.effectMs!==null));
            renderer.setExtensionData('pixel-fx-tiles',rows.filter(r=>r.hazard && ['warning','active'].includes(r.phase.kind)));
        }
    }
    return PixelFx;
});
