/* Pixel Studio artwork uses a 2:1 simulation-to-sprite scale for the table. */
window.createPoolPainter = function (canvas, pool) {
    const ctx = canvas.getContext('2d');
    ctx.imageSmoothingEnabled = false;
    const board = document.querySelector('#table-art'), balls = document.querySelector('#ball-art');
    const rollingBalls = window.PoolBallRenderer.create(balls, pool.radius);
    const {left, right, top, bottom} = pool.table;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
    let drops = [], rack, tail;

    function drop(ball, face) {
        if (reduced.matches) return;
        const {id, x, y} = ball;
        const hole = pool.pockets.find(p => Math.hypot(p.x - x, p.y - y) < pool.radius * 2);
        if (hole) drops.push({id, x, y, hole, face, start: performance.now()});
    }

    function paintDrops(game) {
        if (tail) cancelAnimationFrame(tail);
        tail = null;
        if (rack !== game) {
            drops = [];
            rack = game;
        }
        if (!drops.length) return;
        const now = performance.now();
        drops = drops.filter(d => !reduced.matches && now - d.start < 280 &&
            game.balls.some(ball => ball.id === d.id && ball.sunk));
        for (const {x, y, hole, face, start} of drops) {
            const age = now - start;
            const slide = Math.min(1, age / 96);
            const sink = Math.max(0, (age - 96) / 96);
            const size = 2 * Math.round((12 - 2 * slide) * (1 - sink));
            ctx.save();
            if (size > 0) {
                ctx.globalAlpha = 1 - sink;
                ctx.drawImage(face, Math.round(x + (hole.x - x) * slide) - size / 2,
                    Math.round(y + (hole.y - y) * slide + sink * 5) - size / 2, size, size);
            }
            // A glint on the metal lip, not a second scoring or streak signal.
            if (age >= 64) {
                const sign = hole.x === right ? -1 : 1;
                const px = hole.x + sign * 10, py = hole.y + (hole.y === top ? -14 : 14);
                const ray = age < 96 ? 4 : age < 152 ? 9 : age < 212 ? 6 : 2;
                ctx.globalAlpha = 1;
                ctx.fillStyle = '#ffb340';
                ctx.fillRect(px - ray, py - 1, ray * 2, 2);
                ctx.fillRect(px - 1, py - ray, 2, ray * 2);
                if (ray > 4) {
                    ctx.fillRect(px - 3, py - 3, 6, 6);
                    ctx.fillRect(px + sign * (16 - ray), py + 5, 2, 2);
                    ctx.fillRect(px - sign * (17 - ray), py - 6, 2, 2);
                }
                ctx.fillStyle = '#fff6cf';
                ctx.fillRect(px - 2, py - 2, 4, 4);
            }
            ctx.restore();
        }
    }

    function guide(cue, game, angle, power) {
        const contact = pool.aimGuide(game, angle, power);
        ctx.strokeStyle = '#fff6cfa8';
        ctx.lineWidth = 1;
        ctx.setLineDash([2,4]);
        if (contact.distance > pool.radius + 3) {
            ctx.beginPath();
            ctx.moveTo(cue.x + Math.cos(angle) * (pool.radius + 3),
                cue.y + Math.sin(angle) * (pool.radius + 3));
            ctx.lineTo(contact.x, contact.y);
            ctx.stroke();
        }
        if (!contact.target) return;
        ctx.setLineDash([]);
        ctx.beginPath();
        ctx.arc(contact.x, contact.y, pool.radius, 0, Math.PI * 2);
        ctx.stroke();

        const target = contact.target;
        const dx = (target.x - contact.x) / (pool.radius * 2);
        const dy = (target.y - contact.y) / (pool.radius * 2);
        ctx.strokeStyle = '#bdebf080';
        ctx.setLineDash([2,3]);
        ctx.beginPath();
        ctx.moveTo(target.x + dx * (pool.radius + 2), target.y + dy * (pool.radius + 2));
        ctx.lineTo(target.x + dx * 36, target.y + dy * 36);
        ctx.stroke();
    }
    function draw(game, angle, power, cueStyle = 'solid') {
        rollingBalls.track(game);
        ctx.clearRect(0,0,canvas.width,canvas.height);
        if (board.naturalWidth) ctx.drawImage(board,0,0,canvas.width,canvas.height);
        paintDrops(game);
        // A pot can settle the table on that same physics tick. Only then take
        // over repainting; input, turn changes and new shots redraw immediately.
        if (drops.length && game.phase !== 'rolling') {
            tail = requestAnimationFrame(() => draw(game, angle, power, cueStyle));
        }
        const cue = game.balls[0];
        if (cueStyle && game.phase === 'aim') {
            const ghost = cueStyle === 'ghost';
            ctx.save();
            ctx.beginPath(); ctx.rect(left,top,right-left,bottom-top); ctx.clip();
            if (ghost) {
                ctx.translate(cue.x,cue.y); ctx.rotate(angle);
                ctx.strokeStyle = '#bdebf080'; ctx.lineWidth = 1;
                ctx.setLineDash([2,4]); ctx.beginPath(); ctx.moveTo(pool.radius+3,0); ctx.lineTo(104,0); ctx.stroke();
            } else guide(cue, game, angle, power);
            ctx.restore();
            ctx.save(); ctx.translate(cue.x,cue.y); ctx.rotate(angle);
            if (ghost) ctx.globalAlpha = 0.62;
            const tip = -pool.radius - 3 - power*9;
            ctx.fillStyle = '#18241eb3'; ctx.fillRect(tip-86,2,85,3);
            ctx.fillStyle = ghost ? '#c0edf3' : '#e2ba7e'; ctx.fillRect(tip-85,-1.5,82,3);
            ctx.fillStyle = ghost ? '#80b8ce' : '#8d4333'; ctx.fillRect(tip-88,-2,31,4);
            ctx.fillStyle = ghost ? '#e0fbff' : '#f2d189'; ctx.fillRect(tip-65,-2,2,4);
            ctx.fillStyle = ghost ? '#daeff6' : '#f7e7c9'; ctx.fillRect(tip-5,-1.5,5,3);
            ctx.fillStyle = '#85d4cd'; ctx.fillRect(tip,-1.5,2,3);
            ctx.restore();
        }
        if (balls.naturalWidth) for (const ball of game.balls) {
            if (ball.sunk) continue;
            const x = Math.round(ball.x) - 12, y = Math.round(ball.y) - 12;
            ctx.fillStyle = '#112a2499';
            ctx.beginPath(); ctx.ellipse(x+13, y+18, 9, 5, 0, 0, Math.PI*2); ctx.fill();
            rollingBalls.paint(ctx, ball);
        }
    }
    draw.track = game => rollingBalls.track(game, drop);
    draw.replace = (previous, next) => {
        if (rack === previous) rack = next;
        rollingBalls.replace(previous, next);
    };
    return draw;
};
