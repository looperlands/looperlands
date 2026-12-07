const {readFile} = require('node:fs/promises');
const {join} = require('node:path');
const {createHash} = require('node:crypto');
const Types = require('../../shared/js/gametypes');

const assetOrigin = 'https://looperlands.sfo3.digitaloceanspaces.com';
const playUrl = 'https://looperlands.io/';
const maxPortraitBytes = 128 * 1024;
const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
const imageName = 'looper-portrait.png';

const stockPortraits = new Set(['clotharmor', 'leatherarmor', 'mailarmor', 'platearmor', 'goldenarmor', 'redarmor']);

const titles = {
    record: ['🕹️ New arcade record', '🏆 The score to beat', '🕹️ A new name at No. 1'],
    quest: ['📜 Quest completed', '✦ The journal closes a chapter', '📖 Another quest in the books']
};
const locations = new Map([['main', 'Main World'], ['duckville', 'Duckville'], ['m88n2', 'M88N2']]);

function displayText(value, length = 100) {
    return Array.from(String(value || '').replace(/[\p{Cc}\p{Cf}]/gu, ' ').trim()).slice(0, length).join('')
        .replace(/[\\`*_~|<>\[\]@]/gu, '\\$&');
}

function playerLabel(player) {
    const raw = typeof player?.name === 'string' ? player.name : '';
    const wallet = typeof player?.walletId === 'string' ? player.walletId.toLowerCase().split(':')[0] : '';
    const name = raw.replace(/(?:0x)?[0-9a-f]{40,64}\b|\b0x[0-9a-f]{4}(?:…|\.\.\.)[0-9a-f]{4}\b/giu, '').trim();
    // Generic display-name fallback: never publish wallet fragments or session identifiers.
    const short = wallet && wallet.replace(/^0x/u, '').slice(0, 6);
    return displayText(short && name.toLowerCase().startsWith(short) ? '' : name) || 'A Looper';
}

function cardEmbed(event, now = new Date()) {
    if (!Object.hasOwn(titles, event?.type) || typeof event.key !== 'string' || !event.key || !event.player) return null;
    const variant = createHash('sha256').update(event.key).digest()[0] % titles[event.type].length;
    const player = playerLabel(event.player);
    const shared = {title: titles[event.type][variant], url: playUrl, timestamp: now.toISOString()};
    if (event.type === 'record') {
        if (event.pointsAwarded !== 5 || !Number.isSafeInteger(event.score) || event.score < 0 || !event.boardName) return null;
        return {...shared, color: 0xe7ae54, description: `**${player}** set a world record at the Nexus Arcade.`,
            fields: [
                {name: 'Table', value: displayText(event.boardName), inline: true},
                {name: 'World record', value: event.score.toLocaleString('en-US'), inline: true},
                {name: 'Reward', value: '+5 daily points', inline: true}
            ], footer: {text: 'Nexus Arcade · Verified score'}};
    }
    if (!event.questName) return null;
    const location = locations.get(event.player.mapId);
    return {...shared, color: 0x6bb89d, description: `**${player}** completed **${displayText(event.questName)}**.`,
        ...(location ? {fields: [{name: 'World', value: location, inline: true}]} : {}),
        footer: {text: 'LooperLands · Quest journal'}};
}

function isPortrait(buffer) {
    if (!Buffer.isBuffer(buffer) || buffer.length < 33 || buffer.length > maxPortraitBytes ||
        !buffer.subarray(0, 8).equals(signature) || buffer.toString('ascii', 12, 16) !== 'IHDR') return false;
    const width = buffer.readUInt32BE(16), height = buffer.readUInt32BE(20);
    return width > 0 && height > 0 && width <= 256 && height <= 256;
}

async function remotePortrait(tokenHash, fetchIcon) {
    const response = await fetchIcon(assetOrigin + '/assets/looper/3/' + tokenHash + '_icon.png', {
        signal: AbortSignal.timeout(1500), redirect: 'error'
    });
    if (!response.ok || !response.body || Number(response.headers.get('content-length')) > maxPortraitBytes) return null;
    const chunks = [];
    let length = 0;
    for await (const chunk of response.body) {
        length += chunk.length;
        if (length > maxPortraitBytes) return null;
        chunks.push(chunk);
    }
    const buffer = Buffer.concat(chunks, length);
    return isPortrait(buffer) ? buffer : null;
}

async function avatarPortrait(player, {fetchIcon = fetch, readIcon = readFile} = {}) {
    // Reuse the official, pre-rendered game icon; no raw NFT or wallet is in the Discord payload.
    const matchesPlayer = avatar => avatar?.assetType === 'looper' && avatar.nftId === player.nftId &&
        typeof avatar.tokenHash === 'string' && /^[a-zA-Z0-9_-]{1,240}$/u.test(avatar.tokenHash);
    const portraitKeys = new Set([player.avatarAppearance, player.avatarDefinition]
        .filter(matchesPlayer).map(avatar => avatar.tokenHash));
    for (const tokenHash of portraitKeys) {
        try {
            const portrait = await remotePortrait(tokenHash, fetchIcon);
            if (portrait) return portrait;
        } catch { /* Missing or slow icon never blocks the card. */ }
    }
    const stock = Number.isSafeInteger(player.armor) && Types.getKindAsString(player.armor);
    if (!stockPortraits.has(stock)) return null;
    for (const dir of ['client-build', 'client']) {
        try {
            const portrait = await readIcon(join(__dirname, '../..', dir, 'img/common/discord-portraits', stock + '.png'));
            if (isPortrait(portrait)) return portrait;
        } catch { /* Missing stock artwork is optional too. */ }
    }
    return null;
}

async function cardPayload(event, options) {
    const embed = cardEmbed(event);
    if (!embed) return null;
    const portrait = await avatarPortrait(event.player, options);
    if (portrait) embed.thumbnail = {url: 'attachment://' + imageName};
    return {embeds: [embed], allowedMentions: {parse: []},
        ...(portrait ? {files: [{attachment: portrait, name: imageName, description: 'Player avatar'}]} : {})};
}

module.exports = {cardEmbed, cardPayload, avatarPortrait};
