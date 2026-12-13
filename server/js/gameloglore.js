// The useful part of a game-log line always comes first. Flavor is earned by
// server events, not invented from player chat or sent as a second message.
const fishNotes = new Map([
    ['oafish5', 'It has already been named a person of interest.'],
    ['oafish6', 'The ledger requests a recount.'],
    ['oafish7', 'It insists the hook was part of the act.'],
    ['oafish10', 'The night clerk refuses to open the shell.'],
    ['oafish11', 'The guild asks that you return its travel diary.'],
    ['oafish12', 'Half of the guild says it does not exist. The bucket disagrees.'],
    ['oafish15', 'The guild tried to draw it. The drawing curled up.'],
    ['oafish18', 'It has requested that its testimony remain off the record.'],
    ['oafish21', 'The guild will not be granting it a wish.'],
    ['oafish23', 'Nobody saw it coming. It would like that noted.'],
    ['oafish25', 'The guild requests a sketch, not a description involving “very blue.”'],
    ['oafish26', 'The guild asked it for predictions. It predicted a bucket.'],
    ['oafish27', '“We would rather not discuss it,” says the ledger.'],
]);

const watchReports = new Map([
    ['bat', 'Suspect still at large. Last seen upside down.'],
    ['ogre', 'Suspect large. Description ends there.'],
    ['cobogre', 'Suspect large. Description ends there.'],
    ['rat', 'Suspect fled the scene at ankle height.'],
    ['skeleton', 'Suspect gave an unusually complete description of its ribs.'],
]);

const joinNotes = new Map([
    ['main', ['The Town Watch marks another traveller on the roll.', 'A new name on the Town Watch’s rounds.']],
    ['duckville', ['Duckville’s docks have a visitor.', 'The ducks have declined to comment.']],
    ['m88n2', ['Another Looper arrives at the docks.', 'One more traveller on the reef.']],
]);
const milestones = new Map([
    [5, 'The Town Watch upgrades the report from “probably fine” to “promising.”'],
    [10, 'The Town Watch would like the training sword back. Any condition.'],
    [25, 'The Town Watch asks that all future heroics be filed in triplicate.'],
    [50, 'The Town Watch has run out of small medals.'],
    [100, 'The Town Watch has had to start a second ledger.'],
]);

const caseLifetime = 10 * 60_000;
const fishInterval = 45_000;
const joinInterval = 3 * 60_000;

function safeName(value) {
    const clean = Array.from((typeof value === 'string' ? value : '')
        .replace(/[\p{Cc}\p{Cf}]/gu, ' ').replace(/\s+/gu, ' ').trim()).slice(0, 100).join('');
    return clean.replace(/[\\`*_~|<>&\[\]@]/gu, '\\$&');
}

// The original factual line remains the dedupe key even when the flavor varies.
const line = (base, flavor) => [flavor ? base + '  _' + flavor + '_' : base, base];

function createGameLog(now = Date.now) {
    const fisherNotes = new WeakMap(), cases = new WeakMap(), closedAt = new WeakMap(), arrivals = new Map();

    function join(player, mapId) {
        const base = `👋 **${safeName(player.name) || 'Player'}** joined the game.`;
        const notes = joinNotes.get(mapId), at = now();
        const previous = arrivals.get(mapId);
        if (!notes || at - (previous?.at ?? -Infinity) < joinInterval) return line(base);
        const index = ((previous?.index ?? -1) + 1) % notes.length;
        arrivals.set(mapId, {at, index});
        return line(base, notes[index]);
    }

    function fish(player, catchInfo) {
        const {id, name, quantity, lakeLevel, rarity} = catchInfo;
        const base = `🐟 **${safeName(player.name) || 'Player'}** caught *${safeName(name) || 'a fish'}!*${quantity === 2 ? ' **[x2]**' : ''} (Lake Level ${lakeLevel})`;
        const at = now();
        if (at - (fisherNotes.get(player) ?? -Infinity) < fishInterval) return line(base);
        const note = fishNotes.get(id) || (quantity === 2 ? 'The guild is charging the bucket double rent.' :
            rarity === 'legendary' ? 'The guild is clearing its best page for this one.' : null);
        if (!note) return line(base);
        fisherNotes.set(player, at);
        return line(base, 'Fishing Guild: ' + note);
    }

    function death(player, {kind, name, type}) {
        cases.delete(player);
        const who = safeName(player.name) || 'Player', killer = safeName(name) || 'an unknown foe';
        if (type === 'pvp') return line(`💀 **${who}** ganked by **${killer}**.`);
        const base = `💀 **${who}** killed by *${killer}*.`;
        if (type !== 'mob' || !watchReports.has(kind)) return line(base);
        cases.set(player, {kind, mapId: player.mapId, at: now(), levelNoted: false});
        return line(base, 'Town Watch: ' + watchReports.get(kind));
    }

    function openCase(player) {
        const report = cases.get(player);
        if (report && (report.mapId !== player.mapId || now() - report.at >= caseLifetime)) {
            cases.delete(player);
            return null;
        }
        return report;
    }

    function level(player, value) {
        const base = `💪 **${safeName(player.name) || 'Player'}** advanced to level ${value}`;
        const report = openCase(player);
        if (report && !report.levelNoted && (report.kind === 'ogre' || report.kind === 'cobogre')) {
            report.levelNoted = true;
            return line(base, 'Town Watch: progress noted after the ogre encounter.');
        }
        return line(base, milestones.get(value));
    }

    function comeback(player, kind, getName) {
        const report = openCase(player);
        if (!report || report.kind !== kind) return null;
        cases.delete(player);
        const at = now();
        if (at - (closedAt.get(player) ?? -Infinity) < caseLifetime) return null;
        closedAt.set(player, at);
        return line(`📜 **Town Watch update:** ${safeName(player.name) || 'Player'} defeated the same kind of foe that took them down (*${safeName(getName()) || 'unknown foe'}*). Case closed.`);
    }

    return {join, fish, death, level, comeback};
}

module.exports = {...createGameLog(), createGameLog};
