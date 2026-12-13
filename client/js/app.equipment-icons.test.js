const fs = require('fs');
const vm = require('vm');

function setup(avatar, scale) {
    const armor = {style: {}}, weapon = {style: {}};
    const cardArtwork = {
        cancel: jest.fn(),
        sources: jest.fn((_game, _app, type) => [{url: type === 'avatar' ? avatar.filepath : '/bow.png'}]),
        render: jest.fn()
    };
    let app;
    vm.runInNewContext(fs.readFileSync(require.resolve('./app'), 'utf8'), {
        define(dependencies, factory) {
            app = factory(...dependencies.map(name => name === 'cardartwork' ? cardArtwork : undefined));
        },
        Class: {extend: methods => methods},
        document: {getElementById: id => ({armor, weapon})[id]},
        Types: {getKindFromString: name => name, isRangedWeapon: name => name === 'bow'}
    });
    app.dynamicNFTIconURL = {};
    app.game = {
        player: {getWeaponName: () => 'bow', getSpriteName: () => avatar.name, normalSprite: avatar},
        renderer: {getScaleFactor: () => scale}
    };
    return {app, armor, weapon, cardArtwork};
}

test.each([
    [1, 'firefox', '/img/1/firefox.png'],
    [2, 'clotharmor', '/img/2/clotharmor.png'],
    [3, 'NFT_example', 'https://looperlands.sfo3.digitaloceanspaces.com/assets/looper/1/example.png']
])('HUD at scale %i renders %s from the current sprite without changing the weapon slot', (scale, name, filepath) => {
    const {app, armor, weapon, cardArtwork} = setup({name, filepath}, scale);

    app.initEquipmentIcons();

    expect(cardArtwork.sources).toHaveBeenCalledWith(app.game, app, 'avatar');
    expect(cardArtwork.render).toHaveBeenCalledWith(armor, [{url: filepath}], null, {slot: true});
    expect(cardArtwork.render).toHaveBeenCalledWith(weapon, [{url: '/bow.png'}], null, {slot: true});
});
