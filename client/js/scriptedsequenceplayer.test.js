const fs = require('fs'), vm = require('vm');

function setup() {
    function node(tag) {
        return {
            tagName: tag.toUpperCase(), children: [], addEventListener() {},
            style: {setProperty(key, value) {this[key] = value;}},
            append(...children) {this.children.push(...children);},
            prepend(child) {this.children.unshift(child);},
            focus() {document.activeElement = this;},
            setAttribute(key, value) {this[key] = value;},
            replaceChildren() {this.children = [];},
            remove() {this.removed = true;}
        };
    }
    const container = node('div');
    const document = {createElement: node, getElementById: () => container,
        addEventListener: jest.fn(), removeEventListener: jest.fn()};
    const handlers = new Map(), socket = {
        on: (type, fn) => handlers.set(type, fn),
        off: (type, fn) => {if (handlers.get(type) === fn) handlers.delete(type);}, emit: jest.fn()
    };
    const camera = {x: 0, y: 0, gridW: 30, gridH: 14, setPosition: jest.fn(), lookAt: jest.fn()};
    const game = {
        player: {x: 240, y: 112, stop: jest.fn(), disengage: jest.fn()},
        getEntityById: jest.fn(), makeCharacterGoTo: jest.fn(), getViewScene: () => ({name: 'Stump Square'}),
        client: {receiveSequenceActor: jest.fn(), releaseSequenceActors: jest.fn()},
        renderer: {tilesize: 16, camera}, map: {width: 100, height: 100},
        audioManager: {playSound: jest.fn(), playMusicByName: jest.fn(), updateMusic: jest.fn()}
    };
    const modules = {dialoguetext: {presentInstant: jest.fn()},
        '../../shared/js/gametypes': {getKindAsString: kind => 'cast' + kind},
        '../../shared/js/dialogueformat': {append: (element, text) => {element.textContent = text;}}};
    for (const name of ['sequencecaptions', 'scriptedsequenceplayer']) {
        vm.runInNewContext(fs.readFileSync(require.resolve('./' + name), 'utf8'), {
            document, window: {matchMedia: () => ({matches: false})}, Date,
            define: (deps, factory) => {modules[name] = factory(...deps.map(dep => modules[dep]));}
        });
    }
    const player = new modules.scriptedsequenceplayer(game);
    game.scriptedSequence = player;
    player.connect(socket);
    const key = (key, extra = {}) => {
        const event = {key, preventDefault: jest.fn(), stopImmediatePropagation: jest.fn(), ...extra};
        document.addEventListener.mock.calls.at(-1)[1](event);
        return event;
    };
    function start(extra) {
        player.packet({type: 'start', runId: 'one', name: 'Arrival', cinematic: true, skippable: true,
            interactive: true, lineCount: 2, ...extra});
        return player.captions;
    }
    const step = (index, type, extra) => player.packet({type: 'step', runId: 'one', index, step: {type, seconds: 0, ...extra}});
    return {player, game, socket, handlers, document, key, start, step, camera};
}
test('portraits use the right idle strip, follow the reviewed line and clear during pans', () => {
    const h = setup();
    h.game.sprites = {cast2: {filepath: 'img/1/host.png', width: 32, height: 32,
        animationData: {idle_down: {row: 2, length: 4}, walk_down: {row: 3, length: 6}}}};
    const captions = h.start();
    h.step(0, 'caption', {text: 'Everyone made it.', portraits: [2, 3]});
    expect(captions.cast.children).toHaveLength(1);
    expect(captions.cast.children[0].children[0]).toMatchObject({
        src: 'img/1/host.png', style: {width: '600%', top: '-200%', '--frames': 4}
    });
    h.step(1, 'caption', {text: 'Home.'});
    expect(captions.cast.children).toHaveLength(0);
    captions.previous();
    expect(captions.cast.children).toHaveLength(1);
    h.step(2, 'camera', {x: 10, y: 10, seconds: 1});
    expect(captions.cast.children).toHaveLength(0);
});
test('start and end acquire controls and restore camera, audio, overlay and key listener',()=>{
    const h=setup();h.player.packet({type:'start',runId:'one',name:'Arrival',cinematic:true,skippable:true});expect(h.player.locked).toBe(true);expect(h.game.player.stop).toHaveBeenCalled();
    h.player.packet({type:'step',runId:'one',step:{type:'music',value:'forest'}});expect(h.game.audioManager.playMusicByName).toHaveBeenCalledWith('forest');
    const panel=h.player.captions.frame;h.player.packet({type:'end',runId:'one'});expect(h.player.locked).toBe(false);expect(h.player.cameraActive).toBe(false);expect(panel.removed).toBe(true);expect(h.game.audioManager.updateMusic).toHaveBeenCalled();
});
test('camera pans interpolate and stale packets cannot control a later sequence',()=>{
    const h=setup();h.player.packet({type:'start',runId:'one',name:'Arrival',cinematic:true,skippable:true});h.player.packet({type:'step',runId:'one',step:{type:'camera',x:40,y:30,seconds:2}});const start=h.player.pan.start;h.player.tick(start+1000);expect(h.game.renderer.camera.setPosition).toHaveBeenCalledWith(200,184);
    h.player.packet({type:'end',runId:'old'});expect(h.player.locked).toBe(true);h.player.skip();expect(h.socket.emit).toHaveBeenCalledWith('sequence-skip',{runId:'one'});
});
test('lost heartbeat and disconnect recover controls, with listeners removed on map disposal',()=>{
    const h=setup();h.player.packet({type:'start',runId:'one',name:'Arrival',cinematic:true,skippable:true});h.player.tick(Date.now()+16000);expect(h.player.locked).toBe(false);
    h.player.packet({type:'start',runId:'two',name:'Arrival',cinematic:true,skippable:false});h.handlers.get('disconnect')();expect(h.player.locked).toBe(false);h.player.destroy();expect(h.handlers.size).toBe(0);
});
test('a remote actor is spawned, follows authoritative movement and remains pinned until playback ends',()=>{
    const h=setup(),actor=[9,40,80,70,false,{key:'host',orientation:2,moveSpeed:400}];
    h.player.packet({type:'start',runId:'one',name:'Arrival',cinematic:true,skippable:true,actors:[actor]});
    expect(h.game.client.receiveSequenceActor).toHaveBeenCalledWith(actor);expect(h.player.actorIds()).toEqual([9]);
    const entity={applyBehaviorState:jest.fn()};h.game.getEntityById.mockReturnValue(entity);
    const moved=[9,40,81,70,false,actor[5]];
    h.player.packet({type:'actor_move',runId:'one',actorId:9,x:81,y:70,durationMs:400,actor:moved});
    expect(h.game.makeCharacterGoTo).toHaveBeenCalledWith(entity,81,70);
    expect(entity.applyBehaviorState).toHaveBeenCalledWith(actor[5]);
    h.player.packet({type:'heartbeat',runId:'one',actors:[moved]});
    expect(h.game.makeCharacterGoTo).toHaveBeenCalledTimes(1);
    h.player.packet({type:'end',runId:'one'});
    expect(h.player.ownsActor(9)).toBe(false);expect(h.game.client.releaseSequenceActors).toHaveBeenCalledWith([9]);
});
test('disconnect and heartbeat loss both release cutscene actor subscriptions',()=>{
    for(const reason of ['disconnect','timeout']){
        const h=setup();h.player.packet({type:'start',runId:'one',name:'Arrival',actors:[[9,40,80,70,false,{key:'host'}]]});
        if(reason==='disconnect')h.handlers.get('disconnect')();else h.player.tick(Date.now()+16000);
        expect(h.player.actorIds()).toEqual([]);expect(h.game.client.releaseSequenceActors).toHaveBeenCalledWith([9]);
    }
});
test('an actor going through a door refreshes its position without pathfinding through unrelated scenes',()=>{
    const h=setup(),state=[9,40,80,70,false,{key:'host'}];
    h.player.packet({type:'start',runId:'one',name:'Arrival',actors:[state]});
    h.game.client.receiveSequenceActor.mockClear();h.game.getEntityById.mockReturnValue({applyBehaviorState:jest.fn()});
    const moved=[9,40,37,200,false,state[5]];
    h.player.packet({type:'actor_move',runId:'one',actorId:9,x:37,y:200,actor:moved,teleport:true,durationMs:0});
    expect(h.game.client.receiveSequenceActor).toHaveBeenCalledWith(moved);
    expect(h.game.makeCharacterGoTo).not.toHaveBeenCalled();
});

