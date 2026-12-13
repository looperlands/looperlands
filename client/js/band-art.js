(function (factory) {
    if (typeof define === 'function' && define.amd) define(factory);
    else self.BandArt = factory();
}(function () {
    const colors = ['#ff719a', '#51e1ca', '#ffc26c', '#ba9aff'];
    const ink = '#16112d', white = '#fff6db', steel = '#8d93bd', gold = '#ffcb73';

    // 32px sprites shared by the instrument picker and the world renderer.
    function draw(ctx, slot) {
        const color = colors[slot];
        const rect = (x, y, w, h, fill) => {
            ctx.fillStyle = fill;
            ctx.fillRect(x, y, w, h);
        };
        function panel(x, y, w, h, fill) {
            rect(x - 1, y - 1, w + 2, h + 2, ink);
            rect(x, y, w, h, fill);
        }
        if (slot < 2) {
            const bass = slot === 1;
            const shade = bass ? '#16878c' : '#b52f61';
            const body = bass ? [
                '         ###', '       ##ww#', '     ##wcc#', '    #wcccc#', '  ##wcccccc#',
                ' #wcccccwwcc#', '#wccccwwwwcc##', '#ccccwwwwckccc#', '#ccccwwwccckss#',
                '#sccccwwwcccs#', ' #sccccwcccss#', ' #sscccccsss#', '   #ssssss##', '    ######'
            ] : [
                '      ###', '     #ww#', '     #wc#', '    #wccc##', '   #wcccccc#  ##',
                ' ##wcccccww###c#', '#wwcccccwwwwccs#', '#ccccccwwwwwcs#', '#cccccwwwwccs#',
                '#sccccwwwcccs#', ' #sccccwwcccs#', ' #sscccccccss#', '  #ssscccsss#',
                '    ##ssss##', '      ####'
            ];
            const palette = {'#': ink, w: white, c: color, s: shade, k: gold};
            body.forEach((row, y) => [...row].forEach((value, x) => {
                if (palette[value]) rect(2 + x, y + 14, 1, 1, palette[value]);
            }));
            for (let i = 0; i < 16; i++) rect(10 + i, 17 - i, 5, 5, ink);
            for (let i = 0; i < 16; i++) {
                rect(11 + i, 18 - i, 3, 3, '#98583e');
                rect(11 + i, 18 - i, 2, 1, i % 3 ? gold : white);
            }
            panel(24, 4, 4, 3, color);
            panel(26, 2, 4, 3, color);
            rect(25, 4, 2, 2, color);
            for (const [x, y] of [[23,3],[25,1],[29,6],[27,8]]) rect(x, y, 2, 1, white);
            for (const [x, y] of [[7,21],[10,18]]) {
                for (let i = 0; i < 4; i++) rect(x + i, y + i, 2, 1, ink);
            }
            rect(13, 24, 1, 1, gold);
        } else if (slot === 2) {
            for (const [x, y] of [[5,8],[26,5]]) {
                panel(x, y, 1, 25-y, steel);
                rect(x-3, 25, 7, 1, ink);
                panel(x-4, y+1, 9, 2, '#c77631');
                rect(x-3, y, 7, 2, gold);
                rect(x-1, y-1, 3, 2, white);
            }
            for (const [x, y] of [[2,17],[21,16],[8,11],[16,10]]) {
                panel(x, y, 7, 6, '#cd563a');
                rect(x, y, 7, 2, white);
                rect(x, y+2, 7, 1, steel);
                rect(x+1, y+3, 1, 3, gold);
            }
            panel(10, 17, 12, 10, steel);
            panel(11, 16, 10, 12, steel);
            rect(10, 18, 12, 9, white);
            rect(12, 17, 8, 11, white);
            rect(11, 19, 10, 7, ink);
            rect(13, 18, 6, 9, ink);
            rect(14, 22, 4, 2, color);
            rect(15, 20, 2, 2, color);
        } else {
            for (let i = 0; i < 11; i++) {
                panel(8+i, 17+i, 4, 1, steel);
                panel(20-i, 17+i, 4, 1, steel);
            }
            panel(3, 6, 26, 4, '#7156ad');
            panel(2, 9, 28, 9, color);
            rect(3, 10, 26, 8, ink);
            for (let i = 0; i < 12; i++) {
                rect(4+i*2, 11, 2, 6, i % 2 ? '#c1c6e8' : white);
                if (![2,6].includes(i % 7)) rect(5+i*2, 11, 1, 3, ink);
            }
            rect(13, 7, 6, 2, '#51e1ca');
            for (const x of [4,7,10,21,24,27]) rect(x, 7, 1, 2, white);
        }
    }
    return {draw, colors};
}));
