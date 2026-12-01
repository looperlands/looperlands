/* The table is painted once. Only the cue, aim guide and balls move. */
window.createPoolPainter = function (canvas, pool) {
    const ctx = canvas.getContext('2d');
    const board = document.createElement('canvas');
    board.width = canvas.width;
    board.height = canvas.height;
    const g = board.getContext('2d');
    const {left, right, top, bottom} = pool.table;
    function rect(color, x, y, w, h) {
        g.fillStyle = color;
        g.fillRect(x, y, w, h);
    }
    function polygon(color, points) {
        g.fillStyle = color;
        g.beginPath();
        points.forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y));
        g.closePath();
        g.fill();
    }
    function frame(color, x, y, w, h, cut) {
        polygon(color, [[x+cut,y],[x+w-cut,y],[x+w,y+cut],[x+w,y+h-cut],
            [x+w-cut,y+h],[x+cut,y+h],[x,y+h-cut],[x,y+cut]]);
    }
    frame('#100e15', 2, 6, 508, 264, 10);
    frame('#533125', 2, 2, 508, 261, 10);
    frame('#cc9657', 3, 1, 506, 254, 9);
    frame('#804827', 5, 3, 502, 251, 8);
    frame('#aa6a39', 7, 5, 498, 246, 7);
    for (let i = 0; i < 180; i++) {
        const x = 14 + (i * 197 % 480), y = 6 + (i * 17 % 12);
        rect(i % 3 ? '#995c34' : '#c0824b', x, y, 3 + i % 13, 1);
        rect('#92532e', x, 231 + y, 4 + i % 12, 1);
    }
    frame('#492e26', 17, 16, 478, 236, 5);
    rect('#16443e', left-9, top-9, right-left+18, bottom-top+18);
    const felt = g.createRadialGradient(225, 85, 8, 262, 132, 260);
    felt.addColorStop(0, '#307e67');
    felt.addColorStop(1, '#185446');
    rect(felt, left, top, right-left, bottom-top);
    for (let i = 0; i < 5500; i++) {
        const x = left + (i * 149 % 455), y = top + ((i * 1177 + Math.floor(i / 31)) % 213);
        rect(i % 2 ? '#f6f7bb09' : '#082d240e', x, y, 1, 1);
    }
    g.strokeStyle = '#d5dcc323';
    g.lineWidth = 0.75;
    g.beginPath(); g.moveTo(132, top); g.lineTo(132, bottom); g.stroke();
    g.beginPath(); g.arc(132, 135, 38, Math.PI/2, 3*Math.PI/2); g.stroke();
    for (const [a,b] of [[37,246],[266,475]]) {
        polygon('#439276', [[a-8,20],[b+8,20],[b,top],[a,top]]);
        polygon('#103f38', [[a,bottom],[b,bottom],[b+8,249],[a-8,249]]);
    }
    polygon('#337d65', [[20,33],[left,41],[left,229],[20,237]]);
    polygon('#103f38', [[right,41],[492,33],[492,237],[right,229]]);
    for (const x of [85,142,199,313,370,427]) {
        for (const y of [11,258-3]) polygon('#f5d490', [[x,y-2],[x+3,y],[x,y+2],[x-3,y]]);
    }
    for (const y of [80,135,190]) for (const x of [11,501]) polygon('#f5d490', [[x,y-3],[x+2,y],[x,y+3],[x-2,y]]);
    for (const p of pool.pockets) {
        const capX = p.x === left ? 4 : p.x === right ? 478 : 242;
        const capY = p.y === top ? 2 : 236;
        frame('#62452d', capX, capY+2, 30, 21, 4);
        frame('#ddbb79', capX, capY, 30, 20, 4);
        rect('#f8dfa1', capX+5, capY+2, 19, 2);
        g.fillStyle = '#9b7649';
        g.beginPath(); g.arc(p.x, p.y, 13, 0, Math.PI*2); g.fill();
        g.fillStyle = '#101a19';
        g.beginPath(); g.arc(p.x, p.y, 11.5, 0, Math.PI*2); g.fill();
        g.fillStyle = '#08100f';
        g.beginPath(); g.arc(p.x, p.y+1, 8, 0, Math.PI*2); g.fill();
    }
    const colors = {0: '#f5ead1', 1: '#f3b838', 2: '#448ad6', 3: '#e66548', 8: '#292b38'};
    function drawBall(ball) {
        const x = Math.round(ball.x), y = Math.round(ball.y);
        ctx.fillStyle = '#09272288';
        ctx.beginPath(); ctx.ellipse(x+1,y+4,8,6,0,0,Math.PI*2); ctx.fill();
        ctx.beginPath(); ctx.arc(x,y,pool.radius,0,2*Math.PI);
        ctx.fillStyle = colors[ball.id]; ctx.fill();
        ctx.lineWidth = 1; ctx.strokeStyle = '#152c28'; ctx.stroke();
        ctx.strokeStyle = '#18221f66'; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(x,y,pool.radius-1,0,Math.PI*.83); ctx.stroke();
        ctx.fillStyle = '#fff9'; ctx.fillRect(x-4,y-4,2,2);
        if (ball.id) {
            ctx.fillStyle = '#fff1cb'; ctx.beginPath(); ctx.arc(x+1,y,3.8,0,2*Math.PI); ctx.fill();
            ctx.fillStyle = '#232626'; ctx.font = 'bold 7px monospace'; ctx.textAlign = 'center'; ctx.fillText(ball.id,x+1,y+2.5);
        }
    }
    return function draw(game, angle, power) {
        ctx.clearRect(0,0,canvas.width,canvas.height);
        ctx.drawImage(board,0,0);
        const cue = game.balls[0];
        if (game.phase === 'aim') {
            ctx.save();
            ctx.beginPath(); ctx.rect(left,top,right-left,bottom-top); ctx.clip();
            ctx.translate(cue.x,cue.y); ctx.rotate(angle);
            ctx.strokeStyle = '#fff6cfa8'; ctx.lineWidth = 1;
            ctx.setLineDash([2,4]); ctx.beginPath(); ctx.moveTo(11,0); ctx.lineTo(104,0); ctx.stroke();
            ctx.restore();
            ctx.save(); ctx.translate(cue.x,cue.y); ctx.rotate(angle);
            const tip = -10 - power*5;
            ctx.fillStyle = '#18241eb3'; ctx.fillRect(tip-86,2,85,3);
            ctx.fillStyle = '#e2ba7e'; ctx.fillRect(tip-85,-1.5,82,3);
            ctx.fillStyle = '#8d4333'; ctx.fillRect(tip-88,-2,31,4);
            ctx.fillStyle = '#f2d189'; ctx.fillRect(tip-65,-2,2,4);
            ctx.fillStyle = '#f7e7c9'; ctx.fillRect(tip-5,-1.5,5,3);
            ctx.fillStyle = '#85d4cd'; ctx.fillRect(tip,-1.5,2,3);
            ctx.restore();
        }
        game.balls.filter(ball => !ball.sunk).forEach(drawBall);
    };
};
