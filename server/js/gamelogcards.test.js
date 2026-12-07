global.Types = {};
const {readFile} = require('node:fs/promises');
const {join} = require('node:path');
const {cardEmbed, cardPayload, avatarPortrait} = require('./gamelogcards');

const record = {
    type: 'record', key: 'secret-internal-event-key', player: {name: 'Nova', armor: 21, mapId: 'duckville'},
    boardName: 'Dragonforge', score: 48200, pointsAwarded: 5
};

test('a verified record includes its table, actual score, confirmed bonus and rendered stock avatar', async () => {
    const payload = await cardPayload(record);
    expect(payload.allowedMentions).toEqual({parse: []});
    expect(payload.embeds[0]).toMatchObject({
        description: '**Nova** set a world record at the Nexus Arcade.',
        fields: [{name: 'Table', value: 'Dragonforge'}, {name: 'World record', value: '48,200'},
            {name: 'Reward', value: '+5 daily points'}],
        thumbnail: {url: 'attachment://looper-portrait.png'}
    });
    const png = payload.files[0].attachment;
    expect(png.readUInt32BE(16)).toBe(64);
    expect(png.readUInt32BE(20)).toBe(64);
    expect(JSON.stringify(payload)).not.toContain(record.key);
    expect(cardEmbed({...record, pointsAwarded: 0})).toBeNull();
    expect(cardEmbed({...record, score: -3})).toBeNull();
});

test('headings vary deterministically without making up facts', () => {
    const embeds = Array.from({length: 30}, (_, i) => cardEmbed({...record, key: 'round-' + i}));
    expect(new Set(embeds.map(x => x.title)).size).toBe(3);
    expect(new Set(embeds.map(x => x.description)).size).toBe(1);
});

test('quest cards do not disclose the address, private identifiers, or a spoiler', async () => {
    const wallet = '0x' + '3'.repeat(40);
    const payload = await cardPayload({type: 'quest', key: 'private-quest-id',
        player: {walletId: wallet, name: wallet, mapId: 'main', sessionId: 'session-private'},
        questName: 'The Lantern Picnic: Everyone Is Invited'});
    expect(payload.embeds[0]).toMatchObject({
        description: '**A Looper** completed **The Lantern Picnic: Everyone Is Invited**.',
        fields: [{name: 'World', value: 'Main World'}]
    });
    expect(payload.files).toBeUndefined();
    for (const privateValue of [wallet, 'session-private', 'private-quest-id']) {
        expect(JSON.stringify(payload)).not.toContain(privateValue);
    }
});

test('a valid authenticated avatar uses a bounded fetch from the existing public art origin', async () => {
    const png = await readFile(join(__dirname, '../../client/img/common/discord-portraits/clotharmor.png'));
    const fetchIcon = jest.fn().mockResolvedValue(new Response(png));
    const player = {name: 'Nova', nftId: 'id', avatarAppearance: {
        nftId: 'id', assetType: 'looper', tokenHash: 'evolved-sprite'
    }};
    expect(await avatarPortrait(player, {fetchIcon})).toEqual(png);
    expect(fetchIcon).toHaveBeenCalledWith(
        'https://looperlands.sfo3.digitaloceanspaces.com/assets/looper/3/evolved-sprite_icon.png',
        expect.objectContaining({redirect: 'error'})
    );
    player.avatarAppearance.tokenHash = '../../other-file';
    fetchIcon.mockClear();
    expect(await avatarPortrait(player, {fetchIcon})).toBeNull();
    expect(fetchIcon).not.toHaveBeenCalled();
});

test('a failed or oversized portrait still produces the card without a broken thumbnail', async () => {
    const player = {name: 'Nova', nftId: 'id', avatarAppearance: {nftId: 'id', assetType: 'looper', tokenHash: 'sprite'}};
    for (const fetchIcon of [
        jest.fn().mockRejectedValue(new Error('timeout')),
        jest.fn().mockResolvedValue(new Response(Buffer.alloc(131073)))
    ]) {
        const payload = await cardPayload({...record, player}, {fetchIcon});
        expect(payload.embeds[0].thumbnail).toBeUndefined();
        expect(payload.files).toBeUndefined();
    }
});
