const dao = require('../dao.js');
const {books: irisBooks, isActive: isIrisBookActive, activeBook} = require('./burrwood-bestiary');
const questState = require('./queststate');
const Formulas = require('../formulas.js');

const {definitions} = require('../worlddefinitions');
const _ = require('underscore');
const objectives = require('./objectives');
const availability = require('../contentavailability');
const PlayerQuestEventConsumer = require('./playerquesteventconsumer.js');
const {PlayerEventBroker} = require("./playereventbroker");

const STATES = {
    IN_PROGRESS: "IN_PROGRESS", // picked up from an NPC
    COMPLETED: "COMPLETED", // completed but not turned in
    FINISHED: "FINISHED" // completed and turned in
}

const eventConsumer = new PlayerQuestEventConsumer.PlayerQuestEventConsumer();
const quests = definitions.quests;
const questsByNPC = {}, questsByID = {};
function indexDefinitions() {
    quests.forEach(quest => validateQuest(quest));
    for (const key of Object.keys(questsByNPC)) delete questsByNPC[key];
    for (const key of Object.keys(questsByID)) delete questsByID[key];
    Object.assign(questsByNPC, groupBy(quests, 'npc'));
    Object.assign(questsByID, groupBy(quests, 'id', true));
}
indexDefinitions(); definitions.subscribe(indexDefinitions);

exports.handleNPCClick = function (cache, sessionId, npcId) {
    return handleNPCQuests(quests, cache, sessionId, npcId);
}

// Local authored jobs remain reachable when their NPC also has a story tree.
// Once there is no builder interaction, the normal dialogue route takes over.
exports.handleMapmakerNPCClick = function (cache, sessionId, npcId) {
    return handleNPCQuests(quests.filter(quest => quest.localBuilder), cache, sessionId, npcId);
}

function onMap(quest, sessionData) {
    return !quest.mapId || quest.mapId === sessionData?.mapId;
}

function handleNPCQuests(source, cache, sessionId, npcId) {
    const sessionData = cache.get(sessionId);
    const available = source.filter(quest => !quest.dialogueOnly && onMap(quest, sessionData) && availability.isAvailable(quest.availability));
    const npcQuests = available.filter(quest => quest.npc === npcId);
    const broker = PlayerEventBroker.playerEventBrokers[sessionId];

    let response = handleHandoutQuests(npcQuests, sessionData, cache, sessionId) ||
        handleInProgressQuests(npcQuests, sessionData, broker, cache, sessionId) ||
        handleNpcTargetQuests(available, sessionData, npcId) ||
        handleReturnToNpcQuests(available, sessionData, npcId, cache, sessionId, broker);

    cache.set(sessionId, sessionData);

    return response || "";
}

exports.newQuest = function (cache, sessionId, questID, options) {
    let sessionData = cache.get(sessionId);
    let msgText = handoutQuest(questID, sessionData, options);
    cache.set(sessionId, sessionData);

    return msgText;
}

exports.readyToReport = function (questId, sessionData) {
    const definition = questsByID[questId], data = sessionData?.gameData;
    return Boolean(definition?.objectives && (!irisBooks.has(questId) || isIrisBookActive(data, questId)) && avatarHasQuest(questId, data?.quests) &&
        !avatarHasCompletedQuest(questId, data.quests) && onMap(definition, sessionData) &&
        availability.isAvailable(definition.availability) && objectives.ready(data, definition));
};

exports.completeQuest = function (cache, sessionId, questID, options = {}) {
    if (irisBooks.has(questID) && !isIrisBookActive(cache.get(sessionId)?.gameData, questID)) return false;
    if (avatarHasCompletedQuest(questID, cache.get(sessionId).gameData.quests)) {
        return false;
    }

    let sessionData = cache.get(sessionId);
    if (!questsByID[questID] || !onMap(questsByID[questID], sessionData) || !availability.isAvailable(questsByID[questID].availability, options.now)) return false;
    if (!questState.hasChoices(sessionData.gameData, questsByID[questID].requiredChoices)) return false;
    if (questsByID[questID]?.objectives && !objectives.ready(sessionData.gameData, questsByID[questID])) return false;
    const player = PlayerEventBroker.playerEventBrokers[sessionId]?.player;
    if (!completeQuest(questID, sessionData, {...options, player})) return false;
    cache.set(sessionId, sessionData);

    let quest = questsByID[questID];
    const notify = options.notify || (() => PlayerEventBroker.playerEventBrokers[sessionId]?.player.handleCompletedQuests([quest]));
    notify(quest);
    return quest.endText ?? null;
}

function handleHandoutQuests(npcQuests, sessionData, cache, sessionId) {
    if (!npcQuests) return null;
    for (const questID of npcQuests.filter(quest => !quest.dialogueOnly).map(quest => quest.id)) {
        const msgText = handoutQuest(questID, sessionData);
        if (msgText) {
            cache.set(sessionId, sessionData);
            return { text: msgText, quest: questsByID[questID] };
        }
    }
    return null;
}

