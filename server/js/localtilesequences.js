const crypto = require('crypto');
const Builder = require('./localtilebuilder');
const Templates = require('../../shared/js/interactiontemplates');
const Types = require('../../shared/js/gametypes');
const quests = require('./quests/quests');

// Personal deposits with no staged artwork regrow from a timestamp alone.
function personalDeposit(action) {
    if (action.scope !== 'player' || action.interaction?.template !== 'resource' || action.repeat !== 'cooldown' ||
        action.initialTile || action.stages.length !== 1) return false;
    const [step] = action.stages;
    return !step.tile && !step.next && !step.trigger && !step.xp && !step.costs.length && step.successChance === 1;
}

// Repository-authored interactions use the selected provider for atomic state and inventory writes.
class LocalTileSequences {
    constructor(cache, platform, options = {}) {
        this.cache = cache;
        this.platform = platform;
        this.dao = options.dao || require('./dao');
        this.now = options.now || Date.now;
        this.random = options.random || Math.random;
        this.root = options.root || require('path').resolve(__dirname, '../..');
        this.pending = new WeakMap();
        this.ticking = new WeakSet();
        this.nextTick = new WeakMap();
        this.definitions = {};
        for (const id of Builder.maps(this.root)) {
            this.definitions[id] = Object.fromEntries(Object.entries(Builder.definitions(this.root, id)).filter(([, a]) => a.type === 'sequence'));
        }
        this.stageDefinitions = this.definitions;
    }

    resolve(map, tile, nftId) {
        if (!Number.isInteger(tile?.gridX) || !Number.isInteger(tile?.gridY)) return null;
        const name = Builder.actionAt(this.root, map, tile.gridX, tile.gridY);
        return this.placement(map, name, tile.gridX, tile.gridY, nftId);
    }

    placement(map, name, x, y, nftId) {
        const definition = this.definitions[map]?.[name];
        if (!definition) return null;
        const action = Builder.withAppearance(definition, map);
        const signature = Builder.hash(action.interaction ? Templates.runtimeDefinition(action) : action);
        return {map, name, action, x, y, signature, owner: action.scope === 'player' ? nftId : undefined};
    }

    handles(map, tile) {return !!this.resolve(map, tile);}
    player(world, nftId) {return Object.values(world.players || {}).find(p => p.nftId === nftId);}
    stage(r, state) {return r.action.stages.find(s => s.id === (state.stage === undefined ? r.action.start : state.stage));}
    key(r) {return JSON.stringify([r.x, r.y, r.signature, r.owner]);}

    observe(world, r, state) {
        // Scene art uses readyAt directly. Check the revision when the player next interacts.
        if (personalDeposit(r.action)) return;
        if (!this.pending.has(world)) this.pending.set(world, new Map());
        const pending = this.pending.get(world);
        if (r.action.interaction && r.action.repeat === 'cooldown' && state.stage === null && state.readyAt) pending.set(this.key(r), {r, state});
        else pending.delete(this.key(r));
    }

