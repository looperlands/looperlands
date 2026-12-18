// Short paper flicks, a low table tap and pitched rewards. Audio is optional.
function tableSounds() {
    let audio, bus, paper;
    let volume = 0;

    function unlock() {
        if (!volume || !window.AudioContext) return;
        try {
            if (!audio) {
                audio = new AudioContext();
                bus = audio.createGain();
                bus.gain.value = volume * .09;
                bus.connect(audio.destination);
                paper = audio.createBuffer(1, Math.ceil(audio.sampleRate * .1), audio.sampleRate);
                const noise = paper.getChannelData(0);
                for (let i = 0; i < noise.length; i++) noise[i] = Math.random() * 2 - 1;
            }
            if (audio.state === 'suspended') audio.resume().catch(() => {});
        } catch {
            volume = 0;
        }
    }

    function play(source, delay, length, level) {
        const gain = audio.createGain();
        const at = audio.currentTime + delay;
        gain.gain.setValueAtTime(0, at);
        gain.gain.linearRampToValueAtTime(level, at + .008);
        gain.gain.exponentialRampToValueAtTime(.001, at + length);
        source.connect(gain).connect(bus);
        source.start(at);
        source.stop(at + length);
    }

    function cue(name) {
        if (!volume || !audio || audio.state === 'closed') return;
        if (name === 'play' || name === 'deal' || name === 'flip') {
            const flick = audio.createBufferSource();
            flick.buffer = paper;
            flick.playbackRate.value = name === 'flip' ? 1.4 : .85;
            play(flick, 0, .1, .52);
            const tap = audio.createOscillator();
            tap.frequency.setValueAtTime(240, audio.currentTime + .06);
            tap.frequency.exponentialRampToValueAtTime(70, audio.currentTime + .13);
            play(tap, .06, .12, .8);
            return;
        }
        const notes = {
            win: [523, 784], sweep: [523, 659, 784, 1047], lose: [294, 220],
            tie: [440, 466, 440], victory: [523, 659, 784, 1047, 1319], defeat: [392, 330, 262]
        };
        notes[name].forEach((frequency, index) => {
            const chime = audio.createOscillator();
            chime.type = 'triangle';
            chime.frequency.value = frequency;
            play(chime, index * .078, .36, .65);
        });
    }

    return {
        init(context) {
            volume = context.muted ? 0 : context.soundVolume ?? 1;
            document.addEventListener('pointerdown', unlock);
            document.addEventListener('keydown', unlock);
        },
        cue
    };
}
