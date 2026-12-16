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
