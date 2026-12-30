// Keep the original shrub tile IDs for the butterfly, lighting and quests.
// Bake the leaf poses once, then select matching colour and material crops.
(function (root) {
    'use strict';
    const first = 1491; // bottom left, followed by its partner on the right
    const columns = 64;
    const ramps = [
        '0c3b39 11593b 1c7d40 329c41 76c433 b0df39 e5f76a',
        '481c33 7d3030 b04922 d45123 f47e29 ffb032 ffe580',
        '481c33 7d3030 b04922 d86b21 f59424 ffc236 fff282',
        '103342 0c504b 116857 198c5e 3dba76 82df8c c6f59b'
    ];
    // Tips, paired leaflets, and a darker underside. Each stem starts at
    // the bottom left of the stamp and can be turned outwards independently.
    const frond = [
        '........56', '.......54', '.......43', '....5.43',
        '....4343..55', '....344.543', '.....34432', '..4..3322',
        '..34.33.44', '..34432332', '...332221', '4..232',
        '34322.33', '.232332', '..2221', '.121', '.11', '01'
    ];
    const fan = [
        '.....55', '....443..5', '..5.43.5444', '..4433443332',
        '..3334322..2', '4..332..44', '34332.44332', '.23233221..1',
        '..2321..2', '.121', '.11', '00'
    ];
    const spear = [
        '....6','...54','...43','..443','..332','..32','.332','.32','.22','.21','.1','0'
    ];
    const low = [
        '...44', '..343...43', '..332.43332', '3.232332.21',
        '332222..2', '.2221.3321', '.121221', '0110'
    ];
    const blossom = ['.7','787','.9','2.1','12','1','0'];
    const bud = ['8','9','1','1'];

    function atlas(device) {
        const width = 32 * 6, height = 48 * ramps.length * 2;
        const pixels = new Uint8Array(width * height * 4);
        const materials = new Uint8Array(pixels.length);
        const heights = new Uint8Array(pixels.length);
        for (const [family, ramp] of ramps.entries()) {
            const palette = (ramp+' fffce3 ffd745 ef852f').split(' ').map(hex =>
                root.GpuActorBatch.rgba('#'+hex).map(channel => Math.round(channel*255)));
            for (let variant=0; variant<2; variant++) {
                const row = (family*2 + variant)*48;
                for (let pose=-1; pose<=4; pose++) {
                    const offset = (pose+1)*32;
                    const pixel = (x,y) => ((row+y)*width + offset + x)*4;
                    // Soft contact shadow, kept off the plant material mask.
                    for (let y=24; y<32; y++) for (let x=1; x<31; x++) {
                        const d = ((x-15.5)/15)**2 + ((y-27.5)/4)**2;
                        if (d<1) pixels.set(d<.58 ? [8,14,20,96] : [4,9,12,54],pixel(x,y));
                    }
                    function leaf(rows, x, y, side, spread, shade=0, front=false) {
                        for (let j=0; j<rows.length; j++) {
                            const reach = (rows.length-1-j)/rows.length;
                            const lean = pose * spread * reach;
                            const py = y - rows.length+1+j + Math.round(lean*.75);
                            for (let i=0; i<rows[j].length; i++) {
                                const ink = rows[j][i];
                                if (ink==='.') continue;
                                const px = x + side*(i+Math.round(lean));
                                if (px<0 || px>=32) continue;
                                const k = pixel(variant ? 31-px : px,front ? py+16 : py);
                                const index = +ink;
                                const colour = palette[index>6 ? index : Math.max(0,index-shade)];
                                pixels.set(colour,k);
                                materials.set(colour,k);
                                root.BurrwoodSurfaceMap.plantStamp(materials,k,Math.max(0,30-py)*5);
                                // The paired layers share a single silhouette. Lift
                                // tips above a curved root line and leave air between
                                // the fronds. The ground shadow itself has no height.
                                const rise = Math.max(1,29-py-Math.round(((px-15.5)/7)**2));
                                const at = pixel(variant ? 31-px : px,py);
                                heights.set([rise*3,rise,254,255],at);
                            }
                        }
                    }
                    leaf(fan,12,25,-1,.45,1);
                    leaf(fan,19,24,1,.45,1);
                    leaf(spear,16,19,1,1.4);
                    leaf(frond,16,23+variant*4,-1,1);
                    leaf(frond,16,28-variant*5,1,1);
                    leaf(fan,14,26+variant,-1,.65);
                    leaf(spear,15,24,-1,1.8);
                    leaf(spear,16,26,1,1.25);
                    leaf(fan,17,28,1,.65);
                    leaf(blossom,8,22+variant*2,-1,.7);
                    leaf(bud,5,26,-1,.6);
                    leaf(blossom,23,25-variant*4,1,.8);
                    // The low fringe sits in front of boots, never across faces.
                    leaf(low,15,29,-1,1,0,true);
                    leaf(low,17,30,1,1,0,true);
                    leaf(blossom,14,28,-1,1.45,0,true);
                }
            }
        }
        const texture = root.GpuActorBatch.texture;
        return {art:texture(device,'Burrwood fronds',width,height,pixels),
            material:texture(device,'Burrwood frond materials',width,height,materials),
            heights:texture(device,'Burrwood frond heights',width,height,heights)};
    }

    class BurrwoodShrubs {
        constructor(gpu) {
            this.gpu = gpu;
            this.patches = new Map();
        }

        locate(tiles) {
            const visible = new Map();
            for (const {tileid,cellid,gridW} of tiles) {
                const pair = tileid+1-first;
                if (pair<0 || pair>=ramps.length*2 || pair%2) continue;
                const x = cellid%gridW, y = Math.floor(cellid/gridW);
                visible.set(cellid,this.patches.get(cellid) ?? {
                    cellid, gridW, gid:tileid+1, x:x*16+16, y:y*16+9,
                    row:(pair+((x+(y>>1))&1))*48, pressure:0, speed:0, pose:0
                });
            }
            this.patches = visible;
            this.tiles = tiles;
        }

        update(view, tiles) {
            if (!tiles) return;
            let changed = this.tiles !== tiles;
            if (changed) this.locate(tiles);
            const dt = (view.parallaxTime-this.time)/1000;
            const reset = !(dt>=0 && dt<.25) || this.scene !== view.sceneId || view.reducedMotion;
            this.time = view.parallaxTime;
            this.scene = view.sceneId;
            for (const patch of this.patches.values()) {
                const foot = view.player;
                const distance = foot ? Math.hypot(foot.x+8-patch.x,foot.y+14-patch.y) : Infinity;
                const pressure = view.reducedMotion ? 0 : Math.min(1,Math.max(0,(22-distance)/13));
                if (reset) {
                    patch.pressure = pressure;
                    patch.speed = 0;
                } else {
                    // A fast parting stroke, followed by one small spring back.
                    const steps = Math.ceil(dt*90);
                    for (let n=0; n<steps; n++) {
                        patch.speed += ((pressure-patch.pressure)*370-patch.speed*19)*dt/steps;
                        patch.pressure += patch.speed*dt/steps;
                    }
                }
                const pose = Math.max(-1,Math.min(4,Math.round(patch.pressure*4)));
                if (pose!==patch.pose) changed = true;
                patch.pose = pose;
            }
            if (!changed) return this.stamps;
            this.stamps = new Map();
            for (const {cellid,gridW,gid,row,pose} of this.patches.values()) {
                this.sheet ??= atlas(this.gpu.device);
                for (let half=0; half<2; half++) {
                    const x = (pose+1)*32 + half*16;
                    // Reuse the two layer slots. The rooted plant stays behind
                    // actors and the former canopy tiles hold only the fringe.
                    const {art, material} = this.sheet;
                    this.stamps.set(cellid+half,{art,material,gid:gid+half,x,y:row,height:32,offset:-16,shadowY:row+16});
                    this.stamps.set(cellid+half-gridW,{art,material,gid:gid+half-columns,x,y:row+32,height:16,offset:16,shadowY:row});
                }
            }
            return this.stamps;
        }

        destroy() {
            this.sheet?.art.destroy();
            this.sheet?.material.destroy();
            this.sheet?.heights.destroy();
        }
    }
    root.BurrwoodShrubs = BurrwoodShrubs;
})(self);
