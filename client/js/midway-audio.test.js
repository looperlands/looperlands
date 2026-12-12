const play = require('./midway-audio');
const Soundscape = require('./soundscape');

function fixture() {
    const node = () => ({connect: jest.fn(), disconnect: jest.fn(), gain: {}, pan: {}, start: jest.fn(), stop: jest.fn()});
    const context = {
        state: 'running', currentTime: 0, destination: {},
        createGain: node, createStereoPanner: node, createBufferSource: node,
        createBuffer: jest.fn((channels, count, rate) => {
            const samples = new Float32Array(count);
            return {duration: count / rate, getChannelData: () => samples};
        })
    };
    const doc = {hidden: false, addEventListener() {}};
    const bus = new Soundscape({AudioContext: jest.fn(() => context)}, doc);
    bus.unlock();
    const game = {player: {gridX: 142, gridY: 137},
        audioManager: {enabled: true, volumes: {sound: 1}, soundscape: bus}};
    return {game, bus, context, doc, voices: () => [...bus.cues]};
}

test.each([
    ['skeeball.nexus', 'start charge launch roll bounce hit miss bonus end'],
    ['crossing.nexus', 'start move hop splash miss bonus clear end'],
    ['duckshot.nexus', 'start click hit miss quack flap bonus clear end']
])('%s mixes each effect into a single, short, audible and tapered voice', (board, effects) => {
    const {game, voices, bus} = fixture();
    for (const effect of effects.split(' ')) {
        play(game, board, [effect]);
        expect(voices()).toHaveLength(1);
        const [voice] = voices();
        expect(voice.pan.connect).toHaveBeenCalledWith(bus.effectsBus);
        expect(voice.source.buffer.duration).toBeLessThan(.7);
        const samples = voice.source.buffer.getChannelData(0);
        const rms = Math.sqrt(samples.reduce((sum, v) => sum + v * v, 0) / samples.length);
        expect(rms).toBeGreaterThan(.04);
        expect(rms).toBeLessThan(.28);
        expect(samples.every(v => Math.abs(v) < 1)).toBe(true);
        expect(Math.abs(samples[0]) + Math.abs(samples.at(-1))).toBe(0);
        voice.source.onended();
    }
});

test('the same cached clip plays centered locally and at the cabinet for spectators, even in another game', () => {
    const {game, voices, context} = fixture();
    const duck = {x: 146, y: 137};
    play(game, 'duckshot.nexus', ['quack']);
    play(game, 'duckshot.nexus', ['quack'], duck);
    context.currentTime += .2;
    game.player.gridX = 126;
    play(game, 'duckshot.nexus', ['quack'], duck);
    game.minigameLoaded = true;
    game.audioManager.listenerPosition = () => ({x: 148.25, y: 137});
    context.currentTime += .2;
    play(game, 'duckshot.nexus', ['quack'], duck);
    const [self, near, far, neighbor] = voices();
    expect(context.createBuffer).toHaveBeenCalledTimes(1);
    expect(self.pan.pan.value).toBe(0);
    expect(self.gain.gain.value).toBeGreaterThan(near.gain.gain.value);
    expect(near.gain.gain.value).toBeGreaterThan(far.gain.gain.value);
    expect(far.gain.gain.value).toBeGreaterThan(.2);
    expect(near.pan.pan.value).toBeGreaterThan(0);
    expect(far.pan.pan.value).toBe(.8);
    expect(neighbor.pan.pan.value).toBeLessThan(0);
    expect(neighbor.gain.gain.value).toBeGreaterThan(0);
    expect(neighbor.gain.gain.value).toBeLessThan(near.gain.gain.value);
});

test('busy cabinets share the mix and leave room for foreground actions', () => {
    const {game, voices, context} = fixture();
    const trigger = {x: 146, y: 137};
    play(game, 'duckshot.nexus', ['click', 'click', 'hit', 'flap', 'bonus'], trigger);
    expect(voices()).toHaveLength(3);
    for (let i = 0; i < 10; i++) {
        context.currentTime += .075;
        play(game, 'crossing.nexus', ['hop'], trigger);
    }
    expect(voices()).toHaveLength(10);
    play(game, 'skeeball.nexus', ['roll']);
    expect(voices()).toHaveLength(11);
});

test('mute, tab visibility, world lifecycle and unknown cues prevent synthesis', () => {
    const {game, context, doc} = fixture();
    const sound = () => play(game, 'crossing.nexus', ['hop']);
    game.audioManager.enabled = false;
    sound();
    game.audioManager.enabled = true;
    game.audioManager.volumes.sound = 0;
    sound();
    game.audioManager.volumes.sound = 1;
    doc.hidden = true;
    sound();
    doc.hidden = false;
    game.isStopped = true;
    sound();
    game.isStopped = false;
    game.disconnected = true;
    sound();
    game.disconnected = false;
    game.player.isDead = true;
    sound();
    game.player.isDead = false;
    play(game, 'constructor', ['hop']);
    play(game, 'crossing.nexus', ['toString', 'quack']);
    expect(context.createBuffer).not.toHaveBeenCalled();
});
