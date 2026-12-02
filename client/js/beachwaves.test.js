const vm = require('vm');
const fs = require('fs');
const path = require('path');
const source = fs.readFileSync(path.join(__dirname,'beachwaves.js'),'utf8');

function client() {
    let BeachWaves, now=0, refresh;
    vm.runInNewContext(source,{
        define:factory=>{BeachWaves=factory();}, performance:{now:()=>now},
        setInterval:callback=>{refresh=callback;return 1;}, clearInterval:()=>{refresh=null;},
        Types:{getKindAsString:()=> 'snake'}
    });
    const ui=Object.create(BeachWaves.prototype);
    ui.clock={textContent:'',classList:{toggle:jest.fn()},remove:jest.fn()};
    ui.game={audioManager:{playSound:jest.fn()},app:{settings:{getReducedMotion:()=>true}},
        player:{id:123,x:32,y:48},infoManager:{addDamageInfo:jest.fn()},
        combatFeedback:{addPlayerImpact:jest.fn()},getEntityById:id=>({id})};
    ui.battle={outgoing:{},incoming:{}};ui.phase='wave';
    return {ui,tick:ms=>{now+=ms;refresh?.();}};
}

test('the approach counts down audibly once per second; a new fight gets its own clock and urgent final seconds',()=>{
    const {ui,tick}=client();
    ui.showClock(4000,true);tick(1000);tick(150);tick(850);tick(1000);
    expect(ui.clock.textContent).toBe('Next wave in 1');
    expect(ui.game.audioManager.playSound.mock.calls.flat()).toEqual(Array(3).fill('ufo-countdown'));
    ui.stopClock();ui.showClock(26000,false);
    expect(ui.clock.textContent).toBe('0:26');tick(22000);
    expect(ui.clock.classList.toggle).toHaveBeenLastCalledWith('urgent',true);
    ui.stopClock();tick(10000);expect(ui.clock.textContent).toBe('0:04');
});

test('outgoing hits, defeats and range misses are distinct from incoming damage in the active encounter',()=>{
    const {ui}=client();
    ui.receive({phase:'hit',kind:1,damage:4,hp:4,maxHp:8});
    expect(ui.battle.outgoing.textContent).toContain('4/8 HP');
    ui.receive({phase:'hit',kind:1,damage:4,hp:0,maxHp:8});
    expect(ui.battle.outgoing.textContent).toContain('snake defeated');
    ui.receive({phase:'hurt',kind:1,attacker:22,damage:3});
    expect(ui.battle.incoming.textContent).toContain('−3 HP');
    expect(ui.game.combatFeedback.addPlayerImpact).toHaveBeenCalledWith(3,undefined,{id:22});
    expect(ui.game.infoManager.addDamageInfo).toHaveBeenCalledWith(-3,32,33,'received',123);
    ui.receive({phase:'miss'});expect(ui.battle.outgoing.textContent).toContain('Out of reach');
    ui.phase='warning';ui.receive({phase:'hurt',kind:1,damage:4});
    expect(ui.game.combatFeedback.addPlayerImpact).toHaveBeenCalledTimes(1);
});
