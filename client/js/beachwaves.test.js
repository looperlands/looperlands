const vm = require('vm');
const fs = require('fs');
const path = require('path');
const source = fs.readFileSync(path.join(__dirname,'beachwaves.js'),'utf8');

function client() {
    let BeachWaves, now=0, refresh;
    const saved=new Map();
    vm.runInNewContext(source,{
        define:factory=>{BeachWaves=factory();}, performance:{now:()=>now},
        setInterval:callback=>{refresh=callback;return 1;}, clearInterval:()=>{refresh=null;},setTimeout:jest.fn(),clearTimeout:jest.fn(),
        localStorage:{getItem:key=>saved.get(key),setItem:(key,value)=>saved.set(key,value)},
        Types:{getKindAsString:()=> 'snake'}
    });
    const ui=Object.create(BeachWaves.prototype);
    ui.clock={textContent:'',classList:{toggle:jest.fn()},remove:jest.fn()};
    ui.game={audioManager:{playSound:jest.fn()},app:{settings:{isCombatInfoVisible:()=>true}},
        player:{id:123,x:32,y:48},infoManager:{addDamageInfo:jest.fn()},
        combatFeedback:{addPlayerImpact:jest.fn()},getEntityById:id=>({id,x:64,y:80})};
    ui.phase='wave';ui.clearCard={hidden:true};
    Object.assign(ui,{panel:{hidden:false}, invite:{hidden:true}, summary:{}, detail:{}, readout:{hidden:true,style:{setProperty:jest.fn()}}});
    ui.game.showNotification=jest.fn();ui.game.updateBars=jest.fn();
    return {ui,saved,tick:ms=>{now+=ms;refresh?.();}};
}

test('the approach counts down audibly once per second; a new fight gets its own clock and urgent final seconds',()=>{
    const {ui,tick}=client();
    ui.showClock(4000,true);tick(1000);tick(150);tick(850);tick(1000);
    expect(ui.clock.textContent).toBe('Starts in 1');
    expect(ui.game.audioManager.playSound.mock.calls.flat()).toEqual(Array(3).fill('ufo-countdown'));
    ui.stopClock();ui.showClock(30000,false);
    expect(ui.clock.textContent).toBe('0:30');
    expect(ui.game.infoManager.addDamageInfo).not.toHaveBeenCalledWith('0:30',32,2,'waveClock',123);
    tick(26000);
    expect(ui.game.infoManager.addDamageInfo).toHaveBeenLastCalledWith('0:04',32,2,'waveClock',123);
    ui.stopClock();tick(10000);expect(ui.clock.textContent).toBe('');
});

test('outgoing hits, defeats and range misses are distinct from incoming damage in the active encounter',()=>{
    const {ui}=client();
    ui.receive({phase:'hit',kind:1,target:88,damage:4,hp:4,maxHp:8});
    expect(ui.game.infoManager.addDamageInfo).toHaveBeenLastCalledWith('4/8 HP',64,48,'emote',88);
    ui.receive({phase:'hit',kind:1,target:88,damage:4,hp:0,maxHp:8});
    expect(ui.game.infoManager.addDamageInfo).toHaveBeenCalledTimes(1);
    ui.receive({phase:'hurt',kind:1,attacker:22,damage:3});
    expect(ui.game.combatFeedback.addPlayerImpact).toHaveBeenCalledWith(3,undefined,{id:22,x:64,y:80});
    expect(ui.game.infoManager.addDamageInfo).toHaveBeenCalledWith(-3,32,33,'received',123);
    ui.receive({phase:'miss'});expect(ui.game.infoManager.addDamageInfo).toHaveBeenLastCalledWith('Out of reach',32,33,'emote',123);
    ui.phase='warning';ui.receive({phase:'hurt',kind:1,damage:4});
    expect(ui.game.combatFeedback.addPlayerImpact).toHaveBeenCalledTimes(1);
});

test('approaching the sign offers a prompt, then combat hides both the panel and prompt',()=>{
    const {ui}=client();
    ui.near=()=>true;
    ui.prompt();
    expect(ui.invite.hidden).toBe(false);
    expect(ui.panel.hidden).toBe(true);
    ui.panel.hidden=false; // The player explicitly opened the sign menu.
    ui.drawBattle({phase:'warning',wave:2,total:10,count:7,remaining:7,lanes:['east'],startsInMs:4000},true,0);
    expect(ui.panel.hidden).toBe(true);
    expect(ui.invite.hidden).toBe(true);
    expect(ui.readout.hidden).toBe(false);
    expect(ui.clearCard.textContent).toBe('Wave 1 cleared!');
    expect(ui.clearCard.hidden).toBe(false);
    expect(ui.game.showNotification).toHaveBeenCalledWith('Incoming from east');
    ui.drawBattle({phase:'wave',wave:2,total:10,count:7,remaining:7,away:true,timeLeftMs:30000},true,0);
    expect(ui.clearCard.hidden).toBe(true);
    expect(ui.summary.textContent).toBe('Wave 2/10 · 7 left · Away');
    expect(ui.game.showNotification).toHaveBeenCalledWith('Outside the fight · Normal combat · Clock still running');
});

