global.Types = {};
const fs = require('fs');
const path = require('path');
const {spatial, validate} = require('../../client/js/ambientconfig');
const {validateReferences} = require('../../server/js/localambientassets');
const {createScene} = require('../../server/world-definitions/relay-labs');

const root = path.resolve(__dirname, '../..');

test.each(['relaygate', 'relayfactory', 'relaylabs'])('%s has playable music and continuous spatial audio', id => {
    const map = require('../../server/maps/world_server_' + id + '.json');
    const {atmosphere, ambientSounds} = require('../worlds/' + id + '.json');
    const tracks = new Set(atmosphere.map(scene => scene.music));
    if (id === 'relaylabs') {
        for (const area of createScene({map}).packet().musicAreas) tracks.add(area.track);
    }
    for (const track of tracks) {
        for (const extension of ['mp3', 'ogg']) {
            expect(fs.statSync(path.join(root, 'client/audio/music', track + '.' + extension)).size).toBeGreaterThan(0);
        }
    }
    validate(ambientSounds, map);
    validateReferences(root, ambientSounds);
    // Soundscape drops the quietest loops above eight voices. Check the walkable
    // floor as well as the checkpoints so a corridor can't silently lose its bed.
    const blocked = new Set(map.collisions);
    for (let i = 0; i < map.width * map.height; i++) {
        if (blocked.has(i)) continue;
        const listener = {x: i % map.width, y: Math.floor(i / map.width)};
        const count = ambientSounds.filter(row => spatial(row, listener).gain > .001).length;
        if (!count || count > 8) throw new Error(`${count} ambient voices at (${listener.x}, ${listener.y})`);
    }
});
