// Each family has a feeding patch and two escape sites. Every pair of
// coordinates is a real landing tile, including the narrow diagonal decks.
(function (root) {
    'use strict';
    const sites = [
        [89,118, 90,117, 91,118, 79,119, 80,120, 81,119, 92,121, 93,120, 95,121], // Square
        [83,97, 84,96, 82,96, 90,94, 91,93, 92,94, 91,100, 92,99, 93,101], // Stump Woods
        [40,118, 39,119, 38,118, 47,120, 48,119, 49,120, 35,115, 36,114, 37,115], // Dam
        [141,60, 142,61, 140,61, 148,62, 149,61, 150,62, 138,56, 139,55, 140,56], // Jetty
        [150,18, 151,17, 152,18, 142,20, 143,21, 144,20, 143,14, 144,13, 145,14], // Heron dock
        [131,129, 130,128, 132,128, 125,133, 126,132, 127,133, 137,132, 138,133, 139,132],
        [129,544, 128,543, 127,544, 134,546, 135,547, 136,546, 140,543, 141,542, 142,543],
        [138,390, 137,389, 139,389, 133,386, 134,385, 135,386, 127,392, 128,393, 129,392],
        [82,184, 81,185, 80,184, 83,180, 84,179, 85,180, 89,186, 90,185, 91,186],
        [83,536, 84,535, 83,534, 77,529, 76,528, 78,528, 79,538, 81,537, 82,538],
        [94,8, 95,9, 96,8, 89,13, 90,12, 91,13, 99,5, 100,6, 101,5],
        [81,516, 82,515, 83,516, 75,522, 74,523, 73,522, 73,516, 74,515, 75,516],
        [134,31, 135,30, 136,31, 126,27, 127,26, 128,27, 128,34, 129,35, 130,34],
        [124,63, 125,64, 126,63, 117,60, 118,61, 119,60, 115,66, 116,67, 117,65],
        [104,117, 105,118, 106,117, 96,117, 97,116, 98,117, 111,117, 112,116, 113,117] // East road
    ];
    // Include the entire flight arc even when both perches are offscreen.
    function flightBounds(row) {
        const x = row.filter((_,i)=>!(i%2)), y = row.filter((_,i)=>i%2);
        return {left:16*Math.min(...x)-8, right:16*Math.max(...x)+24,
            top:16*Math.min(...y)-60, bottom:16*Math.max(...y)+24};
    }

    // One immutable native-pixel strip. The resting pose and the peck
    // share the same toes, and all three flight poses pivot at the chest.
    const poses = [
        [
            '........kkk.....',
            '.......khhhk....',
            '......kbbccck...',
            '......khbkckaa..',
            '....kkkdccck....',
            'kk.khhbkbaak....',
            '.kbkhbdbbaak....',
            '..kdbddcaack....',
            '...kkdcccak.....',
            '.....kkkkk......',
            '......k.k.......'
        ],[
            'kk..............',
            '.kbkk...........',
            '..kbhkkkk.......',
            '..khhhhbbkk.....',
            '...kbbbdkhhk....',
            '...kddbcabcck...',
            '....kdccakbkkaa.',
            '.....kkkkk.kk.a.',
            '......k.k.......'
        ],[
            '..kk............',
            '..khkk..........',
            '..kbhhk.........',
            '...kbhhk........',
            '...kbbbk..kkk...',
            '....kdbkkkhhhk..',
            'kk..kddkbbckck..',
            '.kbkkdbkbacckaa.',
            '..kdbbdcaaak....',
            '...kkdccack.....',
            '.....kkkkk......'
        ],[
            '.........kkk....',
            '........khhhk...',
            '....kkkkbbccck..',
            'kkkkhhhhbbckck..',
            '.kdbbbbbbaccaaa.',
            '..kdddddcaak....',
            '...kkdccack.....',
            '.....kkkkk......'
        ],[
            '.........kkk....',
            '........khhhk...',
            '....kkkkbbccck..',
            'kkkkbbbhbbckck..',
            '.kdbdhhhkaccaaa.',
            '..kdkhbbkaak....',
            '...kkbbkcck.....',
            '....kddkkk......',
            '....kdk.........',
            '....kk..........'
        ]
    ];
    const plumage = [
        '231931 223452 246896 69bfcd ffaf3e fff2cc',
        '29192b 523344 964336 d67a42 f79a3b ffe2ae',
        '221830 44345a 6b5374 ab8271 f3b83c fff3d6'
    ];

    function atlas(device) {
        const batch = root.GpuActorBatch, width = poses.length * 16;
        const pixels = new Uint8Array(width * plumage.length * 12 * 4);
        plumage.forEach((colors, i) => {
            const palette = colors.split(' ').map(hex => batch.rgba('#' + hex).map(v => Math.round(v * 255)));
            poses.forEach((rows, j) => rows.forEach((line, y) => {
                for (let x = 0; x < line.length; x++) {
                    const rgba = palette['kdbhac'.indexOf(line[x])];
                    if (rgba) pixels.set(rgba, (((i + 1) * 12 - rows.length + y) * width + j * 16 + x) * 4);
                }
            }));
        });
        return batch.texture(device, 'Burrwood songbirds', width, plumage.length * 12, pixels);
    }

    const contacts = 24;
    const shader = `
struct Scene {
    viewport: vec4f,
    clock: vec4f, // seconds, delta, reset, daylight
    feet: array<vec4f, ${contacts}>,
}
struct Family {
    sites: array<vec2f, 9>,
    origin: u32,
    destination: u32,
    elapsed: f32,
    duration: f32
}
@group(0) @binding(0) var<uniform> scene: Scene;
@group(0) @binding(1) var<storage, read_write> state: array<Family>;
@group(0) @binding(2) var<storage, read> flock: array<Family>;
@group(0) @binding(3) var feathers: texture_2d<f32>;

// One bird sounding the alarm is enough. Prefer a site clear of every
// visible foot, even if a second animal is waiting near the usual roost.
fn clearance(id: u32, site: u32) -> f32 {
    var room = 256.;
    for (var i = 0; i < ${contacts}; i++) {
        let visitor = scene.feet[i];
        if (visitor.z == 0.) { break; }
        for (var j = 0u; j < 3u; j++) {
            let perch = state[id].sites[site * 3u + j];
            room = min(room, distance(perch, visitor.xy) - visitor.z);
        }
    }
    return room;
}
@compute @workgroup_size(32) fn forage(@builtin(global_invocation_id) index: vec3u) {
    let i = index.x;
    if (i >= arrayLength(&state)) { return; }
    if (scene.clock.z != 0.) {
        state[i].origin = 0u;
        state[i].destination = 0u;
        state[i].elapsed = 0.;
        state[i].duration = 0.;
        return;
    }
    let here = state[i].destination;
    // Other families share this dispatch. Start the first outing only
    // when this feeding patch is actually in sight.
    let first = state[i].duration == 0.;
    if (first) {
        let home = state[i].sites[1] - scene.viewport.zw;
        if (any(home < vec2f(0.)) || any(home >= scene.viewport.xy)) { return; }
    }
    state[i].elapsed += scene.clock.y;
    let rest = state[i].elapsed - state[i].duration;
    if (rest < .32) { return; }
    let distanceHere = clearance(i,here);
    let seed = fract(f32(i)*.618 + .21);
    let pause = select(18. + seed*19., 3. + seed*3., first);
    var next = here;
    if (distanceHere >= 0. && here != 0u && rest > 4. + seed*3. && clearance(i,0u) > 8.) {
        next = 0u;
    } else if (distanceHere < 0. || rest > pause) {
        let left = (here + 1u) % 3u;
        let right = (here + 2u) % 3u;
        let a = clearance(i,left);
        let b = clearance(i,right);
        // A blocked landing must not strand the whole flock on one perch.
        let required = select(12.,distanceHere + 9.,distanceHere < 0.);
        if (max(a,b) > required) { next = select(right,left,a >= b); }
    }
    if (next != here) {
        state[i].origin = here;
        state[i].destination = next;
        state[i].elapsed = 0.;
        let path = state[i].sites[next*3u] - state[i].sites[here*3u];
        state[i].duration = clamp(length(path)/104.,.95,1.95);
    }
}

struct Pose {
    @builtin(position) pos: vec4f,
    @location(0) @interpolate(flat) feet: vec2f,
    @location(1) @interpolate(flat) art: vec4f,
}
@vertex fn vertex(@builtin(instance_index) index: u32, @builtin(vertex_index) n: u32) -> Pose {
    let family = index / 3u;
    let rank = index % 3u;
    let seed = fract(f32(index) * .618 + .37);
    let t = scene.clock.x;
    let bird = flock[family];
    let a = bird.sites[bird.origin*3u + rank];
    let b = bird.sites[bird.destination*3u + rank];
    let east = b.x > a.x;
    let order = select(rank,2u-rank,east);
    let progress = clamp((bird.elapsed - .075*f32(order))/max(.01,bird.duration),0.,1.);
    let flying = bird.origin != bird.destination && progress > 0. && progress < 1.;
    let arc = select(0.,4.*progress*(1.-progress),flying);
    let cycle = (t*(.86+seed*.29)+seed*6.)%6.;
    let hop = clamp(cycle/.2,0.,1.) - clamp((cycle-3.)/.2,0.,1.);
    let travel = smoothstep(0.,1.,progress);
    let ground = mix(a,b,travel) + vec2f((hop-.5)*5.*(1.-arc),0.);
    // The leading bird leaves first. Its two companions fan out on
    // either side, closing back onto their own feet as the arc ends.
    let route = mix(bird.sites[bird.origin*3u+1u],bird.sites[bird.destination*3u+1u],travel);
    let wing = select(-1.,1.,order==2u);
    let formation = route + vec2f(select(-7.,12.,order==0u)*select(-1.,1.,east),
                                  select(wing*13.,0.,order==0u));
    let feet = round(mix(ground,formation,arc*arc*.85)) - scene.viewport.zw;
    let lift = round((28.+seed*8.)*arc + 10.*hop*(1.-hop)*(1.-arc));
    let peck = (cycle>1.16 && cycle<1.36) || (cycle>1.58 && cycle<1.72);
    let beat = 3. + round(sin(t*(32.+seed*6.)+seed*9.));
    let pose = select(select(0.,1.,peck),select(beat,3.,progress>.69 && progress<.84),flying);
    let facing = select(cycle<2.8 || cycle>5.6,east,flying);
    let corner = vec2f(f32(n & 1u),f32(n >> 1u));
    let pixel = feet+vec2f(-8.,-12.-lift)+corner*vec2f(16.,13.+lift);
    let pos = pixel / scene.viewport.xy * vec2f(2.,-2.) + vec2f(-1.,1.);
    return Pose(vec4f(pos,0,1),feet,vec4f(lift,pose,f32((rank+family)%3u),select(-1.,1.,facing)));
}
struct Plumage {
    @location(0) ground: vec4f,
    @location(1) air: vec4f,
}
@fragment fn fragment(p: Pose) -> Plumage {
    let d = p.pos.xy-p.feet;
    let uv = floor(vec2f(8.+d.x*p.art.w,12.+d.y+p.art.x));
    var paint: Plumage;
    if (uv.y<12.) {
        let feather = textureLoad(feathers,vec2i(uv+p.art.yz*vec2f(16,12)),0);
        if (feather.a > 0.) {
            let dusk = smoothstep(.5,.72,scene.clock.w);
            let ink = vec4f(feather.rgb*mix(vec3f(.82,.85,.98),vec3f(1.),dusk),1.);
            if (p.art.x > 12.) { paint.air = ink; }
            else { paint.ground = ink; }
            return paint;
        }
    }
    let opacity = select(0.,.32-.005*p.art.x,dot(d*d,vec2f(.048,.48))<1.);
    paint.ground = vec4f(vec3f(.09,.06,.15)*opacity,opacity);
    return paint;
}
`;

    class SiteFlock {
        // The shader keeps one feeding patch and two escape sites for each family.
        // A map supplies three landing tiles per site, in world tile coordinates.
        constructor(gpu, sites) {
            this.gpu = gpu;
            const {device} = gpu;
            const module = device.createShaderModule({label:'Burrwood flocks', code:shader});
            this.move = device.createComputePipeline({layout:'auto',compute:{module,entryPoint:'forage'}});
            // Share the existing ground and airborne layers. Only a bird in
            // full flight clears stalls and people. Shadows stay at its feet.
            const behind = {srcFactor:'one-minus-dst-alpha',dstFactor:'one'};
            const layer = {format:'rgba8unorm',blend:{color:behind,alpha:behind}};
            this.paint = device.createRenderPipeline({layout:'auto',
                primitive:{topology:'triangle-strip'},vertex:{module,entryPoint:'vertex'},
                fragment:{module,entryPoint:'fragment',targets:[layer,layer]}});
            this.familyCount = sites.length;
            this.groups = device.createBuffer({size:this.familyCount*22*4,usage:GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST});
            this.place(sites);
            this.values = new Float32Array(8+contacts*4);
            this.scene = device.createBuffer({size:this.values.byteLength,usage:GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST});
            this.sheet = atlas(device);
            const bind = (pipeline,binding,art=[]) => device.createBindGroup({layout:pipeline.getBindGroupLayout(0),entries:[
                {binding:0,resource:{buffer:this.scene}}, {binding,resource:{buffer:this.groups}}, ...art]});
            this.compute = bind(this.move,1);
            this.render = bind(this.paint,2,[{binding:3,resource:this.sheet.createView()}]);
        }

        place(sites) {
            if (sites.length !== this.familyCount || sites.some(row => row.length !== 18)) throw new Error('Invalid flock sites');
            const data = new Float32Array(sites.flatMap(row=>[...row.map((v,i)=>v*16+(i%2?11:8)),0,0,0,0]));
            this.gpu.device.queue.writeBuffer(this.groups,0,data);
            this.bounds = sites.map(flightBounds);
            this.time = undefined;
        }

        // Reuse the same artwork on Canvas when flight simulation is unavailable.
        static resting(ctx,x,y,bird,peck) {
            const rows = poses[peck ? 1 : 0], colors = plumage[bird].split(' ');
            for (let j=0;j<rows.length;j++) {
                for (let i=0;i<rows[j].length;i++) {
                    const color = colors['kdbhac'.indexOf(rows[j][i])];
                    if (!color) continue;
                    ctx.fillStyle = '#' + color;
                    ctx.fillRect(x+i,y+12-rows.length+j,1,1);
                }
            }
        }

        draw({view,lightOptions,weather,flyover,wildlifeActivity}) {
            if (view.ambienceEnabled === false ||
                lightOptions?.ambience === false || view.daylight < .5 ||
                (wildlifeActivity == null ? view.rain > .5 || view.storm > .05 || weather?.snow > .3 : wildlifeActivity < .42)) return;
            const {gpu,values} = this;
            const x0 = -Math.round(-view.cameraX), y0 = -Math.round(-view.cameraY);
            if (!this.bounds.some(b => x0 < b.right && y0 < b.bottom &&
                x0+gpu.width > b.left && y0+gpu.height > b.top)) return;
            const time = view.reducedMotion ? 0 : view.parallaxTime / 1000;
            const delta = time-this.time;
            const reset = this.sceneId !== view.sceneId || !(delta>=0 && delta<.5) || !!view.reducedMotion;
            this.time = time;
            this.sceneId = view.sceneId;
            values.fill(0);
            values.set([gpu.width,gpu.height,x0,y0,time,reset?0:delta,+reset,view.daylight ?? 1]);
            let i = 8;
            if (view.player) {
                values.set([view.player.x+8,view.player.y+15,39],i);
                i += 4;
            }
            // The moving shadow alarms the same feeding families as a passing visitor.
            if (flyover) {
                values.set([flyover.x+8,flyover.y+34,48],i);
                i += 4;
            }
            for (const actor of view.entityData || []) {
                if (i >= values.length) break;
                if (actor.localPlayer || actor.groundEffect || actor.globalAlpha === 0 || actor.dissolve ||
                    actor.immersion != null || !actor.drawData?.some(part => part.shadowBody)) continue;
                const x = actor.waterX ?? actor.photoActor?.x;
                if (!Number.isFinite(x) || !Number.isFinite(actor.depthY)) continue;
                values.set([x,actor.depthY,25],i);
                i += 4;
            }
            gpu.device.queue.writeBuffer(this.scene,0,values);
            const step = gpu.encoder.beginComputePass({label:'Burrwood flock alarm and perch selection'});
            step.setPipeline(this.move);
            step.setBindGroup(0,this.compute);
            step.dispatchWorkgroups(Math.ceil(this.familyCount/32));
            step.end();
            const pass = gpu.encoder.beginRenderPass({label:'Burrwood flock',colorAttachments:[
                {view:gpu.texture('actors').createView(),loadOp:'load',storeOp:'store'},
                {view:gpu.texture('above').createView(),loadOp:'load',storeOp:'store'}
            ]});
            pass.setPipeline(this.paint);
            pass.setBindGroup(0,this.render);
            pass.draw(4,this.familyCount*3);
            pass.end();
            gpu.draws++;
            gpu.quads += this.familyCount*3;
        }

        destroy() {
            this.sheet.destroy();
            this.scene.destroy();
            this.groups.destroy();
        }
    }
    root.SiteFlock = SiteFlock;
    root.BurrwoodFlock = class BurrwoodFlock extends SiteFlock {
        constructor(gpu) {
            super(gpu, sites);
        }
        draw(frame) {
            if (frame.mapId === 'burrwood' && frame.scene?.weatherExposure === 'outdoor') super.draw(frame);
        }
    };
})(self);
