
var _ = require('underscore'),
    Types = require("../../shared/js/gametypes");

(function() {
    FormatChecker = Class.extend({
        init: function() {
            this.formats = [];
            this.formats[Types.Messages.BEACH_WAVES] = ['s', 'n', 'n'];
            this.formats[Types.Messages.COMPANION_HEALING] = ['b'];
            this.formats[Types.Messages.COMPANION_SUPPLIES] = ['b', 'b', 'a'];
            this.formats[Types.Messages.BOWLING] = ['s', 'n', 'n', 'n', 'n'];
            this.formats[Types.Messages.PIANO] = ['s', 'n'];
            this.formats[Types.Messages.BAND] = ['s', 'n', 'n'];
            this.formats[Types.Messages.SKIPPING_STONE] = ['n', 'n'];
            this.formats[Types.Messages.PHOTO_WALL] = ['n', 'a'];
            this.formats[Types.Messages.WORLD_PHOTO_PRINT] = ['n', 'a', 's'];
            this.formats[Types.Messages.WORLD_PHOTO] = ['n', 'a'];
            this.formats[Types.Messages.MIDWAY] = ['n', 'n', 'n', 'a'];
            this.formats[Types.Messages.PINBALL_CUE] = ['n', 's', 'n'];
            this.formats[Types.Messages.TURTLE_SURF] = ['s'];
            this.formats[Types.Messages.DARTS] = ['s'];
            this.formats[Types.Messages.CHESS] = ['s', 's'];
            this.formats[Types.Messages.HIGHPOST] = ['s', 'n'];
            this.formats[Types.Messages.TABLE_CHAT] = ['s', 's', 'n'];
            this.formats[Types.Messages.CABINET_CUE] = ['n', 's', 'n'];
            this.formats[Types.Messages.HELLO] = ['s', 'n', 'n', 's'],
            this.formats[Types.Messages.MOVE] = ['n', 'n'],
            this.formats[Types.Messages.SUMMON_FOLLOW] = ['n', 'n'],
            this.formats[Types.Messages.LOOTMOVE] = ['n', 'n', 'n'],
            this.formats[Types.Messages.AGGRO] = ['n'],
            this.formats[Types.Messages.ATTACK] = ['n'],
            this.formats[Types.Messages.HIT] = ['n'],
            this.formats[Types.Messages.HURT] = ['n', 'n'],
            this.formats[Types.Messages.CHAT] = ['s'],
            this.formats[Types.Messages.CHAT_SEND] = ['s', 's', 's', 's'],
            this.formats[Types.Messages.CHAT_SYNC] = [],
            this.formats[Types.Messages.CHAT_GIFT] = ['s', 's', 's', 'n', 's'],
            this.formats[Types.Messages.CHAT_INVENTORY_REQUEST] = [],
            this.formats[Types.Messages.EMOTE] = ['s'],
            this.formats[Types.Messages.NOTIFY] = ['s'],
            this.formats[Types.Messages.LOOT] = ['n'],
            this.formats[Types.Messages.RESOURCE] = ['s', 'n'],
            this.formats[Types.Messages.TELEPORT] = ['n', 'n'],
            this.formats[Types.Messages.ZONE] = [],
            this.formats[Types.Messages.OPEN] = ['n'],
            this.formats[Types.Messages.CHECK] = ['n'],
            this.formats[Types.Messages.TRIGGER] = ['n', 'b'],
            this.formats[Types.Messages.EQUIP_INVENTORY] = ['n', 's'],
            this.formats[Types.Messages.FOLLOW] = ['n'],
            this.formats[Types.Messages.CAMERA] = ['n', 'n'],
            this.formats[Types.Messages.SOUND] = ['s'],
            this.formats[Types.Messages.MUSIC] = ['s'],
            this.formats[Types.Messages.LAYER] = ['s', 'b'],
            this.formats[Types.Messages.ANIMATE] = ['n', 's'],
            this.formats[Types.Messages.FISHINGRESULT] = ['b', 'b'],
            this.formats[Types.Messages.SHOOT] = ['n'],
            this.formats[Types.Messages.OUTOFAMMO] = [],
            this.formats[Types.Messages.SELECTPROJECTILE] = ['s']
        },
        
        check: function(msg) {
            var message = msg.slice(0),
                type = message[0],
                format = this.formats[type];
            
            message.shift();
            if (type === Types.Messages.COMPANION_SUPPLIES && (!Array.isArray(message[2]) ||
                message[2].length > 256 || !message[2].every(id => typeof id === 'string' && id.length > 0 && id.length <= 128))) {
                return false;
            }
            
            if(format) {    
                if(message.length !== format.length) {
                    return false;
                }
                for(var i = 0, n = message.length; i < n; i += 1) {
                    if(format[i] === 'n' && !_.isNumber(message[i])) {
                        return false;
                    }
                    if(format[i] === 's' && !_.isString(message[i])) {
                        return false;
                    }
                    if(format[i] === 'a' && !Array.isArray(message[i])) {
                        return false;
                    }
                    if(format[i] === 'b' && !_.isBoolean(message[i])) {
                        return false;
                    }
                }
                return true;
            }
            else if(type === Types.Messages.WHO) {
                // WHO messages have a variable amount of params, all of which must be numbers.
                return message.length > 0 && _.all(message, function(param) { return _.isNumber(param) });
            }
            else {
                console.error("Unknown message type: "+type);
                return false;
            }
        }
    });

    var checker = new FormatChecker;
    
    exports.check = checker.check.bind(checker);
})();
