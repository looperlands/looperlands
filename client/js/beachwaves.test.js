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
    ui.game={audioManager:{playSound:jest.fn()},app:{settings:{isCombatInfoVisible:()=>true}},
        player:{id:123,x:32,y:48},infoManager:{addDamageInfo:jest.fn()},
        combatFeedback:{addPlayerImpact:jest.fn()},getEntityById:id=>({id,x:64,y:80})};
    ui.phase='wave';
    return {ui,tick:ms=>{now+=ms;refresh?.();}};
}

test('the approach counts down audibly once per second; a new fight gets its own clock and urgent final seconds',()=>{
    const {ui,tick}=client();
    ui.showClock(4000,true);tick(1000);tick(150);tick(850);tick(1000);
    expect(ui.clock.textContent).toBe('Starts in 1');
    expect(ui.game.audioManager.playSound.mock.calls.flat()).toEqual(Array(3).fill('ufo-countdown'));
    ui.stopClock();ui.showClock(26000,false);
    expect(ui.clock.textContent).toBe('0:26');tick(22000);
    expect(ui.clock.classList.toggle).toHaveBeenLastCalledWith('urgent',true);
    ui.stopClock();tick(10000);expect(ui.clock.textContent).toBe('');
});

test('outgoing hits, defeats and range misses are distinct from incoming damage in the active encounter',()=>{
    const {ui}=client();
    ui.receive({phase:'hit',kind:1,target:88,damage:4,hp:4,maxHp:8});
    expect(ui.game.infoManager.addDamageInfo).toHaveBeenLastCalledWith('4/8 HP',64,48,'emote',88);
    ui.receive({phase:'hit',kind:1,target:88,damage:4,hp:0,maxHp:8});
    expect(ui.game.infoManager.addDamageInfo).toHaveBeenLastCalledWith('snake down',64,48,'emote',88);
    ui.receive({phase:'hurt',kind:1,attacker:22,damage:3});
    expect(ui.game.combatFeedback.addPlayerImpact).toHaveBeenCalledWith(3,undefined,{id:22,x:64,y:80});
    expect(ui.game.infoManager.addDamageInfo).toHaveBeenCalledWith(-3,32,33,'received',123);
    ui.receive({phase:'miss'});expect(ui.game.infoManager.addDamageInfo).toHaveBeenLastCalledWith('Out of reach',32,33,'emote',123);
    ui.phase='warning';ui.receive({phase:'hurt',kind:1,damage:4});
    expect(ui.game.combatFeedback.addPlayerImpact).toHaveBeenCalledTimes(1);
});

test('approaching the marshal offers a prompt, then combat hides both the panel and prompt',()=>{
    const {ui}=client();
    Object.assign(ui,{near:()=>true,panel:{hidden:false},invite:{hidden:true},readout:{hidden:true},summary:{}});
    ui.game.showNotification=jest.fn();
    ui.prompt();
    expect(ui.invite.hidden).toBe(false);
    expect(ui.panel.hidden).toBe(true);
    ui.panel.hidden=false; // The player explicitly opened the marshal menu.
    ui.drawBattle({phase:'warning',wave:2,total:10,remaining:7,lanes:['east'],startsInMs:4000},true,0);
    expect(ui.panel.hidden).toBe(true);
    expect(ui.invite.hidden).toBe(true);
    expect(ui.readout.hidden).toBe(false);
    expect(ui.summary.textContent).toBe('Wave 1 cleared!');
    expect(ui.game.showNotification).toHaveBeenCalledWith('Wave 1 cleared! · Incoming from east');
    ui.drawBattle({phase:'wave',wave:2,total:10,remaining:7,away:true,timeLeftMs:26000},true,0);
    expect(ui.summary.textContent).toBe('Wave 2/10 · 7 left · Away');
    expect(ui.game.showNotification).toHaveBeenCalledWith('Outside the fight · Return before time runs out');
});
