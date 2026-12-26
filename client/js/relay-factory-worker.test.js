const fs = require('fs');
const vm = require('vm');
const createExtensions = require('./render-extensions-worker');

class Strip {
    constructor(width, height) {this.width = width; this.height = height;}
    getContext() {
        return {
            createImageData: (w,h) => ({data: new Uint8ClampedArray(w*h*4)}),
            putImageData: image => {this.pixels = image.data;}
        };
    }
}

function setup() {
    const extensions = createExtensions();
    let time;
    const scope = {RendererExtensions: extensions};
    const worker = vm.createContext({self: scope, OffscreenCanvas: Strip, performance: {timeOrigin: 1000, now: () => time}});
    worker.importScripts = file => vm.runInContext(fs.readFileSync(require.resolve('./' + file), 'utf8'), worker, {filename: file});
    worker.importScripts('relay-factory-worker.js');
    const data = require('../../server/world-definitions/relay-shift').createShift().state;
    function draw(ms, x, y = 83, options = {}) {
        time = ms;
        const view = {scale: 1, cameraX: 0, cameraY: 0, player: {x: x*16, y: y*16}, ...options};
        const frame = {blocks: [], deck: false, pixels: [], fans: [], labels: []};
        let tx = 0, ty = 0;
        const stack = [];
        const context = {
            canvas: {width:480,height:224}, getTransform() {return {a:1,d:1,e:tx,f:ty};},
            save() {stack.push([tx,ty]);}, restore() {[tx,ty]=stack.pop();}, scale() {}, translate(u,v) {tx+=u; ty+=v;},
            beginPath() {}, moveTo() {}, lineTo() {}, stroke() {},
            measureText() {return {width: 8};}, fillText(text) {frame.labels.push(text);},
            createRadialGradient() {return {addColorStop() {}};},
            drawImage(strip,sx,sy,w,h,x,y) {
                frame.fans.push({strip,sx,x:x+tx+(w-1)/2,y:y+ty+(h-1)/2});
            },
            fillRect(u,v,w,h) {
                if (typeof this.fillStyle === 'string') frame.pixels.push([u+tx,v+ty,w,h,this.fillStyle]);
                // Both loads have a 21 x 22 outer casing. Track its centre on screen.
                if (w===21 && h===22) frame.blocks.push([u+10+tx, v+13+ty]);
                if (u===60*16 && v===83*16 && w===16 && h===16) frame.deck = true;
            }
        };
        extensions.draw('ground', context, {'relay-factory': {...data}}, view);
        return frame;
    }
    return {extensions, data, draw, scope};
}

test('a held push follows fractional strides while confirmations lag by a tile', () => {
    const {data,draw} = setup();
    draw(0,52);
    for (const [ms,x,box] of [[40,52.1,53],[140,52.65,53],[220,53.01,53],[240,53.2,54],[325,54,54],[350,54,55]]) {
        data.box = [box,83];
        const cameraX = x*16-240.4;
        expect(draw(ms,x,83,{cameraX}).blocks[0]).toEqual([264,1336]);
    }
    expect(draw(480,53.5).blocks[0]).toEqual([55*16+8,1336]);
});

test('server-first pushes finish the final stride before showing the ground bridge', () => {
    const {data,draw} = setup();
    data.box = [59,83];
    draw(0,58);
    data.box = [60,83];
    data.bridge = true;
    expect(draw(10,58.25)).toMatchObject({deck:false,blocks:[[59.25*16+8,1336],[72*16+8,1336]]});
    expect(draw(130,59)).toMatchObject({deck:true,blocks:[[72*16+8,1336]]});
    expect(draw(150,59.25).deck).toBe(true);
});

test('cell pushes track the vertical axis and never predict through a blocked floor tile', () => {
    const {data,draw} = setup();
    draw(0,72,84);
    expect(draw(55,72,83.5).blocks.at(-1)).toEqual([72*16+8,82.5*16+8]);
    data.cell = [72,82];
    draw(210,72,83);
    data.round++;
    data.cell = [74,83];
    draw(250,73);
    const floor = {columns: 112, banks: new Set([83*112+75])};
    expect(draw(285,73.4,83,{sources:{walkable: floor}}).blocks.at(-1)).toEqual([74*16+8,1336]);
});

