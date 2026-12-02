// Each table has two seats and one authoritative simulation.
const pool = require('../../client/apps/pocketpool/pool');
const {chooseShot} = require('./pocketpool-cpu');
const filterProfanity = require('../js/filterprofanity');
const cpuSeat = Symbol('CPU');

function installPocketPool(io) {
    const tables = io.of('/pocketpool');
    let table = null;

    function send(players, name, data) {
        for (const player of players) if (player !== cpuSeat) player.emit(name, data);
    }
    function playerName(match, seat) {
        const player = match.players[seat];
        return player === cpuSeat ? 'CPU' : player.poolName || 'Player ' + (seat + 1);
    }
    function publish(match) {
        const cpu = match.players[1] === cpuSeat;
        match.players.forEach((player, seat) => {
            if (player !== cpuSeat) player.emit('table', {game:match.game, seat, revision:match.revision, cpu, opponent:playerName(match, 1-seat)});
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
        const name = socket.handshake?.auth?.name;
        socket.poolName = typeof name === 'string' ? name.slice(0,40).replace(/[\p{Cc}\p{Cf}]/gu, '').trim() : '';
        match.players.push(socket);
        if (match.players.length === 2) publish(match);
        else socket.emit('waiting');

        let lastChat = -Infinity;
        socket.on('chat', input => {
            const seat = match.players.indexOf(socket);
            if (seat < 0 || match.players.length !== 2 || match.players.includes(cpuSeat) ||
                typeof input !== 'string' || input.length > 240) return;
            const message = input.replace(/[\p{Cc}\p{Cf}]/gu, ' ').trim();
            if (!message) return;
            if (Date.now() - lastChat < 750) {
                socket.emit('chat-delay');
                return;
            }
            lastChat = Date.now();
            const text = filterProfanity(message);
            send(match.players, 'chat', {seat, text});
        });

        socket.on('add-cpu', () => {
            if (match.players.length !== 1 || match.players[0] !== socket) return;
            match.players.push(cpuSeat);
            publish(match);
        });
        let aimWindow = 0, aimCount = 0;
        socket.on('aim', input => {
            const peer = match.players[1-match.game.turn];
            if (!peer || peer === cpuSeat || match.players[match.game.turn] !== socket ||
                match.timer || match.game.phase !== 'aim' || input?.revision !== match.revision ||
                !Number.isFinite(input.angle) || !Number.isFinite(input.power) || input.power < 0.05 || input.power > 1) return;
            const now = Date.now();
            if (now - aimWindow >= 1000) { aimWindow = now; aimCount = 0; }
            if (++aimCount <= 40) peer.emit('aim', {revision:match.revision, angle:input.angle, power:input.power});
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
