/* Short synthesized billiard impacts. Audio starts on the player's first gesture. */
window.createPoolSound = function (button) {
    let context, muted = false;
    const last = new Map();
    function unlock() {
        if (muted || !window.AudioContext) return;
        try {
            context ??= new AudioContext();
            if (context.state === 'suspended') context.resume().catch(() => {});
        } catch { /* Devices without audio can still play. */ }
    }
    function setMuted(value) {
        muted = value;
        button.textContent = muted ? 'Sound off' : 'Sound on';
        button.setAttribute('aria-pressed', String(!muted));
    }
    button.addEventListener('click', () => {setMuted(!muted); unlock();});
    window.addEventListener('pointerdown', unlock, {passive:true});
    window.addEventListener('keydown', unlock);
    function tone(wave, pitch, end, duration, volume, delay = 0) {
        const osc = context.createOscillator(), envelope = context.createGain();
        const t = context.currentTime + delay;
        osc.type = wave;
        osc.frequency.setValueAtTime(pitch,t);
        osc.frequency.exponentialRampToValueAtTime(end,t+duration);
        envelope.gain.setValueAtTime(.0001,t);
        envelope.gain.exponentialRampToValueAtTime(volume,t+.002);
        envelope.gain.exponentialRampToValueAtTime(.0001,t+duration);
        osc.connect(envelope); envelope.connect(context.destination);
        osc.start(t); osc.stop(t+duration);
    }
    function play(type, speed) {
        if (muted || context?.state !== 'running' || (speed < 12 && type !== 'pocket')) return;
        const now = context.currentTime;
        if (now - (last.get(type) ?? -1) < .035) return;
        last.set(type,now);
        const level = .027 + .105*Math.min(1,speed/440);
        if (type === 'ball') {
            tone('sine',1750,840,.028,level);
            tone('triangle',920,540,.042,level*.48);
        } else if (type === 'rail') {
            tone('triangle',220,85,.085,level*.95);
        } else if (type === 'pocket') {
            tone('triangle',290,78,.12,level);
            tone('sine',165,62,.13,level*.7,.056);
        } else if (type === 'cue') {
            tone('triangle',1100,430,.036,level);
            tone('sine',320,160,.055,level*.65);
        }
    }
    return {setMuted,play};
};
