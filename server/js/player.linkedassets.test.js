const fs = require('fs');
const vm = require('vm');
global.Types = {};
const Types = require('../../shared/js/gametypes');

function setup() {
    const dao = {walletHasNFT: jest.fn().mockResolvedValue(true), saveWeapon: jest.fn(), loadNFTWeapon: jest.fn().mockResolvedValue({xp: 80, trait: 'crit'}),
        saveNFTWeaponExperience: jest.fn().mockResolvedValue(90), updateExperience: jest.fn().mockResolvedValue(420)};
    function load(file, dependencies) {
        const scope = {module: {exports: {}}, Types, console, process: {env: {}}, Character: {extend: methods => methods},
            require: name => dependencies[name] || {}};
        scope.exports = scope.module.exports;
        vm.runInNewContext(fs.readFileSync(require.resolve(file), 'utf8'), scope);
        return scope.module.exports;
    }
    const dependencies = {
        '../../shared/js/gametypes': Types, './dao.js': dao, './format': {check: () => true},
        './formulas.js': {level: () => 1}, './experiencesync.js': require('./experiencesync'),
        './looperlandsplatformclient.js': {LooperLandsPlatformClient: function () {}},
    };
    dependencies['./nftweapon.js'] = load('./nftweapon', dependencies);
    const player = load('./player', dependencies);
    const session = {walletId: 'owner', nftId: '0xaaaa_42', xp: 400};
    Object.assign(player, {walletId: session.walletId, nftId: session.nftId, hasEnteredGame: true,
        sessionId: 'session', server: {server: {cache: {get: () => session, set: jest.fn()}}},
        updateEarnedLevel: jest.fn(), playerClassModifiers: {xp: 1}, resetTimeout: jest.fn(), broadcast: jest.fn(), equip: kind => ({kind})});
    return {player, dao, session};
}

const tokenHash = '0xaaaa_42';
const linked = '0xlinked_6d014a4a8f5d431a99d25422ba48c414';
const avatar = Object.freeze({nftId: tokenHash, tokenHash, assetType: 'looper'});
const weapon = Object.freeze({nftId: linked, tokenHash, assetType: 'weapon'});

test('one token registers two kinds and saves equipment and XP under the correct IDs', async () => {
    const {player, dao, session} = setup();
    const armor = Types.getKindFromString(Types.addDynamicNFT(avatar));
    const kind = Types.getKindFromString(Types.addDynamicNFT(weapon));
    expect(Types.isArmor(armor)).toBe(true);
    expect(Types.isWeapon(kind)).toBe(true);
    expect(armor).not.toBe(kind);
    expect(avatar.assetType).toBe('looper');
    await player.handleMessage([Types.Messages.EQUIP_INVENTORY, kind, linked]);
    expect(dao.walletHasNFT).toHaveBeenCalledWith('owner', linked, {fresh: true});
    expect(dao.saveWeapon).toHaveBeenCalledWith('owner', tokenHash, linked.replace('0x', 'NFT_'));
    expect(dao.loadNFTWeapon).toHaveBeenCalledWith('owner', linked);
    await new Promise(resolve => setImmediate(resolve));
    expect(player.nftWeapon.trait).toBe('crit');
    expect(player.nftWeapon.experience).toBe(80);
    await player.nftWeapon.incrementExperience(40);
    player.accumulatedExperience = 20;
    await Promise.all([player.nftWeapon.syncExperience(), player.syncExperience()]);
    expect(dao.saveNFTWeaponExperience).toHaveBeenCalledWith('owner', linked, 10);
    expect(dao.updateExperience).toHaveBeenCalledWith(tokenHash, 20);
    expect(player.nftWeapon.experience).toBe(90);
    expect(session.xp).toBe(420);
});

test('a different ID or a former holder cannot equip the linked weapon', async () => {
    const {player, dao} = setup();
    const kind = Types.getKindFromString(Types.addDynamicNFT(weapon));
    await player.handleMessage([Types.Messages.EQUIP_INVENTORY, kind, tokenHash]);
    expect(dao.walletHasNFT).not.toHaveBeenCalled();
    dao.walletHasNFT.mockResolvedValue(false);
    await player.handleMessage([Types.Messages.EQUIP_INVENTORY, kind, linked]);
    expect(dao.walletHasNFT).toHaveBeenCalledWith('owner', linked, {fresh: true});
    expect(dao.saveWeapon).not.toHaveBeenCalled();
    expect(dao.loadNFTWeapon).not.toHaveBeenCalled();
    expect(player.broadcast).not.toHaveBeenCalled();
});

test('a ranged weapon registered first can be equipped on its linked avatar', async () => {
    const {player, dao, session} = setup();
    const bow = {nftId: '0xbbbb_7', tokenHash: '0xbbbb_7', assetType: 'ranged_weapon'};
    const bowKind = Types.getKindFromString(Types.addDynamicNFT(bow));
    player.nftId = session.nftId = '0xlinked_456';
    Types.addDynamicNFT({nftId: player.nftId, tokenHash: bow.tokenHash, assetType: 'looper'});
    await player.handleMessage([Types.Messages.EQUIP_INVENTORY, bowKind, bow.nftId]);
    expect(dao.saveWeapon).toHaveBeenCalledWith('owner', player.nftId, 'NFT_bbbb_7');
    await new Promise(resolve => setImmediate(resolve));
    expect(player.nftWeapon.isRanged()).toBe(true);
    expect(player.nftWeapon.weaponClass).toBe('bow');
});

test('login cannot substitute another NFT for the verified equipment', async () => {
    const {player, session} = setup();
    Object.assign(session, {mapId: 'main', gameData: {}, equippedWeapon: 'sword1'});
    player.server.id = 'world_main';
    player.connection = {close: jest.fn()};
    player.hasEnteredGame = false;
    const kind = Types.getKindFromString(Types.addDynamicNFT(weapon));
    await player.handleMessage([Types.Messages.HELLO, 'Test', 1, kind, 'session']);
    expect(player.connection.close).toHaveBeenCalledWith('Equipment changed. Please reconnect.');
});
