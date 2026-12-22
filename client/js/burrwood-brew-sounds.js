define(function () {
    // Each scoop raises the pitch. A bad reaction falls back down the scale.
    const cues = {
        scoop: [196], stir: [247, 294], finish: [330, 392], clash: [220, 147, 98],
        discovery: [120, 523, 659, 784, 1047, 1319],
        cork: [120, 523, 659, 784], sip: [330, 247, 175, 880], luck: [659, 988], harvest: [392, 659, 988, 1319], skim: [247, 185, 494, 740, 988]
    };
    const clips = new Map();

    function synth(context, cue) {
        if (clips.has(cue)) return clips.get(cue);
        const notes = cues[cue], rate = 22050;
        const buffer = context.createBuffer(1, Math.ceil(rate * (.44 + .072 * notes.length)), rate);
        const wave = buffer.getChannelData(0);
        notes.forEach((hz, i) => {
            const start = Math.round(i * .072 * rate);
            const glass = hz >= 500;
            for (let j = start; j < wave.length; j++) {
                const t = (j - start) / rate;
                const cycles = hz * t + (glass ? 0 : 4 * (1 - Math.exp(-44 * t)));
                const envelope = Math.min(1, 420 * t) * Math.exp(-(glass ? 14 : 25) * t);
                wave[j] += envelope * (.56 * Math.sin(2 * Math.PI * cycles) + .13 * Math.sin(4.01 * Math.PI * cycles));
            }
        });
        clips.set(cue, buffer);
        return buffer;
    }

    return function play(game, cue) {
        const audio = game.audioManager;
        if (audio?.enabled && audio.volumes.sound) {
            audio.soundscape.playCue(context => synth(context, cue), {gain: .48, pan: 0});
        }
    };
});