function reportCompletion(quest, broker, cache, sessionId, sessionData) {
    broker.player.handleCompletedQuests([quest]);
    cache.set(sessionId, sessionData);
    // QUEST_COMPLETE carries the story and rewards together. Keep text for older clients.
    return {text: quest.endText, questCompleted: true};
}

function handleInProgressQuests(npcQuests, sessionData, broker, cache, sessionId) {
    if (!npcQuests) return null;

    for (const questID of npcQuests.map(quest => quest.id)) {
        const quest = {...questsByID[questID]};
        if (avatarHasQuest(questID, sessionData.gameData.quests) && !avatarHasCompletedQuest(questID, sessionData.gameData.quests)) {
            provideTool(sessionData, quest, dao);
            if (quest.objectives) {
                const progress = objectives.progress(sessionData.gameData, quest);
                quest.amount = progress.length; quest.done = progress.filter(o => o.done).length; quest.remaining = quest.amount - quest.done;
            }
            const isCompleted = quest.objectives ? objectives.ready(sessionData.gameData, quest) : eventConsumer.completionCheckers[quest.eventType](quest, sessionData);
            if (isCompleted && (!quest.returnToNpc || quest.returnToNpc === quest.npc) && completeQuest(questID, sessionData, {player: broker?.player})) {
                return reportCompletion(quest, broker, cache, sessionId, sessionData);
            } else {
                if(quest.inProgressText) {
                    if(Array.isArray(quest.inProgressText)) {
                        let texts = [];
                        for (const inProgressText of quest.inProgressText) {
                            texts.push(_.template(inProgressText, {interpolate: /\{\{(.+?)\}\}/g})(quest));
                        }

                        return {text: texts};
                    }

                    return {text: _.template(quest.inProgressText, {interpolate: /\{\{(.+?)\}\}/g})(quest)};
                }
            }
        }
    }
    return null;
}

function handleNpcTargetQuests(quests, sessionData, npcId) {
    const npcTargetQuests = quests.filter(quest => quest.eventType === "NPC_TALKED" && quest.target === npcId);
    if (npcTargetQuests) {
        for (const questID of npcTargetQuests.map(quest => quest.id)) {
            const quest = {...questsByID[questID]};
            if (avatarHasQuest(questID, sessionData.gameData.quests) && !avatarHasCompletedQuest(questID, sessionData.gameData.quests)) {
                return { text: quest.npcText };
            }
        }
    }
    return null;
}

function handleReturnToNpcQuests(quests, sessionData, npcId, cache, sessionId, broker) {
    const returnToNpcQuests = quests.filter(quest => quest.returnToNpc === npcId);
    if (returnToNpcQuests) {
        for (const questID of returnToNpcQuests.map(quest => quest.id)) {
            const quest = {...questsByID[questID]};
            if (avatarHasQuest(questID, sessionData.gameData.quests) && !avatarHasCompletedQuest(questID, sessionData.gameData.quests)) {
                if (quest.objectives) {
                const progress = objectives.progress(sessionData.gameData, quest);
                quest.amount = progress.length; quest.done = progress.filter(o => o.done).length; quest.remaining = quest.amount - quest.done;
            }
            const isCompleted = quest.objectives ? objectives.ready(sessionData.gameData, quest) : eventConsumer.completionCheckers[quest.eventType](quest, sessionData);
                if (isCompleted && completeQuest(questID, sessionData, {player: broker?.player})) {
                    return reportCompletion(quest, broker, cache, sessionId, sessionData);
                }
            }
        }
    }
    return null;
}

function handoutQuest(questID, sessionData, {now, effects = dao} = {}) {
    let newQuest = questsByID[questID];

    if (_.isEmpty(newQuest) || !onMap(newQuest, sessionData) || !availability.isAvailable(newQuest.availability, now)) {
        return "";
    }

    if (irisBooks.has(questID) && activeBook(sessionData.gameData)) return '';

    if (newQuest.requiredQuest && !avatarHasCompletedQuest(newQuest.requiredQuest, sessionData.gameData.quests)) {
        return "";
    }

    if (newQuest.requiredLevel && Formulas.level(sessionData.xp) < newQuest.requiredLevel) {
        return "";
    }

    if (avatarHasQuest(questID, sessionData.gameData.quests)) {
        return "";
    }

    startQuest(sessionData, questID, effects);

    return newQuest.startText;
}

exports.hasQuest = function (questID, sessionData) {
    return avatarHasQuest(questID, sessionData.gameData.quests);
}
exports.hasCompletedQuest = function (questID, sessionData) {
    return avatarHasCompletedQuest(questID, sessionData.gameData.quests);
}