test('reading the sign during an active run keeps its clock and combat view',()=>{
    const {ui}=client();
    ui.beacon={sign:17};ui.active=true;ui.showMenu=jest.fn();
    expect(ui.talk({id:17})).toBe(true);
    expect(ui.showMenu).not.toHaveBeenCalled();
    expect(ui.phase).toBe('wave');
});

test('floor marks use the ground worker and disappear when the run ends',()=>{
    const {ui}=client(), area={x:55,y:131,width:10,height:8};
    ui.beacon={area};
    ui.game.renderer={registerExtension:jest.fn(),setExtensionData:jest.fn()};
    ui.setFloorMarks(false);
    expect(ui.game.renderer.registerExtension).not.toHaveBeenCalled();
    ui.setFloorMarks(true);
    expect(ui.game.renderer.setExtensionData).toHaveBeenLastCalledWith('graveyard-waves',area);
    ui.setFloorMarks(false);
    expect(ui.game.renderer.setExtensionData).toHaveBeenLastCalledWith('graveyard-waves',null);
    const register=jest.fn();
    vm.runInNewContext(fs.readFileSync(path.join(__dirname,'graveyard-waves-worker.js'),'utf8'),{self:{RendererExtensions:{register}}});
    const [name,extension]=register.mock.calls[0];
    expect([name,extension.layer]).toEqual(['graveyard-waves','ground']);
    const ctx={save:jest.fn(),restore:jest.fn(),translate:jest.fn(),scale:jest.fn(),fillRect:jest.fn()};
    extension.draw(ctx,area,{cameraX:800,cameraY:2000});
    expect(ctx.translate.mock.calls).toEqual([[80,96],[80,224],[240,96],[240,224]]);
    expect(ctx.scale.mock.calls).toEqual([[1,1],[1,-1],[-1,1],[-1,-1]]);
});

test('Endless HUD tracks the current pack, remaining elites and crew status beyond wave ten',()=>{
    const {ui}=client();
    const area={x:55,y:131,width:10,height:8,laneTiles:{east:[64,135]}};
    ui.beacon={area};
    ui.game.renderer={registerExtension:jest.fn(),setExtensionData:jest.fn()};
    ui.active=true;
    const wave={mode:'endless',wave:14,title:'Bone patrol',count:24,remaining:24,elites:6,size:2,standing:2,hp:36};
    ui.receive({...wave,phase:'warning',startsInMs:4000,lanes:['east']});
    expect(ui.game.renderer.setExtensionData).toHaveBeenLastCalledWith('graveyard-waves',{...area,lanes:['east']});
    expect(ui.summary.textContent).toBe('Wave 14 · 24 left');
    expect(ui.detail.textContent).toBe('Bone patrol · 6 elites · 2/2 fighting');
    ui.receive({...wave,phase:'wave',timeLeftMs:15000,remaining:6,elites:1,standing:1,hp:0});
    expect(ui.game.renderer.setExtensionData).toHaveBeenLastCalledWith('graveyard-waves',area);
    expect(ui.readout.style.setProperty).toHaveBeenCalledWith('--cleared','75%');
    expect(ui.detail.textContent).toBe('Bone patrol · 1 elite · Down until clear');
    expect(ui.clock.textContent).toBe('0:15');
});

test('solo defeat never promises a crew revival',()=>{
    const {ui}=client();
    ui.active=true;ui.hp=2;
    ui.receive({phase:'wave',wave:1,total:10,count:5,remaining:3,elites:0,standing:0,size:1,hp:0});
    expect(ui.game.showNotification).not.toHaveBeenCalled();
});

test('classic bests keep their storage key and endless records can exceed ten even after reload',()=>{
    const {ui,saved}=client();
    ui.game.storage={nftId:'avatar',hasLocalStorage:()=>true};
    ui.beacon={mapId:'world_main'};
    saved.set('graveyard-waves:best:avatar:1','8');
    const classic={size:1,mode:'classic',total:10,best:3};
    const endless={size:1,mode:'endless',total:null,best:14};
    expect(ui.personalBest(classic)).toBe('Best on this device 8');
    expect(ui.personalBest(endless)).toBe('Best on this device 14');
    expect(ui.personalBest({...endless,best:5})).toBe('Best on this device 14');
    expect(ui.personalBest({...endless,best:5,size:2})).toBe('Best on this device 5');
    expect(ui.personalBest(classic)).toBe('Best on this device 8');
});

test('private strikes play one oriented attack without engaging or following the target',()=>{
    const {ui}=client();
    const target={id:99};
    const attacker={getOrientationTo:jest.fn(()=>3),hit:jest.fn()};
    ui.game.getEntityById=id=>id===123?attacker:id===99?target:null;
    ui.receive({phase:'swing',attacker:123,target:99});
    ui.receive({phase:'swing',attacker:123,target:98});
    expect(attacker.getOrientationTo).toHaveBeenCalledWith(target);
    expect(attacker.hit).toHaveBeenCalledTimes(1);
    expect(attacker.hit).toHaveBeenCalledWith(3);
    expect(ui.phase).toBe('wave');
});
