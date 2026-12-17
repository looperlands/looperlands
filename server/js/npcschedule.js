const WorldTime = require('../../client/js/worldtime-worker');
const DialogueFormat = require('../../shared/js/dialogueformat');
const same = (a, b) => a.x === b.x && a.y === b.y;
const inside = (p, a) => p.x >= a.x && p.y >= a.y && p.x < a.x + a.width && p.y < a.y + a.height;
const point = p => p && Number.isInteger(p.x) && Number.isInteger(p.y);
const plain = text => typeof text === 'string' && text.length > 0 && text.length <= 240 && !/[<>]/.test(text);

function validateSchedule(definition) {
    const schedule = definition.schedule;
    if (!schedule) return;
    const buildings = schedule.buildings;
    const phases = schedule.phases;
    if (!Array.isArray(buildings) || !Array.isArray(phases) || !phases.length || phases[0].at !== 0) throw new Error('Invalid NPC schedule: ' + definition.key);
    const keys = new Set(['outside']);
    for (const building of buildings) {
        if (!building.key || keys.has(building.key) || !plain(building.label) ||
            !point(building.entrance) || !point(building.exit) || !inside(building.entrance, definition.area) ||
            !building.area || !['x', 'y', 'width', 'height'].every(key => Number.isInteger(building.area[key])) ||
            building.area.width < 1 || building.area.height < 1 || !inside(building.exit, building.area)) throw new Error('Invalid NPC building: ' + definition.key);
        if (building.invitation !== undefined && !plain(building.invitation)) throw new Error('Invalid NPC invitation: ' + definition.key);
        if ((building.invitation || building.insideLanding !== undefined || building.outsideLanding !== undefined) &&
            (!point(building.insideLanding) || !point(building.outsideLanding) ||
                !inside(building.insideLanding, building.area) || !inside(building.outsideLanding, definition.area))) {
            throw new Error('Invalid NPC door landings: ' + definition.key);
        }
        if (building.lines) {
            for (const [type, lines] of Object.entries(building.lines)) {
                if (!['greeting', 'return', 'talk', 'hello', 'food', 'story', 'farewell'].includes(type) ||
                    !Array.isArray(lines) || !lines.length || !lines.every(line => DialogueFormat.isValid(line))) {
                    throw new Error('Invalid NPC visit dialogue: ' + definition.key);
                }
            }
        }
        keys.add(building.key);
    }
    for (const [i, phase] of phases.entries()) {
        const area = phase.location === 'outside' ? definition.area : buildings.find(b => b.key === phase.location)?.area;
        if (!Number.isFinite(phase.at) || phase.at < 0 || phase.at >= 24 || (i > 0 && phase.at <= phases[i - 1].at) ||
            !area || !['work', 'free-time', 'home', 'sleep'].includes(phase.key) || !plain(phase.activity) ||
            !plain(phase.label) || !phase.explanation || !DialogueFormat.isValid(phase.explanation) || !plain(phase.travelling) ||
            !Array.isArray(phase.route) || !phase.route.length || phase.route.some((p, index) => !point(p) || !inside(p, area) ||
                (p.chance !== undefined && (!index || !Number.isFinite(p.chance) || p.chance <= 0 || p.chance > 1)) ||
                !Number.isFinite(p.waitSeconds) || p.waitSeconds < 1 ||
                (p.line && !DialogueFormat.isValid(p.line)) || (p.activity && !plain(p.activity)) ||
                (p.sound && !['watersplash', 'honk', 'npc'].includes(p.sound)))) throw new Error('Invalid NPC schedule phase: ' + definition.key);
    }
}

function phaseAt(schedule, time) {
    const hour = ((time % WorldTime.duration) + WorldTime.duration) % WorldTime.duration / WorldTime.duration * 24;
    return schedule.phases.findLast(phase => phase.at <= hour);
}

// The clock selects an activity; movement still happens one tile at a time.
// A host can explicitly invite a routine through a collection entrance.
// The way back always has to be public and both landings must match the map.
class NpcSchedule {
    constructor(behavior, routine) {
        this.behavior = behavior;
        this.routine = routine;
        this.definition = routine.definition.schedule;
        this.room = 'outside';
        this.phase = null;
        this.override = null;
        this.buildings = new Map(this.definition.buildings.map(building => [building.key, building]));
        const doors = Object.values(behavior.world.map.doors || {});
        const publicDoor = door => door && !['tmap', 'tnft', 'titem', 'tquest', 'tlevel', 'tweapon_level', 'ttime_range', 'ttid', 'tcollection', 'tevent', 'thttp_redirect'].some(key => door[key] !== undefined);
        for (const building of this.buildings.values()) {
            const entrance = doors.find(d => same(d, building.entrance));
            const exit = doors.find(d => same(d, building.exit));
            const arrival = building.insideLanding || building.exit;
            const departure = building.outsideLanding || building.entrance;
            const allowed = building.invitation ?
                entrance?.tcollection === building.invitation && publicDoor({...entrance, tcollection: undefined}) :
                publicDoor(entrance);
            if (!allowed || !publicDoor(exit) || !same({x: entrance.tx, y: entrance.ty}, arrival) ||
                !same({x: exit.tx, y: exit.ty}, departure) ||
                !behavior.walkable(arrival, true) || !behavior.walkable(departure, true) ||
                !behavior.walkable(building.entrance, true) || !behavior.walkable(building.exit, true)) throw new Error('NPC schedule needs a public return door: ' + building.key);
            building.entryDoor = entrance;
            building.exitDoor = exit;
        }
        if (this.definition.phases.some(phase => phase.route.some(p => !behavior.walkable(p)))) throw new Error('Blocked NPC schedule waypoint: ' + routine.definition.key);
    }