test('only the current line can advance, while reviewing a previous shot stays local', () => {
    const h = setup(), ui = h.start();
    h.step(0, 'camera', {x: 48, y: 54});
    const first = h.camera.setPosition.mock.calls.at(-1);
    h.step(1, 'sound', {value: 'splash'});
    h.step(2, 'caption', {text: 'Something wet drops out of the oak.', seconds: 3});
    expect(ui.location.textContent).toBe('Stump Square');
    expect(ui.count.textContent).toBe('1 / 2');
    expect(ui.back.disabled).toBe(true);
    h.player.tick(Date.now() + 12000);
    expect(ui.message.hidden).toBe(false);
    expect(h.socket.emit).not.toHaveBeenCalled();
    h.key(' ');
    expect(ui.next.disabled).toBe(true);
    expect(ui.message.hidden).toBe(false);
    h.key(' ');
    expect(h.socket.emit).toHaveBeenCalledTimes(1);
    expect(h.socket.emit).toHaveBeenCalledWith('sequence-continue', {runId: 'one', index: 2});
    h.step(3, 'camera_reset');
    h.step(4, 'speech', {actorId: 9, actorState: [9, 40, 4, 6, false, {label: 'Mallow'}], text: 'Mail!'});
    expect(ui.speaker.textContent).toBe('Mallow');
    expect(ui.nextLabel.textContent).toBe('Done');
    ui.auto.onclick();
    ui.back.focus();
    h.key('ArrowLeft');
    expect(h.document.activeElement).toBe(ui.message);
    expect(ui.auto['aria-pressed']).toBe('false');
    expect(h.camera.setPosition).toHaveBeenLastCalledWith(...first);
    expect(ui.speaker.textContent).toBe('');
    expect(ui.copy.textContent).toContain('Something wet');
    ui.next.onclick();
    expect(h.player.cameraActive).toBe(false);
    expect(ui.copy.textContent).toBe('Mail!');
    expect(h.game.audioManager.playSound).toHaveBeenCalledTimes(1);
    expect(h.socket.emit).toHaveBeenCalledTimes(1);
    h.key('e');
    expect(h.socket.emit).toHaveBeenLastCalledWith('sequence-continue', {runId: 'one', index: 4});
});

