const {createHash} = require('node:crypto');

// A curated set of public story titles, not every step or quest author text.
const milestones = new Map([
    ['LANTERN_INVITATION', 'The Lantern Picnic: Everyone Is Invited'],
    ['COB_KILL_COBOGRE', 'Defeat the Ogre Leader'],
    ['OA_QUEST_12', "Glacialord's Demise"],
    ['OA_QUEST_20', 'The Spider Queen'],
]);

function announceQuestAfterSave(player, avatarId, questKey, saved) {
    const questName = milestones.get(questKey);
    if (!questName || !avatarId || !player || player.isBot?.() || !saved) return;

    const key = 'quest:' + createHash('sha256').update(JSON.stringify([String(avatarId), questKey])).digest('hex');
    void Promise.resolve(saved).then(receipt => {
        // The DAO resolves undefined on exhausted retries; the Platform returns
        // a JSON success body after flushing the actual completion.
        if (receipt === undefined || receipt === null || receipt === false || receipt.success === false) return;
        return require('../discord').sendGameLogCard({type: 'quest', key, player, questName});
    }).catch(() => {
        // Celebrating is optional. Logging must not interfere with quest completion.
    });
}

module.exports = {announceQuestAfterSave};
