(function (root, build) {
    if (typeof define === 'function' && define.amd) define(build);
    else if (typeof module === 'object' && module.exports) module.exports = build();
    else root.RelayObjectives = build();
})(typeof self === 'undefined' ? null : self, function () {
    const two = n => String(n).padStart(2,'0');
    const on = (x,y,tile) => Math.round(x) === tile[0] && Math.round(y) === tile[1];
    const distance = (x,y,[a,b]) => Math.hypot(a-x,b-y);
    const task = total => (n,title,goal,why,how,target) =>
        ({step:two(n)+' / '+two(total),title,goal,why,how,target});
    const line = task(7), lab = task(15), flight = task(3), train = task(4);
    const parts = ['chip','coil','crystal'];
    const rack = ['the cyan switch on the left','the orange switch in the middle','the pink switch on the right'];

    // Guide the player behind a load first. Routing directly onto the crate from
    // the side would move it away from its intended line of travel.
    function approach(x,y,load,dx,dy) {
        const behind = [load[0]-dx,load[1]-dy];
        return on(x,y,behind) ? load : behind;
    }

    function power(s,x,y) {
        const [i,j] = s.cell;
        if (i !== 78 || j !== 83) {
            // The two fixed stops split the centre row. Approach the dock from above or below.
            const across = i !== 78 && (j !== 83 || i > 78) && !(i === 70 && j === 86);
            const dx = across ? Math.sign(78-i) : 0;
            const dy = across ? 0 : Math.sign(83-j) || -1;
            return line(2,'BATTERY DECK','Push the cell onto the cyan IN pad',
                'The cell feeds the relays that power the crane.',
                'Go around the two stops. Step on R to reset the cell.',
                approach(x,y,s.cell,dx,dy));
        }
        const bit = [1,2,4].find(n => (s.volts ^ s.target) & n);
        const tile = [82+4*[1,2,4].indexOf(bit),83];
        return line(2,'VOLTAGE BANK','Set the relays to '+s.target+' V ('+s.volts+' V now)',
            'The crane starts at the voltage on its display.',
            'Step on '+bit+' V to switch it '+(s.volts & bit ? 'off' : 'on')+'. Walk around the other pads.',
            on(x,y,tile) ? [tile[0],82] : tile);
    }

    function cargo(s,x,y) {
        const c = s.cargo;
        const item = c ? c.item : s.order.find(part => !s.installed.includes(part));
        const name = parts[item];
        if (!c) return line(3,'GANTRY CRANE','Step on the '+name+' pad at the crane',
            'Both parts must be fitted to link the belts.',
            'Use '+rack[item]+' below the rack.',[80+6*item,s.controls.craneRow]);
        const lane = s.order.indexOf(item);
        const letter = 'AB'[lane];
        const tile = [54+lane*8,s.controls.sorterRow];
        const beside = [tile[0],tile[1]-1];
        if (c.phase === 'hoist' || c.phase === 'belt') {
            return line(4,'SORTING LINE','Follow the '+name+' to the sorter',
                'The load must reach the junction before you can sort it.',
                'Head west along the belt. Wait for the lane pad to light.',
                x > 68 ? [69,112] : beside);
        }
        if (c.phase === 'return' || (c.phase === 'sort' && c.lane !== lane)) {
            return line(4,'SORTING LINE','Wait beside lane '+letter+' for the '+name,
                'The other lane sends this part back to the junction.',
                'When the part returns, step onto lane '+letter+'.',beside);
        }
        if (c.phase === 'wait') return line(4,'SORTING LINE','Send the '+name+' down lane '+letter,
            'Each arm accepts only the part marked on its pad.',
            'Step onto '+letter+'. If you are on it, step off and back on.',
            on(x,y,tile) ? beside : tile);
        const last = s.installed.length === 1;
        return line(4,'FITTING ARM','Let the arm fit the '+name,
            last ? 'This last part connects the two conveyor belts.' : 'The crane waits for the arm to finish its cycle.',
            last ? 'Return to the lever below the two belts.' : 'Walk back east for the second part.',
            last ? [54,115] : [74,110]);
    }

    function linkedBelts(s,x,y) {
        const {crate,park,lift} = s.belts;
        const parked = crate === park;
        const left = parked ? lift < park : park < lift;
        const end = s.controls.rocker[left ? 0 : 1];
        const held = s.controls.rocker.find(tile => on(x,y,tile));
        return line(5,'LINKED BELTS',parked ? 'Send the blue cell to the lift' : 'Park the crate in the gold catch',
            parked ? 'The catch holds the crate as the cell moves back.' : 'One lever moves both belts. The crate blocks the lift.',
            held ? 'Step off to release the lever before the next move.' :
                'Step on the '+(left ? 'left' : 'right')+' arrow to move both belts one notch.',
            held ? [held[0],held[1]+1] : end);
    }

    function optics(s) {
        // Follow the live branch from TX. Mirrors on the obstructed branch do not matter.
        const upper = s.round % 2 === 1;
        const branch = upper ? [0,1,3,5] : [0,2,4,5];
        const next = branch.find((k,i) => s.mirrors[k] !== (i < 2 ? !upper : upper));
        return line(6,'OPTICAL LINK','Guide the beam from TX to RX',
            'The receiver supplies the echo recorder.',
            'Step on mirrors to turn the beam along the '+(upper ? 'upper' : 'lower')+' path.',
            s.controls.mirrors[next] || [16,110]);
    }

    function echo(s,x,y) {
        const pads = [[20,82],[20,88]], why = 'Holding both plates together wakes the core.';
        const held = s.contacts?.find(p => !on(x,y,p) && p[0] === 20 && (p[1] === 82 || p[1] === 88));
        if (s.echo?.since != null || held) {
            const occupied = s.echo?.since != null ? s.echo.track.at(-1) : held;
            const opposite = occupied[1] === 82 ? 1 : 0;
            return line(7,'ECHO CHAMBER','Stand on plate '+'AB'[opposite],why,
                held ? 'Stay on the free plate while your teammate holds theirs.' :
                    'Stay on this plate until your recording reaches the other.',pads[opposite]);
        }
        if (s.echo) {
            const next = y <= 85 ? 0 : 1;
            return line(7,'ECHO CHAMBER','Record a walk to plate '+'AB'[next],why,
                'Either plate ends the recording. Then hold the other one.',pads[next]);
        }
        return line(7,'ECHO CHAMBER','Start a recording on REC',why,
            'Walk to a plate after REC, or hold one plate each in co-op.',[32,85]);
    }

    // Both the ground and the HUD request hints every frame. Recompute only
    // when the board changes, including when a player goes off route.
    function hintForBoard(solve) {
        let last, hint;
        return (...board) => {
            const key = board.join('/');
            if (last !== key) {
                hint = solve(...board);
                last = key;
            }
            return hint;
        };
    }

    // Find the first pour on a shortest route from the actual tank levels.
    const nextPour = hintForBoard((levels,capacity,target) => {
        const queue = [{amounts:levels}], seen = new Set([String(levels)]);
        for (const {amounts,move} of queue) {
            if (amounts.every((n,i) => n === target[i])) return move;
            for (const [from,available] of amounts.entries()) {
                for (const [to,limit] of capacity.entries()) {
                    const transfer = Math.min(available,limit-amounts[to]);
                    if (from === to || !transfer) continue;
                    const next = [...amounts];
                    next[from] -= transfer;
                    next[to] += transfer;
                    if (seen.has(String(next))) continue;
                    seen.add(String(next));
                    queue.push({amounts:next,move:move || [from,to]});
                }
            }
        }
    });

    // Try the eight top-row choices. Every dark light above the current row
    // then forces the switch immediately below it.
    const nextSignal = hintForBoard(lights => {
        for (let top=0;top<8;top++) {
            const board = [...lights];
            let first;
            for (let i=0;i<9;i++) {
                if (i<3 ? !(top & (1<<i)) : board[i-3]) continue;
                first ??= i;
                for (const j of [i-3,i-1,i,i+1,i+3]) {
                    if (j>=0 && j<9 && Math.abs(i%3-j%3)<2) board[j] = !board[j];
                }
            }
            if (board.every(Boolean)) return first;
        }
    });

    function dispatch({coolant,signal,launch,launchedAt,reply},x,y,guide) {
        if (reply) {
            const upstairs = y<=60;
            return flight(3,'DEAD LETTERS',upstairs ? 'Take the east lift to the mailroom' : 'Read the reply at Dead Letters',
                'The courier brought back a letter for you.',
                upstairs ? 'Enter the post lift from below.' : 'Stand on READ in front of your mailbox.',
                upstairs ? [159,45] : reply);
        }
        if (launchedAt != null) {
            if (y>=105) return flight(3,'MAIL DELIVERED','Ride the east lift to the hangar',
                'The mail lift links the office and the hangar.',
                'Enter the lift from below to return.',[159,109]);
            return flight(3,'MAIL DELIVERED','Head west or step on NEW to replay',
                'Another flight changes the tanks and lights.',
                'Follow the trail back to the assembly line.',y<=52 ? [99,43] : [99,61]);
        }
        if (coolant.solved && signal.solved) return flight(3,'NIGHT DISPATCH','Launch the mail courier',
            'The tanks are balanced and the signal is clear.',
            'Step on the launch pad between the two stations.',launch);
        const step = coolant.solved || signal.solved ? 2 : 1;
        const tanks = coolant.pads[1], grid = signal.pads[4];
        if (!coolant.solved && (signal.solved || distance(x,y,tanks) <= distance(x,y,grid))) {
            const {selected,pads,target,levels,capacity} = coolant;
            const hint = (how,pad) => flight(step,'COOLANT BAY','Get '+target[0]+' L in each of tanks A and B',
                'Each pour ends when a tank fills or empties.',how,pad);
            if (!guide) return hint('Pick a source, then a destination.',tanks);
            const [from,to] = nextPour(levels,capacity,target);
            if (selected == null) return hint('Step on '+'ABC'[from]+' to select the source.',pads[from]);
            if (selected !== from) return hint('Step on '+'ABC'[selected]+' again to cancel.',pads[selected]);
            return hint('Step on '+'ABC'[to]+' to pour into it.',pads[to]);
        }
        const button = guide ? nextSignal(signal.lights) : 4;
        return flight(step,'SIGNAL GRID','Light all nine signals',
            'Each switch flips its light and its direct neighbors.',
            guide ? 'Step on row '+(Math.floor(button/3)+1)+', column '+(button%3+1)+'.' : 'Watch the adjacent lights.',
            signal.pads[button]);
    }

    // Work back from the target so the first predecessor matching the gauge
    // tells us which valve to press now, even after an unexpected vent.
    const nextValve = hintForBoard((pressure,target,capacity,increments) => {
        const reachable = new Set([target]);
        for (const level of reachable) {
            for (const [i,change] of increments.entries()) {
                const before = level-change;
                if (before === pressure) return i;
                if (before >= 0 && before <= capacity) reachable.add(before);
            }
        }
    });

    function lastStop(s,x,y,guide) {
        if (!s.issued) return train(1,'TICKET BOOTH','Pick up a Last Stop ticket',
            'The ticket unlocks the switch yard and boiler.',
            'Step on the ticket pad at Punch’s booth.',s.ticket);
        if (s.running) return train(4,'TRAIN RUNNING','Return to Dead Letters',
            'The line is open. Watch the train from the platform.',
            'Take the stairs north of the ticket booth.',x<132 ? [119,117] : [134,117]);
        const ready = s.pressure === s.target;
        if (s.pointsSet && ready) return train(4,'THE WHISTLE','Sound the whistle at the platform',
            'The points are set and the boiler is ready.',
            'Step on the whistle pad beside Bell.',s.whistle);
        const step = s.pointsSet || ready ? 3 : 2;
        if (!s.pointsSet && (ready || distance(x,y,s.switches[1]) <= distance(x,y,s.valves[1]))) {
            const index = guide ? s.points.findIndex((v,i) => v !== s.pattern[i]) : 1;
            const side = ['left','middle','right'][index];
            return train(step,'SWITCH YARD','Match the switches to your ticket',
                'Each switch flips one point. Read left to right.',
                guide ? 'Step on the '+side+' switch.' : 'Find Fork in the west yard.',s.switches[index]);
        }
        const valve = guide ? nextValve(s.pressure,s.target,s.capacity,s.increments) : 1;
        const change = s.increments[valve];
        const label = (change>0 ? '+' : '')+change;
        return train(step,'BOILER ROOM','Set the boiler pressure to '+s.target,
            'Keep the gauge between 0 and '+s.capacity+'. Valves are reusable.',
            guide ? 'Step on '+label+' to reach '+(s.pressure+change)+'.' : 'Find Kettle in the south hall.',s.valves[valve]);
    }

    function factory(s,x,y) {
        let local;
        if (s.rail && y>=120 && (x>=104 || y>=132)) local = lastStop(s.rail,x,y,s.guide);
        else if (s.dispatch && x>=104) local = dispatch(s.dispatch,x,y,s.guide);
        if (local) {
            // A pad only registers a fresh step. This covers repeated valves and tank selections.
            if (s.guide && on(x,y,local.target)) return {...local,how:'Step off and back onto this pad.',
                target:[local.target[0],local.target[1]+1]};
            return local;
        }
        // Stop beside NEW. Stepping on it restarts the factory for the whole group.
        if (s.awake && s.archiveRead && !s.archivePending) return line(7,'SHIFT COMPLETE','Archive saved. Explore or replay.',
            'Channel 07 is safe. The line can run another shift.',
            'Step on NEW beside the echo plates to replay as a team.',[20,85]);
        if (s.awake) return line(7,'RESEARCH LIFT','Take the lift to the research labs',
            'The core is awake. The lab archive is on the next floor.',
            'Walk east to the bypass. Enter the lift from below.',[43,95]);
        if (!s.bridge) {
            // The outside corners of the deck lack standing room. Slide along
            // the rail to the clear east end before trying to turn the crate.
            const [i,j] = s.box;
            const rail = (j === 80 || j === 86) && i >= 55 && i < 59;
            const dy = rail ? 0 : Math.sign(83-j);
            return line(1,'TRANSFER SPAN','Push the crate into the gold IN slot',
                'The bridge leads to the battery deck across the shaft.',
                rail ? 'Push east along the rail until you can get behind it.' :
                dy ? 'Line the crate up with IN before pushing it east.' :
                    'Stand west of the crate and walk into it. R resets it.',
                approach(x,y,s.box,dy ? 0 : 1,dy));
        }
        if (!s.power) return power(s,x,y);
        if (s.installed.length < 2) return cargo(s,x,y);
        if (s.belts && !s.belts.delivered) return linkedBelts(s,x,y);
        if (!s.light) return optics(s);
        return echo(s,x,y);
    }

    function wardens(s,x,y) {
        const online = s.rooms.map((room,i) => i).filter(i => !s.units[i].stopped);
        const nearest = online.reduce((a,b) => distance(x,y,s.rooms[b].center) < distance(x,y,s.rooms[a].center) ? b : a);
        const {pads} = s.rooms[nearest];
        const stage = 4-online.length;
        const why = 'The test bays stay sealed while any Warden is active.';
        if (nearest === 0) {
            const pad = s.pressure ? (s.pressure === 1 ? 1 : 0) : (x <= 18 ? 0 : 1);
            return lab(stage,'CRYOGENICS',s.pressure ? 'Reach the other coolant valve' : 'Stop the Cryo Warden',why,
                'Fight it or step on both coolant pads within 10 seconds.',pads[pad]);
        }
        if (nearest === 1) return lab(stage,'CENTRIFUGE','Stop the Spin Warden',why,
            'Fight it or step on the clamp pad when it turns green.',pads[0]);
        const key = s.order[s.code];
        return lab(stage,'OPTICS LAB','Stop the Optic Warden',why,
            'Fight it or follow the panel. Step on '+'ABC'[key]+' next.',pads[key]);
    }

    function bay(s,index,x,y) {
        const b = s.locks[index], [cx,cy] = b.entry;
        const inside = Math.abs(x-cx)<7 && y<=cy && y>cy-11;
        const empty = b.goals.filter(tile => !b.crates.some(p => on(...p,tile)));
        const has = symbol => b.specials.some(tile => tile[2] === symbol);
        let how = 'Walk into a crate to push it. The red pad resets the bay.';
        if (has('=')) how = 'Rest a crate on the violet switch to open the gate.';
        else if (has('~')) how = 'Crates slide on ice until they hit dry floor or a stop.';
        else if (has('>') || has('<')) how = 'Push through the striped tile in its marked direction.';
        const next = s.locks[index+1];
        return lab(index+5,'TEST BAY '+b.id,
            b.goals.length === 1 ? 'Push the crate onto the amber socket' :
                'Fill the amber sockets ('+(b.goals.length-empty.length)+'/'+b.goals.length+')',
            next ? 'Opens bay '+next.id+'.' : 'Unlocks the archive recording.',
            how,inside ? empty[0] || b.entry : b.entry);
    }

    function hunt({room,cleared,next},x,y) {
        const sweep = task(cleared.length);
        const done = cleared.filter(Boolean).length;
        if (!next) return sweep(done,'SWEEP COMPLETE','All six halls cleared',
            'The line starts another run in 90 seconds.',
            'Keep fighting for XP or take the west bridge to the labs.',[76,48]);
        if (!room) return sweep(done,'EAST WORKS','Choose a hall by level',
            'Hunt in any order. The west bridge leads back to the labs.',
            'The trail leads to the first unfinished hall.',next);
        if (!room.targets.length) return sweep(room.number,'HALL CLEAR','Choose another hall',
            'The crew has beaten every unit here once.',
            'Respawns still give XP. Head back to the gallery.',next);
        const target = room.targets.reduce((a,b)=>distance(x,y,a)<=distance(x,y,b) ? a : b);
        return sweep(room.number,room.name.toUpperCase(),'Defeat each robot once',
            'Each patrol counts once per sweep for the whole team.',
            'Tab to target. Space to attack. Follow dots to a patrol.',target);
    }

    function labs(s,x,y) {
        if (s.dungeon) return hunt(s.dungeon,x,y);
        if (s.units.some(unit => !unit.stopped)) return wardens(s,x,y);
        if (!s.secure || s.unlocked === 0) return lab(4,'QUARANTINE','Step on ISOLATE by the lift',
            'Isolating the Wardens releases the first test bay.',
            'Return to the console just south of the arrival lift.',s.consoleTile);
        const next = s.locks.findIndex(b => !b.solved);
        if (next >= 0) return bay(s,next,x,y);
        if (!s.archiveRead || s.archivePending) return lab(15,'THE ARCHIVE','Play the recording in the archive',
            'All ten seals are open. Channel 07 is still live.',
            'Follow the central walkway south and step on PLAY.',s.archive);
        return lab(15,'RETURN LIFT','Ride the lift back to the factory',
            'The recording is safe. The test cycle is complete.',
            'Take the central walkway north, then enter the lift.',[42,45]);
    }
    // Both the painted guide and the caption overlay need to leave this corner clear.
    function guideAtBottom(s,x,y) {
        return !s.locks && ((y>=104 && x>=44) || (s.dispatch && x>=104 && y<32));
    }

    return {factory,labs,guideAtBottom};
});
