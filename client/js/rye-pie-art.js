define(['../../shared/js/rye-pie'], function ({rim}) {
    const rad = Math.PI / 180;
    const trim = ['#39d7bd', '#ff8593', '#b9a2ff', '#ffd34f', '#7ecaff', '#b4e975'];
    const ink = '#391e30';

    function point(angle, radius) {
        return [Math.round(Math.sin(angle * rad) * radius), -Math.round(Math.cos(angle * rad) * radius)];
    }

    function disc(ctx, x, y, radius, color) {
        ctx.fillStyle = color;
        for (let dy = -radius; dy <= radius; dy++) {
            const dx = Math.round(Math.sqrt(radius * radius - dy * dy));
            ctx.fillRect(x - dx, y + dy, dx * 2 + 1, 1);
        }
    }

    function layer(paint) {
        const canvas = document.createElement('canvas');
        canvas.width = canvas.height = 256;
        const ctx = canvas.getContext('2d');
        ctx.translate(128, 128);
        paint(ctx);
        return canvas;
    }

    function counter(ctx) {
        let seed = 41;
        function random(max) {
            seed = (seed * 16807) % 2147483647;
            return Math.floor(seed / 2147483647 * max);
        }
        ctx.fillStyle = '#522838';
        ctx.fillRect(-128, -128, 256, 256);
        for (let y = -135; y < 128; y += 34) {
            ctx.fillStyle = ['#99503d', '#a1543c', '#924337'][random(3)];
            ctx.fillRect(-128, y, 256, 32);
            ctx.fillStyle = '#c47646';
            ctx.fillRect(-128, y, 256, 1);
            for (let i = 0; i < 80; i++) {
                ctx.fillStyle = i % 2 ? '#f0a35734' : '#36142733';
                ctx.fillRect(random(256)-128, y+1+random(30), 2+random(34), 1);
            }
        }
        ctx.save();
        ctx.rotate(-.27);
        for (let x = -160; x < -55; x += 8) for (let y = -160; y < 160; y += 8) {
            ctx.fillStyle = ['#f6c68b', '#d86750', '#a43342'][Math.abs(x / 8 % 2) + Math.abs(y / 8 % 2)];
            ctx.fillRect(x, y, 8, 8);
        }
        ctx.restore();
        for (let i = 0; i < 100; i++) {
            const [x,y] = point(random(360), 109 + random(49));
            ctx.fillStyle = i % 4 ? '#f8bf7499' : '#ffebbf';
            ctx.fillRect(x, y, i % 3 + 1, 1 + i % 2);
        }
        disc(ctx, 1, 6, 105, '#421f2cb0');
        disc(ctx, 0, 3, 104, ink);
        disc(ctx, 0, 2, 102, '#57506a');
        disc(ctx, 0, -1, 103, ink);
        disc(ctx, 0, -1, 101, '#e3ece1');
        disc(ctx, 0, 0, 99, '#8290a1');
        disc(ctx, 0, 1, 97, '#51415a');
    }

    function pastry(ctx) {
        disc(ctx, 0, 0, 92, '#8e3924');
        for (let i = 0; i < 40; i++) {
            const [x,y] = point(i * 9, 86);
            disc(ctx, x, y, 9, '#893023');
            disc(ctx, x, y-1, 8, '#d06528');
            disc(ctx, x-1, y-2, 7, '#f59a38');
            disc(ctx, x-2, y-4, 4, '#ffd269');
            disc(ctx, x-3, y-5, 2, '#fff0a3');
            ctx.fillStyle = '#bd5226';
            ctx.fillRect(x+4,y,2,2);
        }
        disc(ctx, 0, 0, 81, '#ab4324');
        disc(ctx, 0, 0, 79, '#e48637');
        disc(ctx, 0, 1, 77, '#ffcb68');
        disc(ctx, 0, 2, 75, '#ffe49a');
        for (let i = 0; i < 135; i++) {
            const [x,y] = point(i*137.5, 73*Math.sqrt(i/135));
            ctx.fillStyle = i % 3 ? '#ffcf77' : '#fff4bd';
            ctx.fillRect(x,y,1+i%4,1+i%2);
        }
    }

    function berry(ctx, fruit) {
        const x = Math.round(fruit.x), y = Math.round(fruit.y);
        disc(ctx,x,y+2,7,'#c7683966');
        if (fruit.kind === 'blue') {
            disc(ctx,x,y,7,'#30214d');
            disc(ctx,x,y-1,6,'#4244a1');
            disc(ctx,x-1,y-2,5,'#597bde');
            disc(ctx,x+1,y-2,3,'#35489f');
            disc(ctx,x+1,y-2,1,'#211d59');
            ctx.fillStyle = '#a8e7ff';
            ctx.fillRect(x-4,y-4,3,2);
            ctx.fillRect(x-5,y-2,2,2);
        } else {
            for (const [dx,dy] of [[0,4],[-3,1],[3,1],[-4,-3],[4,-3],[0,-3]]) {
                disc(ctx,x+dx,y+dy,3,'#871638');
                disc(ctx,x+dx,y+dy-1,2,'#ee3047');
                ctx.fillStyle = '#ff9581';
                ctx.fillRect(x+dx-1,y+dy-2,2,1);
            }
        }
    }

    function outline(ctx, polygon) {
        ctx.beginPath();
        for (const p of polygon) ctx.lineTo(p.x, p.y);
        ctx.closePath();
    }

    function slice(ctx, base, part) {
        ctx.save();
        outline(ctx, part.polygon);
        ctx.clip();
        ctx.drawImage(base,-128,-128);
        ctx.restore();
        part.fruit.forEach(b => berry(ctx,b));
    }

    function plate(canvas, base, part) {
        const ctx = canvas.getContext('2d');
        ctx.save();
        ctx.translate(24,24);
        disc(ctx,0,1,22,ink);
        disc(ctx,0,0,21,'#fff9df');
        disc(ctx,0,0,18,'#8baabc');
        disc(ctx,0,0,16,'#e1e6d9');
        const {x, y} = part.centre;
        const extent = Math.max(...part.polygon.map(p => Math.hypot(p.x - x, p.y - y)));
        const scale = 16 / extent;
        ctx.scale(scale, scale);
        ctx.translate(-x, -y);
        slice(ctx,base,part);
        ctx.restore();
    }

    function spoon(ctx, t) {
        ctx.save();
        ctx.translate(142-105*Math.sin(Math.PI*t), 120-76*Math.sin(Math.PI*t));
        ctx.rotate(-.76);
        ctx.fillStyle = ink;
        ctx.fillRect(-5,20,10,75);
        ctx.fillStyle = '#e9ae54';
        ctx.fillRect(-3,20,6,75);
        for (let i = 0; i < 40; i++) {
            const w = Math.round(i*.37);
            ctx.fillStyle = '#44364e';
            ctx.fillRect(-w-1,i-24,2*w+3,3);
            ctx.fillStyle = '#b3c4cd';
            ctx.fillRect(-w,i-24,2*w+1,1);
            ctx.fillStyle = '#fffbee';
            ctx.fillRect(-w,i-24,w,1);
        }
        ctx.restore();
    }

    function line(ctx, [start, end], preview, warning) {
        const a = rim[start], b = rim[end];
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.strokeStyle = ink;
        ctx.lineWidth = preview ? 3 : 2.5;
        ctx.stroke();
        if (!preview) return;
        const color = warning ? '#ff667b' : '#fff1aa';
        ctx.strokeStyle = color;
        ctx.lineWidth = 1.5;
        ctx.setLineDash([4, 2]);
        ctx.stroke();
        ctx.setLineDash([]);
        for (const {x, y} of [a, b]) {
            disc(ctx, Math.round(x), Math.round(y), 5, ink);
            disc(ctx, Math.round(x), Math.round(y), 3, color);
        }
    }

    // Put the number outside the longest stretch of crust so it never
    // obscures the berries. Some pieces have two separate stretches.
    function badge(ctx, part, index) {
        const vertices = part.polygon;
        let longest = 0, run = 0, middle;
        for (let i = 1; i < vertices.length * 2; i++) {
            const a = vertices[(i - 1) % vertices.length], b = vertices[i % vertices.length];
            run = a.angle !== undefined && b.angle === (a.angle + 1) % 360 ? run + 1 : 0;
            if (run > longest) {
                longest = run;
                middle = b.angle - run / 2;
            }
        }
        const [x,y] = longest ? point(middle, 111) : [Math.round(part.centre.x), Math.round(part.centre.y)];
        disc(ctx,x,y,10,ink);
        disc(ctx,x,y,8,trim[index]);
        ctx.fillStyle = ink;
        ctx.font = 'bold 13px monospace';
        ctx.textAlign = 'center';
        ctx.fillText(index+1,x,y+5);
    }

    function board(canvas) {
        const table = layer(counter), base = layer(pastry);
        const ctx = canvas.getContext('2d');
        ctx.translate(128,128);
        return {
            plate: (canvas, part) => plate(canvas, base, part),
            draw(level, cuts, result, {preview, warning, progress = 0} = {}) {
                ctx.drawImage(table,-128,-128);
                if (progress && progress < 1) spoon(ctx, progress);
                if (!progress) {
                    ctx.drawImage(base,-128,-128);
                    level.berries.forEach(b => berry(ctx,b));
                }
                result?.slices.forEach((part, i) => {
                    ctx.save();
                    const offset = .30 * (1 - (1-progress)**3);
                    ctx.translate(part.centre.x * offset, part.centre.y * offset);
                    if (progress) slice(ctx, base, part);
                    outline(ctx, part.polygon);
                    ctx.clip();
                    ctx.strokeStyle = trim[i];
                    ctx.lineWidth = 6;
                    ctx.stroke();
                    ctx.restore();
                });
                if (!progress) {
                    cuts.forEach(cut => line(ctx, cut, false));
                    if (preview) line(ctx, preview, true, warning);
                }
                result?.slices.forEach((part, i) => badge(ctx, part, i));
            }
        };
    }
    return {board, trim};
});
