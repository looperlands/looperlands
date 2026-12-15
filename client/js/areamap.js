define(function () {
    // Contiguous outdoor scenes share a chart. Rooms, the roost and individual
    // hunting grounds each use their own scene bounds.
    const groups = [[1, 2, 3, 4, 5], [6, 7, 8], [9, 10], [204, 205, 206]];
    const givers = [
        ['Mallow', 83, 118], ['Sedge', 28, 439], ['Loam', 25, 282],
        ['Rudder', 22, 392], ['Burr', 39, 44], ['Brisk', 123, 44],
        ['Pip', 36, 546], ['Bobbin', 79, 121, 'left'], ['Iris', 99, 82]
    ];

    function region(mapId, map, player) {
        const scene = mapId === 'burrwood' && map.getCurrentScene(player);
        if (!scene) return {key: mapId, x: 0, y: 0, width: map.width, height: map.height, markers: []};
        const ids = groups.find(group => group.includes(scene.id)) || [scene.id];
        const scenes = ids.map(id => map.scenes[id]);
        const x = Math.min(...scenes.map(s => s.x)), y = Math.min(...scenes.map(s => s.y));
        const width = Math.max(...scenes.map(s => s.x + s.width)) - x;
        const height = Math.max(...scenes.map(s => s.y + s.height)) - y;
        const markers = scenes.map(s => ({
            name: s.name, x: s.x + s.width / 2, y: s.y + Math.min(9, s.height * .18), style: 'area-name'
        }));
        for (const [name, px, py, side] of givers) {
            if (px < x || px >= x + width || py < y || py >= y + height) continue;
            markers.push({name, side, x: px + .5, y: py + .5, style: 'area-giver' + (side ? ' ' + side : ''),
                portrait: 'img/1/burrwood_' + name.toLowerCase() + '.png'});
        }
        return {key: mapId + '-' + ids[0], x, y, width, height, markers};
    }

    function position(mapId, map, player, panel, image, dot) {
        const chart = region(mapId, map, player);
        const frame = image.parentElement;
        const left = x => 100 * (x - chart.x) / chart.width + '%';
        const top = y => 100 * (y - chart.y) / chart.height + '%';
        if (frame.dataset.chart !== chart.key) {
            frame.dataset.chart = chart.key;
            frame.style.aspectRatio = chart.width + ' / ' + chart.height;
            Object.assign(image.style, {width: 100 * map.width / chart.width + '%',
                height: 100 * map.height / chart.height + '%', left: left(0), top: top(0)});
            const pins = frame.querySelector('.area-map-pins');
            pins.replaceChildren();
            for (const marker of chart.markers) {
                const pin = document.createElement('span');
                pin.className = marker.style;
                pin.style.left = left(marker.x);
                pin.style.top = top(marker.y);
                pin.textContent = marker.name;
                if (marker.portrait) {
                    const icon = document.createElement('i');
                    icon.style.backgroundImage = 'url(' + marker.portrait + ')';
                    pin.prepend(icon);
                    pin.setAttribute('aria-label', marker.name + ', quest giver');
                }
                pins.append(pin);
            }
        }
        const x = player.x / map.tilesize + .5, y = player.y / map.tilesize + .5;
        dot.style.left = left(x);
        dot.style.top = top(y);
        const nearPin = chart.markers.some(pin => pin.portrait && pin.side !== 'left' &&
            Math.abs(pin.y - y) < 8 && x >= pin.x - 4 && x <= pin.x + 16);
        dot.classList.toggle('label-below', y - chart.y < 8 || nearPin);
        // Leave headroom for the labels above nearby villages.
        panel.scrollTop = frame.clientHeight * (y - chart.y) / chart.height - panel.clientHeight * .56;
    }

    return {region, position};
});
