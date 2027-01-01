// Regular Burrwood play uses all effects. The local comparison can isolate each one.
(function (root) {
    'use strict';
    importScripts('burrwood-weather-worker.js', 'burrwood-flock-worker.js',
        'burrwood-waves-worker.js', 'burrwood-window-worker.js', 'burrwood-shrubs-worker.js',
        'burrwood-fauna-worker.js', 'burrwood-canopy-worker.js', 'burrwood-woodland-worker.js',
        'burrwood-koi-worker.js', 'burrwood-encounters-worker.js', 'burrwood-flight-worker.js', 'burrwood-waterside-worker.js');

    // Atlas regions, one per object, in the same 16px grid as the materials.
    // Open frames and signs cast just their painted outlines. Compact props
    // retain some thickness, tapered toward the two ends of the whole stamp.
    const profiles = new Map();
    function prop(left, top, width, height, thin = false) {
        for (let y=0; y<height; y++) for (let x=0; x<width; x++) {
            profiles.set((top+y)*64 + left+x+1, thin ? {thin:true} : {width:width*16, offset:x*16});
        }
    }
    prop(62,144,2,4,true); // Oak road lantern
    const lanterns = new Map(profiles);
    for (const [left, top, width] of [[56,1,5],[0,7,55]]) {
        for (let y=top; y<top+6; y++) for (let x=left; x<left+width; x++) {
            profiles.set(y*64+x+1, {crown:true});
        }
    }
    prop(16,147,3,3,true); // map board
    prop(3,22,3,3,true);   // signpost
    prop(6,22,3,3,true);   // ladder
    prop(6,39,2,3,true);   // mailbox
    prop(23,39,3,3,true);
    prop(26,39,3,3,true);
    prop(0,31,4,2);        // fallen log
    prop(8,39,2,3);        // potted fern
    for (const x of [55,58,61]) prop(x,13,3,3); // barrels and market goods
    for (const x of [0,9,12,15]) prop(x,22,3,3); // table, well, rocks and wheel
    for (let x=46; x<58; x+=2) prop(x,29,2,2); // roadside ferns
    for (let y=162; y<174; y+=2) {
        for (let x=0; x<64; x+=8) prop(x,y,2,2); // River Road supplies
    }

    class BurrwoodSimulation {
        constructor(gpu) {
            this.gpu = gpu;
        }

        // A storm empties the clearing quickly. Insects, birds and foragers
        // return at different points on the same recovery curve.
        activity({view}) {
            const shelter = root.BurrwoodWildlife.sheltering(view);
            const elapsed = (view.parallaxTime-this.lastWeather)/1000;
            this.lastWeather = view.parallaxTime;
            if (!(elapsed >= 0 && elapsed < 2) || view.reducedMotion) this.outdoors = shelter ? 0 : 1;
            else this.outdoors = Math.min(1,Math.max(0,this.outdoors + (shelter ? -elapsed/1.8 : elapsed/10)));
            return this.outdoors;
        }

        terrain(frame, {simulation}, definitions, inputs) {
            const {view,scene} = frame;
            this.leaves = undefined;
            const {landscape} = inputs || {};
            const outside = scene?.weatherExposure === 'outdoor';
            if (!outside && scene?.id!==11) return;
            view.momentsActive = !!frame.extensions?.['burrwood-moments'];
            frame.wildlifeActivity = outside ? this.activity(frame) : 1;
            if (landscape && (scene.id===11 || scene.id===205) &&
                (simulation.focus==='all' || simulation.focus==='fauna') &&
                view.ambienceEnabled!==false && frame.lightOptions?.ambience!==false) {
                const fish = root.BurrwoodKoi.swim(scene.id,view,root.WorldTime.minuteOfDay(frame.clock),
                    frame.wildlifeActivity,landscape.koi);
                if (view.photoSubjects && fish) view.momentSubject = fish;
            }
            if (!outside) return;
            // Stump Square reflects the live trees. Request the mirror before
            // the landscape culls crowns that have scrolled above the camera.
            if (simulation.effects?.waves !== false && landscape && scene.id===4 && (simulation.focus==='all' || simulation.focus==='waves') &&
                view.ambienceEnabled!==false && frame.lightOptions?.ambience!==false) {
                frame.surfaceMirror = this.gpu.texture('surfaceMirror');
            }
            frame.sunlit = simulation.effects?.light !== false && (simulation.focus === 'all' || simulation.focus === 'light');
            if (frame.sunlit && inputs?.landscape) inputs.landscape.directSun = frame.sunlight || 0;
            frame.breeze = inputs?.landscape?.breeze ?? new root.BurrwoodWind(view,frame.weather);
            if (simulation.effects?.flock !== false && (simulation.focus === 'all' || simulation.focus === 'birds')) {
                this.flight ??= new root.BurrwoodFlight(this.gpu);
                this.flight.update(frame,landscape);
                if (landscape) landscape.shelter = 1-frame.wildlifeActivity;
            }
            if (simulation.focus === 'light') return {profiles};
            if (simulation.focus === 'lanterns') return {profiles:lanterns};
            if (simulation.focus !== 'all' && simulation.focus !== 'foliage') return;
            if (simulation.effects?.wind !== false) frame.wind = frame.breeze;
            if (simulation.effects?.leaves !== false) {
                this.leaves = this.canopy ??= new root.BurrwoodCanopy(this.gpu);
                this.leaves.update(frame,inputs);
            }
            this.shrubs ??= new root.BurrwoodShrubs(this.gpu);
            const stamps = this.shrubs.update(view, definitions.get('background')?.tiles);
            return {stamps, profiles, heights:this.shrubs.sheet?.heights};
        }

        prepare(frame, packet, inputs) {
            const {focus, effects} = packet.simulation;
            const outside = frame.scene?.weatherExposure === 'outdoor';
            const all = focus === 'all';
            if (frame.view?.momentsActive) {
                const koiPool = frame.scene.id===11 || frame.scene.id===205;
                frame.view.momentSimulation = all && (!koiPool || !!inputs?.landscape) &&
                    frame.view.ambienceEnabled!==false && frame.lightOptions?.ambience!==false;
            }
            this.fauna = outside && (all || focus === 'fauna') ? this.animals ??= new root.BurrwoodFauna(this.gpu) : undefined;
            this.flocking = outside && effects?.flock !== false && (all || focus === 'birds');
            if (this.flocking) this.flock ??= new root.BurrwoodFlock(this.gpu);
            if (outside && effects?.weather !== false && (all || focus === 'weather')) {
                this.weather ??= new root.BurrwoodWeather(this.gpu);
                frame.localWeather = this.weather.update(frame,packet);
            }
            if (outside && (all || focus === 'foliage')) {
                this.woodland ??= new root.BurrwoodWoodland(this.gpu);
                this.woodland.draw(frame,packet.simulation);
            }
            if (this.fauna) {
                this.fauna.draw(frame);
                this.encounters ??= new root.BurrwoodEncounters(this.gpu);
                this.encounters.draw(frame);
            }
            if (this.flocking) this.flight?.draw(frame);
            this.effect = undefined;
            if (outside && effects?.waves !== false && (all || focus === 'waves')) {
                this.waterside ??= new root.BurrwoodWaterside(this.gpu);
                this.waterside.draw(frame);
                this.effect = this.waves ??= new root.BurrwoodWaves(this.gpu);
            } else if (effects?.light !== false && frame.scene?.id === 599 && (all || focus === 'light')) {
                this.effect = this.windows ??= new root.BurrwoodWindowLight(this.gpu);
            }
        }

        composite(frame, packet, inputs) {
            const {gpu, effect} = this;
            if (effect && effect.draw(frame, packet, inputs, gpu.texture('lit'),gpu.texture('simulation'))) {
                gpu.swapTargets('lit','simulation');
            }
        }

        destroy() {
            this.shrubs?.destroy();
            this.windows?.destroy();
            this.waves?.destroy();
            this.weather?.destroy();
            this.flock?.destroy();
            this.flight?.destroy();
            this.encounters?.destroy();
            this.woodland?.destroy();
            this.waterside?.destroy();
            this.animals?.destroy();
            this.canopy?.destroy();
            this.gpu.releaseLayer('simulation');
        }
    }

    root.BurrwoodSimulation = BurrwoodSimulation;
})(self);
