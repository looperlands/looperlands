const sound = require('./bowling-clatter');
const rules = require('../apps/bowling/rules');

const context = {createBuffer(channels, length, sampleRate) {
    const data = new Float32Array(length);
    return {duration: length / sampleRate, sampleRate, getChannelData: () => data};
}};
const energy = samples => samples.reduce((sum, v) => sum + v * v, 0);
const rms = samples => Math.sqrt(energy(samples) / samples.length);
const render = (release, mask = rules.fullRack) => sound.roll({release, mask})(context);
const pick = (buffer, start, end) => buffer.getChannelData(0).slice(Math.round(start * buffer.sampleRate),
    Math.round(end * buffer.sampleRate));

test('spectator clatter is deterministic, longer and more energetic for a strike, and bounded', () => {
    const first = sound(10)(context), second = sound(10)(context), three = sound(3)(context);
    expect(first.getChannelData(0)).toEqual(second.getChannelData(0));
    expect(first.duration).toBeGreaterThan(three.duration + .1);
    expect(energy(first.getChannelData(0))).toBeGreaterThan(energy(three.getChannelData(0)) * 1.8);
    expect(first.getChannelData(0).every(v => Math.abs(v) < 1)).toBe(true);
    expect(energy(sound(0)(context).getChannelData(0))).toBe(0);
});

test('same rules clock: ball rolls from launch and stronger clatter starts at visible pin contact', () => {
    const release = {position:0, angle:11, power:80};
    const shot = rules.simulate(rules.fullRack, release);
    const buffer = render(release), hit = shot.impactMs / 1000;
    expect(shot.remaining).toBe(0);
    expect(buffer.duration).toBeCloseTo(shot.duration / 1000, 4);
    expect(rms(pick(buffer, 0, .027))).toBeLessThan(rms(pick(buffer, .15, .4)) / 3);
    expect(rms(pick(buffer, .15, .4))).toBeGreaterThan(.04);
    expect(rms(pick(buffer, hit, hit + .05))).toBeGreaterThan(rms(pick(buffer, hit - .05, hit)) * 2);
    expect(rms(pick(buffer, buffer.duration - .08, buffer.duration))).toBeLessThan(.015);
});

test('faster roll sounds firmer, gutter becomes quieter, and a miss does not create clatter', () => {
    const slow = render({position:0, angle:0, power:0});
    const fast = render({position:0, angle:0, power:100});
    const gutter = render({position:100, angle:100, power:100});
    expect(rms(pick(fast, .2, .4))).toBeGreaterThan(rms(pick(slow, .2, .4)) * 1.3);
    expect(rms(pick(gutter, .55, .7))).toBeLessThan(rms(pick(fast, .55, .7)) * .7);
    expect(gutter.getChannelData(0).every(v => Math.abs(v) < .3)).toBe(true);
});

test('wood roll has a low, soft attack texture rather than a bright buzz before pin contact', () => {
    const fast = render({position:0, angle:0, power:100});
    const approach = pick(fast, .15, .55);
    const changes = approach.slice(1).map((value, i) => value - approach[i]);
    expect(rms(approach)).toBeGreaterThan(.04);
    expect(rms(changes) / rms(approach)).toBeLessThan(.25);
});

test('spectator roll leaves clatter to the separate authoritative impact event', () => {
    const release = {position:0,angle:11,power:80}, mask = rules.fullRack;
    const hit = rules.simulate(mask,release).impactMs / 1000;
    const solo = render(release,mask), remote = sound.roll({release,mask},{pins:false})(context);
    expect(pick(remote,.15,.4)).toEqual(pick(solo,.15,.4));
    expect(rms(pick(remote,hit,hit+.05))).toBeLessThan(rms(pick(solo,hit,hit+.05)) / 2);
    expect(remote.duration).toBe(solo.duration);
});
