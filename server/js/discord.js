const { Client, GatewayIntentBits, EmbedBuilder, MessagePayload } = require('discord.js')
const {createHash} = require('node:crypto');
const NodeCache = require("node-cache");
const cache = new NodeCache();

const GAMESERVER_NAME = process.env.GAMESERVER_NAME.toUpperCase();
const MESSAGE_PREFIX = ''; //`\`${GAMESERVER_NAME}\` `;  // Exclude gameserver name while there's only one server
const MAX_MESSAGE_LENGTH = 2000; // DISCORD LIMIT
const MAX_SPLIT_MESSAGES = 2;

const GAME_LOG_CHANNEL = '1156612974669209723';
const GAME_ERROR_CHANNEL = `1156613041467695144`;
const GAME_DEBUG_CHANNEL = `1259006864981758043`;

let lastMessageSent = "";
let lastMessageIds = [];
let repeatCount = 0;

exports.ready = false;

const client = new Client({
    intents: [
        GatewayIntentBits.Guilds,
        GatewayIntentBits.GuildMessages,
        GatewayIntentBits.MessageContent,
        GatewayIntentBits.GuildMembers
    ]
});

client.on('ready', () => {
    exports.ready = true;
    console.log(`Logged in as ${client.user.tag}!`);
});

if (process.env.DISCORD_TOKEN === undefined) {
    console.warn("DISCORD_TOKEN environment variable not set");
}

exports.sendMessage = async (message, factualKey) => {
    const channels = [GAME_LOG_CHANNEL];
    try {
        for (let channelId of channels) {
            let channel = client.channels.cache.get(channelId);

            try {
                const key = (factualKey ?? message) + channelId;
                if (cache.get(key) === undefined) {
                    cache.set(key, true, 60 * 5);
                    const content = `${MESSAGE_PREFIX}${message}`;
                    await channel.send(factualKey === undefined ? content : {content, allowedMentions: {parse: []}});
                }
            } catch (e) {
                //console.log(message, e);
            }
        }

    } catch (e) {
        //console.log(e);
    }
}

const QUEST_HIGHLIGHT_COOLDOWN_SECONDS = 90;

// Highlight cards use the existing game-log channel. The event identity never leaves the server.
exports.sendGameLogCard = async event => {
    if (typeof event?.key !== 'string' || !event.key || (event.type !== 'record' && event.type !== 'quest')) return;
    const record = event.type === 'record';
    const channel = client.channels.cache.get(GAME_LOG_CHANNEL);
    if (record ? process.env.NODE_ENV !== 'production' : !channel) return;
    const key = 'game-log-card:' + event.type + ':' + event.key;
    if (cache.get(key) !== undefined) return;
    const questCooldown = 'game-log-card:quest-cooldown:' + GAME_LOG_CHANNEL;
    if (event.type === 'quest' && cache.get(questCooldown) !== undefined) return;
    cache.set(key, true, 86400);
    try {
        const payload = await require('./gamelogcards').cardPayload(event);
        if (!payload) return;
        if (record) {
            const destination = channel || await client.channels.fetch(GAME_LOG_CHANNEL, {allowUnknownGuild: true});
            if (!destination?.send) throw new Error('Discord game-log channel unavailable');
            // discord.js 14.11 retries transient sends but only serializes the nonce,
            // so set its uniqueness flag on the wire payload before sending.
            const nonce = createHash('sha256').update(key).digest('hex').slice(0, 24);
            const message = MessagePayload.create(destination, {...payload, nonce}).resolveBody();
            message.body.enforce_nonce = true;
            await destination.send(message);
            return;
        }
        // Check again after optional portrait retrieval so concurrent quest finishes
        // still fill only one slot. A verified world record doesn't share this slot.
        if (cache.get(questCooldown) !== undefined) return;
        cache.set(questCooldown, true, QUEST_HIGHLIGHT_COOLDOWN_SECONDS);
        await channel.send(payload);
    } catch (error) {
        if (record) throw error;
    }
};

exports.sendToDevChannel = async (message, embed = false) => {
    const channels = [GAME_ERROR_CHANNEL];
    await sendMessageToChannel(channels, message, embed);
}