    area() { return this.room === 'outside' ? this.routine.definition.area : this.buildings.get(this.room).area; }

    prepare(time) {
        const phase = phaseAt(this.definition, this.behavior.worldTime());
        const override = this.routine.scheduleOverride || null;
        if (phase !== this.phase || override !== this.override) {
            this.phase = phase;
            this.override = override;
            this.routine.path = [];
            this.routine.waypoint = 0;
            this.routine.nextStep = time;
            this.routine.blockedSince = 0;
        }
        const activity = override ? override.activity : phase.key;
        const location = override ? override.location : phase.label;
        this.behavior.state(this.routine, {schedule: activity, scheduleLocation: location});
    }

    destination() {
        const targetRoom = this.override ? 'outside' : this.phase.location;
        if (targetRoom !== this.room) {
            const leaving = this.room !== 'outside';
            const building = this.buildings.get(leaving ? this.room : targetRoom);
            if (leaving) return {...building.exit, portal: building.exitDoor, room: 'outside'};
            const entry = {...building.entrance, portal: building.entryDoor, room: targetRoom};
            // A player returning from an invited visit can occupy the only approach.
            // Walk to a free neighbour of that landing and use the same validated door.
            const landing = building.outsideLanding;
            if (building.invitation && entry.portal.tcollection === building.invitation &&
                Math.abs(entry.x - landing.x) + Math.abs(entry.y - landing.y) === 1 &&
                Object.values(this.behavior.world.players).some(player => same(player, landing)) &&
                this.behavior.walkable(landing) && !this.behavior.occupied(entry, this.routine.npc)) {
                entry.approach = landing;
            }
            return entry;
        }
        return (this.override ? this.routine.definition.route : this.phase.route)[this.routine.waypoint];
    }

    cross(destination) {
        let target = {x: destination.portal.tx, y: destination.portal.ty};
        if (!this.behavior.walkable(destination, true) || !this.behavior.walkable(target, true)) return false;
        if (this.behavior.occupied(target, this.routine.npc)) {
            const building = this.buildings.get(this.room === 'outside' ? destination.room : this.room);
            if (!building.invitation) return false;
            const area = destination.room === 'outside' ? this.routine.definition.area : building.area;
            target = [[1,0],[-1,0],[0,1],[0,-1]].map(([dx,dy]) => ({x: target.x + dx, y: target.y + dy}))
                .find(p => inside(p, area) && this.behavior.walkable(p) && !this.behavior.occupied(p, this.routine.npc));
            if (!target) return false;
        }
        this.behavior.move(this.routine, target, true);
        this.room = destination.room;
        return true;
    }

    visitLines() {return this.buildings.get(this.room)?.lines;}

    nextWaypoint() {
        const route = this.override ? this.routine.definition.route : this.phase.route;
        let index = (this.routine.waypoint + 1) % route.length;
        // Decide once per leg. Path retries keep their destination and the first stop always anchors the loop.
        while (index && route[index].chance !== undefined && Math.random() >= route[index].chance) {
            index = (index + 1) % route.length;
        }
        return index;
    }

    sleeping() { return !this.override && this.phase?.key === 'sleep' && this.room === this.phase.location; }
    travelActivity() { return this.override ? this.override.travelling : this.phase.travelling; }

    canReachOutside(destination) {
        if (this.room === 'outside') return this.behavior.findPath(this.routine, destination).length > 0 || same(this.routine.npc, destination);
        const building = this.buildings.get(this.room);
        return (same(this.routine.npc, building.exit) || this.behavior.findPath(this.routine, {...building.exit, portal: building.exitDoor}).length > 0) &&
            this.behavior.findPath(this.routine, destination, {start: building.outsideLanding || building.entrance, area: this.routine.definition.area}).length > 0;
    }

    describe() {
        const phase = this.phase || phaseAt(this.definition, this.behavior.worldTime());
        const current = this.override ? this.override.explanation :
            this.sleeping() ? 'You woke me, but I can spare a moment. ' + phase.explanation : phase.explanation;
        return current;
    }
}
module.exports = {NpcSchedule, validateSchedule, phaseAt};
