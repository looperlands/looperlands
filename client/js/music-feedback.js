define(function () {
    // At most one burst per key, even when a player drums faster than it fades.
    function hit(target, color, reduced, perfect = false) {
        target.animate([{boxShadow: '0 0 12px ' + color, borderColor: '#fffce1'}, {}], 220);
        if (reduced) return;
        target.querySelector('.music-hit')?.remove();
        const burst = document.createElement('span');
        burst.className = perfect ? 'music-hit music-perfect' : 'music-hit';
        burst.setAttribute('aria-hidden', 'true');
        burst.style.color = color;
        function clear(e) {
            if (e.animationName === 'music-glow') burst.remove();
        }
        burst.addEventListener('animationend', clear);
        burst.addEventListener('animationcancel', clear);
        target.append(burst);
    }

    function streak(label, count, reduced) {
        if (reduced || !count || (count !== 5 && count % 10 !== 0)) return;
        label.animate([
            {color: '#fff9da', textShadow: '0 0 10px #ffb847', transform: 'scale(1.25)'},
            {color: '#ffce67', textShadow: '0 0 6px #ffcd6a', transform: 'scale(1.08)', offset: .35},
            {}
        ], {duration: 650, easing: 'ease-out'});
    }
    return {hit, streak};
});
