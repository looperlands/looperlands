// Each table has two seats and one authoritative simulation.
const pool = require('../../client/apps/pocketpool/pool');
const {chooseShot} = require('./pocketpool-cpu');
const cpuSeat = Symbol('CPU');

function installPocketPool(io) {
    const tables = io.of('/pocketpool');
    let table = null;

    function send(players, name, data) {
        for (const player of players) if (player !== cpuSeat) player.emit(name, data);
    }
    function publish(match) {
        const cpu = match.players[1] === cpuSeat;
        match.players.forEach((player, seat) => {
            if (player !== cpuSeat) player.emit('table', {game:match.game, seat, revision:match.revision, cpu});
        });
        if (cpu && match.game.turn === 1 && match.game.phase === 'aim') {
            match.timer = setTimeout(() => {
                match.timer = null;
                shoot(match, cpuSeat, {...chooseShot(match.game), revision:match.revision});
            }, 850);
        }
    }
    function shoot(match, player, input) {
        if (match.players.length !== 2 || match.players[match.game.turn] !== player ||
            input?.revision !== match.revision || !Number.isFinite(input.angle) ||
            !Number.isFinite(input.power) || input.power < 0.05 || input.power > 1 ||
            match.timer || !pool.shoot(match.game, input.angle, input.power)) return;
        match.revision++;
        send(match.players, 'shot', {angle:input.angle, power:input.power});
        // Clients animate the same steps. Send resting positions even if a background tab skipped frames.
        let ticks = 0;
        while (match.game.phase === 'rolling') {
            pool.tick(match.game);
            ticks++;
        }
        match.timer = setTimeout(() => {
            match.timer = null;
            publish(match);
        }, ticks * pool.step * 1000);
    }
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

        socket.on('add-cpu', () => {
            if (match.players.length !== 1 || match.players[0] !== socket) return;
            match.players.push(cpuSeat);
            publish(match);
        });
        socket.on('shoot', input => shoot(match, socket, input));
        socket.on('rematch', () => {
            const seat = match.players.indexOf(socket);
            if (match.players.length !== 2 || match.timer || match.game.phase !== 'finished' || match.rematch.has(seat)) return;
            match.rematch.add(seat);
            if (match.rematch.size === 1 && match.players[1] !== cpuSeat) {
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
            match.players = match.players.filter(player => player !== socket && player !== cpuSeat);
            if (!match.players.length) {
                table = null;
                return;
            }
            match.game = pool.create('match');
            match.revision++;
            match.opener = 0;
            match.rematch.clear();
            match.players[0].emit('waiting', {opponentLeft:true});
        });
    });
}

module.exports = {installPocketPool};