    async state(r, world, player = r.owner && this.player(world, r.owner)) {
        // A free character has a session inventory. Personal claims must
        // never be read from or charged to the underlying shared avatar.
        if (r.owner && personalDeposit(r.action)) {
            const session = this.cache.get(player?.sessionId);
            if (session?.f2p) {
                const deposit = JSON.stringify([r.map, r.x, r.y, r.signature]);
                const claimed = session.gameData.gatheredTiles?.[deposit];
                if (claimed?.readyAt > this.now()) return claimed;
                return {revision: claimed?.revision || 0, deposit};
            }
        }
        if (r.owner && r.action.repeat === 'once' && r.action.interaction?.template === 'chest') {
            const session = this.cache.get(player?.sessionId);
            const [step] = r.action.stages;
            if (session?.f2p && r.action.stages.length === 1 && !step.next && !step.trigger && !step.xp && step.successChance === 1) {
                const chest = JSON.stringify([r.map, r.x, r.y, r.signature]);
                const claimed = session.gameData.openedChests?.[chest];
                return claimed || {revision: 0, chest};
            }
        }
        let state = await this.platform.getTileSequenceState(r.map, r.x, r.y, r.signature, r.owner);
        // A moved playtest reward may already have been claimed. Reuse only completion,
        // never the old artwork, effects or partial progress.
        const previous = r.action.interaction?.previousPlacement;
        if (this.platform.localPlaytest && previous && r.owner && r.action.repeat === 'once' && !state.revision) {
            const prior = await this.platform.getTileSequenceState(r.map, previous.x, previous.y, previous.signature, r.owner);
            if (prior.stage === null) state = {revision: prior.revision, stage: null, tile: 0};
        }
        if (r.action.interaction && r.action.repeat === 'cooldown' && state.stage === null && state.readyAt && state.readyAt <= this.now()) {
            try {
                state = await this.platform.resetTileSequence({mapId: r.map, ...r, expectedRevision: state.revision,
                    now: this.now(), stage: r.action.start, tile: r.action.initialTile || 0});
                if (!personalDeposit(r.action)) this.publish(world, r, state, player);
            } catch (error) {
                if (error.code !== 'tile_changed') throw error;
                state = await this.platform.getTileSequenceState(r.map, r.x, r.y, r.signature, r.owner);
            }
        }
        this.observe(world, r, state);
        return state;
    }

    async findCurrentStage(nftId, map, tile, world, player = this.player(world, nftId)) {
        const r = this.resolve(map, tile, nftId);
        if (!r) return null;
        const state = await this.state(r, world, player), s = this.stage(r, state);
        if (r.owner) this.publish(world, r, state, player);
        const remaining = Math.max(0, (state.readyAt || 0) - this.now());
        if (remaining && personalDeposit(r.action)) {
            const seconds = Math.ceil(remaining / 1000);
            const time = seconds < 60 ? seconds + 's' : Math.ceil(seconds / 60) + ' min';
            return {key: 'cooldown', name: r.action.name + ' · ' + time, waiting: true,
                message: r.action.name + ' grows back in ' + time + '.', revision: state.revision};
        }
        if (remaining) return {key: s?.id || 'cooldown', name: 'Ready in ' + Math.ceil(remaining / 1000) + ' seconds', waiting: true,
            message: 'This interaction is ready again in ' + Math.ceil(remaining / 1000) + ' seconds.', revision: state.revision};
        if (!s) {
            const done = {key: 'done', name: r.action.completedName || 'Completed', waiting: true, revision: state.revision};
            // Reopening a letter is a read, so it cannot replay its quest event or rewards.
            if (r.action.interaction?.readable) return {...done, readingTitle: r.action.name, message: r.action.stages[0].message};
            return {...done, message: 'This interaction is complete.'};
        }
        const session = this.cache.get(player?.sessionId), hasTool = !s.tool || (session?.gameData?.items?.[s.tool] || 0) > 0;
        return {key: s.id, name: s.name, duration: s.duration, playAnimation: s.duration > 0,
            requirements: {level: s.level, ...(s.tool ? {tool: Types.getKindAsString(Number(s.tool)).toUpperCase()} : {})}, hasTool, revision: state.revision};
    }

