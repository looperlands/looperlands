const filterProfanity = require('../js/filterprofanity');

function clean(text) {
    return text.replace(/[\p{Cc}\p{Cf}]/gu, ' ').trim();
}

class TableChat {
    constructor(clock = Date.now) {
        this.clock = clock;
        this.last = new WeakMap();
        this.peers = [];
        this.epoch = 0;
    }

    scope(peers) {
        if (peers.length !== this.peers.length || !peers.every(peer => this.peers.includes(peer))) {
            this.peers = peers.slice();
            this.epoch++;
        }
        return peers.length >= 2 ? this.epoch : null;
    }

    send(peers, sender, name, input, scope, deliver) {
        if (peers.length < 2 || !peers.includes(sender) || scope !== this.scope(peers) ||
            typeof input !== 'string' || input.length > 240) return;
        const text = clean(input);
        if (!text) return;
        const now = this.clock();
        if (now - (this.last.get(sender) ?? -Infinity) < 750) {
            deliver(sender, {notice: 'Message not sent. Please wait a moment.'});
            return;
        }
        this.last.set(sender, now);
        const author = clean(String(name || '').slice(0, 40)) || 'Looper';
        const filtered = filterProfanity(text);
        for (const peer of peers) deliver(peer, {author, text: filtered, mine: peer === sender});
    }
}
module.exports = TableChat;
