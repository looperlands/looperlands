const Bowler = require('./bowler');

test('preview gathers and swings, then the accepted roll follows through and settles', () => {
    const {pose} = Bowler;
    expect(pose('aim', 0, 0).hand).toBeLessThan(pose('charge', .9, 0).hand);
    expect(pose('pending', 1, 0)).toEqual(pose('charge', .9, 0));
    expect(pose('roll', 1, 0)).toMatchObject({hand:0, animation:'atk_up'});
    expect(pose('roll', 1, 100).advance).toBeGreaterThan(pose('roll', 1, 0).advance);
    expect(pose('roll', 1, 400).animation).toBe('idle_up');
    expect(pose('roll', 1, 0, true)).toBe(pose('roll', 1, 400, true));
});

test('limiting the frame to the actual spritesheet protects short or sparse avatars', () => {
    const avatar = {image:{naturalWidth:128,naturalHeight:192},
        config:{width:32,height:32,animations:{idle_up:{row:5,length:2},atk_up:{row:3,length:9}}}};
    expect(Bowler.frame(avatar, 'atk_up', 8)).toEqual({x:96,y:96});
    expect(Bowler.frame(avatar, 'walk_up', 3)).toEqual({x:32,y:160});
    avatar.config.animations.atk_up.row = 10;
    expect(Bowler.frame(avatar, 'atk_up', 3)).toBeNull();
});
