const fs = require('fs');
const path = require('path');
const vm = require('vm');
const pool = require('./pool');
const spectator = require('./spectator');

test('only broadcasts a bounded deterministic snapshot, preserving ball order and position', () => {
    const game = pool.create('match', 1);
    game.secret = 'no player metadata';
    game.balls[7].sunk = true;
    game.balls[0].x += .1254;
    const cue = spectator.encode(game, 9.5, .82);
    const shot = spectator.decode(cue);
    expect(cue).not.toContain('secret');
    expect(cue.length).toBeLessThan(1024);
    expect(shot).toMatchObject({power:.82, mode:'match', turn:1, balls:game.balls});
    expect(shot.angle).toBeCloseTo(-3.0664,4);
});

test('rejects invalid racks, launch settings and extra data', () => {
    const game = pool.create();
    for (const [angle, power] of [[NaN,.7], [0,0], [1,1.1]]) expect(spectator.decode(spectator.encode(game,angle,power))).toBeNull();
    game.balls[0].id = 1;
    expect(spectator.decode(spectator.encode(game,0,.7))).toBeNull();
    expect(spectator.decode(spectator.prefix + ' '.repeat(1100))).toBeNull();
    expect(spectator.decode(spectator.prefix + 'not JSON')).toBeNull();
});

test('worker replays the balls natively, honours reduced motion and fades out of scope', () => {
    const register = jest.fn();
    const self = {PocketPool:pool, PocketPoolSpectator:spectator, RendererExtensions:{register}};
    vm.runInNewContext(fs.readFileSync(path.resolve(__dirname,'../../js/pocketpool-spectator-worker.js'),'utf8'),
        {self, importScripts:() => {}});
    const {draw} = register.mock.calls[0][1];
    const stamps = [];
    const ctx = {canvas:{width:480,height:320}, fillRect(...rect) {stamps.push([this.fillStyle,...rect]);}};
    const data = {type:spectator.encode(pool.create(),0,.9),at:1000,anchor:{x:10,y:11},sceneId:2};
    const view = {sceneId:2, cameraX:100, cameraY:100, healthTime:1000};
    draw(ctx,data,view);
    const start = stamps.find(x=>x[0]==='#fff0ce');
    expect(stamps[0].slice(1)).toEqual([43,79,35,14]);
    stamps.length=0;
    draw(ctx,data,{...view,healthTime:1270});
    expect(stamps.find(x=>x[0]==='#fff0ce')).not.toEqual(start);
    stamps.length=0;
    draw(ctx,data,{...view,reducedMotion:true});
    const staticFrame=stamps.slice();
    stamps.length=0;
    draw(ctx,data,{...view,healthTime:1350,reducedMotion:true});
    expect(stamps).toEqual(staticFrame);
    stamps.length=0;
    draw(ctx,data,{...view,sceneId:3});
    draw(ctx,data,{...view,healthTime:8000});
    expect(stamps).toEqual([]);
});
