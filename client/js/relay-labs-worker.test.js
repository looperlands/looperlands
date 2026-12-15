const fs = require('fs');
const vm = require('vm');
const createExtensions = require('./render-extensions-worker');
const {createScene} = require('../../server/world-definitions/relay-labs');

function renderLab() {
    const registry = createExtensions();
    const scope = {RelayObjectives: require('./relay-objectives-worker')};
    vm.runInNewContext(fs.readFileSync(require.resolve('./relay-guide-worker'), 'utf8'), {self:scope});
    vm.runInNewContext(fs.readFileSync(require.resolve('./relay-labs-worker'), 'utf8'), {
        self: {RelayGuide: scope.RelayGuide, RendererExtensions: registry, RelayPlates: require('./relay-plates-worker'), createRelayLoadMotion: require('./relay-load-worker')}, performance: {timeOrigin: 0}
    });
    const scene = createScene({players: {}}, () => 0);
    const data = Object.fromEntries(scene.packet().rendererExtensions.map(e => [e.id,e.data]));
    function frame(ms,x,y,reducedMotion=false) {
        const view = {scale:1, cameraX:x*16-224, cameraY:y*16-96, reducedMotion, parallaxTime:ms,
            player:{x:x*16,y:y*16},viewportWidth:448,viewportHeight:192};
        const positions = [], labels = [], floor = [];
        const ctx = {
            canvas: {width:448,height:192}, save() {}, restore() {}, scale() {},
            translate(a,b) {positions.push([a+view.cameraX,b+view.cameraY]);},
            measureText(text) {return {width:text.length*7};},
            fillRect(u,v,w,h) {floor.push([u,v,w,h,this.fillStyle]);}, fillText(label) {labels.push(label);},
            createRadialGradient() {return {addColorStop() {}};}
        };
        registry.draw('ground',ctx,data,view);
        positions.length=0;
        const pixel=(x,y)=>floor.filter(([u,v,w,h])=>x>=u && x<u+w && y>=v && y<v+h).at(-1)?.[4];
        for (const actor of registry.sorted(data,view)) actor.draw(ctx);
        registry.draw('foreground',ctx,data,view);
        return {positions,labels,pixel};
    }
    return {state:data['relay-labs'],frame};
}

test('the worker leaves mobs to the native actor pass and shows the shared offline count', () => {
    const {state,frame} = renderLab();
    expect(frame(0,42,15).positions).toEqual([]);
    expect(frame(1800,42,15).positions).toEqual([]);
    state.units[1].from = state.units[1].to = [42,15];
    state.units[1].stopped = true;
    frame(3300,42,15); // The next objective starts its entrance animation.
    const final = frame(3550,42,15);
    expect(final.positions).toEqual([]);
    expect(final.labels).toContain('LABS   /   1 of 3 offline');
});

test('a tile push stays in contact with the player, and ice moves past the first tile', () => {
    const {state,frame} = renderLab();
    expect(frame(0,19,60).positions).toEqual([[312,952],[328,952],[296,968]]);
    state.locks[0].crates[0] = [19,58];
    expect(frame(75,19,59.5).positions).toEqual([[312,944],[328,952],[296,968]]);
    expect(frame(135,19,59).positions).toEqual([[312,936],[328,952],[296,968]]);
    expect(frame(160,19,59.25).positions).toEqual([[312,936],[328,952],[296,968]]);
    const room=state.locks[2];
    const [x,y]=room.crates[0];
    room.crates=[[x+4,y]];
    frame(300,x,y);
    expect(frame(468,x,y).positions).toEqual([[16*x+40,16*y+8]]);
    expect(frame(480,x,y,true).positions).toEqual([[16*x+72,16*y+8]]);
});

test('the archive stays sealed until all ten bays are clear', () => {
    const {state,frame} = renderLab();
    expect(frame(0,...state.archive).labels).toContain('SEALED');
    state.secure=true;
    state.locks.forEach(b => b.solved = true);
    expect(frame(1,...state.archive).labels).toContain('PLAY');
    state.archiveRead=true;
    expect(frame(1,...state.archive).labels).toContain('07   /   THE LAST TRANSMISSION');
});

test('load switches distinguish player contact, crate power and release without exposing the solution', () => {
    const {state,frame}=renderLab();
    const room=state.locks[3], [x,y]=room.specials.find(p=>p[2]==='=');
    const edge=f=>f.pixel(x*16+20,y*16+12);
    const off=edge(frame(0,x+1,y));
    const on=frame(200,x,y,true);
    expect(on.labels).toContain('BAY 04  /  CRATE ONLY');
    expect(edge(on)).toBe('#ffbf54');
    expect(edge(frame(2200,x,y,true))).toBe(edge(on));
    expect(edge(frame(2300,x+1,y))).toEqual(off);
    state.contacts=[[x,y]];
    const remote=frame(2400,x+1,y);
    expect(edge(remote)).toBe(edge(on));
    expect(remote.labels).not.toContain('BAY 04  /  CRATE ONLY');
    state.contacts=[];
    room.crates[1]=[x,y];
    expect(edge(frame(2500,x+1,y,true))).toBe('#5bffab');
});

test('a held push tracks every frame through late acknowledgements and stays put on release', () => {
    const {state,frame}=renderLab();
    const room=state.locks[4];
    frame(0,14,96);
    for (const [t,player,confirmed] of [[35,14.2,15],[173,14.94,15],[220,15.2,16],[290,15.8,16],
        [332,16.15,16],[368,16.4,17],[425,17,17],[471,17,18]]) {
        room.crates[2]=[confirmed,96];
        const positions=frame(t,player,96).positions;
        expect(positions.at(-1)).toEqual([player*16+24,96*16+8]);
    }
    expect(Math.round(frame(510,16.7,96).positions.at(-1)[0])).toBe(18*16+8);
});

test('ice continues beyond the first contact and a rewind cancels a glide', () => {
    const {state,frame}=renderLab();
    const room=state.locks[2];
    const [x,y]=room.crates[0];
    const draw=(t,player)=>frame(t,player,y).positions[0][0];
    const start=x*16+8;
    draw(0,x-1);
    expect(draw(110,x-.5)).toBe(start+8);
    room.crates=[[x+4,y]];
    expect(draw(170,x-.25)).toBe(start+12);
    expect(draw(220,x)).toBe(start+16);
    const mid=draw(350,x);
    expect(mid).toBeGreaterThan(start+16);
    expect(mid).toBeLessThan(start+64);
    room.resets++;
    room.crates=[[x,y]];
    expect(draw(370,x-1)).toBe(start);
});

test('a stationary spectator cannot pin a moving crate or make consecutive pushes jump', () => {
    const {state,frame}=renderLab();
    const room=state.locks[0];
    const see=t=>frame(t,19,60).positions[0][1];
    const start=see(0);
    room.crates[0]=[19,58];
    see(10);
    const mid=see(70);
    expect(mid).toBeLessThan(start);
    expect(mid).toBeGreaterThan(start-16);
    room.crates[0]=[19,57];
    expect(see(71)).toBe(mid);
    expect(see(200)).toBe(start-32);
});

test('a later door identifies the first uncleared bay until the team opens it', () => {
    const {state,frame}=renderLab();
    state.secure=true;
    state.unlocked=1;
    expect(frame(50,66,63).labels).toContain('BAY 02  /  01 FIRST');
    state.locks[0].solved=true;
    state.unlocked=2;
    expect(frame(120,66,63).labels).not.toContain('BAY 02  /  01 FIRST');
    expect(frame(220,18,81).labels).toContain('BAY 04  /  02 FIRST');
});
