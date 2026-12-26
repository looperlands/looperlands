(function (build) {
    if (typeof define === 'function' && define.amd) define(build);
    else if (typeof module === 'object' && module.exports) module.exports = build();
})(function () {
    // IDs double as the filenames of playable calls. Only IDs are kept in the local log.
    const entries = {
        'night-shift': {
            title: 'Midnight call', from: 'Alice', voice: true,
            text: 'Night shift, come in! It’s Alice. I cut the power at midnight.',
            cueAt: 4800, continuation: 'The line’s still moving. I can hear my crew under the floor. Help me get them out.'
        },
        reactor: {
            title: '01 / Reactor', from: 'Ohm', voice: true,
            text: 'Alice? The core plays back the last six seconds of every shift.',
            cueAt: 5100, continuation: 'Tonight there was a seventh. I heard myself screaming.'
        },
        rail: {
            title: '02 / Sky rail', from: 'Freight manifest',
            text: 'Three crates came up from a floor below the last stop. The shipping labels were in my handwriting.'
        },
        intake: {
            title: '03 / Intake', from: 'Alice', voice: true,
            text: 'Get away from the belt! I pulled the breaker. It won’t stop!',
            cueAt: 4740, continuation: 'Those clicks in the empty sockets… that’s my badge number.'
        },
        bypass: {
            title: '04 / Bypass', from: 'Ohm', voice: true,
            text: 'Two plates. Two keys. I kept one. My echo took the other.',
            cueAt: 5100, continuation: 'Alice, it’s walking away! I’m still in here! Open the door!'
        },
        tunnel: {
            title: '05 / Service tunnel', from: 'Damaged tape',
            text: 'If the doors open, leave the recorder on. I need you to remember the way back.'
        },
        echo: {
            title: 'Echo chamber', from: 'Alice',
            text: 'Ohm’s still down there. His echo got out. If a recording can carry a key, maybe yours can help him open the door.'
        },
        heartbeat: {
            title: 'Line restored', from: 'Alice', voice: true, duration: 7500,
            text: 'You woke the core. Wait. That’s two heartbeats.',
            note: 'A second pulse answers from below. There’s a gap in the recording.'
        },
        second: {
            title: 'The missing second', from: 'Channel 07',
            text: 'A voice whispers your badge number. “You found the way back. This time, we both clock out.”'
        },
        containment: {
            title: 'Containment breach', from: 'Alice',
            text: 'I cut the power upstairs. The three Wardens sealed the labs. Stop them in combat or at their consoles. We need the original recording.'
        },
        archive: {
            title: 'The last transmission', from: 'Lab archive',
            text: '“We didn’t lose control. We gave them the keys.” The voice on the recording is yours.'
        },
        address: {
            title: 'No return address', from: 'Dead Letters 01',
            text: '“Your letter reached the floor below the last stop. The lift has no button for us. Send a light.”'
        },
        tomorrow: {
            title: 'Postmarked tomorrow', from: 'Dead Letters 02',
            text: '“We saw your light through the grating. One of us tapped back. Did you hear your badge number?”'
        },
        key: {
            title: 'Clocking out', from: 'Dead Letters 03',
            text: '“We followed the courier up the shaft. Check your pocket. You have both halves of the key now.”'
        },
        whistle: {
            title: 'Last Stop', from: 'Bell',
            text: '“That whistle woke the crew on the floor below.” A second whistle answers. Someone down there is coming home.'
        }
    };
    const tapes = ['reactor', 'rail', 'intake', 'bypass', 'tunnel'];
    const letters = ['address', 'tomorrow', 'key'];
    const distance = (player, [x,y]) => Math.abs(player.gridX-x) + Math.abs(player.gridY-y);

    // Reconstruct discoveries from authoritative scene data. A saved transcript never
    // unlocks a puzzle, a mailbox or the alternate ending in the current shift.
    class Story {
        constructor(saved = []) {
            this.recovered = new Set(saved.filter(id => typeof id === 'string' && Object.hasOwn(entries, id)));
        }

        update(scene, journal, player) {
            const previous = this.scene;
            const state = scene.data;
            const factory = scene.id === 'relay-factory';
            const sameFloor = previous?.id === scene.id;
            const notices = [];
            const recover = (id, announce = true) => {
                if (!id || this.recovered.has(id)) return;
                this.recovered.add(id);
                if (announce) notices.push(id);
            };

            if (factory) {
                recover('night-shift');
                for (const index of journal.found) recover(tapes[index], sameFloor);
                if (state.light && !state.awake) recover('echo', previous?.data.light === false);
                if (state.awake) {
                    recover('heartbeat', previous?.data.awake === false);
                    if (tapes.every((_, i) => journal.found.includes(i))) recover('second');
                }
                if (state.rail?.running) recover('whistle', previous?.data.rail?.running === false);
            } else {
                recover('containment', !state.secure);
            }

            // Broadcast to teammates on both floors, but don't spoil the ending for
            // someone arriving after another group finished. They can still visit PLAY.
            if (state.archiveRead && previous?.data.archiveRead === false) recover('archive');
            this.scene = scene;
            this.journal = journal;
            const nearby = this.at(player);
            if (nearby && nearby !== this.nearby) {
                recover(nearby, false);
                if (!notices.includes(nearby)) notices.push(nearby);
            }
            this.nearby = nearby;
            // A late arrival still needs directions to PLAY. Preserve the shared
            // completion flag and only change this player's guide until they visit.
            if (state.archiveRead && !this.recovered.has('archive')) {
                if (previous !== scene) this.guideData = {...state, archivePending: true};
            } else this.guideData = state;
            return notices;
        }

        at(player) {
            const state = this.scene.data;
            if (!player) return;
            if (this.scene.id === 'relay-labs') {
                if (state.archiveRead && distance(player, state.archive) <= 1) return 'archive';
                return;
            }
            const {archives, found} = this.journal;
            const tape = archives.findIndex(point => distance(player, point) <= 1);
            if (tape >= 0 && found.includes(tape)) return tapes[tape];
            if (state.dispatch) {
                const {mailboxes, delivered} = state.dispatch;
                const box = mailboxes.findIndex(point => distance(player, point) === 0);
                if (box >= 0 && box < delivered) return letters[box];
            }
        }
    }
    return {Story, entries, tapes};
});