test('chat, held keys and modified shortcuts cannot dismiss a line or skip a scene', () => {
    const h = setup();
    h.start();
    h.step(0, 'caption', {text: 'Read this'});
    for (const key of ['Enter', 'e', ' ', 'Escape']) {
        expect(h.key(key, {target: {closest: () => true}}).preventDefault).not.toHaveBeenCalled();
        h.key(key, {repeat: true});
        h.key(key, {metaKey: true});
    }
    expect(h.socket.emit).not.toHaveBeenCalled();
    h.key('Escape');
    h.key('Escape');
    expect(h.socket.emit.mock.calls).toEqual([['sequence-skip', {runId: 'one'}]]);
});

test('auto allows reading time for long lines and respects longer authored durations', () => {
    jest.useFakeTimers();
    try {
        jest.setSystemTime(0);
        const h = setup(), ui = h.start();
        h.step(0, 'caption', {text: 'A'.repeat(140), seconds: 1});
        ui.auto.onclick();
        h.player.tick(4000);
        expect(h.socket.emit).not.toHaveBeenCalled();
        h.player.tick(10500);
        expect(h.socket.emit).toHaveBeenCalledTimes(1);
        jest.setSystemTime(11000);
        h.step(1, 'caption', {text: 'Listen.', seconds: 10});
        h.player.tick(17000);
        expect(h.socket.emit).toHaveBeenCalledTimes(1);
        h.player.tick(21100);
        expect(h.socket.emit).toHaveBeenLastCalledWith('sequence-continue', {runId: 'one', index: 1});
    } finally {jest.useRealTimers();}
});

test('reduced motion cuts directly to the subject and keeps it framed after resizing', () => {
    const h = setup();
    h.game.app = {settings: {getReducedMotion: () => true}};
    h.start();
    h.step(0, 'camera', {x: 32, y: 24, seconds: 1.4});
    expect(h.player.pan).toBeNull();
    expect(h.camera.setPosition).toHaveBeenCalledWith(17 * 16, 19 * 16);
    h.camera.gridW = 15;
    h.camera.gridH = 7;
    h.player.tick(Date.now());
    expect(h.camera.setPosition).toHaveBeenLastCalledWith(24.5 * 16, 22 * 16);
    h.step(1, 'camera_reset', {seconds: .6});
    expect(h.player.cameraActive).toBe(false);
    expect(h.camera.lookAt).toHaveBeenLastCalledWith(h.game.player);
});

