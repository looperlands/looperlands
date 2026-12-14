global.Types={};require('../../shared/js/gametypes');const Checkpoint=require('./checkpoint'),Utils=require('./utils');
afterEach(()=>jest.restoreAllMocks());
test('legacy checkpoints skip blocked spawn tiles and report empty areas instead of spawning into walls',()=>{
    jest.spyOn(Utils,'randomInt').mockReturnValue(0);const checkpoint=new Checkpoint(1,2,3,2,1,(x,y)=>x===3&&y===3);expect(checkpoint.getRandomPosition()).toEqual({x:3,y:3});expect(checkpoint.contains(2,3)).toBe(true);expect(checkpoint.contains(4,3)).toBe(false);expect(()=>new Checkpoint(2,2,3,1,1,()=>false).getRandomPosition()).toThrow(/no walkable spawn/);
});
test('fractional legacy bounds select only whole tiles inside the checkpoint', () => {
    const random = jest.spyOn(Utils, 'randomInt');
    const checkpoint = new Checkpoint(8, 2.25, 3.75, 2.25, 1.5);
    const positions = [];
    for (let index = 0; index < 4; index++) {
        random.mockReturnValue(index);
        const position = checkpoint.getRandomPosition();
        expect(checkpoint.contains(position.x, position.y)).toBe(true);
        positions.push(position);
    }
    expect(positions).toEqual([{x: 3, y: 4}, {x: 4, y: 4}, {x: 3, y: 5}, {x: 4, y: 5}]);
    expect(random).toHaveBeenLastCalledWith(0, 3);
    expect(() => new Checkpoint(9, 2.1, 3, 0.2, 1).getRandomPosition()).toThrow(/no spawn tiles/);
});
