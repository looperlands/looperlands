const P=require('./mapmakerpath');
test('route preview follows cardinal paths within the runtime area and rejects blocked or door waypoints',()=>{const map={width:8,height:8,collisions:[2+2*8],doors:[{x:4,y:4}]},area={x:1,y:1,width:5,height:5};const result=P.find(map,{x:1,y:2},{x:3,y:2},area);expect(result.path).toHaveLength(5);expect(result.path.some(p=>p.x===2&&p.y===2)).toBe(false);expect(P.find(map,{x:1,y:2},{x:4,y:4},area).error).toBeTruthy();expect(P.find(map,{x:1,y:2},{x:6,y:2},area).error).toBeTruthy();const links=P.route(map,[{x:1,y:1},{x:3,y:1}],area);expect(links).toHaveLength(2);expect(links.every(l=>!l.error)).toBe(true);});

test('walkthroughs can opt into a larger search without changing the existing waypoints budget', () => {
    const {find} = require('./mapmakerpath');
    const map = {width:90,height:90,collisions:[]}, start={x:1,y:1}, end={x:85,y:85};
    expect(find(map,start,end).error).toMatch(/search budget/);
    const {path} = find(map,start,end,undefined,100000);
    expect(path[0]).toEqual(start);
    expect(path.at(-1)).toEqual(end);
    expect(path).toHaveLength(169);
});
