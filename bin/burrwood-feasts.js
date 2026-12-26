#!/usr/bin/env node
// Seed the recurring Season Builder document, or export a single cycle for review.
const path = require('path');
const Content = require('../server/js/seasonalcontent');
const {easter} = require('../server/js/contentavailability');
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

function schedule(annual, year) {
    if (year === undefined) return {annual: {...annual, timeZone: 'Europe/Amsterdam'}};
    const {start, end} = annual;
    if (annual.relativeTo === 'easter') {
        const sunday = easter(year);
        return {startsAt: midnight(sunday + start * 86400000), endsAt: midnight(sunday + end * 86400000)};
    }
    const day = (y, value) => Date.parse(y + '-' + value + 'T00:00:00Z');
    return {startsAt: midnight(day(year, start)), endsAt: midnight(day(end < start ? year + 1 : year, end))};
}

function draft(year) {
    if (year !== undefined && (!Number.isInteger(year) || year < 2000 || year > 2099)) throw new Error('Choose a preview year from 2000 to 2099.');
    const map = require('../server/maps/world_server_burrwood.json');
    const change = '12-29';
    const windows = [
        ['easter', 'Primrose and willow', {relativeTo: 'easter', start: -2, end: 2}],
        ['halloween', 'Amber oak', {start: '10-25', end: '11-02'}],
        ['christmas', 'Boughs and embers', {start: '12-18', end: change}],
        ['new-year', 'Folded stars', {start: change, end: '01-04'}]
    ];
    const events = windows.map(([id, name, annual]) => ({
        id: 'burrwood-' + id, name, enabled: true,
        availability: schedule(annual, year),
        decorations: decorations(id, map), actors: [], tiles: [], ambientSounds: [], parallax: []
    }));
    Contract.validate('burrwood', events);
    return Content.validate(root, 'burrwood', {version: 1, events});
}

if (require.main === module) process.stdout.write(JSON.stringify(draft(process.argv[2] === '--annual' ? undefined : Number(process.argv[2])), null, 2) + '\n');
module.exports = {draft, decorations};
