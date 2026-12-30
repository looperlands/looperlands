const ingredients = require('./burrwood-ingredients');
const entities = require('../../shared/js/mapmakerentities.json');

const Types = require('../../shared/js/gametypes');
const {contains} = require('../../shared/js/gameplayzones');
const {beneficial} = require('../../shared/js/burrwood-brewing');

// Opt in ordinary species explicitly. Boss tables can include the same
// provisions, and their summons sometimes reuse ordinary species.
const ordinary = new Set(['crustthief', 'sumpbeetle', 'rustmite', 'skipper', 'postmoth', 'galemoth',
    'snapper', 'fiddlefrond', 'thornbuck', 'lanternwing', 'quartzback', 'puffcap', 'prismray', 'cindertail', 'kilnclaw',
    'amberburrow', 'flarecoat', 'rifthorn']
    .map(id => entities.find(e => e.id === 'burrwood_' + id).kind));
const classStats = new Set(['hpRegen', 'meleeDamageTaken', 'meleeDamageDealt', 'rangedDamageDealt', 'attackRate', 'stealth', 'xp', 'hate']);

for (const name of ['rat', 'skeleton', 'goblin', 'ogre', 'spectre', 'deathknight', 'crab', 'snake', 'eye', 'bat',
    'slime', 'spider', 'redslime', 'cobcoblin', 'cobslimered', 'cobslimeyellow', 'cobslimeblue', 'cobslimepurple',
    'cobslimegreen', 'cobslimepink', 'cobslimecyan', 'cobslimemint', 'm88npoisonfrog1', 'm88npoisonfrog2',
    'm88npoisonfrog3', 'm88npoisonfrog4', 'm88npoisonfrog5']) {
    ordinary.add(Types.getKindFromString(name));
}
function eligible(mob) {
    return mob.kind != null && mob.parentId == null && ordinary.has(mob.kind);
}

