// The East Works starts at the end of the east gallery. The six combat decks
// are independent of the quarantine, so a group can hunt while others solve.
const eastWorksStart = 79;
const halls = [
    {name:'Scrap Mill', x:104, y:23},
    {name:'Coil Works', x:146, y:23},
    {name:'Press Line', x:104, y:68},
    {name:'Prism Vault', x:146, y:68},
    {name:'Kiln Floor', x:104, y:112},
    {name:'Crown Forge', x:146, y:112}
];

function hallAt(x,y) {
    return halls.find(hall => Math.abs(x-hall.x)<=13 && Math.abs(y-hall.y)<=10);
}

function createDungeon(areas) {
    // MobArea respawns the same instance. Remember each defeated unit across
    // respawns, so a team can sweep a deck without racing its shortest timer.
    const patrols = halls.map(hall => {
        const units = areas.filter(area => hallAt(area.x,area.y)===hall).flatMap(area=>area.entities);
        return {hall,units,pending:new Set(units)};
    });
    // A repeat kill during the victory window belongs to the old sweep.
    // Wait for that patrol to come back before accepting a new defeat.
    const awaitingRespawn = new Set();
    let restartAt = 0;
    function tick(now) {
        if (restartAt && now<restartAt) return;
        if (restartAt) {
            for (const patrol of patrols) {
                patrol.pending = new Set(patrol.units);
                for (const mob of patrol.units) if (mob.isDead) awaitingRespawn.add(mob);
            }
            restartAt = 0;
        }
        let remaining = 0;
        for (const {pending} of patrols) {
            for (const mob of pending) {
                if (awaitingRespawn.has(mob)) {
                    if (!mob.isDead) awaitingRespawn.delete(mob);
                } else if (mob.isDead) pending.delete(mob);
            }
            remaining += pending.size;
        }
        if (!remaining) restartAt = now+90000;
    }

    function packet(player) {
        if (!player || player.x<eastWorksStart) return;
        const here = hallAt(player.x,player.y);
        const current = patrols.find(p=>p.hall===here);
        const next = patrols.find(p=>p.pending.size);
        return {
            cleared:patrols.map(p=>!p.pending.size),
            next:next && [next.hall.x+(next.hall.x<125 ? 12 : -12),next.hall.y],
            room:current && {
                name:here.name, number:halls.indexOf(here)+1, total:current.units.length,
                targets:Array.from(current.pending,mob=>[mob.spawningX,mob.spawningY])
            }
        };
    }

    return {tick, packet};
}

module.exports = {createDungeon, hallAt, eastWorksStart};
