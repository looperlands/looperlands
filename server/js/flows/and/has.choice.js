const {Class} = require('../../lib/class');
const {hasChoices} = require('../../quests/queststate');

module.exports = Class.extend({
    init(options) {
        this.choice = options.choice;
    },
    handle(event) {
        return hasChoices(event.data.playerData?.gameData, [this.choice]);
    },
    destroy() {}
});
