const {at} = require('../../shared/js/echovaultlayout');

function order(state, marker, count, key) {
    if (marker === state[key]) return;
    state[key] = marker;
    if (marker < 0 || state.progress === count) return;
    state.progress = marker === state.progress ? state.progress + 1 : Number(marker === 0);
}

function visitEcho(chamber, echo, point) {
    if (at(point, chamber.clock)) echo.rune = true;
    if (chamber.rule === 'echo-order') {
        order(echo, chamber.markers.findIndex(tile => at(point,tile)), chamber.markers.length, 'last');
    }
    if (chamber.rule === 'swap' && echo.exchange && at(point,chamber.b)) echo.arrived = true;
}

function paired(chamber, echo, player) {
    const onA = at(echo.point, chamber.a), onB = at(echo.point,chamber.b);
    const playerA = at(player,chamber.a), playerB = at(player,chamber.b);
    switch (chamber.rule) {
        case 'echo-order':
            return echo.progress === chamber.markers.length && onA && playerB;
        case 'live-relay':
            if (!onA) {
                echo.progress = 0;
                echo.last = -1;
                return false;
            }
            order(echo, chamber.markers.findIndex(tile => at(player,tile)), chamber.markers.length, 'last');
            return echo.progress === chamber.markers.length && playerB;
        case 'swap':
            if (onA && at(player,chamber.clock)) echo.exchange = true;
            return !!echo.arrived && onB && playerA;
        default:
            return chamber.clock ? echo.rune && onA && playerB : (onA && playerB) || (onB && playerA);
    }
}

function puzzleProgress(chamber, echo) {
    if (!echo) return 0;
    if (chamber.rule === 'swap') return Number(!!echo.exchange) + Number(!!echo.arrived);
    if (chamber.rule === 'live-relay' || chamber.rule === 'echo-order') return echo.progress;
    return Number(!!echo.rune);
}

function readMemory(chamber, track, start, end) {
    const report = {clock:false, markers:0};
    const echo = {progress:0,last:-1};
    for (const [i,point] of track.entries()) {
        // A position holds until the next accepted step. Check real temporal overlap,
        // not sampled display cells: a fast clock crossing can fall between cells.
        if (Math.min(end,track[i+1]?.at ?? end) <= Math.max(start,point.at)) continue;
        visitEcho(chamber,echo,point);
    }
    report.clock = !!echo.rune;
    report.markers = echo.progress;
    return report;
}

module.exports = {visitEcho, paired, puzzleProgress, readMemory};
