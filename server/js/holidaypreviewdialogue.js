const DialogueController = require('./dialoguecontroller');
const quests = require('./quests/quests');
const objectives = require('./quests/objectives');

const sessionId = 'preview';
const previewActions = new Set(['record_choice', 'handout_quest', 'complete_quest']);
const effects = {setQuestStatus() {}, updateResourceBalance() {}};
const rental = {getFreeRental() {}};

class HolidayPreviewDialogue extends DialogueController {
    constructor(preview, playerSession) {
        const session = preview.session;
        const cache = {get: () => session, set: () => {}};
        super(cache);
        this.preview = preview;
        this.session = session;
        this.session.xp = playerSession.xp;
        this.session.mapId = playerSession.mapId;
    }

    findDialogueTree(mapId, npcId, npcKey) {
        const tree = super.findDialogueTree(mapId, npcId, npcKey, this.preview.date);
        if (!tree || tree.key !== npcKey || Object.values(tree.nodes).some(node => node.legacyQuests)) return null;
        return tree;
    }

    handleNodeActions(actions, cache, id, session) {
        super.handleNodeActions(actions.filter(action => previewActions.has(action.type)), cache, id, session);
    }

    recordChoice({choice}, session) {
        const choices = session.gameData.choices;
        if (!choices.includes(choice)) choices.push(choice);
    }

    handoutQuest({quest}, cache, id) {
        if (quests.questsByID[quest]?.availabilityEvent !== this.preview.pack) return;
        if (quests.newQuest(cache, id, quest, {now: this.preview.date, effects})) this.questChanged = true;
    }

    completeQuest({quest}, cache, id) {
        if (quests.questsByID[quest]?.availabilityEvent !== this.preview.pack) return;
        quests.completeQuest(cache, id, quest, {now: this.preview.date, effects, rental, notify: definition => {
            this.questChanged = true;
            this.completedReward = {name: definition.name, item: {...definition.reward, preview: true}};
        }});
    }

    async talk(npc) {
        const key = npc.behaviorState.key;
        const choices = this.session.gameData.choices.length;
        for (const active of this.session.gameData.quests.IN_PROGRESS || []) {
            const quest = quests.questsByID[active.questKey];
            if (quest?.availabilityEvent !== this.preview.pack || quest.mapId !== this.session.mapId || !quest.objectives) continue;
            const data = {npc: npc.kind, npcKey: key};
            await objectives.consume(quest, {eventType: 'NPC_TALKED', playerCache: this.session, data},
                {now: this.preview.date, registerChoice: () => true});
        }
        const node = this.processDialogueTree(this.session.mapId, npc.kind, this.cache, sessionId, key);
        if (!node) return null;
        return {...node, holidayPreviewQuestChanged: this.questChanged || this.session.gameData.choices.length !== choices,
            ...(this.completedReward ? {holidayPreviewReward: this.completedReward} : {})};
    }

    choose(npc, node) {
        return this.goto(this.session.mapId, npc.kind, node, this.cache, sessionId, npc.behaviorState.key);
    }
}

module.exports = HolidayPreviewDialogue;