function createEffects(world) {
    const drinks = new Map();
    const minigames = Object.values(world.map?.triggers || {}).filter(area => area.minigame);
    function competitive(player) {
        return player.beachRun || player.turtleRide || player.isPerforming?.() ||
            world.map?.pvpZones?.some(zone => contains(zone, player.x, player.y)) ||
            minigames.some(zone => contains(zone, player.x, player.y));
    }
    function active(player) {
        const drink = drinks.get(player);
        if (drink?.expiresAt > Date.now() && !player.isDead && !competitive(player)) return drink;
    }

    // Only scan live drinks, never the map's full entity list. The group's
    // entities already include the adjacent groups visible to this observer.
    function nearby(viewer) {
        const visible = world.groups?.[viewer.group]?.entities;
        if (!drinks.size || !visible) return;
        const room = world.map.getSceneAt?.(viewer.x, viewer.y)?.id;
        let actors;
        for (const player of drinks.keys()) {
            if (player === viewer || player.disconnected || visible[player.id] !== player ||
                world.map.getSceneAt?.(player.x, player.y)?.id !== room) continue;
            const drink = active(player);
            if (!drink) continue;
            actors ??= {};
            actors[player.id] = visuals(drink);
        }
        return actors;
    }

    // Only visual cues cross the observer boundary. The owner adds personal
    // foraging and fishing overlays separately.
    function visuals({fx, finish, startedAt, seconds, burst, secret}) {
        return {fx, startedAt, seconds, sky: secret === 'sky',
            finish: ['Overboil', 'Moonlit'].includes(finish) ? finish : undefined,
            costume: ['ghost', 'skipper'].includes(secret) ? secret : undefined,
            burst: burst && {x: burst.x, y: burst.y, at: burst.at - startedAt}};
    }

    function conflict(player, {stats, fatigue}) {
        if (competitive(player)) return 'Potions are disabled in PvP and minigames.';
        if (player.mapId !== 'burrwood' && stats.forageRadius &&
            !Object.entries(stats).some(([stat, value]) => stat !== 'forageRadius' && beneficial(stat, value))) {
            return 'This potion reveals plants only in Burrwood.';
        }
        if (fatigue && player.playerClassModifiers.isModiferActive('attackRate')) return 'Save this brew until your attack speed resets.';
        if (Object.keys(stats).some(stat => player.playerClassModifiers.isModiferActive(stat === 'targetWidth' ? 'fishing' : stat))) {
            return 'Wait for the overlapping effect to wear off.';
        }
    }

    function apply(player, brew, now) {
        // Recheck on each stat read so stepping into a match suspends an
        // existing potion without resetting its timers or unrelated modifiers.
        const enabled = context => context !== 'pvp' && !competitive(player);
        const duration = (brew.surge || brew.seconds) * 1000;
        for (const [stat, value] of Object.entries(brew.stats)) {
            if (value && classStats.has(stat)) player.playerClassModifiers.applyTemporaryModifierWithTimeout(stat, 1 + value / 100, duration, enabled);
        }
        const drink = {...brew, startedAt: now, expiresAt: now + brew.seconds * 1000};
        drinks.set(player, drink);
        setTimeout(() => {
            if (drinks.get(player) === drink) drinks.delete(player);
        }, brew.seconds * 1000).unref?.();
        if (brew.secret === 'bloom') {
            const bot = player.getBot();
            if (bot && !bot.isDead && Math.hypot(bot.x - player.x, bot.y - player.y) <= 6 &&
                !bot.playerClassModifiers.isModiferActive('hpRegen')) {
                bot.playerClassModifiers.applyTemporaryModifierWithTimeout('hpRegen', 2, duration, () => enabled() && !competitive(bot));
            }
        }
        if (brew.surge) {
            setTimeout(() => {
                if (drinks.get(player) !== drink || drink.expiresAt <= Date.now() || player.isDead || player.disconnected) return;
                drink.name = 'Kiln fatigue';
                drink.fx = 'soot';
                player.playerClassModifiers.applyTemporaryModifierWithTimeout('attackRate', 1 + brew.fatigue / 100,
                    drink.expiresAt - Date.now(), enabled);
            }, duration);
        }
    }

    function emptyDrop(player, mob, roll) {
        const brew = active(player);
        if (!brew?.stats.extraDrop || !eligible(mob) || Math.random() * 100 >= brew.stats.extraDrop) return;
        // Never redistribute the probability of currency, quest items or empty rolls.
        const bonus = roll();
        if (!bonus) return;
        const provision = player.mapId === 'burrwood'
            ? bonus.startsWith('burrwood_') && ingredients.get(bonus.slice(9))?.group === 'Loot'
            : Types.isHealingItem(Types.getKindFromString(bonus));
        if (provision) {
            brew.burst = {x: mob.x, y: mob.y, at: Date.now()};
            return bonus;
        }
    }

    function fishing(player, x, y, trait) {
        const brew = active(player);
        if (!brew?.stats.targetWidth) return;
        // Rod traits roll once per cast, after the rod is equipped. Keep either
        // bonus from stacking with its rod equivalent, preserving any penalty.
        const reroll = trait !== 'lucky' && Math.random() * 100 < (brew.stats.rareCatch || 0);
        if (reroll) brew.burst = {x, y, at: Date.now()};
        const width = trait === 'upper_hand' ? Math.min(0, brew.stats.targetWidth) : brew.stats.targetWidth;
        return {reroll, width: 1 + width / 100};
    }

    function hazardDamage(player, id, damage) {
        if (player.mapId !== 'burrwood' || !id.startsWith('orchard-vent-')) return damage;
        const ward = active(player)?.stats.lavaWard || 0;
        return Math.round(damage * (100 - ward) / 100);
    }

    function meleeHit(player, mob, damage) {
        const brew = active(player);
        if (!brew?.stats.reflect || !eligible(mob) || mob.isDead || mob.hitPoints <= 0 ||
            mob.target !== player.id || Math.max(Math.abs(mob.x - player.x), Math.abs(mob.y - player.y)) > 1) return;
        const amount = Math.max(1, Math.round(damage * brew.stats.reflect / 100));
        brew.burst = {x: player.x, y: player.y, at: Date.now()};
        mob.receiveDamage(amount, player.id);
        world.handleMobHate(mob.id, player.id, amount * player.playerClassModifiers.hate);
        world.handleHurtEntity(mob, player, amount);
    }

    function conflictsWithItem(player, effects) {
        const brew = active(player);
        return brew && effects?.some(effect => effect.type === 'modifier' &&
            (effect.stat === 'attackRate' && brew.fatigue ||
                (effect.stat === 'fishing' ? brew.stats.targetWidth : brew.stats[effect.stat])));
    }

    return {active, nearby, visuals, apply, conflict, emptyDrop, fishing, hazardDamage, meleeHit, conflictsWithItem};
}

module.exports = createEffects;