test('remote pushes glide once, while resets and reduced motion place the load immediately', () => {
    const {data,draw} = setup();
    draw(0,50);
    data.box = [54,83];
    draw(10,50);
    expect(draw(70,50).blocks[0][0]).toBe(53.5*16+8);
    expect(draw(130,50).blocks[0][0]).toBe(54*16+8);
    data.box = [55,83];
    expect(draw(140,50,83,{reducedMotion:true}).blocks[0][0]).toBe(55*16+8);
    data.box = [53,83];
    expect(draw(150,50).blocks[0][0]).toBe(53*16+8);
});

test('the suspended rail and lifted cargo cover the aisle while the arm sorts by its base and switches stay underfoot', () => {
    const {extensions} = setup();
    const data = {'relay-factory': {
        round: 1, box: [53,83], cell: [72,83], beam: [], controls: {mirrors: [], craneRow:108, sorterRow:115},
        order: [0,1], installed: [], bridge: true, power: true
    }};

    // Sample one world tile centre through both passes. Actor depth is the bottom of its tile.
    function sample(x, y, cargo = null, offset = 0) {
        data['relay-factory'].cargo = cargo;
        const view = {cameraX: x*16-240+offset, cameraY: y*16-112+offset, viewportWidth:480, viewportHeight:224,
            player: {x:x*16,y:y*16}, scale:1, parallaxTime:1835};
        const stack = [], hits = new Set(), pixels = [];
        let tx = 0, ty = 0, depth = 0;
        const ctx = {
            canvas: {width:480,height:224}, getTransform() {return {a:1,d:1,e:tx,f:ty};},
            save() {stack.push([tx,ty]);}, restore() {[tx,ty] = stack.pop();},
            translate(u,v) {tx+=u; ty+=v;}, scale() {},
            measureText() {return {width:8};}, fillText() {}, beginPath() {}, moveTo() {}, lineTo() {}, stroke() {},
            createRadialGradient() {return {addColorStop() {}};},
            drawImage() {},
            fillRect(u,v,w,h) {
                if (typeof this.fillStyle !== 'string') return;
                const dx = 248-tx-u, dy = 120-ty-v;
                if (dx>=0 && dx<w && dy>=0 && dy<h) {
                    hits.add(depth);
                    pixels.push([dx,dy,this.fillStyle]);
                }
            }
        };
        extensions.draw('ground',ctx,data,view);
        for (const entry of extensions.sorted(data,view)) {
            depth = entry.y;
            entry.draw(ctx);
        }
        return {depths:[...hits],pixels};
    }

    const depths = (...args) => sample(...args).depths;
    expect(sample(47,109,null,.5).pixels).toEqual(sample(47,109).pixels);
    expect(Math.max(...depths(82,102))).toBeGreaterThan(104*16);
    for (const y of [109,113]) {
        const arm = Math.max(...depths(47,y));
        expect(arm).toBeGreaterThan(y*16);
        expect(arm).toBeLessThan((y+2)*16);
    }
    const lifted = {phase:'hoist',item:1,since:1000};
    expect(depths(77,105)).toEqual([]);
    expect(Math.max(...depths(77,105,lifted))).toBeGreaterThan(106*16);
    expect(depths(86,108)).toEqual([0]);
    expect(depths(54,115)).toEqual([0]);
});

test('both belt loads travel together and reduced motion places them immediately', () => {
    const {data,draw}=setup();
    Object.assign(data,{bridge:true,power:true,installed:[0,1],
        belts:{park:50,lift:58,crate:52,cell:52,previous:{crate:54,cell:54,since:1000}}});
    const at = x => [[x*16+8,109*16+8],[x*16+8,113*16+8]];
    expect(draw(110,54,115).blocks).toEqual(at(53));
    expect(draw(110,54,115,{reducedMotion:true}).blocks).toEqual(at(52));
    expect(draw(500,54,115).blocks).toEqual(at(52));
});

