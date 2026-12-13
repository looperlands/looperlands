import {Chess} from './chess-engine.mjs';
import './cpu-opponent.js';

let match;
self.onmessage = ({data}) => {
    if (data.type === 'start') match = new self.LooperChessCpu.CpuMatch(Chess, data);
    else if (!match || data.type !== 'move') return;

    const error = data.type === 'move' ? match.play(data.move) : null;
    self.postMessage(match.snapshot(error));
    if (match.canPlay(match.color === 'w' ? 'b' : 'w')) {
        match.reply();
        self.postMessage(match.snapshot());
    }
};
