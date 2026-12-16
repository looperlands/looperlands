// The schedule starts at the market. Don't set the table while Tansy is
// still walking to the clubhouse, waiting at its door or crossing the room.
module.exports = {
    id: 'burrwood-supper',
    createScene(world) {
        let servedAt = null;
        return {
            tick() {
                const visitor = world.npcBehavior?.routines.get('burrwood-tansy');
                const schedule = visitor?.schedule;
                if (schedule?.room !== 'long-table' || schedule.phase?.location !== 'long-table' ||
                    schedule.override || world.entities[visitor.npc.id] !== visitor.npc) {
                    servedAt = null;
                    return;
                }
                // Her serving stops flank the runner on the north side.
                // Keep one timestamp across chats, circuits and new arrivals.
                const {x, y} = visitor.npc;
                if (servedAt === null && y === 757 && x >= 44 && x <= 47) {
                    servedAt = world.npcBehavior.worldTime();
                }
            },
            packet(player) {
                if (!player || world.map.getSceneAt?.(player.x, player.y)?.id !== 599) return;
                return {rendererExtensions: [{id: 'burrwood-supper', script: 'burrwood-supper-worker.js',
                    data: {servedAt}}]};
            }
        };
    }
};