test('the compact HUD shows the next objective and keeps explicit steps behind H', () => {
    const {extensions, data, draw} = setup();
    Object.assign(data, {controls:{sorterRow:115, craneRow:108}, order:[1,0], installed:[], bridge:true, power:true});
    const text = [], marks = [];
    const panel = {
        canvas:{width:480,height:224}, save() {}, restore() {}, translate() {}, scale() {},
        measureText(value) {return {width:value.length*7};},
        fillText(value) {text.push(value);},
        fillRect(x,y,w,h) {marks.push({x,y,w,h});}
    };
    const view = {scale:1, parallaxTime:0, cameraX:1072, cameraY:1536, player:{x:82*16,y:103*16}};
    draw(0,82,103);
    draw(12000,82,103);
    extensions.draw('foreground',panel,{'relay-guide':{found:[],archives:[]}},view);
    view.parallaxTime=500;
    extensions.draw('foreground',panel,{'relay-guide':{found:[],archives:[]}},view);
    expect(text).toContain('Step on the coil pad at the crane');
    expect(text).toContain('H');
    expect(text).not.toContain('Use the orange switch in the middle below the rack.');
    expect(marks.some(({y}) => y >= view.player.y-24 && y < view.player.y)).toBe(false);
});

test('Echo lights beyond the sprite respond to local and teammate contact before the core is ready', () => {
    const {data,draw}=setup();
    Object.assign(data,{installed:[], contacts:[]});
    const edge = frame => frame.pixels.filter(([x,y,w,h]) => x<=20*16+20 && x+w>20*16+20 &&
        y<=82*16+12 && y+h>82*16+12).at(-1)?.[4];
    const idle=edge(draw(0,21,82));
    const local=edge(draw(100,20,82));
    expect(local).toBe('#ffbf40');
    expect(idle).not.toEqual(local);
    data.contacts=[[20,82]];
    expect(edge(draw(200,21,82))).toBe(local);
    data.light=true;
    data.installed=[0,1];
    expect(edge(draw(300,21,82))).toBe('#5bffab');
    data.contacts=[];
    expect(edge(draw(400,21,82))).toBe(idle);
});

test('intake blades rotate behind the pipes, keeping the hubs fixed at half-pixel camera positions', () => {
    const {draw} = setup();
    const view = {cameraX:112.5,cameraY:700.5};
    const initial = draw(0,22,53,view).fans;
    const later = draw(120,22,53,view).fans;
    const centres = fans => fans.map(({x,y}) => [x,y]);
    expect(centres(initial)).toEqual([[144,100],[240,100],[336,100]]);
    expect(centres(later)).toEqual(centres(initial));
    const {strip,sx} = initial[0];
    expect(later[0].strip).toBe(strip);
    const radius = Math.floor(strip.height/2);
    function middleRow(offset) {
        const start = (radius*strip.width+offset)*4;
        return strip.pixels.slice(start,start+strip.height*4);
    }
    const row = middleRow(sx);
    expect(row[radius*4+3]).toBe(0); // Keep the hub transparent.
    expect(row[8*4+3]).toBe(255);
    expect(middleRow(later[0].sx)).not.toEqual(row);
    expect(draw(0,22,53,{...view,reducedMotion:true}).fans).toEqual([]);
    expect(draw(0,60,98,{cameraX:784,cameraY:1560}).fans).toHaveLength(4);
});

test('the visor, stamping die and freight shuttle move overhead only within camera range', () => {
    const {extensions,data} = setup();
    const snapshot = {'relay-factory':data};
    function sample(x,y,time,options={}) {
        const view = {cameraX:x-100, cameraY:y-65, viewportWidth:200, viewportHeight:130,
            player:{x,y}, scale:1, parallaxTime:time, ...options};
        const pixels = [];
        for (const entry of extensions.sorted(snapshot,view)) {
            expect(entry.renderAbove).toBe(true);
            entry.draw({
                save() {}, restore() {}, translate() {}, scale() {},
                createRadialGradient() {return {addColorStop() {}};},
                fillRect(u,v,w,h) {if (typeof this.fillStyle==='string') pixels.push([u,v,w,h]);}
            });
        }
        return pixels;
    }
    const eyes = sample(896,573,0);
    expect(eyes.length).toBeGreaterThan(0);
    expect(sample(896,573,0,{player:{x:768,y:672}})).not.toEqual(eyes);
    expect(sample(896,573,4020)).not.toEqual(eyes);
    const covers = (pixels,x,y) => pixels.some(([u,v,w,h]) => x>=u && x<u+w && y>=v && y<v+h);
    // The press reaches the floor lights before the steam vents open.
    expect(covers(sample(848,950,1200),848,967)).toBe(false);
    expect(covers(sample(848,950,3200),848,967)).toBe(true);
    // The trolley leaves the dock and lowers its scanner over the freight.
    const dock = sample(1240,335,0), cargo = sample(1240,335,2900);
    expect(covers(dock,1162,320)).toBe(true);
    expect(covers(cargo,1162,320)).toBe(false);
    expect(covers(cargo,1296,320)).toBe(true);
    expect(covers(cargo,1296,369)).toBe(true);
    expect(sample(848,950,0,{reducedMotion:true})).toEqual([]);
    expect(sample(464,315,0)).toEqual([]);
});

