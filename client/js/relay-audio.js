(function (factory) {
    if (typeof define === 'function' && define.amd) define(['ambientconfig'], factory);
    else if (typeof module === 'object' && module.exports) module.exports = factory(require('./ambientconfig'));
})(function (AmbientConfig) {
    'use strict';

    // Construct each one-shot only when Soundscape has an audible, unlocked listener.
    function clip(seconds, score) {
        let buffer;
        return context => {
            if (buffer) return buffer;
            const rate = 22050;
            buffer = context.createBuffer(1, Math.ceil(rate * seconds), rate);
            const pcm = buffer.getChannelData(0);

            function tone(at, hz, duration, level, endHz = hz) {
                const start = Math.round(at * rate), length = Math.round(duration * rate);
                let phase = 0;
                for (let i = 0; i < length; i++) {
                    const f = i / length;
                    phase += 2 * Math.PI * (hz + (endHz - hz) * f) / rate;
                    const wave = Math.sin(phase) + .17 * Math.sin(phase * 2);
                    pcm[start + i] += level * Math.min(1, i / 80) * (1 - f) ** 2 * wave;
                }
            }

            function hiss(at, duration, level) {
                const start = Math.round(at * rate), length = Math.round(duration * rate);
                let air = 0, low = 0;
                for (let i = 0; i < length; i++) {
                    air += .62 * (Math.random() * 2 - 1 - air);
                    low += .13 * (air - low);
                    pcm[start + i] += level * (air - low) * Math.min(1, i / 95) * (1 - i / length) ** 2;
                }
            }

            function latch(at, hz, level) {
                hiss(at, .055, level);
                tone(at, hz * 1.34, .16, level, hz * .67);
                tone(at, hz * 3.17, .11, level * .43);
                tone(at + .027, hz * 4.82, .13, level * .22);
            }

            score({tone, hiss, latch, pcm, rate});
            for (let i = 0; i < pcm.length; i++) pcm[i] = Math.tanh(pcm[i]);
            return buffer;
        };
    }

    const plateDown = clip(.17, ({latch}) => latch(0, 174, .32));
    const plateUp = clip(.17, ({latch}) => latch(0, 306, .20));
    const slide = clip(.21, ({hiss, tone, latch}) => {
        hiss(0, .16, .64);
        tone(0, 173, .17, .52, 94);
        latch(.05, 141, .52);
    });
    const bridge = clip(1.16, ({hiss, latch, tone}) => {
        hiss(0, .74, .82);
        // The span lights one panel every 120 ms.
        for (let i = 0; i < 6; i++) latch(.12 * i, 115 + i * 14, .74);
        tone(.64, 294, .36, .44);
        tone(.74, 440, .41, .5);
    });
    const dock = clip(.46, ({latch, tone}) => {
        latch(0, 180, .81);
        tone(.065, 220, .36, .68, 440);
    });
    const switchOn = clip(.23, ({latch, tone}) => {latch(0, 380, .45); tone(.025, 660, .2, .5);});
    const switchOff = clip(.23, ({latch, tone}) => {latch(0, 250, .45); tone(.025, 440, .2, .5, 294);});
    const online = clip(.92, ({latch, tone}) => {
        latch(0, 138, .8);
        tone(.03, 110, .82, .75, 147);
        tone(.09, 294, .52, .47);
        tone(.19, 440, .52, .47);
        tone(.29, 587, .62, .52);
    });
    const hoist = clip(1.04, ({latch, tone, hiss}) => {
        latch(0, 119, .78);
        tone(.06, 110, .95, .77, 318);
        tone(.06, 330, .91, .35, 954);
        hiss(.08, .83, .67);
        latch(.82, 178, .63);
    });
    const diverter = clip(.39, ({latch, hiss}) => {latch(0, 204, .74); hiss(.03, .32, .94); latch(.2, 145, .64);});
    const reverse = clip(.55, ({tone}) => {tone(0, 330, .32, .72, 300); tone(.18, 220, .36, .71, 165);});
    const mirror = clip(.35, ({tone, latch}) => {
        latch(0, 310, .35);
        tone(.01, 880, .26, .47, 1175);
        tone(.07, 1320, .27, .23);
    });
    const record = clip(.34, ({hiss, tone}) => {hiss(0, .23, .42); tone(.04, 784, .28, .61);});
    const echo = clip(.74, ({tone}) => {
        for (let i = 0; i < 3; i++) tone(.16 * i, 587, .41, .68 * .52 ** i, 440);
    });
    const tape = clip(1.05, ({latch, hiss, tone}) => {
        latch(0, 226, .56);
        hiss(.025, .9, .34);
        tone(.08, 360, .3, .39, 585);
        tone(.35, 585, .67, .23, 578);
    });
    const transmission = clip(3.4, ({latch, hiss, tone}) => {
        // The archive plays six ticks, then a late seventh from the shaft.
        hiss(0, 2.8, .45);
        for (let i = 0; i < 6; i++) latch(.17 * i, 221, .45);
        latch(1.48, 147, .65);
        tone(1.5, 147, 1.84, .64, 144);
        tone(1.61, 442, 1.55, .28, 437);
        tone(1.92, 293, 1.35, .29, 285);
    });
    const awake = clip(2.36, ({tone, hiss}) => {
        // The core's double heartbeat answers from the lower deck.
        for (const at of [0, .34, 1, 1.34]) tone(at, 128, .56, .93, 62);
        hiss(.03, 1.12, .55);
        [147, 220, 294, 440, 587].forEach((hz, i) => tone(.12 + .14 * i, hz, 1.67, .57));
    });
    const ticketPunch = clip(.24, ({hiss, latch}) => {
        hiss(0, .08, .59);
        latch(.014, 305, .54);
        latch(.073, 540, .31);
    });
    const railSwitch = clip(.35, ({latch, hiss, tone}) => {
        latch(0, 170, .42);
        hiss(.025, .24, .73);
        tone(.03, 312, .15, .29, 122);
        latch(.18, 116, .76);
    });
    const boilerFill = clip(.44, ({latch, hiss, tone}) => {
        latch(0, 188, .48);
        hiss(.035, .4, .55);
        tone(.04, 110, .37, .56, 345);
        tone(.11, 235, .3, .25, 490);
    });
    const boilerVent = clip(.64, ({latch, hiss, tone}) => {
        latch(0, 254, .41);
        hiss(.02, .61, .7);
        hiss(.12, .48, .39);
        tone(.025, 616, .39, .2, 185);
    });
    const steamWhistle = clip(3.35, ({hiss, pcm, rate}) => {
        hiss(0, .8, .38);
        hiss(.74, .53, .19);
        // The three pipes share a steam supply. Keep their pitch steady between
        // the initial rush of steam and the fall in pressure at release.
        let phase = 0;
        for (let i = 0; i < 1.09 * rate; i++) {
            const t = i / rate - .05;
            const pressure = Math.min(1, t / .09, (1.04 - t) / .32);
            if (pressure <= 0) continue;
            phase += 2 * Math.PI * (.93 + .07 * pressure + .003 * Math.sin(t * 34)) / rate;
            const air = (Math.random() - .5) * .11;
            pcm[i] += pressure * (.32 * Math.sin(phase * 363) + .24 * Math.sin(phase * 448) +
                .18 * Math.sin(phase * 538) + .09 * Math.sin(phase * 726) + air);
        }
        // Last Stop gets a slower, lower reply from the crew below.
        const reply = Math.round(1.58 * rate);
        for (let i = reply; i < pcm.length; i++) {
            const sample = (i - reply) * .75, index = Math.floor(sample);
            pcm[i] = .42 * (pcm[index] + (sample - index) * (pcm[index + 1] - pcm[index]));
        }
    });

    const moved = (a, b) => a[0] !== b[0] || a[1] !== b[1];

    function plateChanges(before = [], after = [], play) {
        if (!before.length && !after.length) return;
        // A shared plate only rises when the last player steps away.
        const byTile = points => new Map(points.map(tile => [String(tile), tile]));
        const old = byTile(before), current = byTile(after);
        for (const [key, tile] of old) if (!current.has(key)) play(plateUp, tile, 8);
        for (const [key, tile] of current) if (!old.has(key)) play(plateDown, tile, 8);
    }

    function dispatchChanges(before, state, play, listener) {
        if (!before || !state || before.round !== state.round || before.launchedAt != null) return;
        if (state.launchedAt != null) return play(hoist, state.launch, 9);
        const {coolant, signal} = state;
        if (coolant.selected != null && coolant.selected !== before.coolant.selected) {
            return play(plateDown, coolant.pads[coolant.selected], 6);
        }
        // A single press can flip five lights. Sound only the pad under the
        // operator, allowing a stride for the client to catch up with the server.
        const nearby = ([x,y]) => Math.max(Math.abs(listener.x - x), Math.abs(listener.y - y)) < 1.5;
        const filled = coolant.pads.find((pad,i) => coolant.levels[i] > before.coolant.levels[i] && nearby(pad));
        if (filled) return play(dock, filled, 6);
        const hit = signal.pads.findIndex((pad,i) => signal.lights[i] !== before.signal.lights[i] && nearby(pad));
        if (hit < 0) return;
        const click = signal.lights[hit] ? switchOn : switchOff;
        play(signal.solved ? dock : click, signal.pads[hit], 6);
    }

    function railChanges(before, state, play) {
        if (!before || !state || before.running) return;
        if (state.running) return play(steamWhistle, state.whistle, 18);
        if (state.issued && !before.issued) return play(ticketPunch, state.ticket, 6);
        const point = state.points.findIndex((value, i) => value !== before.points[i]);
        if (point >= 0) return play(railSwitch, state.switches[point], 8);
        const change = state.pressure - before.pressure;
        const valve = state.increments.indexOf(change);
        if (valve >= 0) play(change < 0 ? boilerVent : boilerFill, state.valves[valve], 8);
    }

    function factoryChanges(before, state, play, listener) {
        dispatchChanges(before.dispatch, state.dispatch, play, listener);
        railChanges(before.rail, state.rail, play);
        if (state.bridge && !before.bridge) play(bridge, state.box, 19);
        else if (moved(before.box, state.box)) play(slide, state.box);
        if (moved(before.cell, state.cell)) {
            play(state.cell[0] === 78 && state.cell[1] === 83 ? dock : slide, state.cell);
        } else if (state.volts !== before.volts) {
            for (const [i, x] of [82, 86, 90].entries()) {
                const bit = 1 << i;
                if ((state.volts ^ before.volts) & bit) {
                    play(state.power ? online : state.volts & bit ? switchOn : switchOff, [x, 83]);
                }
            }
        }

        const cargo = state.cargo;
        if (state.installed.length > before.installed.length) play(online, [49, 111], 21);
        else if (cargo && cargo.phase !== before.cargo?.phase) {
            switch (cargo.phase) {
                case 'hoist': play(hoist, [80 + cargo.item * 6, state.controls.craneRow]); break;
                case 'belt': play(diverter, [68, 106]); break;
                case 'wait': play(dock, [58, 111]); break;
                case 'sort': play(diverter, [54 + cargo.lane * 8, state.controls.sorterRow]); break;
                case 'return': play(reverse, [50, cargo.lane ? 113 : 109], 19); break;
            }
        }
        const belts = state.belts;
        if (belts && before.belts && belts.cell !== before.belts.cell) {
            const caught = belts.crate === belts.park && before.belts.crate !== belts.park;
            play(belts.delivered ? online : caught ? dock : slide, [belts.cell, caught ? 109 : 113]);
        }
        state.mirrors.forEach((value, i) => {
            if (value !== before.mirrors[i]) play(state.light ? online : mirror, state.controls.mirrors[i]);
        });
        if (state.echo && (!before.echo || (before.echo.since != null && state.echo.since == null))) {
            play(record, state.echo.track[0]);
        }
        if (state.echo?.since != null && before.echo?.since == null) play(echo, state.echo.track.at(-1));
        if (state.awake && !before.awake) play(awake, [17, 85], 29);
    }

    function labChanges(before, state, play) {
        state.units.forEach((unit, i) => {
            if (unit.stopped && !before.units[i].stopped) play(online, state.rooms[i].center, 17);
        });
        if (state.pressure && state.pressure !== before.pressure && !state.units[0].stopped) {
            play(switchOn, state.rooms[0].center);
        }
        if (state.pulse !== before.pulse && !state.units[1].stopped) play(diverter, state.rooms[1].pads[0]);
        if (state.code !== before.code && !state.units[2].stopped) {
            play(state.code ? mirror : reverse, state.rooms[2].center);
        }
        if (state.secure && !before.secure) play(awake, state.consoleTile, 19);
        if (state.archiveRead && !before.archiveRead) play(transmission, state.archive, 14);
        state.locks.forEach((room, i) => {
            const previous = before.locks[i];
            for (const tile of room.specials || []) {
                if (tile[2] !== '=') continue;
                const loaded = board => board.crates.some(crate => !moved(crate, tile));
                const on = loaded(room);
                if (on !== loaded(previous)) play(on ? switchOn : switchOff, tile);
            }
            if (room.solved && !previous.solved) play(online, room.entry, 18);
            else if (!room.solved && previous.solved) play(switchOff, room.reset);
            else {
                const crate = room.crates.find((point, index) => moved(point, previous.crates[index]));
                if (crate) play(slide, crate);
            }
        });
    }

    const snapshots = new WeakMap();
    return function updateRelayAudio(game, extensions) {
        const scene = extensions?.find(item => item.id === 'relay-factory' || item.id === 'relay-labs');
        if (!scene?.data) {
            snapshots.delete(game);
            return;
        }
        const before = snapshots.get(game);
        const serverTime = game.worldAmbience?.config?.serverTime;
        if (before?.id === scene.id && before.serverTime > serverTime) return;
        // Consume muted changes too. Entering a running shift must never replay its history.
        const guide = extensions.find(item => item.id === 'relay-guide')?.data;
        snapshots.set(game, {...scene, serverTime, tapeCount: guide?.found.length});
        const audio = game.audioManager;
        const factory = scene.id === 'relay-factory';
        if (before?.id !== scene.id || before.data.round !== scene.data.round ||
            game.map?.mapId !== (factory ? 'relayfactory' : 'relaylabs') ||
            !audio?.ambienceActive() || !audio.volumes.sound || game.minigameLoaded) return;

        const listener = audio.listenerPosition();
        const changes = factory ? factoryChanges : labChanges;
        const play = (sound, [x, y], radius = 13) => {
            const position = AmbientConfig.spatial({x, y, radius, volume: 1}, listener);
            if (position.gain > .001) audio.soundscape.playCue(sound, position, {level: 1.35});
        };
        plateChanges(before.data.contacts, scene.data.contacts, play);
        if (guide && guide.found.length > before.tapeCount) {
            play(tape, guide.archives[guide.found.at(-1)], 7);
        }
        changes(before.data, scene.data, play, listener);
    };
});
