const vm = require('vm');
const fs = require('fs');
const Stage = require('../../shared/js/taiko-stage');
const songs = require('../../shared/js/band-songs');

function fixture() {
    let Band;
    const audio = {sync: jest.fn(), quiet: jest.fn(), sound: jest.fn()};
    const view = {sync: jest.fn(), open: jest.fn(), status: jest.fn()};
    const game = {
        map: {triggers: {}}, renderer: {registerExtension: jest.fn(), setExtensionData: jest.fn(), setWideView: jest.fn()},
        player: {id: 42, gridX: 79, gridY: 310, stop: jest.fn(), disengage: jest.fn()},
        client: {sendMessage: jest.fn()}
    };
    vm.runInNewContext(fs.readFileSync(require.resolve('./taiko-band'), 'utf8'), {
        define: (_, factory) => { Band = factory(Stage, function (game, pulse) { audio.pulse = pulse; return audio; }, function () { return view; }); },
        Types: {Messages: {BAND: 84}, Orientations: {DOWN: 2}}
    });
    const band = new Band(game);
    function sync(own) {
        band.receive({type: 'sync', own, members: [null, {id: 42, name: 'Loopy', auto: false}, null, null], leader: 1, song: -1, elapsed: 0});
    }
    return {band, audio, game, view, sync};
}

test('the stage picker opens on walkable instrument tiles, clear of the NFT doors and audience', () => {
    const {game} = fixture();
    const stage = game.map.triggers.band;
    const server = require('../../server/maps/world_server_taikotown.json');
    const client = require('../maps/world_client_taikotown.json');
    for (const {x, y} of Stage.instruments) {
        expect(stage.contains({gridX: x, gridY: y})).toBe(true);
        for (const map of [client, server]) {
            expect(map.collisions).not.toContain(y * map.width + x);
            expect(map.doors.some(door => door.x === x && door.y === y)).toBe(false);
        }
    }
    expect(stage.contains({gridX: 79, gridY: 311})).toBe(false);
    expect(stage.contains({gridX: 74, gridY: 308})).toBe(false);
});

test('only an acknowledged player plays locally, relay messages do not echo, and leaving restores their position', () => {
    const {game, audio, band, sync} = fixture();
    band.open({});
    band.strike(0);
    expect(audio.sound).not.toHaveBeenCalled();
    sync(1);
    expect(band.poseFor(game.player)).toMatchObject({x: 78 * 16, hideItem: true});
    expect(game.player.gridX).toBe(79);
    expect(band.poseFor({id: 41})).toBeUndefined();
    band.strike(0);
    expect(game.client.sendMessage).toHaveBeenCalledWith([84, 'hit', 0, 0]);
    expect(audio.sound).toHaveBeenCalledWith(1, expect.objectContaining({pitches: [36]}));
    const hit = {type: 'hit', slot: 2, pitches: [1], length: 130, at: 0};
    band.receive(hit);
    expect(audio.sound).toHaveBeenLastCalledWith(2, hit, 0);
    expect(game.client.sendMessage).toHaveBeenCalledTimes(1);
    band.close();
    expect(game.client.sendMessage).toHaveBeenLastCalledWith([84, 'leave', 0, 0]);
    band.receive({type: 'quiet'});
    expect(band.poseFor(game.player)).toBeUndefined();
    band.destroy();
    expect(game.renderer.setExtensionData).toHaveBeenLastCalledWith('taiko-band', null);
});

test('a song tap sends the same chart position used to sound the note locally', () => {
    const {band, audio, game} = fixture();
    band.open({});
    band.receive({type: 'sync', own: 0, members: [{id: 42, auto: false}, null, null, null], leader: 0, song: 1});
    audio.song = songs[1];
    audio.elapsed = 3182.25;
    band.strike(1);
    expect(audio.sound).toHaveBeenCalledWith(0, expect.objectContaining({pitches: [65]}));
    expect(game.client.sendMessage).toHaveBeenCalledWith([84, 'hit', 1, 3182.25]);
});

test('a late join acknowledgement cannot keep an instrument after closing the dialog', () => {
    const {band, game, sync} = fixture();
    sync(1);
    expect(game.client.sendMessage).toHaveBeenCalledWith([84, 'leave', 0, 0]);
    expect(band.state.own).toBe(-1);
});

test('late spectators use their delayed chart clock and receive the live lineup without taking a spot', () => {
    const {game, band, audio} = fixture();
    game.currentTime = 16200;
    audio.song = songs[0];
    audio.elapsed = 4890;
    band.receive({type: 'sync', own: -1, song: 0, leader: 1, elapsed: 5000,
        members: [null, {id: 14, name: 'Riff'}, null, null]});
    const screens = game.renderer.setExtensionData.mock.calls.find(([id, data]) => id === 'taiko-screens' && data)[1];
    expect(screens).toMatchObject({title: songs[0].title, startedAt: 11310, beat: songs[0].countIn / 4});
    expect(screens.stands[1]).toMatchObject({playerId: 14, name: 'Riff'});
    expect(game.renderer.setExtensionData).toHaveBeenCalledWith('taiko-crowd', screens);
    expect(game.arcadeSession).toBeUndefined();
    band.receive({type: 'quiet'});
    expect(game.renderer.setExtensionData.mock.calls.slice(-2)).toEqual(expect.arrayContaining([
        ['taiko-crowd', null], ['taiko-screens', null]
    ]));
});

test('musicians bounce on their audible hit only and stand changes clear the last player’s pulse', () => {
    const {band, sync, game, audio} = fixture();
    game.app = {settings: {getReducedMotion: () => false}};
    sync(-1);
    const rest = band.poseFor(game.player).y;
    game.currentTime = 100;
    audio.pulse(1, 120);
    expect(band.poseFor(game.player).y).toBe(rest);
    game.currentTime = 350;
    expect(band.poseFor(game.player).y).toBeLessThan(rest);
    game.app.settings.getReducedMotion = () => true;
    expect(band.poseFor(game.player).y).toBe(rest);
    game.app.settings.getReducedMotion = () => false;
    band.receive({type: 'sync', own: -1, leader: 1, song: -1, members: [null, {id: 14, name: 'Moss'}, null, null]});
    expect(band.poseFor({id: 14}).y).toBe(rest);
    expect(band.poseFor(game.player)).toBeUndefined();
});
