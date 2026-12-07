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
console.log(output.map(([text]) => text).join('\n'));
