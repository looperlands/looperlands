// Regular Burrwood play uses all effects. The local comparison can isolate each one.
(function (root) {
    'use strict';
    importScripts('burrwood-weather-worker.js', 'burrwood-flock-worker.js',
        'burrwood-waves-worker.js', 'burrwood-window-worker.js', 'burrwood-shrubs-worker.js',
        'burrwood-fauna-worker.js', 'burrwood-canopy-worker.js');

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

        terrain(frame, {simulation}, definitions, inputs) {
            const {view,scene} = frame;
            this.leaves = undefined;
            if (scene?.weatherExposure !== 'outdoor') return;
            frame.sunlit = simulation.focus === 'all' || simulation.focus === 'light';
            if (frame.sunlit && inputs?.landscape) inputs.landscape.directSun = frame.sunlight || 0;
            frame.breeze = inputs?.landscape?.breeze ?? new root.BurrwoodWind(view,frame.weather);
            if (simulation.focus === 'light') return {profiles};
            if (simulation.focus === 'lanterns') return {profiles:lanterns};
            if (simulation.focus !== 'all' && simulation.focus !== 'foliage') return;
            frame.wind = frame.breeze;
            this.leaves = this.canopy ??= new root.BurrwoodCanopy(this.gpu);
            this.leaves.update(frame,inputs);
            this.shrubs ??= new root.BurrwoodShrubs(this.gpu);
            const stamps = this.shrubs.update(view, definitions.get('background')?.tiles);
            return {stamps, profiles, heights:this.shrubs.sheet?.heights};
        }

        prepare(frame, packet) {
            const {focus} = packet.simulation;
            const outside = frame.scene?.weatherExposure === 'outdoor';
            const all = focus === 'all';
            this.fauna = outside && (all || focus === 'fauna') ? this.animals ??= new root.BurrwoodFauna(this.gpu) : undefined;
            this.flocking = outside && (all || focus === 'birds');
            if (this.flocking) this.flock ??= new root.BurrwoodFlock(this.gpu);
            if (outside && (all || focus === 'weather')) {
                this.weather ??= new root.BurrwoodWeather(this.gpu);
                frame.localWeather = this.weather.update(frame,packet);
            }
            this.effect = undefined;
            if (outside && (all || focus === 'waves')) {
                this.effect = this.waves ??= new root.BurrwoodWaves(this.gpu);
            } else if (frame.scene?.id === 599 && (all || focus === 'light')) {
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
            this.animals?.destroy();
            this.canopy?.destroy();
            this.gpu.releaseLayer('simulation');
        }
    }

    root.BurrwoodSimulation = BurrwoodSimulation;
})(self);
