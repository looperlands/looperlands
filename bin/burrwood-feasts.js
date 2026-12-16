#!/usr/bin/env node
// Offline authoring only. Output is a native Season Builder document for one
// cycle, Easter through the following January. No clock or scheduler lives here.
const path = require('path');
const Content = require('../server/js/seasonalcontent');
const Contract = require('../server/world-definitions/halloween-contract');
const root = path.resolve(__dirname, '..');

const localHour = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/Amsterdam', hour: '2-digit', hourCycle: 'h23'
});

// At 00:00 UTC Amsterdam is 01:00 or 02:00 on the same day. Dutch DST
// changes happen later, so this also works on the transition Sunday itself.
function midnight(day) {
    return new Date(day - Number(localHour.format(day)) * 3600000).toISOString();
}

// Gregorian Easter Sunday (Meeus/Jones/Butcher), represented as a civil day.
function easter(year) {
    const a = year % 19, b = Math.floor(year / 100), c = year % 100;
    const f = Math.floor((b + 8) / 25);
    const h = (19 * a + b - Math.floor(b / 4) - Math.floor((b - f + 1) / 3) + 15) % 30;
    const l = (32 + 2 * (b % 4) + 2 * Math.floor(c / 4) - h - c % 4) % 7;
    const n = h + l - 7 * Math.floor((a + 11 * h + 22 * l) / 451) + 114;
    return Date.UTC(year, Math.floor(n / 31) - 1, n % 31 + 1);
}

// The village can ship independently of the Woodland Folk interior.
// Only include the fixed interior anchors on a matching map export.
function hasLongTable(map) {
    const room = map.scenes.find(s => s.id === 599 && s.name === 'The Long Table' &&
        s.x === 0 && s.y === 732 && s.w === 86 && s.h === 60);
    return Boolean(room && map.doors.some(d => d.tcollection === 'Woodland Folk' &&
        d.tx >= room.x && d.tx < room.x + room.w && d.ty >= room.y && d.ty < room.y + room.h));
}

function decorations(id, map) {
    // A walkable anchor controls entity depth. Pixel offsets place art on
    // existing structures without changing the map or its walkable area.
    function place(u, x, y, offsetX, offsetY) {
        const width = u === 0 ? 48 : 16, height = 24;
        return {image: '/img/1/burrwood-feast-' + id + '.png', x, y, offsetX, offsetY,
            width, height, frame: {x: u, y: 0, width, height}};
    }
    const square = [
        // Stump Square · oak root beside the postbox and both sides of the steps.
        place(0, 89, 116, -16, -32),
        place(48, 83, 116, 11, -27),
        place(64, 89, 116, 24, -25)
    ];
    if (!hasLongTable(map)) return square;
    return [
        ...square,
        // The Long Table · mantel, both sides of the hearth and table runner.
        place(0, 43, 753, -16, -61),
        place(64, 41, 753, 2, -24),
        place(64, 45, 753, -6, -24),
        place(48, 46, 757, 0, 12),
        ...(id === 'christmas' ? [place(48, 39, 757, -4, 12)] : [])
    ];
}

function draft(year) {
    if (!Number.isInteger(year) || year < 2000 || year > 2099) throw new Error('Choose a preview year from 2000 to 2099.');
    const map = require('../server/maps/world_server_burrwood.json');
    const sunday = easter(year), day = 86400000;
    // New Year takes precedence. Both definitions share a single cut, so
    // SeasonalScene can never stack the two sets of winter decorations.
    const change = Date.UTC(year, 11, 29);
    const windows = [
        ['easter', 'Primrose and willow', sunday - 2 * day, sunday + 2 * day],
        ['halloween', 'Amber oak', Date.UTC(year, 9, 25), Date.UTC(year, 10, 2)],
        ['christmas', 'Boughs and embers', Date.UTC(year, 11, 18), change],
        ['new-year', 'Folded stars', change, Date.UTC(year + 1, 0, 4)]
    ];
    const events = windows.map(([id, name, start, end]) => ({
        id: 'burrwood-' + id, name, enabled: true,
        availability: {startsAt: midnight(start), endsAt: midnight(end)},
        decorations: decorations(id, map), actors: [], tiles: [], ambientSounds: [], parallax: []
    }));
    Contract.validate('burrwood', events);
    return Content.validate(root, 'burrwood', {version: 1, events});
}

if (require.main === module) process.stdout.write(JSON.stringify(draft(Number(process.argv[2])), null, 2) + '\n');
module.exports = {draft, decorations};