    async executeStage(nftId, map, tile, item, world, expectedStage, expectedRevision, player = this.player(world, nftId)) {
        const fail = message => ({success: false, message}), r = this.resolve(map, tile, nftId);
        if (!r) return fail('No interaction is placed here.');
        const state = await this.state(r, world, player), s = this.stage(r, state);
        const session = this.cache.get(player?.sessionId);
        if (!player?.hasEnteredGame || player.disconnected || player.isDead || player.nftId !== nftId ||
            session?.nftId !== nftId || session.mapId !== map || Math.max(Math.abs(player.x - r.x), Math.abs(player.y - r.y)) > 1) {
            return fail('Move next to this tile.');
        }
        if (!s || expectedStage !== s.id || expectedRevision !== state.revision) return fail('This interaction changed. Try again.');
        if ((state.readyAt || 0) > this.now()) return fail('This interaction is not ready yet.');
        if (player.getLevel() < s.level) return fail('You need level ' + s.level + '.');
        if (s.quest && !quests.hasCompletedQuest(s.quest, session)) return fail('Complete quest ' + s.quest + ' first.');
        const requiredItems = Templates.requiredItems(s);
        if (requiredItems.some(row => (session.gameData?.items?.[row.item] || 0) < row.quantity)) return fail('You do not have the required tool or items.');
        const success = this.random() < s.successChance;
        let stage = success ? s.next : (s.failureNext || s.id);
        const completed = success && !stage;
        if (completed && r.action.repeat === 'immediate') stage = r.action.start;
        const next = r.action.stages.find(n => n.id === stage);
        const cooldown = completed && r.action.repeat === 'cooldown' ? r.action.cooldownSeconds : (next?.waitSeconds || 0);
        const items = [...s.costs.map(c => ({item: String(c.item), amount: -c.amount})), ...(success ? s.rewards.map(c => ({item: String(c.item), amount: c.amount})) : [])];
        const requestId = crypto.createHash('sha256').update(JSON.stringify([nftId, map, r.x, r.y, r.signature, r.owner, state.revision])).digest('hex');
        const effects = {...state.effects};
        if (success && s.trigger) {
            const active = Object.hasOwn(effects, s.trigger) ? effects[s.trigger] : world.checkTriggerActive(s.trigger);
            Object.defineProperty(effects, s.trigger, {value: s.triggerMode === 'toggle' ? !active : s.triggerMode !== 'deactivate', enumerable: true, writable: true});
        }
        if (state.chest || state.deposit) {
            // Validate and commit without yielding between checking and recording the claim.
            const data = session.gameData;
            const claims = state.chest ? (data.openedChests ||= {}) : (data.gatheredTiles ||= {});
            const key = state.chest || state.deposit;
            if ((claims[key]?.revision || 0) !== state.revision) return fail('This interaction changed. Try again.');
            const done = {revision: state.revision + 1, stage: null, tile: s.tile};
            if (state.deposit) done.readyAt = this.now() + cooldown * 1000;
            for (const {item, amount} of items) data.items[item] = (data.items[item] || 0) + amount;
            claims[key] = done;
            this.cache.set(player.sessionId, session);
            try {this.publish(world, r, done, player);} catch (error) {console.error('Interaction update failed:', error.message);}
            return this.result(world, player, r, s, success);
        }
        let receipt;
        try {
            receipt = await this.dao.commitTileSequence({requestId, nftId, owner: r.owner, mapId: map, x: r.x, y: r.y, signature: r.signature,
                expectedRevision: state.revision, stage: stage || null, readyAt: cooldown ? this.now() + cooldown * 1000 : 0,
                tile: success ? s.tile : (state.tile ?? r.action.initialTile ?? 0), items, xp: success ? s.xp : 0, requiredItems, success, effects});
        } catch (error) {return fail(error.code === 'tile_changed' ? 'This tile changed. Try again.' : 'The action could not commit. Check your items and retry.');}
        for (const key of this.cache.keys()) {
            const data = this.cache.get(key);
            if (data?.nftId === nftId && (!data.f2p || key === player.sessionId)) {data.gameData.items = {...data.gameData.items, ...receipt.quantities}; this.cache.set(key, data);}
        }
        // A replay may be the first reply received after a lost response.
        this.published ||= new Set();
        if (this.published.has(requestId)) return {success: true, message: 'This action already completed. Refresh the tile.'};
        this.published.add(requestId);
        if (this.published.size > 10000) this.published.delete(this.published.values().next().value);
        const committedSuccess = receipt.success ?? success;
        this.observe(world, r, receipt.state);
        // A presentation failure must never turn a committed inventory receipt into a failed action.
        try {await player.applyPersistedExperience?.(receipt.xp); this.publish(world, r, receipt.state, player); this.applyEffects(world, receipt.state);}
        catch (error) {console.error('Committed interaction publication failed:', error.message);}
        return this.result(world, player, r, s, committedSuccess);
    }

