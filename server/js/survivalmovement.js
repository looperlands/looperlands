const distance = (a,b) => Math.abs(a.x-b.x) + Math.abs(a.y-b.y);
const horizontal = [[1,0],[-1,0]], vertical = [[0,1],[0,-1]];
const horizontalFirst = [...horizontal,...vertical], verticalFirst = [...vertical,...horizontal];

function entryTile({lanes,area}, lane, open) {
    const [x,y] = lanes[lane];
    if (open(x,y)) return {x,y};
    const across = lane==='north' || lane==='south';
    const length = across ? area.width : area.height;
    for (let offset=1; offset<=Math.floor(length/2); offset++) {
        for (const delta of [offset,-offset]) {
            const tx = across ? x+delta : x;
            const ty = across ? y : y+delta;
            if (open(tx,ty)) return {x:tx,y:ty};
        }
    }
}

function pursuitStep(mob, target, open) {
    // Try direct steps first, then a short detour around a blocked tile.
    // Favour the longer axis so the next step continues past the blocker.
    const directions = Math.abs(mob.x-target.x)>=Math.abs(mob.y-target.y) ? horizontalFirst : verticalFirst;
    const startDistance = distance(mob,target);
    const queue = [{x:mob.x,y:mob.y,depth:0}];
    for (const tile of queue) {
        for (const [dx,dy] of directions) {
            const x = tile.x+dx, y = tile.y+dy;
            if (!open(x,y)) continue;
            const first = tile.first || {x,y};
            if (distance({x,y},target)<startDistance) return first;
            if (tile.depth<2) queue.push({x,y,first,depth:tile.depth+1});
        }
    }
}

module.exports = {distance, entryTile, pursuitStep};