function avatarHasQuest(questId, avatarQuests) {
    if (_.isEmpty(avatarQuests)) return false;
    return Object.values(avatarQuests).flat().some(quest => (quest.questKey || quest.id) === questId);
}

function avatarHasCompletedQuest(questId, avatarQuests) {
    return questState.completed({quests: avatarQuests}, questId);
}

function provideTool(sessionData, quest, effects) {
    const tool = quest.startTool;
    if (!tool || sessionData.gameData.items?.[tool] > 0) return;
    effects.updateResourceBalance(sessionData.nftId, tool, 1);
    sessionData.gameData.items ??= {};
    sessionData.gameData.items[tool] = 1;
}

function startQuest(sessionData, questID, effects) {
    effects.setQuestStatus(sessionData.nftId, questID, STATES.IN_PROGRESS);
    let inProgressQuests = sessionData.gameData.quests[STATES.IN_PROGRESS];
    let questInCacheFormat = {questKey: questID, status: STATES.IN_PROGRESS};
    if (!inProgressQuests) {
        sessionData.gameData.quests[STATES.IN_PROGRESS] = [questInCacheFormat];
    } else {
        sessionData.gameData.quests[STATES.IN_PROGRESS].push(questInCacheFormat);
    }
    provideTool(sessionData, questsByID[questID], effects);
}

function completeQuest(questID, sessionData, options = {}) {
    if (_.isEmpty(sessionData?.gameData?.quests)) {
        return false;
    }

    if (!avatarHasQuest(questID, sessionData.gameData.quests ?? {})) {
        return false;
    }

    const definition = questsByID[questID];
    if (!onMap(definition, sessionData) || !availability.isAvailable(definition.availability, options.now)) return false;
    if (!questState.hasChoices(sessionData.gameData, definition.requiredChoices)) return false;
    if (definition.objectives && !objectives.ready(sessionData.gameData, definition)) return false;
    return eventConsumer.completeQuest(sessionData, questID, definition, options);
}


function groupBy(array, key, isSingleValue = false) {
    return array.reduce((acc, item) => {
        if (isSingleValue) {
            acc[item[key]] = item;
        } else {
            if (!acc[item[key]]) {
                acc[item[key]] = [];
            }
            acc[item[key]].push(item);
        }
        return acc;
    }, {});
}

function validateQuest(quest) {
    availability.validate(quest.availability);
    questState.validateRequiredChoices(quest.requiredChoices);
    objectives.validate(quest);
    if (quest.id.length > 100) {
        console.error("Quest ID is too long: ", quest);
        process.exit(1);
    }
    if (quest.objectives) return;
    let target = quest.target;
    if (target !== "FLOW") {
        if (Types.isMob(target) && quest.eventType !== "KILL_MOB") {
            console.error("Quest target is a mob but event type is not KILL_MOB: ", quest);
            process.exit(1);
        }

        if (Types.isItem(target) && quest.eventType !== "LOOT_ITEM") {
            console.error("Quest target is an item but event type is not LOOT_ITEM: ", quest);
            process.exit(1);
        }
    }
}

exports.npcHasQuest = function (cache, sessionId, npcId) {
    if (questsByNPC[npcId] !== undefined) {
        let sessionData = cache.get(sessionId);

        for (const quest of questsByNPC[npcId]) {
            if (!onMap(quest, sessionData) || !availability.isAvailable(quest.availability)) continue;
            if (quest.requiredQuest && !avatarHasCompletedQuest(quest.requiredQuest, sessionData.gameData?.quests)) {
                continue;
            }

            if (quest.requiredLevel && Formulas.level(sessionData.xp) < quest.requiredLevel) {
                continue;
            }

            if (avatarHasQuest(quest.id, sessionData.gameData?.quests)) {
                continue;
            }

            if (quest.showIndicator !== false) {
                return true;
            }
        }
    }

    return false;
};

exports.npcHasOpenQuest = function (cache, sessionId, npcId) {
    if (questsByNPC[npcId] !== undefined) {
        let sessionData = cache.get(sessionId);

        for (const quest of questsByNPC[npcId]) {
            if (!onMap(quest, sessionData) || !availability.isAvailable(quest.availability)) continue;
            if (quest.requiredQuest && !avatarHasCompletedQuest(quest.requiredQuest, sessionData.gameData.quests)) {
                continue;
            }

            if (quest.requiredLevel && Formulas.level(sessionData.xp) < quest.requiredLevel) {
                continue;
            }

            if(!avatarHasQuest(quest.id, sessionData.gameData.quests)) {
                continue
            }

            if (avatarHasCompletedQuest(quest.id, sessionData.gameData.quests)) {
                continue;
            }

            if (quest.showIndicator !== false) {
                return true;
            }
        }
    }

    return false;
};

exports.questsByID = questsByID;
exports.STATES = STATES;
