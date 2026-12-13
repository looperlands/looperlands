#!/usr/bin/env node
// Print example game-log messages locally; no Discord client, login or network.
const {createGameLog} = require('../server/js/gameloglore');
let time = 0;
const log = createGameLog(() => time);
const nova = {name: 'Nova', mapId: 'main'}, pip = {name: 'Pip', mapId: 'duckville'};
const ogre = {type: 'mob', kind: 'ogre', name: 'ogre'};
const catchFish = (id, name, lakeLevel) => log.fish(pip, {id, name, lakeLevel, quantity: 1});
const output = [
    log.join(nova, nova.mapId),
    catchFish('oafish6', 'Violet Trickster', 3),
    catchFish('oafish25', 'Cerulean Wonderfin', 8),
    log.death(nova, ogre),
    log.level(nova, 3),
    log.comeback(nova, 'ogre', () => 'ogre'),
];
time += 45_000;
output.push(catchFish('oafish27', 'Jade Specterfin', 8));
if (!process.argv.includes('--cards')) console.log(output.map(([text]) => text).join('\n'));

// Highlight payloads are the same ones Discord receives; use only fictitious
// players with bundled artwork so the preview remains offline.
if (process.argv.includes('--cards')) {
    const {cardPayload} = require('../server/js/gamelogcards');
    const events = [
        {type: 'record', key: 'preview-arcade', player: {...nova, armor: 26}, boardName: 'Dragonforge', score: 48200, pointsAwarded: 5},
        {type: 'quest', key: 'preview-quest', player: {...pip, armor: 21, mapId: 'main'}, questName: 'The Lantern Picnic: Everyone Is Invited'}
    ];
    void Promise.all(events.map(event => cardPayload(event))).then(cards => {
        console.log(JSON.stringify(cards.map(({embeds, files}) => ({
            embed: embeds[0], portrait: files?.[0].attachment.toString('base64')
        })), null, 2));
    }).catch(error => {
        console.error(error.message);
        process.exitCode = 1;
    });
}
