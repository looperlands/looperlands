// The worker resolves nearby roots and the initial impulse. The GPU owns
// each leaf from detachment to impact, including motion across camera moves.
(function (root) {
    'use strict';
    if (!root.BurrwoodTrees) importScripts('burrwood-trees.js');
    const slots = 32;
    const shader = root.BurrwoodWind.wgsl + `
struct Weather {
    viewport: vec4f,
    wind: vec4f,
    clock: vec4f, // delta, daylight, reset, first free slot
    event: vec4f, // x, y, impulse, count
}
struct Leaf {
    place: vec4f, // ground x, y, altitude, seconds remaining
    speed: vec4f, // velocity and rotation phase
    art: vec4f,   // crown colour and impact age
}
@group(0) @binding(0) var<uniform> scene: Weather;
@group(0) @binding(1) var<storage,read_write> leaves: array<Leaf>;
@group(0) @binding(2) var ground: texture_2d<f32>;
@group(0) @binding(3) var canopy: texture_2d<f32>;
@group(0) @binding(4) var<storage,read> visible: array<Leaf>;
fn surface(w:vec2f) -> vec4f {
    return textureLoad(ground,clamp(vec2i(w-scene.viewport.zw),vec2i(0),vec2i(textureDimensions(ground))-1),0);
}
@compute @workgroup_size(32) fn fall(@builtin(global_invocation_id) id:vec3u) {
    let i=id.x;
    let rank=(i+arrayLength(&leaves)-u32(scene.clock.w))%arrayLength(&leaves);
    let time=scene.wind.w;
    if (rank<u32(scene.event.w)) {
        let r=fract(f32(i)*.618 + fract(time*.37));
        let phase=r*6.283;
        let pos=scene.event.xy+vec2f((r-.5)*34.,r*9.-4.);
        let height=39.+10.*sin(phase);
        let point=vec2i(pos-vec2f(0.,height)-scene.viewport.zw);
        let paint=textureLoad(canopy,clamp(point,vec2i(0),vec2i(scene.viewport.xy)-1),0);
        let olive=vec3f(.64,.74,.25);
        let hue=select(olive,mix(olive,paint.rgb*1.6,.68),paint.a>.8);
        let velocity=vec4f(scene.event.z*14.+sin(phase)*12.,cos(phase)*8.,r*11.,phase);
        leaves[i]=Leaf(vec4f(pos,height,4.2),velocity,vec4f(hue,0.));
        return;
    }
    var leaf=leaves[i];
    if(scene.clock.z>0.) {leaves[i].place.w=0.;return;}
    if(leaf.place.w<=0.) {return;}
    let dt=scene.clock.x;
    let p=leaf.place.xy;
    var v=leaf.speed.xy;
    var z=leaf.place.z;
    var vz=leaf.speed.z;
    var spin=leaf.speed.w;
    let wind=scene.wind.xy*gustAt(p-vec2f(0,z),scene.wind);
    if(z>0.) {
        spin+=dt*(5.+2.*sin(spin*.77));
        v+=dt*((wind*18.+vec2f(cos(spin)*17.,sin(spin)*6.))-v)*4.;
        vz=max(-24.,vz-dt*(45.+10.*sin(spin)));
        z=max(0.,z+vz*dt);
        if(z==0.) {
            // A short tumble rather than sliding indefinitely after impact.
            leaf.place.w=min(leaf.place.w,1.35);
            v*=.55;
        }
    } else {
        leaf.art.w+=dt;
        let afloat=round(surface(p).r*255.)==10.;
        v=mix(v,select(vec2f(0.),wind*6.+vec2f(1,1),afloat),dt*5.);
    }
    let next=p+v*dt;
    let hit=surface(next);
    let kind=i32(round(hit.r*255.));
    let blocked=kind==11 || ((kind==3 || kind==4) && hit.b>.9);
    if(blocked && z<19.) {v*=-.4;} else {leaf.place.x=next.x;leaf.place.y=next.y;}
    leaf.place.z=z;
    leaf.place.w-=dt;
    leaf.speed=vec4f(v,vz,spin);
    leaves[i]=leaf;
}
struct Sprite {
    @builtin(position) pos: vec4f,
    @location(0) local: vec2f,
    @location(1) color: vec4f,
    @location(2) fold: f32,
    @location(3) height: f32,
}
@vertex fn vertex(@builtin(vertex_index) n:u32,@builtin(instance_index) i:u32) -> Sprite {
    let leaf=visible[i];
    let local=(vec2f(f32(n&1u),f32(n>>1u))-.5)*vec2f(6,4);
    let pos=round(leaf.place.xy-vec2f(0,leaf.place.z))-scene.viewport.zw+local;
    let clip=pos/scene.viewport.xy*vec2f(2,-2)+vec2f(-1,1);
    let fade=smoothstep(0.,.56,leaf.place.w)*(1.-smoothstep(4.04,4.2,leaf.place.w));
    let tint=mix(vec3f(.34,.41,.58),vec3f(1.),scene.clock.y);
    return Sprite(vec4f(select(vec2f(2.),clip,leaf.place.w>0.),0,1),local,
        vec4f(leaf.art.rgb*tint,fade),sin(leaf.speed.w),leaf.place.z);
}
struct Layers {
    @location(0) groundInk: vec4f,
    @location(1) air: vec4f,
}
@fragment fn fragment(s:Sprite)->Layers {
    let d=floor(s.local);
    let edge=d.x+sign(s.fold)*d.y;
    if(abs(d.y)>1. || abs(edge)+abs(d.y)>1.+floor(abs(s.fold)*1.48)) {discard;}
    let alpha=s.color.a*.94;
    let paint=vec4f(s.color.rgb*alpha*select(.56,1.13,d.y<0. || edge<0.),alpha);
    var layers:Layers;
    if(s.height>12.) {layers.air=paint;} else {layers.groundInk=paint;}
    return layers;
}
`;

    function nearestTree(sites,x,y,radius) {
        let best=radius*radius, index=-1;
        // The map's tree models are sorted from north to south.
        for (let i=0;i<sites.length;i+=4) {
            const dy=sites[i+1]-15-y;
            if (dy>radius) break;
            if (dy < -radius) continue;
            const dx=sites[i]-x;
            const d=dx*dx+dy*dy;
            if (d<best) {best=d;index=i;}
        }
        return index;
    }

    class BurrwoodCanopy {
        constructor(gpu) {
            this.gpu=gpu;
            this.events=[];
            this.visitors=new Map();
            this.branches=new Float32Array(16);
            this.values=new Float32Array(16);
            this.cursor=0;
        }

        trees({landscape,bodyMap,treeSites}) {
            if (treeSites) return treeSites;
            if (landscape?.treeSites) return landscape.treeSites;
            if (!bodyMap?.data) return;
            if (this.map!==bodyMap) {
                this.map=bodyMap;
                this.sites=root.BurrwoodTrees.find(bodyMap).trees;
            }
            return this.sites;
        }

        update(frame,inputs) {
            const {view,wind=frame.breeze}=frame, now=wind.time;
            const disabled=!wind.strength || view.ambienceEnabled===false || frame.lightOptions?.ambience===false;
            const dt=now-this.time;
            const reset=disabled || this.scene!==view.sceneId || !(dt>=0 && dt<.35);
            this.time=now;
            this.scene=view.sceneId;
            this.branches.fill(0);
            this.values.fill(0);
            if (reset) {
                this.visitors.clear();
                this.events.length=0;
                this.until=0;
                this.next=now+.2;
                this.reset=true;
            }
            if (disabled) return;
            const sites=this.trees(inputs);
            if (!sites?.length) return;
            const player=view.player;
            if (player) this.visit(sites,'player',player.x+8,player.y+15);
            for (const actor of view.entityData || []) {
                if (actor.localPlayer || actor.groundEffect || actor.immersion!=null || actor.dissolve ||
                    actor.globalAlpha===0 || !actor.drawData?.some(part=>part.shadowBody)) continue;
                const id=actor.waterActor ?? actor.photoActor?.id;
                const x=actor.waterX ?? actor.photoActor?.x;
                if (id!=null && Number.isFinite(x) && Number.isFinite(actor.depthY)) this.visit(sites,id,x,actor.depthY);
            }
            for (const [id,last] of this.visitors) if (now-last.time>.35) this.visitors.delete(id);
            while (this.events.length && now-this.events[0].start>1.5) this.events.shift();
            for (let i=0;i<this.events.length;i++) {
                const {x,y,push,start}=this.events[i], age=now-start;
                const swing=push*Math.exp(-3.2*age);
                this.branches.set([x,y,swing*3.1*Math.sin(age*15),swing*1.8*Math.sin(age*19)],4*i);
            }
            inputs.landscape?.branches?.set(this.branches);
            frame.branches=this.branches;
        }

        visit(sites,id,x,y) {
            const now=this.time;
            let last=this.visitors.get(id);
            if (!last) {this.visitors.set(id,{x,y,time:now});return;}
            last.time=now;
            const dx=x-last.x,dy=y-last.y, distance=dx*dx+dy*dy;
            if (distance<9) return;
            last.x=x;
            last.y=y;
            if (now<this.next || distance>24*24) return;
            const i=nearestTree(sites,x,y,38);
            if (i<0 || this.events.some(event=>event.x===sites[i] && event.y===sites[i+1])) return;
            const push=Math.sign(Math.abs(dx)>1?dx:sites[i]-x) || 1;
            this.events.push({x:sites[i],y:sites[i+1],push,start:now});
            if (this.events.length>4) this.events.shift();
            this.next=now+.42;
            this.until=now+4.3;
            this.values[11]=this.cursor;
            const count=id==='player'?4:2;
            this.values.set([sites[i],sites[i+1]-10,push,count],12);
            this.cursor=(this.cursor+count)%slots;
        }

        init(device) {
            const module=device.createShaderModule({label:'Burrwood falling leaves',code:shader});
            this.step=device.createComputePipeline({layout:'auto',compute:{module,entryPoint:'fall'}});
            const blend={srcFactor:'one-minus-dst-alpha',dstFactor:'one'};
            const layer={format:'rgba8unorm',blend:{color:blend,alpha:blend}};
            this.paint=device.createRenderPipeline({layout:'auto',primitive:{topology:'triangle-strip'},
                vertex:{module,entryPoint:'vertex'}, fragment:{module,entryPoint:'fragment',targets:[layer,layer]}});
            this.sceneBuffer=device.createBuffer({size:this.values.byteLength,usage:GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST});
            this.pool=device.createBuffer({size:slots*48,usage:GPUBufferUsage.STORAGE});
        }

        draw({view,surfaceGround,breeze,wind=breeze}) {
            if (this.time>=this.until || !surfaceGround) return;
            const {gpu,values}=this, {device,encoder}=gpu;
            if (!this.pool) this.init(device);
            const dt=this.time-this.drawTime;
            this.drawTime=this.time;
            values.set([gpu.width,gpu.height,-Math.round(-view.cameraX),-Math.round(-view.cameraY)]);
            wind.write(values,4);
            values.set([dt>0 && dt<.35 ? Math.min(dt,.08):0,view.daylight ?? 1,+(this.reset || !(dt>=0 && dt<.35))],8);
            this.reset=false;
            device.queue.writeBuffer(this.sceneBuffer,0,values);
            const bind=(pipeline,entries)=>device.createBindGroup({layout:pipeline.getBindGroupLayout(0),entries:[
                {binding:0,resource:{buffer:this.sceneBuffer}}, ...entries
            ]});
            const compute=encoder.beginComputePass({label:'Leaf motion and landing'});
            compute.setPipeline(this.step);
            compute.setBindGroup(0,bind(this.step,[{binding:1,resource:{buffer:this.pool}},
                {binding:2,resource:surfaceGround.createView()},{binding:3,resource:gpu.texture('high').createView()}]));
            compute.dispatchWorkgroups(1);
            compute.end();
            const pass=encoder.beginRenderPass({label:'Tumbling leaves',colorAttachments:[
                {view:gpu.texture('actors').createView(),loadOp:'load',storeOp:'store'},
                {view:gpu.texture('above').createView(),loadOp:'load',storeOp:'store'}
            ]});
            pass.setPipeline(this.paint);
            pass.setBindGroup(0,bind(this.paint,[{binding:4,resource:{buffer:this.pool}}]));
            pass.draw(4,slots);
            pass.end();
            gpu.draws++;
            gpu.quads+=slots;
        }

        destroy() {
            this.sceneBuffer?.destroy();
            this.pool?.destroy();
        }
    }
    root.BurrwoodCanopy=BurrwoodCanopy;
})(self);
