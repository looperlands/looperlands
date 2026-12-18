// Short paper flicks, a low table tap and pitched rewards. Audio is optional.
function tableSounds() {
    let audio, bus, paper;
    let volume = 0;
    let previousPair;
    const specialNotes = {
        sweep: [523, 659, 784, 1047], tie: [440, 466, 440],
        victory: [523, 659, 784, 1047, 1319], defeat: [392, 330, 262]
    };
    const roundNotes = {
        win: [[523, 784], [440, 659], [392, 523], [523, 659]],
        lose: [[294, 220], [330, 262], [392, 294], [330, 247]]
    };

    function unlock() {
        if (!volume || !window.AudioContext) return;
        try {
            if (!audio) {
                audio = new AudioContext();
                bus = audio.createGain();
                bus.gain.value = volume * .09;
                bus.connect(audio.destination);
                paper = audio.createBuffer(1, Math.ceil(audio.sampleRate * .2), audio.sampleRate);
                const noise = paper.getChannelData(0);
                for (let i = 0; i < noise.length; i++) noise[i] = Math.random() * 2 - 1;
            }
            if (audio.state === 'suspended') audio.resume().catch(() => {});
        } catch {
            volume = 0;
        }
    }

    function play(source, delay, length, level, output = bus, attack = .008) {
        const gain = audio.createGain();
        const at = audio.currentTime + delay;
        gain.gain.setValueAtTime(0, at);
        gain.gain.linearRampToValueAtTime(level, at + attack);
        gain.gain.exponentialRampToValueAtTime(.001, at + length);
        source.connect(gain).connect(output);
        source.start(at);
        source.stop(at + length);
    }

    // Use the same paper noise for the rustle and the lower, duller impact.
    function paperSound(frequency, delay, length, level, attack) {
        const source = audio.createBufferSource();
        source.buffer = paper;
        source.playbackRate.value = .85 + Math.random() * .3;
        const filter = audio.createBiquadFilter();
        filter.type = 'bandpass';
        filter.frequency.value = frequency * (.82 + Math.random() * .36);
        filter.connect(bus);
        play(source, delay, length, level, filter, attack);
    }

    function chime(notes, level) {
        notes.forEach((frequency, index) => {
            const tone = audio.createOscillator();
            tone.type = 'triangle';
            tone.frequency.value = frequency;
            play(tone, index * .078, .36, level);
        });
    }

    function cue(name) {
        if (!volume || !audio || audio.state === 'closed') return;
        if (specialNotes[name]) return chime(specialNotes[name], .65);
        if (roundNotes[name]) {
            const choices = roundNotes[name].filter(pair => pair !== previousPair);
            previousPair = choices[Math.floor(Math.random() * choices.length)];
            return chime(previousPair, .36);
        }

        const pace = .85 + Math.random() * .3;
        if (name === 'play') {
            paperSound(1500, 0, .13 * pace, .74, .018);
            paperSound(320, .052 * pace, .11, 3.2, .003);
        } else if (name === 'flip') {
            paperSound(2700, 0, .12 * pace, .7, .036 * pace);
            paperSound(1150, .066 * pace, .11, 1.3, .004);
        } else if (name === 'deal') {
            for (let i = 0; i < 3; i++) paperSound(1800, i * .036 * pace, .09, .6);
        }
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
