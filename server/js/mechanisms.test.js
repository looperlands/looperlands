const {createScene,validate,catalog} = require('./mechanisms');

const floor = {width:8,height:5,collisions:[11],hiddenLayers:{Span:{21:7}},triggers:[{trigger:'cargo'}]};
const options = {...floor,...catalog(floor,['mill.ready'])};
const plate = {type:'plate',x:2,y:2};
const toggle = {type:'switch',x:3,y:2};
const rule = {id:'span',name:'Span',match:'all',inputs:[plate,toggle],output:{type:'layer',id:'Span'}};
const door = {type:'trigger',id:'lift'};
function setup(entries) {
    validate(entries,options);
    const triggers = new Set(), a={x:1,y:2,hasEnteredGame:true,isBot:()=>false}, b={...a};
    const world={map:floor,players:{a,b},showLayer:jest.fn(),hideLayer:jest.fn(),
        activateTrigger:jest.fn(id=>triggers.add(id)),deactivateTrigger:jest.fn(id=>triggers.delete(id)),
        checkTriggerActive:id=>triggers.has(id)};
    const scene=createScene(world,entries);
    scene.tick();
    return {world,scene,a,b};
}

test('two players can cooperate, a held switch toggles once and a bridge waits for a safe close',()=>{
    const {world,scene,a,b}=setup([rule]);
    a.x=3; scene.tick(); b.x=3; scene.tick();
    expect(world.showLayer).not.toHaveBeenCalled();
    a.x=2; scene.tick(); scene.tick();
    expect(world.showLayer).toHaveBeenCalledTimes(1);
    expect(scene.packet().rendererExtensions[0].data).toMatchObject([{active:true},{held:true,active:true}]);
    b.x=5;scene.tick();a.x=1;scene.tick();
    expect(world.hideLayer).not.toHaveBeenCalled();
    b.x=4;scene.tick();scene.tick();
    expect(world.hideLayer).toHaveBeenCalledTimes(1);
    b.x=3;scene.tick();a.x=2;scene.tick();
    expect(world.showLayer).toHaveBeenCalledTimes(1);
});

test('one switch can feed a door and a layer, with independent state per world',()=>{
    const entries=[{...rule,inputs:[toggle],output:door},{...rule,id:'second',inputs:[toggle]}];
    const {world,scene,a}=setup(entries);
    const other=setup(entries);
    a.x=3;scene.tick();scene.tick();other.scene.tick();
    expect(world.activateTrigger).toHaveBeenCalledTimes(1);
    expect(world.showLayer).toHaveBeenCalledWith(null,'Span');
    expect(other.world.checkTriggerActive('lift')).toBe(false);
    a.x=4;scene.tick();a.x=3;scene.tick();
    expect(world.deactivateTrigger).toHaveBeenCalledWith('lift');
});

test('a plate releases on the last departure and ignores dead, absent and bot players',()=>{
    const {world,scene,a,b}=setup([{...rule,match:'any',inputs:[plate,{...plate,x:4}],output:door}]);
    a.x=2;b.x=4;scene.tick();
    a.isDead=true;scene.tick();
    expect(world.checkTriggerActive('lift')).toBe(true);
    scene.forget(b);
    delete world.players.b;
    expect(world.checkTriggerActive('lift')).toBe(false);
    a.isDead=false;a.isBot=()=>true;scene.tick();
    expect(world.activateTrigger).toHaveBeenCalledTimes(1);
});

test('an existing trigger can power a layer without a client extension',()=>{
    const {world,scene}=setup([{...rule,inputs:[{type:'trigger',id:'cargo'}]}]);
    world.activateTrigger('cargo');scene.tick();
    expect(world.showLayer).toHaveBeenCalledWith(null,'Span');
    expect(scene.packet()).toBeUndefined();
});

test.each([
    [{...rule,inputs:[]}], [{...rule,match:'unknown'}], [{...rule,inputs:[{...plate,y:1,x:3}]}],
    [{...rule,inputs:[{...plate,x:8}]}], [{...rule,inputs:[{...plate,y:2.5}]}],
    [{...rule,inputs:[plate,{...toggle,x:2}]}], [{...rule,inputs:[{type:'signal',id:'unknown'}]}],
    [{...rule,output:{type:'layer',id:'missing'}}], [{...rule,output:{...door,id:'constructor'}}],
    [{...rule,output:{...door,id:'cargo'}}], [{...rule,inputs:[door],output:door}],
    [rule,{...rule,id:'other'}]
])('rejects invalid wiring before runtime %#',(...entries)=>{
    expect(()=>validate(entries,options)).toThrow();
});
