// The regular WebGPU game reports the bounds of the actual pose. The
// original renderer paints the same watch subjects while Iris's book is open.
(function (root) {
    'use strict';
    importScripts('burrwood-moments-worker.js');
    const book = root.BurrwoodMoments;

    function plate({width,height,pixels}) {
        const image = new OffscreenCanvas(width,height);
        const context = image.getContext('2d');
        const data = context.createImageData(width,height);
        for (let i=0;i<pixels.length;i+=4) {
            const alpha = pixels[i+3];
            if (!alpha) continue;
            for (let c=0;c<3;c++) data.data[i+c] = pixels[i+c]*255/alpha;
            data.data[i+3] = alpha;
        }
        context.putImageData(data,0,0);
        return image;
    }

    // Adapt the native sprite coordinates once, including mirrored frames.
    const sprites = {
        draw(layer,sheet,sx,sy,w,h,x,y,dw,dh,{alpha=1}={}) {
            if (layer==='groundDetails') return;
            const ctx = this.context;
            ctx.save();
            ctx.globalAlpha = alpha;
            ctx.translate(x,y);
            ctx.scale(Math.sign(dw),Math.sign(dh));
            ctx.drawImage(sheet,sx,sy,w,h,0,0,Math.abs(dw),Math.abs(dh));
            ctx.restore();
        },
        rect(layer,x,y,w,h,color) {
            this.context.fillStyle = '#d6fffc';
            this.context.globalAlpha = color[3];
            this.context.fillRect(x,y,w,h);
        }
    };
    let flight, encounters, wood, fish;
    const positions = new Float32Array(12);
    function pond(ctx,view) {
        if (!root.BurrwoodKoi) importScripts('burrwood-koi-worker.js');
        positions.fill(0);
        view.momentSubject = root.BurrwoodKoi.swim(view.sceneId,view,root.WorldTime.minuteOfDay(view.worldTime),1,positions);
        if (!fish) {
            const rows = [
                '..............hh.......','yy...........hwh.......','yyy......wwhhwwwwww....',
                '.yyhh...wwoowwwooowwh..','..hhyyyhwooowwwooowhkh.','...wwwhhwoowwwwwowwwwwh',
                '..hhyyyhwooowwwooowhkh.','.yyhh...wwoowwwooowwh..','yyy......wwhhwwwwww....',
                'yy...........hwh.......','..............hh.......'
            ];
            const ink = {h:'#ffc362',w:'#fff4d6',o:'#ed5717',y:'#ff9b37',k:'#221d38'};
            fish = new OffscreenCanvas(23,11);
            const c = fish.getContext('2d');
            rows.forEach((row,y)=>[...row].forEach((key,x)=>{
                if (ink[key]) {c.fillStyle=ink[key]; c.fillRect(x,y,1,1);}
            }));
        }
        for (let i=0;i<positions.length;i+=4) {
            if (!positions[i+3]) continue;
            ctx.save();
            ctx.translate(Math.round(positions[i]-view.cameraX),Math.round(positions[i+1]-view.cameraY));
            ctx.rotate(positions[i+2]);
            ctx.globalAlpha = .86*positions[i+3];
            ctx.drawImage(fish,-23,-9,39,18);
            ctx.restore();
        }
    }

    function fallback(ctx,view,id) {
        const scene = view.scene, clock = view.worldTime;
        if (scene.weatherExposure==='outdoor') {
            if (!root.BurrwoodWildlife) importScripts('burrwood-wildlife-worker.js');
            if (id==='hollow' ? view.snowDepth>=.05 || view.snowfall>=.05 : root.BurrwoodWildlife.sheltering(view)) return;
        }
        // An optional ambience setting must not prevent a required sighting.
        view = {...view,momentsActive:true,ambienceEnabled:true};
        const frame = {mapId:'burrwood',view,scene,clock,wildlifeActivity:1};
        ctx.scale(view.scale,view.scale);
        ctx.imageSmoothingEnabled=false;
        sprites.width = ctx.canvas.width/view.scale;
        sprites.height = ctx.canvas.height/view.scale;
        sprites.context = ctx;
        try {
            if (id==='koi' || id==='deep') {
                pond(ctx,view);
            } else if (id==='swift' || id==='dive') {
                if (!root.BurrwoodFlight) importScripts('burrwood-flight-worker.js');
                flight ??= new root.BurrwoodFlight(sprites,plate(root.BurrwoodFlight.art()));
                flight.update(frame);
                flight.draw(frame);
            } else if (id==='hollow') {
                if (!root.GpuActorBatch) importScripts('gpu-actors-batch.js');
                if (!root.BurrwoodWoodland) importScripts('burrwood-woodland-worker.js');
                if (!wood) {
                    wood = new root.BurrwoodWoodland(sprites);
                    wood.sheet = plate(root.BurrwoodWoodland.art());
                }
                wood.hollowScene(view);
            } else {
                if (!root.BurrwoodFauna) importScripts('burrwood-fauna-worker.js');
                if (!root.BurrwoodEncounters) importScripts('burrwood-encounters-worker.js');
                encounters ??= new root.BurrwoodEncounters(sprites,plate(root.BurrwoodEncounters.art()));
                encounters.draw(frame);
            }
            return view.momentSubject;
        } finally {
            sprites.context = null;
        }
    }

    root.RendererExtensions.register('burrwood-moments',{
        layer:'foreground',
        draw(ctx,bookState,view) {
            if (view.mapId!=='burrwood' || !view.player) return;
            const spot = book.scenes.find(row=>row.scene===view.sceneId);
            if (!spot || bookState.done.includes(spot.id) || !book.ready(spot.id,view.worldTime)) return;
            const subject = view.momentSimulation ? view.momentSubject : fallback(ctx,view,spot.id);
            if (!view.photoSubjects || subject?.id!==spot.id) return;
            // The shutter measures the enlarged output, even when the foreground is drawn at 1x.
            const scale = view.displayScale ?? view.scale;
            const width = view.displayWidth ?? ctx.canvas.width*scale/view.scale;
            const height = view.displayHeight ?? ctx.canvas.height*scale/view.scale;
            const x = (subject.x+Math.round(-view.cameraX))*scale;
            const y = (subject.y+Math.round(-view.cameraY))*scale;
            const w = (subject.width-1)*scale/2, h = (subject.height-1)*scale/2;
            if (x<w || y<h || x+w>=width || y+h>=height) return;
            // Keep the entire silhouette in the shutter crop, including the
            // last duckling and the tips of the wings in a passing formation.
            view.photoSubjects.unshift({id:'moment:'+spot.id,focus:{x,y},whole:true,
                points:[x-w,y-h,x+w,y-h,x-w,y+h,x+w,y+h]});
        }
    });
})(self);
