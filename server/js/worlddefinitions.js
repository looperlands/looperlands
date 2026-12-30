// The application registers map content before starting the engines.
class WorldDefinitions {
    constructor() {this.maps = new Map(); this.quests = []; this.listeners = new Set();}
    register(map, definition) {
        if (!map || !definition?.id) throw new Error('Map and definition ID are required');
        const entries = this.maps.get(map) || [];
        if (entries.some(entry => entry.id === definition.id)) throw new Error('Duplicate map definition: ' + definition.id);
        const ids = new Set(this.quests.map(q => q.id));
        for (const q of definition.quests || []) {
            if (!q.id || ids.has(q.id)) throw new Error('Missing or duplicate quest ID');
            ids.add(q.id);
        }
        this.maps.set(map, [...entries, definition]);
        this.quests.push(...(definition.quests || []));
        for (const listener of this.listeners) listener();
    }
    subscribe(listener) {this.listeners.add(listener); return () => this.listeners.delete(listener);}
    replaceQuest(id, definition) {
        const index = this.quests.findIndex(quest => quest.id === id);
        if (index === -1 || definition?.id !== id) throw new Error('Only an existing quest with the same ID can be replaced');
        // Preserve the exported array reference used by the quest engine and
        // leave source module objects untouched for later clean registrations.
        this.quests[index] = definition;
        for (const [map, entries] of this.maps) this.maps.set(map, entries.map(entry => ({...entry,
            ...(entry.quests ? {quests: entry.quests.map(quest => quest.id === id ? definition : quest)} : {})})));
        for (const listener of this.listeners) listener();
    }
    dialogues(map) {const all=(this.maps.get(map)||[]).flatMap(entry=>entry.dialogues||[]);return [...all.filter(d=>d.localBuilder).sort((a,b)=>Number(!!b.key)-Number(!!a.key)),...all.filter(d=>!d.localBuilder)];}
    signals(map) {
        return (this.maps.get(map) || []).flatMap(entry => (entry.signals || []).map(key => entry.id + '.' + key));
    }
    behavior(map) {
        const sources = (this.maps.get(map) || []).map(entry => entry.npcBehavior).filter(Boolean);
        if (!sources.length) return null;
        const keys = sources.flatMap(source => source.npcs || []).map(npc => npc.key);
        if (new Set(keys).size !== keys.length) throw new Error('Duplicate NPC behavior key');
        return {...sources[0], npcs: sources.flatMap(source => source.npcs || []),
            conversations: sources.flatMap(source => source.conversations || [])};
    }
    questDrop(map) {
        return this.maps.get(map)?.find(entry => entry.questDrop)?.questDrop;
    }
    missingRodHint(map) {
        return this.maps.get(map)?.find(entry => entry.missingRodHint)?.missingRodHint;
    }
    fishingToolLevel(map, kind, data) {
        return this.maps.get(map)?.find(entry => entry.fishingToolLevel)?.fishingToolLevel(kind, data);
    }
    installHttp(app, services) {
        for (const definitions of this.maps.values()) {
            for (const definition of definitions) definition.installHttp?.(app, services);
        }
    }
    create(world) {
        const entries = (this.maps.get(world.id.replace(/^world_/, '')) || []).map(entry =>
            ({id: entry.id, scene: entry.createScene?.(world)})).filter(entry => entry.scene);
        return new WorldScenes(entries);
    }
}
// Scenes own local lifecycle and presentation. A world can also supply item
// effects for combat and fishing. Quest progress stays with the quest engine.
class WorldScenes {
    constructor(entries) {
        this.entries = entries;
        this.snapshots = new WeakMap();
        this.inventoryGifts = entries.find(entry => entry.scene.inventoryGifts)?.scene.inventoryGifts;
        this.itemEffects = entries.find(entry => entry.scene.itemEffects)?.scene.itemEffects;
    }
    get(id) {return this.entries.find(entry => entry.id === id)?.scene;}
    inventoryItems(player) {
        const items = {};
        for (const {scene} of this.entries) Object.assign(items, scene.inventoryItems?.(player));
        return items;
    }
    consumeInventoryItem(player, item) {
        for (const {scene} of this.entries) {
            const result = scene.consumeInventoryItem?.(player, item);
            if (result) return result;
        }
    }
    tick() {for (const entry of this.entries) entry.scene.tick?.();}
    sync(world, now = Date.now()) {
        if (!this.entries.length && !world.npcBehavior) return;
        const Messages = require('./message');
        for (const player of Object.values(world.players || {})) {
            if (world.npcBehavior && (!player.hasEnteredGame || player.isBot())) continue;
            const state = this.snapshots.get(player) || {};
            if (state.nextCheck > now) continue;
            const features = this.packet(player);
            const ambience = world.npcBehavior?.ambienceFor(player);
            const packet = ambience ? {...ambience, ...features} : features;
            // Keep the NPC refresh rate for ambient scenes. Step-sensitive scenes
            // must publish updated gates and controls on the same world tick.
            state.nextCheck = world.npcBehavior && !packet.reportTileSteps ? now + 200 : 0;
            const snapshot = JSON.stringify(packet);
            if (state.snapshot === snapshot) continue;
            world.pushToPlayer(player, new Messages.WorldAmbience({...packet, epoch: 0, serverTime: now}));
            state.snapshot = snapshot;
            this.snapshots.set(player, state);
        }
    }
    event(player, type, data) {for (const entry of this.entries) entry.scene.event?.(player, type, data);}
    forget(player) {this.snapshots.delete(player); for (const entry of this.entries) entry.scene.forget?.(player);}
    packet(player) {
        const packet = {rendererExtensions: [], musicAreas: [], ambientSounds: []};
        if (player?.holidayPreview) {
            const {hour, startedAt} = player.holidayPreview;
            packet.holidayPreviewClock = {hour, startedAt};
        }
        for (const entry of this.entries) {
            const next = entry.scene.packet?.(player);
            if (!next) continue;
            const {rendererExtensions = [], musicAreas = [], ambientSounds = [], ...data} = next;
            Object.assign(packet, data); packet.rendererExtensions.push(...rendererExtensions); packet.musicAreas.push(...musicAreas);
            // Sources are owned by their scene. Their IDs cannot replace another
            // scene's voice or an authored map source with the same local name.
            packet.ambientSounds.push(...ambientSounds.map(source => ({...source, id: 'scene:' + entry.id + ':' + source.id})));
        }
        return packet;
    }
}
module.exports = {WorldDefinitions, WorldScenes, definitions: new WorldDefinitions()};
