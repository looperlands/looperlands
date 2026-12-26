const WorldTime = require('../../client/js/worldtime-worker');
const {distance} = require('./npcpathfinder');

function during(hours, time) {
    if (!hours) return true;
    const hour = ((time % WorldTime.duration) + WorldTime.duration) % WorldTime.duration / WorldTime.duration * 24;
    const [start, end] = hours;
    return start < end ? hour >= start && hour < end : hour >= start || hour < end;
}

const pick = choices => choices[Math.floor(Math.random() * choices.length)];

// One history per world, keyed by cast, not by player or by who speaks first.
// A plot can pass between different pairs, but only a finished exchange advances it.
class NpcMeetings {
    constructor(behavior) {
        this.behavior = behavior;
        this.range = behavior.config.speech.meetingDistance;
        this.stories = new Map();
        this.told = new Set();
        this.active = new Set();
        this.groups = new Map();
        for (const scene of behavior.config.conversations || []) {
            const keys = [...new Set(scene.steps.map(step => step.npc))].sort();
            const id = JSON.stringify(keys);
            if (!this.groups.has(id)) this.groups.set(id, {keys, scenes: [], ready: 0});
            this.groups.get(id).scenes.push(scene);
        }
    }

    inEarshot(point, radius) {
        for (const {actors} of this.active) {
            if (actors.some(actor => distance(actor.npc, point) <= radius)) return true;
        }
        return false;
    }

    together(actors) {
        const first = actors[0].npc;
        if (actors.some(actor => distance(actor.npc, first) > this.range)) return false;
        // Two separate audiences on the fringes would each hear half a conversation.
        return this.behavior.nearbyPlayers(first, 12).some(player =>
            actors.every(actor => distance(actor.npc, player) <= 12));
    }

    fits(scene, actors, clock) {
        if (this.told.has(scene) || !during(scene.hours, clock)) return false;
        if (scene.near && actors.some(actor => distance(actor.npc, scene.near) > scene.near.radius)) return false;
        const story = scene.story;
        if (!story) return true;
        if ((this.stories.get(story.id) || 'start') !== story.at) return false;
        for (const {definition} of this.active) if (definition.story?.id === story.id) return false;
        return true;
    }

    choose(group, actors, clock) {
        const available = group.scenes.filter(scene => scene !== group.last && this.fits(scene, actors, clock));
        if (!available.length) return null;
        const developments = available.filter(scene => scene.story?.next);
        if (developments.length) return pick(developments);
        const local = available.filter(scene => scene.near || scene.story);
        return pick(local.length ? local : available);
    }

    tick(time) {
        const behavior = this.behavior;
        for (const conversation of this.active) {
            const {definition, group, actors} = conversation;
            if (this.together(actors) && behavior.playConversation(conversation, time)) continue;
            this.active.delete(conversation);
            if (conversation.index !== definition.steps.length) {
                behavior.releaseConversation(actors, time);
                continue;
            }
            group.last = definition;
            const story = definition.story;
            if (story) this.told.add(definition);
            if (story?.next) this.stories.set(story.id, story.next);
        }
        if (time < behavior.nextConversation) return;
        behavior.nextConversation = time + 2000;
        if (!Object.keys(behavior.world.players).length) return;
        const clock = behavior.worldTime();
        const available = new Map();
        for (const [key, actor] of behavior.routines) {
            if (behavior.availableToTalk(actor, time) && behavior.walkable(actor.npc)) available.set(key, actor);
        }
        const candidates = [];
        for (const group of this.groups.values()) {
            if (time < group.ready) continue;
            const actors = group.keys.map(key => available.get(key));
            if (actors.includes(undefined) || !this.together(actors)) continue;
            const definition = this.choose(group, actors, clock);
            if (definition) candidates.push({definition, actors, group});
        }
        // Break ties at random. Distant players can overhear different pairs at once.
        while (candidates.length) {
            const index = Math.floor(Math.random() * candidates.length);
            const [{definition, actors, group}] = candidates.splice(index, 1);
            if (!this.fits(definition, actors, clock) || actors.some(actor => !behavior.canSpeak(actor, time))) continue;
            this.active.add({...behavior.startConversation(definition, actors, time), group});
            group.ready = time + definition.cooldownSeconds * 1000;
        }
    }
}

module.exports = {NpcMeetings, during};
