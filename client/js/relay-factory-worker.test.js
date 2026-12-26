const fs = require('fs');
const vm = require('vm');
const createExtensions = require('./render-extensions-worker');
const scope = {RelayObjectives: require('./relay-objectives-worker')};
vm.runInNewContext(fs.readFileSync(require.resolve('./relay-guide-worker'), 'utf8'), {self:scope});

function setup() {
    const extensions = createExtensions();
    let time;
    vm.runInNewContext(fs.readFileSync(require.resolve('./relay-factory-worker'), 'utf8'), {
        self: {RelayGuide: scope.RelayGuide, RendererExtensions: extensions, RelayPlates: require('./relay-plates-worker'), createRelayLoadMotion: require('./relay-load-worker')},
        performance: {timeOrigin: 1000, now: () => time}
    });
    const data = {round: 1, box: [53,83], cell: [72,83]};
    function draw(ms, x, y = 83, options = {}) {
        time = ms;
        const view = {scale: 1, cameraX: 0, cameraY: 0, player: {x: x*16, y: y*16}, ...options};
        const frame = {blocks: [], deck: false, pixels: []};
        let tx = 0, ty = 0;
        const stack = [];
        const context = {
            save() {stack.push([tx,ty]);}, restore() {[tx,ty]=stack.pop();}, scale() {}, translate(u,v) {tx+=u; ty+=v;},
            beginPath() {}, moveTo() {}, lineTo() {}, stroke() {},
            measureText() {return {width: 8};}, fillText() {},
            createRadialGradient() {return {addColorStop() {}};},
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
    return {extensions, data, draw};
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
    const extensions = createExtensions();
    vm.runInNewContext(fs.readFileSync(require.resolve('./relay-factory-worker'), 'utf8'), {
        self: {RelayGuide: scope.RelayGuide, RendererExtensions: extensions, RelayPlates: require('./relay-plates-worker'), createRelayLoadMotion: require('./relay-load-worker')}, performance: {timeOrigin: 1000}
    });
    const data = {'relay-factory': {
        round: 1, box: [53,83], cell: [72,83], beam: [], controls: {mirrors: [], craneRow:108, sorterRow:115},
        order: [0,1], installed: [], bridge: true, power: true
    }};

    // Sample one world tile centre through both passes. Actor depth is the bottom of its tile.
    function depths(x, y, cargo = null) {
        data['relay-factory'].cargo = cargo;
        const view = {cameraX: x*16-240, cameraY: y*16-112, viewportWidth:480, viewportHeight:224,
            player: {x:x*16,y:y*16}, scale:1, parallaxTime:1835};
        const stack = [], hits = new Set();
        let tx = 0, ty = 0, depth = 0;
        const ctx = {
            save() {stack.push([tx,ty]);}, restore() {[tx,ty] = stack.pop();},
            translate(u,v) {tx+=u; ty+=v;}, scale() {},
            measureText() {return {width:8};}, fillText() {}, beginPath() {}, moveTo() {}, lineTo() {}, stroke() {},
            createRadialGradient() {return {addColorStop() {}};},
            fillRect(u,v,w,h) {
                if (typeof this.fillStyle !== 'string') return;
                const dx = 248-tx-u, dy = 120-ty-v;
                if (dx>=0 && dx<w && dy>=0 && dy<h) hits.add(depth);
            }
        };
        extensions.draw('ground',ctx,data,view);
        for (const entry of extensions.sorted(data,view)) {
            depth = entry.y;
            entry.draw(ctx);
        }
        return [...hits];
    }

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
    Object.assign(data,require('../../server/world-definitions/relay-shift').createShift().state,
        {bridge:true,power:true,installed:[0,1],belts:{park:50,lift:58,crate:52,cell:52,previous:{crate:54,cell:54,since:1000}}});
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
