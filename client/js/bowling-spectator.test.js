const fs = require('node:fs');
const vm = require('node:vm');
const rules = require('../apps/bowling/rules');
const {fromRoll} = require('./bowling-spectator');

function renderer() {
    let extension;
    const points = [];
    const ctx = {canvas:{width:200,height:200},fillRect(...point) { points.push([this.fillStyle,...point]); }};
    vm.runInNewContext(fs.readFileSync(require.resolve('./bowling-spectator-worker.js'), 'utf8'), {
        self:{RendererExtensions:{register(_id,value) { extension = value; }}}
    });
    return (shot, healthTime, reducedMotion = false) => {
        points.length = 0;
        extension.draw(ctx, {...shot, anchor:{x:129,y:142.5},at:0}, {cameraX:2040,cameraY:2200,healthTime,reducedMotion});
        return points;
    };
}

test('replays the accepted ball trajectory and actual knockdown count without modifying the rules', () => {
    const mask = rules.fullRack, release = {position:0,angle:0,power:78};
    const shot = fromRoll({mask,release});
    const result = rules.simulate(mask,release,true);
    expect(shot.frames[0]).toEqual([result.frames[0].ball.x,result.frames[0].ball.y]);
    expect(shot.knocked).toBe(rules.count(mask)-rules.count(result.remaining));
    expect(shot.impactMs).toBe(result.impactMs);
    expect(shot.knocked).toBeGreaterThan(0);
    const draw = renderer();
    expect(draw(shot,0)).toContainEqual(['#612650',22,77,5,4]);
    expect(draw(shot,0,true)).toEqual([]);
    expect(draw(shot,shot.impactMs,true)).not.toEqual([]);
});

test('rejects invalid inputs; a gutter ball does not light the pin deck', () => {
    expect(fromRoll({mask:2048,release:{position:0,angle:0,power:90}})).toBeNull();
    expect(fromRoll({mask:1023,release:{position:101,angle:0,power:90}})).toBeNull();
    const shot = fromRoll({mask:1023,release:{position:100,angle:100,power:100}});
    expect(shot.knocked).toBe(0);
    expect(renderer()(shot,400,true)).toEqual([]);
});
