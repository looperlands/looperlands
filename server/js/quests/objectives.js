// Declarative objective evaluation inside the existing quest/event consumer.
// Durable facts use the existing choice store; item ownership uses normal balances.
const dao = require('../dao');
const availability = require('../contentavailability');
const questState = require('./queststate');
const types = ['NPC_TALKED', 'KILL_MOB', 'LOOT_ITEM', 'CATCH_FISH', 'RELEASE_FISH', 'AREA_ENTERED', 'DELIVER_ITEM', 'TILE_ACTION', 'PHOTO_TAKEN'];
const flag = (q, o, count) => 'quest-progress:' + encodeURIComponent(q.id) + ':' + encodeURIComponent(o.id) + ':' + count;
const amount = o => o.amount ?? 1;
function validate(quest) {
    if (!quest.objectives) return;
    const ids = new Set();
    if (!Array.isArray(quest.objectives) || !quest.objectives.length) throw new Error('Quest objectives must be nonempty');
    for (const [index, o] of quest.objectives.entries()) {
        questState.validateRequiredChoices(o.requiredChoices);
        if (!o.id || ids.has(o.id) || !types.includes(o.eventType) || !Number.isInteger(amount(o)) || amount(o) < 1 || o.target === undefined ||
            (o.area && !['x', 'y', 'width', 'height'].every(key => Number.isInteger(o.area[key]))) ||
            (o.area && (o.area.width < 1 || o.area.height < 1)) || (o.eventType === 'RELEASE_FISH' && !o.area) ||
            (o.eventType === 'DELIVER_ITEM' && (index !== quest.objectives.length - 1 || quest.ordered === false || !o.recipient ||
                (o.recipient.npc === undefined && o.recipient.area === undefined)))) throw new Error('Invalid quest objective: ' + o.id);
        ids.add(o.id);
    }
}
function recordedCount(data, quest, objective) {
    const choices = new Set(data.choices || []);
    for (let n = amount(objective); n > 0; n--) if (choices.has(flag(quest, objective, n))) return n;
    return 0;
}
function progress(data, quest) {
    return quest.objectives.map(o => {
        const count = questState.hasChoices(data, o.requiredChoices) ? recordedCount(data, quest, o) : 0;
        return {...o, count, done: count >= amount(o)};
    });
}
function ready(data, quest) {
    return progress(data, quest).every(o => o.done && (o.eventType !== 'DELIVER_ITEM' || (data.items?.[o.target] || 0) >= amount(o)));
}
function recipientMatches(recipient, event) {
    return recipient.npc !== undefined ? event.eventType === 'NPC_TALKED' && Number(event.data.npc) === Number(recipient.npc) && (!recipient.npcKey || event.data.npcKey === recipient.npcKey) :
        event.eventType === 'AREA_ENTERED' && String(event.data.area?.name || event.data.area?.id) === String(recipient.area);
}
function inside(area, point) {
    return point && point.x >= area.x && point.y >= area.y && point.x < area.x + area.width && point.y < area.y + area.height;
}
function matches(o, event) {
    if (o.eventType === 'CATCH_FISH') return event.eventType === 'LOOT_ITEM' && event.data.source === 'catch' && event.data.kind === o.target;
    if (o.eventType === 'DELIVER_ITEM') return recipientMatches(o.recipient, event) && (event.playerCache.gameData.items?.[o.target] || 0) >= amount(o);
    if (o.eventType !== event.eventType) return false;
    switch (o.eventType) {
        case 'NPC_TALKED': return Number(event.data.npc) === Number(o.target) && (!o.npcKey || event.data.npcKey === o.npcKey);
        case 'AREA_ENTERED': return String(event.data.area?.name || event.data.area?.id) === String(o.target);
        case 'PHOTO_TAKEN': return event.data.photoTargets.has(o.target);
        case 'TILE_ACTION': return !event.data.activity?.failed && event.data.activity?.action === String(o.target) && (!o.stage || o.stage === event.data.activity.stage);
        case 'LOOT_ITEM': return (event.data.amount ?? 1) > 0 && Number(event.data.kind ?? event.data.item?.kind) === Number(o.target);
        case 'RELEASE_FISH': return !event.data.release && event.data.kind === o.target && inside(o.area, event.data.spot);
        case 'KILL_MOB': {
            const mob = event.data.mob;
            return mob?.kind === o.target && (!o.area || inside(o.area, mob));
        }
        default: return false;
    }
}
async function consume(quest, event, {now, registerChoice = (...args) => dao.registerChoice(...args)} = {}) {
    if (!availability.isAvailable(quest.availability, now)) return false;
    const objectives = progress(event.playerCache.gameData, quest);
    for (const o of objectives) {
        if (o.done) continue;
        if (event.data.allowedObjectives && !event.data.allowedObjectives[quest.id]?.includes(o.id)) continue;
        if (matches(o, event)) {
            const increment = o.eventType === 'TILE_ACTION' ? (o.countBy === 'quantity' ? event.data.activity.quantity ?? 1 : 1) :
                ['LOOT_ITEM', 'RELEASE_FISH'].includes(event.eventType) ? (event.data.amount ?? 1) : o.eventType === 'DELIVER_ITEM' ? amount(o) : 1;
            if (increment <= 0) continue;
            // A visit can precede the dialogue choice made during that visit.
            // Keep its durable count without rewriting a satisfied event target
            // while the choice blocks visible and ordered progression.
            const recorded = recordedCount(event.playerCache.gameData, quest, o);
            const next = Math.min(amount(o), recorded + increment);
            if (next === recorded) {
                if (quest.ordered !== false) break;
                continue;
            }
            const key = flag(quest, o, next);
            const response = await registerChoice(event.playerCache.nftId, key);
            if (response === undefined || response === false || response?.status === false) throw new Error('Could not save quest progress. Please try again.');
            const sessionId = event.data.player?.sessionId;
            const latest = event.data.cache?.get(sessionId);
            if (event.data.cache && !latest) return false;
            if (latest) event.playerCache.gameData = latest.gameData;
            event.playerCache.gameData.choices = [...new Set([...(event.playerCache.gameData.choices || []), key])];
            if (latest) event.data.cache.set(sessionId, {...latest, gameData: event.playerCache.gameData});
            if (o.eventType === 'RELEASE_FISH') {
                event.data.release = {quantity: next - recorded, count: next, amount: amount(o)};
            }
        }
        // Ordered objectives consume an event at most once. Future talks/kills
        // cannot be credited before the preceding task is completed.
        if (quest.ordered !== false) break;
    }
    return ready(event.playerCache.gameData, quest);
}
module.exports = {validate, progress, ready, consume, flag};
