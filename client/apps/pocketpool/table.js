/* Pixel Studio artwork uses a 2:1 simulation-to-sprite scale for the table. */
window.createPoolPainter = function (canvas, pool) {
    const ctx = canvas.getContext('2d');
    ctx.imageSmoothingEnabled = false;
    const board = document.querySelector('#table-art'), balls = document.querySelector('#ball-art');
    const rollingBalls = window.PoolBallRenderer.create(balls, pool.radius);
    const {left, right, top, bottom} = pool.table;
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
    draw.track = rollingBalls.track;
    draw.replace = rollingBalls.replace;
    return draw;
};
