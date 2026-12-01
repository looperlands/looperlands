// Each pair shares one authoritative simulation. Only shot inputs come from guests.
const pool = require('../../client/apps/pocketpool/pool');

function installPocketPool(io) {
    const tables = io.of('/pocketpool');
    let table = null;

    tables.on('connection', socket => {
        if (table?.players.length === 2) {
            socket.emit('table-full');
            socket.disconnect();
            return;
        }
        const match = table ??= {players: [], game: pool.create('match'), revision: 0, opener: 0,
            rematch: new Set(), timer: null};
        match.players.push(socket);
        if (match.players.length === 2) publish(match);
        else socket.emit('waiting');

        socket.on('shoot', input => {
            const seat = match.players.indexOf(socket);
            if (match.players.length !== 2 || seat !== match.game.turn ||
                input?.revision !== match.revision || !Number.isFinite(input.angle) ||
                !Number.isFinite(input.power) || input.power < 0.05 || input.power > 1 ||
                match.timer || !pool.shoot(match.game, input.angle, input.power)) return;
            match.revision++;
            for (const player of match.players) player.emit('shot', {angle: input.angle, power: input.power});
            // Deterministic fixed steps give both clients the same animation, followed by
            // the authoritative resting positions even if a background tab skipped frames.
            let ticks = 0;
            while (match.game.phase === 'rolling') {
                pool.tick(match.game);
                ticks++;
            }
            match.timer = setTimeout(() => {
                match.timer = null;
                publish(match);
            }, ticks * pool.step * 1000);
        });

        socket.on('rematch', () => {
            const seat = match.players.indexOf(socket);
            if (match.players.length !== 2 || match.timer || match.game.phase !== 'finished' || match.rematch.has(seat)) return;
            match.rematch.add(seat);
            if (match.rematch.size === 1) {
                match.players[1-seat].emit('rematch-offer');
                return;
            }
            match.opener = 1 - match.opener;
            match.game = pool.create('match', match.opener);
            match.rematch.clear();
            match.revision++;
            publish(match);
        });

        socket.on('disconnect', () => {
            clearTimeout(match.timer);
            match.timer = null;
            match.players = match.players.filter(player => player !== socket);
            if (!match.players.length) {
                table = null;
                return;
            }
            match.game = pool.create('match');
            match.revision++;
            match.opener = 0;
            match.rematch.clear();
            match.players[0].emit('waiting', {opponentLeft: true});
        });
    });

    function publish(match) {
        match.players.forEach((socket, seat) => socket.emit('table', {
            game: match.game, seat, revision: match.revision
        }));
    }
}

module.exports = {installPocketPool};
