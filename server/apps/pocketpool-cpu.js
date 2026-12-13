const pool = require('../../client/apps/pocketpool/pool');

// Measure the clearance from a ball to a proposed cue or object-ball path.
function blocks(ball, start, end) {
    const dx = end.x - start.x, dy = end.y - start.y;
    const t = Math.max(0, Math.min(1, ((ball.x-start.x)*dx + (ball.y-start.y)*dy) / (dx*dx + dy*dy || 1)));
    return Math.hypot(ball.x-start.x-t*dx, ball.y-start.y-t*dy) < 2*pool.radius;
}

function chooseShot(game) {
    const live = game.balls.filter(ball => !ball.sunk), cue = game.balls[0];
    let targets = live.filter(ball => pool.inGroup(ball.id, game.turn));
    if (!targets.length) targets = live.filter(ball => ball.id === 8);
    const candidates = [];
    for (const ball of targets) {
        const obstacles = live.filter(b => b !== cue && b !== ball);
        for (const pocket of pool.pockets) {
            const distance = Math.hypot(pocket.x-ball.x, pocket.y-ball.y);
            const nx = (pocket.x-ball.x)/distance, ny = (pocket.y-ball.y)/distance;
            const contact = {x:ball.x-2*pool.radius*nx, y:ball.y-2*pool.radius*ny};
            const dx = contact.x-cue.x, dy = contact.y-cue.y, travel = Math.hypot(dx,dy);
            const alignment = (dx*nx + dy*ny)/(travel || 1);
            if (alignment < 0.25 || obstacles.some(b => blocks(b,cue,contact) || blocks(b,ball,pocket))) continue;
            const cost = travel + (distance+12)/(alignment*alignment);
            candidates.push({angle:Math.atan2(dy,dx), cost});
        }
    }
    const best = candidates.sort((a,b) => a.cost-b.cost)[0];
    if (best) {
        // Allow a little extra speed for energy lost when the cue hits the object ball.
        const speed = Math.sqrt(2 * pool.rollingDeceleration * best.cost) * 1.065;
        return {angle: best.angle, power: Math.min(1, Math.max(.22, (speed-75)/365))};
    }

    // Open a clustered rack or move a reachable ball when no direct pot is clear.
    const options = targets.map(ball => ({
        ball, distance:Math.hypot(ball.x-cue.x,ball.y-cue.y),
        blocked:live.some(b => b !== ball && b !== cue && blocks(b,cue,ball))
    })).sort((a,b) => Number(a.blocked)-Number(b.blocked) || a.distance-b.distance);
    const target = options[0].ball;
    return {angle:Math.atan2(target.y-cue.y,target.x-cue.x), power:.92};
}

module.exports = {chooseShot};
