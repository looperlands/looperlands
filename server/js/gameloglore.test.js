const {createGameLog} = require('./gameloglore');

const ogre = {name: 'ogre', kind: 'ogre', type: 'mob'};
const violet = {id: 'oafish6', name: 'Violet Trickster', quantity: 1, lakeLevel: 3, rarity: 'rare'};

test('a species line preserves the original message and its dedupe key', () => {
    let time = 0;
    const log = createGameLog(() => time);
    const player = {name: 'Nova'};
    const base = '🐟 **Nova** caught *Violet Trickster!* (Lake Level 3)';
    expect(log.fish(player, violet)).toEqual([base + '  _Fishing Guild: The ledger requests a recount._', base]);
    expect(log.fish(player, violet)).toEqual([base, base]);
    time = 45_000;
    expect(log.fish(player, violet)).toEqual([base + '  _Fishing Guild: The ledger requests a recount._', base]);
    expect(log.fish({name: 'Pip'}, {...violet, id: 'plain', quantity: 2, name: 'Guppy'}))
        .toEqual(['🐟 **Pip** caught *Guppy!* **[x2]** (Lake Level 3)  _Fishing Guild: The guild is charging the bucket double rent._',
            '🐟 **Pip** caught *Guppy!* **[x2]** (Lake Level 3)']);
});

test('one player arrival gets a map-specific aside without suppressing later joins', () => {
    let time = 0;
    const log = createGameLog(() => time);
    expect(log.join({name: 'Nova'}, 'duckville')[0]).toContain('docks have a visitor');
    expect(log.join({name: 'Pip'}, 'duckville')).toEqual(Array(2).fill('👋 **Pip** joined the game.'));
    time += 180_000;
    expect(log.join({name: 'Jax'}, 'duckville')[0]).toContain('ducks have declined');
    expect(log.join({name: 'Nova'}, 'unknown')).toEqual(Array(2).fill('👋 **Nova** joined the game.'));
});

test('a recent ogre death colors one level-up and the real comeback closes the case', () => {
    const log = createGameLog(() => 0);
    const player = {name: 'Nova', mapId: 'main'};
    expect(log.death(player, ogre)[0]).toContain('Suspect large');
    expect(log.level({name: 'Pip', mapId: 'main'}, 3)[0]).not.toContain('ogre');
    expect(log.level(player, 3)[0]).toContain('progress noted after the ogre encounter');
    expect(log.level(player, 4)[0]).not.toContain('ogre');
    expect(log.comeback(player, 'rat', () => 'rat')).toBeNull();
    expect(log.comeback(player, 'ogre', () => 'ogre')[0]).toContain('Case closed');
    expect(log.comeback(player, 'ogre', () => 'ogre')).toBeNull();
    log.death(player, ogre);
    expect(log.comeback(player, 'ogre', () => 'ogre')).toBeNull();
});

test.each(['map', 'expired', 'pvp', 'hazard'])('no stale comeback after %s', invalid => {
    let time = 0;
    const log = createGameLog(() => time);
    const player = {name: 'Nova', mapId: 'main'};
    log.death(player, ogre);
    if (invalid === 'map') player.mapId = 'duckville';
    if (invalid === 'expired') time = 600_000;
    if (invalid === 'pvp' || invalid === 'hazard') log.death(player, {name: 'Pip', type: invalid});
    expect(log.comeback(player, 'ogre', () => 'ogre')).toBeNull();
});

test('dynamic names cannot emulate a new message or escape format', () => {
    const log = createGameLog();
    const [content, key] = log.death({name: '<@1>\n**spoof**'}, {type: 'pvp', name: 'Pip|'});
    expect(content).toBe(key);
    expect(content).not.toContain('\n');
    expect(content).toContain(String.raw`\<\@1\> \*\*spoof\*\*`);
    expect(content).toContain(String.raw`Pip\|`);
});
