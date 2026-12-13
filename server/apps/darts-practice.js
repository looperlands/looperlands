const rules = require('../../client/apps/darts/rules');

// A private game has one human and, optionally, one server-controlled opponent.
// Solo play counts darts without a turn clock.
class Practice {
    constructor(variant, cpu, bestOf) {
        this.cpu = cpu;
        this.game = rules.create(cpu ? 2 : 1, null, bestOf, variant);
        this.deadline = cpu ? Date.now() + rules.visitMs : 0;
        this.cpuAt = 0;
    }

    afterThrow() {
        const game = this.game;
        if (!this.cpu || game.result) return;
        if (game.phase === 'break') {
            this.deadline = Date.now() + rules.breakMs;
            return;
        }
        if (!game.darts) this.deadline = Date.now() + rules.visitMs;
        this.cpuAt = game.pending[0] === 1 ? Date.now() + 1450 : 0;
    }

    tick(now) {
        const game = this.game;
        if (!this.cpu || game.result) return false;
        if (now >= this.deadline) {
            rules.timeout(game);
        } else if (this.cpuAt && now >= this.cpuAt) {
            const {x, y} = rules.guide(game);
            // Scatter both axes on the same pixel grid used by human players.
            const jitter = () => Math.round((Math.random() + Math.random() - 1) * 12);
            const position = value => (Math.round(value / rules.unitsPerPixel) + jitter()) * rules.unitsPerPixel;
            rules.land(game, position(x), position(y));
        } else return false;
        this.afterThrow();
        return true;
    }
}

module.exports = Practice;
