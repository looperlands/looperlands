// Content schedules default to the UTC calendar, independently of the game's
// accelerated day/night clock. End boundaries are always exclusive.
function object(value) {
    return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function monthDay(value) {
    if (typeof value !== 'string' || !/^\d{2}-\d{2}$/.test(value)) return false;
    const date = new Date('2000-' + value + 'T00:00:00Z');
    return Number.isFinite(date.getTime()) && date.toISOString().slice(5, 10) === value;
}

function timestamp(value) {
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{3})?Z$/.test(value)) return NaN;
    const date = new Date(value);
    if (!Number.isFinite(date.getTime()) || date.toISOString() !== value.replace(/Z$/, value.includes('.') ? 'Z' : '.000Z')) return NaN;
    return date.getTime();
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

// Resolve the local civil day once per second per zone. The calendar runs in
// the game loop and the same events are also evaluated for each connected player.
const calendars = new Map();
function calendar(timeZone) {
    if (!calendars.has(timeZone)) {
        if (typeof timeZone !== 'string' || !timeZone || timeZone.length > 64) throw new Error('Choose a time zone such as Europe/Amsterdam.');
        const formatter = new Intl.DateTimeFormat('en', {timeZone, year: 'numeric', month: '2-digit', day: '2-digit'});
        calendars.set(timeZone, {formatter});
    }
    return calendars.get(timeZone);
}

function civilDate(date, timeZone) {
    if (timeZone === undefined) return date.toISOString().slice(0, 10);
    const zone = calendar(timeZone);
    const second = Math.floor(date.getTime() / 1000);
    if (zone.second !== second) {
        const {year, month, day} = Object.fromEntries(zone.formatter.formatToParts(date).map(({type, value}) => [type, value]));
        zone.day = year + '-' + month + '-' + day;
        zone.second = second;
    }
    return zone.day;
}

function validate(availability) {
    if (availability === undefined) return;
    if (!object(availability)) throw new Error('Content availability must be an annual window or a UTC timestamp window.');
    if (availability.enabled !== undefined && typeof availability.enabled !== 'boolean') throw new Error('Content availability enabled must be a boolean.');
    if (availability.annual !== undefined) {
        const annual = availability.annual;
        if (Object.keys(availability).some(key => !['annual', 'enabled'].includes(key)) || !object(annual) ||
            Object.keys(annual).some(key => !['start', 'end', 'timeZone', 'relativeTo'].includes(key))) {
            throw new Error('Invalid annual availability.');
        }
        if (annual.timeZone !== undefined) calendar(annual.timeZone);
        if (annual.relativeTo !== undefined) {
            // Keep each window in the anchor year for every possible Easter (Mar 22 to Apr 25).
            if (annual.relativeTo !== 'easter' || !Number.isInteger(annual.start) || !Number.isInteger(annual.end) ||
                annual.start < -80 || annual.end > 251 || annual.start >= annual.end) {
                throw new Error('Choose ordered Easter day offsets from -80 to 251.');
            }
        } else if (!monthDay(annual.start) || !monthDay(annual.end) || annual.start === annual.end) {
            throw new Error('Annual availability needs different start and end dates in MM-DD format.');
        }
        return;
    }
    const start = timestamp(availability.startsAt), end = timestamp(availability.endsAt);
    if (Object.keys(availability).some(key => !['startsAt', 'endsAt', 'enabled'].includes(key)) || !Number.isFinite(start) || !Number.isFinite(end) || start >= end) {
        throw new Error('Availability needs UTC startsAt and endsAt timestamps, with the end after the start.');
    }
}

function currentTime() {
    const previewDate = process.env.LOOPERLANDS_CONTENT_DATE;
    return previewDate && require('./localplaytest').isLocalPlaytest() ? timestamp(previewDate) : Date.now();
}

function isAvailable(availability, now = currentTime()) {
    if (availability === undefined) return true;
    try {validate(availability);} catch (_) {return false;}
    if (availability.enabled === false) return false;
    const date = new Date(now);
    if (!Number.isFinite(date.getTime())) return false;
    if (availability.annual) {
        const {start, end, timeZone, relativeTo} = availability.annual;
        const local = civilDate(date, timeZone);
        if (relativeTo === 'easter') {
            const days = (Date.parse(local) - easter(Number(local.slice(0, 4)))) / 86400000;
            return days >= start && days < end;
        }
        const day = local.slice(5, 10);
        return start < end ? day >= start && day < end : day >= start || day < end;
    }
    return date.getTime() >= timestamp(availability.startsAt) && date.getTime() < timestamp(availability.endsAt);
}

module.exports = {validate, isAvailable, easter};