    result(world, player, r, s, committedSuccess) {
        const message = committedSuccess ? (s.message || s.name + ' complete.') : (s.failureMessage || 'The attempt failed. Try again.');
        const readable = committedSuccess && r.action.interaction?.readable;
        if (!readable) world.sendNotifications(player, message, false);
        // Only a committed award gets an item card. A later reading returns just the text.
        const reward = readable && s.rewards.length === 1 ? s.rewards[0] : null;
        return {success: true, message, ...(readable && {readingTitle: r.action.name}), ...(reward && {reward}),
            activity: {action: r.name, stage: s.id, target: r.name,
                quantity: r.action.interaction ? s.rewards.reduce((sum, row) => sum + row.amount, 0) : 1, x: r.x, y: r.y, failed: !committedSuccess}};
    }

    applyEffects(world, state) {
        for (const [trigger, active] of Object.entries(state.effects || {})) {
            if (!!world.checkTriggerActive(trigger) !== active) world[active ? 'activateTrigger' : 'deactivateTrigger'](trigger);
        }
    }

    publish(world, r, state, player = r.owner && this.player(world, r.owner)) {
        const tile = state.tile ?? r.action.initialTile ?? 0;
        // The artwork picker stores Tiled IDs (1-based); the game renderer uses 0-based IDs.
        // Keep legacy sequences in their existing renderer convention.
        const renderTile = r.action.interaction ? tile - 1 : tile;
        if (r.action.scope === 'player') {
            if (player) {
                if (r.action.interaction?.template === 'resource') {
                    world.scenes?.event?.(player, 'TILE_STATE', {action: r.name, x: r.x, y: r.y, readyAt: state.readyAt || 0});
                    if (personalDeposit(r.action)) return;
                }
                const Messages = require('./message');
                const update = {x: r.x, y: r.y, ...(tile ? {tile: renderTile, stage: 0} : {clear: true})};
                if (Builder.collectible(r.action) && (state.stage === null || (r.action.repeat === 'immediate' && state.revision > 0))) {
                    update.reading = {title: r.action.name, text: r.action.stages[0].message};
                }
                world.pushToPlayer(player, new Messages.TileStage(update));
            }
        } else if (tile) world.placeStagedTile(r.x, r.y, renderTile, 0);
        else world.clearStagedTile(r.x, r.y);
    }

    async hydrate(map, world, nftId, player = nftId && this.player(world, nftId)) {
        const groups = new Map();
        const bulk = player && this.platform.getTileSequenceCooldowns && !this.cache.get(player.sessionId)?.f2p;
        for (const p of Builder.document(this.root, map).placements) {
            const action = this.definitions[map]?.[p.action];
            if (!action || (action.scope === 'player') !== !!nftId) continue;
            for (let y = p.y; y < p.y + p.height; y++) for (let x = p.x; x < p.x + p.width; x++) {
                const r = this.placement(map, p.action, x, y, nftId);
                const deposit = personalDeposit(r.action);
                if (bulk && deposit) {
                    if (!groups.has(r.signature)) groups.set(r.signature, new Map());
                    groups.get(r.signature).set(x + '.' + y, r);
                    continue;
                }
                const state = await this.state(r, world, player);
                if (deposit && !(state.readyAt > this.now())) continue;
                this.publish(world, r, state, player);
                if (!nftId) this.applyEffects(world, state);
            }
        }
        await Promise.all([...groups].map(async ([signature, sites]) => {
            const depleted = await this.platform.getTileSequenceCooldowns(map, signature, nftId);
            for (const state of depleted) {
                const r = sites.get(state.x + '.' + state.y);
                if (r && state.readyAt > this.now()) this.publish(world, r, state, player);
            }
        }));
    }

    loadPersistedPlots(map, world) {return this.hydrate(map, world);}
    loadPlayerStates(map, world, nftId, player) {return this.hydrate(map, world, nftId, player);}

    async tick(world) {
        if (this.ticking.has(world) || (this.nextTick.get(world) || 0) > this.now()) return;
        this.nextTick.set(world, this.now() + 1000);
        this.ticking.add(world);
        try {
            for (const {r, state} of this.pending.get(world)?.values() || []) {
                if (state.readyAt <= this.now()) await this.state(r, world);
            }
        } finally {this.ticking.delete(world);}
    }
}

module.exports = LocalTileSequences;
