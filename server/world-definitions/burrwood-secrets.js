const Types = require('../../shared/js/gametypes');
const DialogueReplies = require('../../shared/js/dialoguereplies');
const {flag, publicEntryId} = require('../js/fieldguidecatalog');
const {npcForPlayer} = require('../js/npcinteraction');
const {completed, hasChoices} = require('../js/quests/queststate');
const {placements} = require('../../tools/tiles/burrwood.json');
const {passages, near} = require('./burrwood-passages');
const {stories, residentStories} = require('./burrwood-mysteries');

// Intermediate clues are private, durable facts. Only the final fact reveals
// an answer, and none of these count towards the ordinary collection.
const mysteries = stories.map(({id, title, hint, answer, steps}) => {
    const key = 'burrwood-mystery-' + id;
    const complete = flag(key, 'completed');
    return {title, hint, answer, complete, steps: steps.map((step, index) => {
        const route = step.room && passages.find(p => p.id === step.room);
        const fact = index === steps.length - 1 ? complete : flag(key + '-' + index, 'discovered');
        return {...step, action: route?.entrance || step.action, route, fact, token: publicEntryId(fact)};
    })};
});
const shelf = mysteries.flatMap(m => m.steps).find(step => step.room === 'stars');

// These readings reflect the visitor's story without adding Field Guide facts.
function riverReading(action, data) {
    if (action === 'knockPipe' && completed(data, 'BURR_LOCKS')) {
        return {text: 'The rattle is gone. No echo. No dripping. Pea has chalked a tiny tick beside each of the two new washers.'};
    }
    if (!completed(data, 'BURR_RUN')) return {};
    if (action === 'lookRescueKit') {
        return {text: 'A new note in Rudder’s hand reads, “Twelve tails accounted for. If you have my pin, take the east ladder. Leave the wet rope out to dry.”'};
    }
    if (action === 'lookRiverBottle') {
        return hasChoices(data, ['burr:boat']) ?
            {drawing: 'sail', text: 'Minnow drew a boat with a postage stamp for a sail. In tiny letters along the keel, “Special delivery. All twelve of us.”'} :
            {drawing: 'swim', text: 'Twelve little fish swim across the paper. The one in front has signed her name in bubbles. Minnow.'};
    }
    return {};
}

// Return the next eligible interaction, or let a player reread an earlier
// clue. A later question at the same NPC takes precedence over a recap.
function available(mystery, facts, matches) {
    let previous;
    for (const step of mystery.steps) {
        if (!facts.has(step.fact)) return matches(step) ? step : previous;
        if (matches(step)) previous = step;
    }
    return previous;
}

class Mysteries {
    constructor(world) {
        this.world = world;
        this.guide = world.server?.fieldGuide;
        this.offers = new WeakMap();
    }

    list(facts, choices = []) {
        const entry = ({title, hint, answer}, solved) => solved ? {title, answer} : {title, hint};
        return [
            ...mysteries.map(story => entry(story, facts.has(story.complete))),
            ...residentStories.map(story => entry(story, choices.includes(story.choice)))
        ];
    }

    packet(player) {
        if (!player || this.world.map.getSceneAt?.(player.x, player.y)?.id !== 599) return;
        const facts = this.world.server.cache.get(player.sessionId)?.gameData?.fieldGuide;
        return {rendererExtensions: [{id: 'burrwood-shelf', script: 'burrwood-shelf-worker.js',
            data: {open: !!facts?.includes(shelf.fact)}}]};
    }