test('each courier opens one more reply and replay preserves previously delivered letters', () => {
    const {letters}=setup().scope.RelayDispatch;
    const {dispatchPacket}=require('../../server/world-definitions/relay-dispatch');
    const {mailboxes}=dispatchPacket();
    const boxes = state => mailboxes.map(([x,y]) => letters(dispatchPacket(state),x,y)[0]);
    const first = {round:1, launchedAt:null, levels:[8,0,0], lights:Array(9).fill(false)};
    const sent = {...first, launchedAt:4000};
    expect(boxes(first).every(title=>title.includes('BOX'))).toBe(true);
    expect(boxes(sent)).toEqual([expect.stringContaining('01 '),...boxes(first).slice(1)]);
    expect(boxes({...first,round:2})).toEqual(boxes(sent));
    expect(boxes({...sent,round:3}).some(title=>title.includes('BOX'))).toBe(false);
    expect(letters(dispatchPacket(sent),130,117)).toBeUndefined();
});

test('the mail pad reflects the personal interlocks and a reduced-motion launch skips the flight', () => {
    const {dispatchPacket}=require('../../server/world-definitions/relay-dispatch');
    const {data,draw}=setup();
    data.dispatch=dispatchPacket();
    const labels = (time,reducedMotion=false) => draw(time,134,46,{reducedMotion}).labels;
    expect(labels(0)).toContain('WAIT');
    data.dispatch.coolant.solved=true;
    expect(labels(0)).toContain('WAIT');
    data.dispatch.signal.solved=true;
    expect(labels(0)).toContain('SEND');
    data.dispatch={...data.dispatch,launchedAt:900000};
    expect(labels(100)).toEqual(expect.arrayContaining(['SENT','NEW']));
    // Only the mail ring is empty once the courier has left. The rest of the factory still runs.
    const aboveLaunch = frame => frame.pixels.some(([u,v]) => Math.abs(u-134*16)<52 && v>34*16 && v<44*16);
    expect(aboveLaunch(draw(100,134,46))).toBe(true);
    expect(aboveLaunch(draw(100,134,46,{reducedMotion:true}))).toBe(false);
    expect(aboveLaunch(draw(2500,134,46))).toBe(false);
    const returning=setup();
    returning.data.dispatch=data.dispatch;
    expect(aboveLaunch(returning.draw(100,134,46))).toBe(false);
});

test('a ticket changes the switch display and only confirmed milestones prompt the crew', () => {
    const {railPacket,railStep}=require('../../server/world-definitions/relay-rail');
    const {data,draw,scope}=setup();
    const initial=railPacket();
    data.rail=initial;
    const yard=() => draw(500,36,148,{reducedMotion:true}).labels;
    expect(yard().filter(s=>s==='?')).toHaveLength(3);
    const issued=railStep(undefined,[132,142],initial.ticket,1).state;
    data.rail=railPacket(issued);
    const ticket=scope.RelayRail.response(initial,data.rail);
    expect(ticket[2]).toContain('UP DN UP');
    expect(scope.RelayRail.response(undefined,data.rail)).toBeUndefined();
    expect(scope.RelayRail.response(data.rail,{...data.rail})).toBeUndefined();
    expect(yard()).toEqual(['UP','DN','DN','DN','UP','DN']);
    data.rail=railPacket({...issued,pressure:7,points:issued.pattern});
    expect(draw(700,88,166).labels).toEqual(expect.arrayContaining(['7 / 7','+3','+5','-4']));
    expect(draw(750,84,148).labels).toContain('WHISTLE');
    const running=railPacket({...issued,pressure:7,points:issued.pattern,running:true});
    expect(scope.RelayRail.response(data.rail,running)[0]).toContain('BELL');
    data.rail=running;
    const platform=ms=>draw(ms,84,148,{reducedMotion:true});
    expect(platform(800).labels).toContain('GO');
    expect(platform(800).pixels).toEqual(platform(1400).pixels);
});
