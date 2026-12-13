define(['../../shared/js/gametypes'], function () {
    // Lunaria's surface, then the lab and both floors of the Infinity Boulevard homes.
    // The rest of these two maps includes beaches, islands and underwater scenes.
    const scenes = {
        m88n2: new Set([1971]),
        m88n: new Set([1924, 1871, 1879, 1922, 1923, 1939, 1940]),
    };
    const saucers = [Types.Entities.M88NUFO1, Types.Entities.M88NUFO2, Types.Entities.M88NUFO3, Types.Entities.M88NUFO4];
    // World Tour: about 26 frames at 30 fps, just under a 16px tile at the apex.
    const duration = 860, peak = 14;

    return function lunarMotion(map, actor, time, previous) {
        const areas = scenes[map?.mapId];
        if (!areas || actor.isDead || actor.isDying || actor.surfPose || actor.pixelDissolve || actor.isVisible?.() === false) return;
        const saucer = saucers.indexOf(actor.kind);
        if (saucer < 0 && !Types.isPlayer(actor.kind)) return;
        const scene = map.getCurrentScene(actor);
        if (!areas.has(Number(scene?.id))) return;

        if (saucer >= 0) {
            const phase = time * 2 * Math.PI / 1000 + saucer * Math.PI / 2;
            return {time, hover: true, height: Math.round(8 + 7 * Math.sin(phase))};
        }

        // Keep a single flight across tiles and turns. Never carry it through a warp or tab suspension.
        const moving = actor.isMoving() && !actor.combatMovementHeld;
        const continuing = previous?.start != null && previous.scene === scene && time >= previous.time && time - previous.time <= 250 &&
            Math.hypot(actor.x - previous.x, actor.y - previous.y) <= 48;
        if (!moving && !continuing) return;
        let start = continuing ? previous.start : time;
        let elapsed = time - start;
        const landed = elapsed >= duration;
        if (landed) {
            elapsed %= duration;
            start = moving ? time - elapsed : null;
        } else if (!moving && elapsed < duration / 2) {
            // On a short tap, descend from the current height instead of rising in place.
            elapsed = duration - elapsed;
            start = time - elapsed;
        }
        const t = elapsed / duration;
        const height = landed ? 0 : Math.round(4 * peak * t * (1 - t));
        return {time, scene, start, x: actor.x, y: actor.y, height, landed};
    };
});