exports.sendToDebugChannel = async (message, embed = false) => {
    const channels = [GAME_DEBUG_CHANNEL];
    await sendMessageToChannel(channels, message, embed);
}

//////////////////////
// HELPER FUNCTIONS //
//////////////////////

const sendMessageToChannel = async (channels, message, embed = false) => {
    for (let channelId of channels) {
        let channel = client.channels.cache.get(channelId);
        try {
            if (embed) {
                const embedMessage = buildErrorEmbed(message);
                if (embedMessage) {
                    await channel.send({ embeds: [embedMessage] });
                } else {
                    // Invalid embed ==> send as message
                    await sendMessageToChannel(channels, message, false);
                }
            } else {
                const availableLength = MAX_MESSAGE_LENGTH - MESSAGE_PREFIX.length;
                const messages = splitMessage(message);

                if (message === lastMessageSent) {
                    repeatCount++;
                    let lastMessage = await channel.messages.fetch(lastMessageIds[lastMessageIds.length - 1]);
                    await lastMessage.edit(`${MESSAGE_PREFIX}${messages[messages.length - 1]}\n\n**ERROR REPEAT COUNT: ${repeatCount}**`);
                } else {
                    repeatCount = 0;
                    lastMessageSent = message;
                    lastMessageIds = [];

                    for (let msg of messages) {
                        const sentMessage = await channel.send(`${MESSAGE_PREFIX}${msg}`);
                        lastMessageIds.push(sentMessage.id);
                    }
                }
            }
        } catch (e) {
            //console.log(message, e);
        }
    }
};

const splitMessage = (message) => {
    const availableLength = MAX_MESSAGE_LENGTH - MESSAGE_PREFIX.length;
    let messages = [];

    // Split message into chunks of availableLength
    for (let i = 0; i < message.length && messages.length < MAX_SPLIT_MESSAGES; i += availableLength) {
        messages.push(message.substring(i, i + availableLength));
    }

    return messages;
};

const truncateString = (str, maxLength) => {
    return str.length > maxLength ? str.slice(0, maxLength - 3) + '...' : str;
};

const buildErrorEmbed = (message) => {
    try {
        const parsedMessage = JSON.parse(message);

        // DISCORD EMBED LIMITS
        const maxTitleLength = 256;
        const maxDescriptionLength = 4096;
        const maxFieldLength = 1024;
        const maxFooterLength = 2048;
        const maxTotalLength = 6000;

        let title = truncateString(parsedMessage.title, maxTitleLength);
        let description = truncateString(`**ERROR SUMMARY** ${parsedMessage.summary}\n\`\`\`${parsedMessage.error}\`\`\``, maxDescriptionLength);
        let file = truncateString(parsedMessage.file, maxFieldLength);
        let location = truncateString(parsedMessage.location, maxFieldLength);
        let footerText = truncateString(`Server: ${GAMESERVER_NAME}`, maxFooterLength);

        // Calculate total length
        let totalLength = title.length + description.length + file.length + location.length + footerText.length + 20; // +20 for JSON structure characters

        // Truncate description if total length exceeds maxTotalLength
        if (totalLength > maxTotalLength) {
            const excessLength = totalLength - maxTotalLength;
            description = truncateString(description, maxDescriptionLength - excessLength);
            totalLength = title.length + description.length + file.length + location.length + footerText.length + 20;
        }

        // Recheck and truncate other fields if still exceeds maxTotalLength
        if (totalLength > maxTotalLength) {
            const remainingLength = maxTotalLength - (title.length + file.length + location.length + footerText.length + 20);
            description = truncateString(description, remainingLength);
        }

        return new EmbedBuilder()
            .setTitle(title)
            .setDescription(description)
            .addFields(
                { name: 'FILE', value: file },
                { name: 'LOCATION', value: location, inline: true }
            )
            .setFooter({ text: footerText });
    } catch (e) {
        return null;
    }
};

try {
    if (process.env.NODE_ENV === "production") {
        client.login(process.env.DISCORD_TOKEN);
    } else {
        console.warn("Not production so not setting up discord");
    }

} catch (e) {
    // console.log(e);
}
