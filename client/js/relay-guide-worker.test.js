const fs=require('fs');
const vm=require('vm');
const {factoryGates}=require('../../server/world-definitions/relay-gates');
const {createShift}=require('../../server/world-definitions/relay-shift');
const {factory}=require('./relay-objectives-worker');
const map=require('../../server/maps/world_server_relayfactory.json');

function guide() {
    const self={RelayObjectives:require('./relay-objectives-worker')};
    vm.runInNewContext(fs.readFileSync(require.resolve('./relay-guide-worker'),'utf8'),{self});
    const {width,height}=map;
    const mask=new Uint32Array(Math.ceil(width*height/32)).fill(0xffffffff);
    for (const i of map.collisions) mask[i>>>5]&=~(1<<(i&31));
    const {state}=createShift();
    state.guide={width,height,mask};
    return {state,panel:self.RelayGuide.panel,walk(x,y) {
        state.gates=factoryGates(state);
        return self.RelayGuide.path(state,x,y,factory(state,x,y).target).slice().reverse();
    }};
}

test('the walking trail crosses the restored span and reaches the safe side of the battery', () => {
    const {state,walk}=guide();
    expect(walk(56,42).at(-1)).toEqual([52,83]);
    state.bridge=true;
    state.box=[60,83];
    const path=walk(59,83);
    expect(path.slice(0,6)).toEqual([[60,83],[61,83],[62,83],[63,83],[64,83],[65,83]]);
    expect(path.at(-1)).toEqual([72,84]);
    expect(path).not.toContainEqual(state.cell);
});

test('the route to either lever end avoids pressing the opposite one', () => {
    const {state,walk}=guide();
    Object.assign(state,{bridge:true,power:true,installed:[0,1],belts:{crate:54,park:50,lift:58}});
    const left=walk(62,115);
    expect(left.at(-1)).toEqual([52,115]);
    expect(left).not.toContainEqual([56,115]);
    expect(walk(52,115)).toEqual([[52,116]]);
    state.belts.crate=50;
    expect(walk(52,116).at(-1)).toEqual([56,115]);
});

function hud(width=960,height=448) {
    const {state,panel}=guide();
    const floor=state.guide;
    delete state.guide;
    const player={x:56*16,y:42*16};
    const view={scale:2,player};
    function draw(ms,status) {
        const labels=[],boxes=[];
        const ctx={
            canvas:{width,height},save(){},restore(){},scale(){},
            measureText(value){return {width:8*value.length};},
            fillRect(x,y,w,h){boxes.push({x,y,w,h});},
            fillText(text,x,y){labels.push({text,x,y,alpha:this.globalAlpha});}
        };
        panel(ctx,{...state},{...view,parallaxTime:ms},status);
        return {labels,boxes,text:labels.map(l=>l.text)};
    }
    return {state,view,draw,open(){state.guide=floor;}};
}

test('the field HUD slides in, folds on movement and stays folded across position updates', () => {
    const {draw,view,state}=hud();
    draw(0);
    const heading=f=>f.labels.find(l=>l.text.includes('TRANSFER SPAN'));
    const entering=heading(draw(80)), open=heading(draw(500));
    expect(entering.x).toBeGreaterThan(open.x);
    expect(entering.alpha).toBeGreaterThan(0);
    expect(entering.alpha).toBeLessThan(1);
    expect(open.alpha).toBe(1);
    view.player.y+=16;
    draw(650);
    expect(heading(draw(1200)).alpha).toBeLessThan(1);
    expect(heading(draw(1450))).toBeUndefined();
    state.box=[55,82];
    view.player.x+=4*16;
    expect(heading(draw(5500))).toBeUndefined();
    state.bridge=true;
    draw(6000);
    expect(draw(6350).text.join(' ')).toContain('BATTERY DECK');
});

test('H keeps the route after the text times out and can reopen the guide', () => {
    const {state,draw,open}=hud();
    draw(0);
    expect(draw(4000).text).toEqual(['S','H']);
    open();
    draw(4010);
    expect(draw(4700).text.join(' ')).toContain('The bridge leads');
    expect(draw(11500).text).toEqual(['S','H']);
    expect(state.guide.mask).toBeDefined();
    delete state.guide;
    draw(11600);
    open();
    draw(11700);
    expect(draw(12000).text.join(' ')).toContain('The bridge leads');
});

test('plate feedback and lock requirements stay legible after automatic hiding', () => {
    const {draw}=hud();
    draw(0);
    expect(draw(5500,{text:'BAY 04  /  CRATE ONLY',keep:true}).text).toContain('BAY 04  /  CRATE ONLY');
    expect(draw(6600,{text:'BAY 02  /  01 FIRST',keep:true}).text).toContain('BAY 02  /  01 FIRST');
    expect(draw(6800,{text:'BAY 02  /  01 FIRST',keep:false}).text).not.toContain('BAY 02  /  01 FIRST');
});

test.each([[480,224],[960,448],[1440,672]])('on %i px screens the guide clears the clock and the player, with instant reduced motion', (w,h) => {
    const {draw,view,open}=hud(w,h);
    open();
    view.reducedMotion=true;
    const full=draw(0);
    expect(full.text.join(' ')).toContain('The bridge leads');
    expect(full.labels.every(l=>l.alpha===1)).toBe(true);
    expect(full.boxes.every(b=>b.x>=100 && b.x+b.w<=w && (b.y+b.h<h/2-28 || b.x>w/2+150))).toBe(true);
    expect(draw(7100).text).toEqual(['S','H']);
});