    dialogue(player, npc, node, recordedChoices = []) {
        this.offers.delete(player);
        const resolved = residentStories.find(story => recordedChoices.includes(story.choice));
        if (resolved) node = {...node, solved: resolved.title};
        const name = Types.getKindAsString(npc.kind);
        if (node.quest || node.questCompleted || !node.text) return node;
        const group = name === 'burrwood_mallow' ? 'hello' : node.replyGroup;
        if (group !== 'hello' && group !== 'story') return node;
        const session = this.guide.context(player.sessionId)?.session;
        if (!session) return node;
        const facts = this.guide.facts(session);
        const options = [], unheard = [];
        for (const mystery of mysteries) {
            if (facts.has(mystery.complete)) continue;
            const step = available(mystery, facts, row => row.npc === name);
            if (!step) continue;
            const option = {text: step.option, goto: 'mystery-' + step.token};
            const parent = step === mystery.steps[0] ? 'story' : 'hello';
            if (group === parent) options.push(option);
            else if (parent === 'story' && !facts.has(step.fact)) {
                unheard.push(DialogueReplies.fingerprint(DialogueReplies.key(parent, option)));
            }
        }
        // A previously exhausted story now has a new branch. Use the same
        // private reply fingerprints as the regular conversation tree.
        if (unheard.length) node.options = node.options.map(option => option.goto === 'story' ?
            {...option, requiredReplies: [...(option.requiredReplies || []), ...unheard]} : option);
        if (!options.length) return node;
        this.offers.set(player, {npc, options});
        return {...node, options: [...(node.options || []), ...options]};
    }

    async reply(player, npc, choice) {
        const offer = this.offers.get(player);
        this.offers.delete(player);
        if (offer?.npc !== npc || !offer.options.some(o => o.goto === choice)) return;
        const name = Types.getKindAsString(npc.kind);
        return this.interact(player, () => npcForPlayer(this.world, player, npc.kind, npc.id) === npc,
            row => row.npc === name && 'mystery-' + row.token === choice);
    }

    async inspect(player, {x, y, choice}) {
        if (!Number.isInteger(x) || !Number.isInteger(y)) return;
        const tile = placements.find(p => p.x === x && p.y === y);
        if (!tile || !near(player, tile)) return;
        const doors = this.world.scenes.get('collection-doors').passages;
        const exit = passages.find(p => p.exit === tile.action);
        // Returning is always free, even when progress storage is offline.
        if (exit) {
            const destination = doors.leave(player, exit);
            return destination && {destination, leaving: true};
        }
        if (!mysteries.some(m => m.steps.some(step => step.action === tile.action))) {
            return riverReading(tile.action, this.guide.context(player.sessionId)?.session.gameData);
        }
        return this.interact(player, () => near(player, tile), row => row.action === tile.action, choice);
    }

    async interact(player, inReach, matches, choice) {
        const {guide} = this;
        const current = () => {
            const context = guide.context(player.sessionId);
            if (!guide.closing && context?.player === player && !player.isDead && !player.disconnected) return context.session;
        };
        const initial = current();
        if (!initial || !inReach()) return;
        if (!initial.f2p && !initial.fieldGuideLoaded) await guide.reconcile(player);
        return guide.serial(player, async () => {
            const session = current();
            if (!session || !inReach()) return;
            const facts = guide.facts(session);
            for (const mystery of mysteries) {
                const step = available(mystery, facts, matches);
                if (!step) continue;
                const known = facts.has(step.fact);
                if (step.route && known && choice === 'enter') {
                    const destination = this.world.scenes.get('collection-doors').passages.enter(player, step.route);
                    return destination && {destination};
                }
                if (step.choice && !known && choice === undefined) return {choice: step.choice, token: step.token};
                if (choice !== undefined && (!step.choice || choice !== step.token)) return;
                const result = {text: step.text};
                if (step.route) result.enter = true;
                if (!known) {
                    const saved = await guide.save(player, [step.fact], session);
                    // The interaction was in reach when committed. Walking away during the write
                    // must not lose the one-time reveal. Entering still needs a fresh grant.
                    if (!current()) return;
                    if (saved.includes(mystery.complete)) result.solved = mystery.title;
                    else if (step.route && saved.includes(step.fact)) result.passageDiscovered = true;
                }
                return result;
            }
            return choice === undefined ? {} : undefined;
        });
    }
}

function installHttp(app, {fieldGuide}) {
    app.post('/session/:sessionId/inspect', async (req, res) => {
        const player = fieldGuide.context(req.params.sessionId)?.player;
        const scene = player?.server.scenes?.get('mysteries');
        if (!scene || player.isDead || player.disconnected) return res.sendStatus(409);
        try {
            const result = await scene.inspect(player, req.body || {});
            return result ? res.json(result) : res.sendStatus(409);
        } catch (error) {
            console.error('[mysteries] Unable to inspect:', error.message);
            return res.sendStatus(503);
        }
    });
}

module.exports = {id: 'mysteries', createScene: world => new Mysteries(world), installHttp};