test('a timed scene offers no reading controls and leaves movement and shortcuts alone', () => {
    const h = setup(), ui = h.start({cinematic: false, interactive: false, skippable: false});
    h.step(0, 'caption', {text: 'Remember the gate.'});
    expect(ui.copy.textContent).toBe('Remember the gate.');
    expect(ui.controls).toBeUndefined();
    expect(h.game.player.stop).not.toHaveBeenCalled();
    expect(h.key(' ').preventDefault).not.toHaveBeenCalled();
    h.key('Escape');
    expect(h.socket.emit).not.toHaveBeenCalled();
});

const revealShot = {name: 'LINE 07', focus: {x: 28, y: 15}, frame: {w: 56, h: 26},
    panSeconds: 1.15, holdSeconds: .9, returnSeconds: 1.15};

function revealFixture() {
    const h = setup();
    h.game.map = {width: 56, height: 48};
    Object.assign(h.game.player, {x: 448, y: 496, orientation: 1});
    h.camera.setPosition.mockImplementation((x, y) => Object.assign(h.camera, {x, y}));
    h.camera.lookAt.mockImplementation(actor => h.camera.setPosition(
        actor.x - Math.floor(h.camera.gridW / 2) * 16, actor.y - Math.floor(h.camera.gridH / 2) * 16));
    h.game.renderer.setCinematicFrame = jest.fn(frame => {
        h.camera.gridW = frame?.w || 30;
        h.camera.gridH = frame?.h || 14;
    });
    h.camera.lookAt(h.game.player);
    return h;
}

test('Line 07 pans to the full facade, holds and returns to the exact original player camera', () => {
    jest.useFakeTimers({now: 10000});
    try {
        const {player, game, camera, socket} = revealFixture();
        const original = [camera.x, camera.y];
        expect(player.playReveal(revealShot)).toBe(true);
        expect(player.locked).toBe(true);
        expect([camera.gridW, camera.gridH]).toEqual([56, 26]);
        expect(camera.y).toBe(288);
        jest.setSystemTime(10575);
        player.tick(10575);
        expect(camera.y).toBe(160);
        jest.setSystemTime(11150);
        player.tick(11150);
        expect(camera.y).toBe(32);
        jest.setSystemTime(12049);
        player.tick(12049);
        expect(camera.y).toBe(32);
        jest.setSystemTime(12050);
        player.tick(12050);
        jest.setSystemTime(12625);
        player.tick(12625);
        expect(camera.y).toBe(160);
        jest.setSystemTime(13200);
        player.tick(13200);
        expect(player.locked).toBe(false);
        expect(player.cameraActive).toBe(false);
        expect([camera.x, camera.y]).toEqual(original);
        expect([camera.gridW, camera.gridH]).toEqual([30, 14]);
        expect(game.player.orientation).toBe(1);
        expect(game.player.stop).not.toHaveBeenCalled();
        expect(game.player.disengage).not.toHaveBeenCalled();
        expect(socket.emit).not.toHaveBeenCalled();
    } finally {jest.useRealTimers();}
});

test.each(['escape', 'tap', 'disconnect', 'death', 'motion'])('camera restoration is local and immediate on %s', reason => {
    const {player, game, camera, handlers, socket, key} = revealFixture();
    const original = [camera.x, camera.y];
    expect(player.playReveal(revealShot)).toBe(true);
    const overlay = player.captions.frame;
    if (reason === 'escape') key('Escape');
    if (reason === 'tap') player.captions.skip.onclick();
    if (reason === 'disconnect') handlers.get('disconnect')();
    if (reason === 'death') game.player.isDead = true;
    if (reason === 'motion') player.reducedMotion = () => true;
    player.tick(Date.now());
    expect(overlay.removed).toBe(true);
    expect(player.locked).toBe(false);
    expect(camera.boundsOverride).toBeNull();
    expect([camera.x, camera.y]).toEqual(original);
    expect(game.renderer.setCinematicFrame).toHaveBeenLastCalledWith(null);
    expect(socket.emit).not.toHaveBeenCalled();
});

test('motion-sensitive players skip the local reveal without its UI or input lock', () => {
    const {player, game} = revealFixture();
    player.reducedMotion = () => true;
    expect(player.playReveal(revealShot)).toBe(false);
    expect(game.renderer.setCinematicFrame).not.toHaveBeenCalled();
    expect(player.locked).toBe(false);
    expect(player.captions).toBeNull();
});
