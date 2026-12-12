const fs = require('fs');
const path = require('path');
const vm = require('vm');

function setup() {
    class Mob {
        constructor(id) { Object.assign(this, {id, x: 40, y: 64, normalSprite: {offsetX: -4, offsetY: -8, width: 24, height: 32}}); }
        isVisible() { return true; }
    }
    let CombatFeedback;
    let HitFeel;
    vm.runInNewContext(fs.readFileSync(path.join(__dirname, 'hitfeel.js'), 'utf8'), {
        define: factory => { HitFeel = factory(); },
    });
    vm.runInNewContext(fs.readFileSync(path.join(__dirname, 'combatfeedback.js'), 'utf8'), {
        define: (deps, factory) => { CombatFeedback = factory(Mob, HitFeel); },
    });
    const settings = {getCombatEffectsEnabled: () => true, getReducedMotion: () => false};
    const mob = new Mob(7);
    const game = {started: true, mapId: 'main', app: {settings}, player: {target: mob}, entities: {7: mob}};
    const feedback = new CombatFeedback(game);
    // Keep coverage of the retained fallback separate from production hit-feel defaults.
    feedback.hitFeel.enabled = false;
    return {feedback, game, mob, settings, Mob};
}

test('positive confirmed hits animate independently and expire by elapsed time', () => {
    const {feedback, mob} = setup();
    feedback.addImpact(mob, 10, 1000);
    feedback.addImpact(mob, 20, 1050);
    feedback.addImpact(mob, 0, 1060);
    feedback.addImpact(mob, -5, 1060);
    const frame = feedback.getFrame(1100);
    expect(frame.impacts).toHaveLength(2);
    expect(frame.impacts[0].progress).toBeCloseTo(100 / 220);
    expect(frame.impacts[1].progress).toBeCloseTo(50 / 220);
    expect(feedback.getFrame(1220).impacts).toHaveLength(1);
    expect(feedback.getFrame(5000).impacts).toHaveLength(0);
});

test('counter shake is routed to the enabled in-game presentation layer',()=>{
    const {feedback}=setup();feedback.hitFeel.enabled=true;
    feedback.addCounterShake(1000);
    expect(feedback.getFrame(1000).shake.x).toBeGreaterThan(0);
    expect(feedback.getFrame(1150).shake).toEqual({x:0,y:0});
});

test('normal sessions use balanced presentation without any world-preview flags',()=>{
    const {feedback,game,mob}=setup();feedback.hitFeel.enabled=true;
    game.player.x=24;game.player.y=64;
    feedback.addImpact(mob,10,1000,false);
    expect(feedback.getFrame(1000)).toMatchObject({impacts:[],shake:{x:0,y:0},hitFeel:[{sparks:12,slash:true}]});
    expect(feedback.getOffset(mob,1000)).toEqual({x:5,y:0});
});

test('rapid hits are bounded and retain the most recent impacts', () => {
    const {feedback, mob} = setup();
    for (let i = 0; i < 100; i++) feedback.addImpact(mob, 10, 1000 + i);
    const impacts = feedback.getFrame(1100).impacts;
    expect(impacts).toHaveLength(24);
    expect(impacts[0].progress).toBeCloseTo(24 / 220);
});

test.each(['disabled', 'reduced motion'])('%s suppresses bursts while retaining the target', preference => {
    const {feedback, mob, settings} = setup();
    feedback.addImpact(mob, 10, 1000);
    if (preference === 'disabled') settings.getCombatEffectsEnabled = () => false;
    else settings.getReducedMotion = () => true;
    feedback.addImpact(mob, 10, 1050);
    const frame = feedback.getFrame(1100);
    expect(frame.impacts).toHaveLength(0);
    expect(frame.target).not.toBeNull();
});

test('marker follows the active target independently of hover', () => {
    const {feedback, game, mob, Mob} = setup();
    game.highlightedTarget = new Mob(8);
    expect(feedback.getFrame(1000).target).toEqual({x: 38, y: 62, width: 20, height: 20});
    mob.x += 16;
    expect(feedback.getFrame(1010).target.x).toBe(54);
    game.player.target = null;
    expect(feedback.getFrame(1020).target).toBeNull();
});

test.each(['dead', 'friendly', 'despawned', 'invisible'])('marker clears for a %s target', state => {
    const {feedback, game, mob} = setup();
    if (state === 'dead') mob.isDead = true;
    if (state === 'friendly') mob.isFriendly = true;
    if (state === 'despawned') delete game.entities[mob.id];
    if (state === 'invisible') mob.isVisible = () => false;
    expect(feedback.getFrame(1000).target).toBeNull();
});

test.each(['map', 'disconnect', 'death', 'stop', 'removed player'])('%s clears old bursts', transition => {
    const {feedback, game, mob} = setup();
    feedback.addImpact(mob, 10, 1000);
    if (transition === 'map') game.mapId = 'cobsfarm';
    if (transition === 'disconnect') game.started = false;
    if (transition === 'death') game.player.isDead = true;
    if (transition === 'stop') game.isStopped = true;
    if (transition === 'removed player') game.player = null;
    expect(feedback.getFrame(1050).impacts).toHaveLength(0);
});

function damageHandler(mob) {
    const gameSource = fs.readFileSync(path.join(__dirname, 'game.js'), 'utf8');
    const start = gameSource.indexOf('self.client.onPlayerDamageMob(function');
    const end = gameSource.indexOf('\n                    });', start) + '\n                    });'.length;
    const self = {currentTime: 1200, getEntityById: jest.fn(() => mob),
        infoManager: {addDamageInfo: jest.fn()}, combatFeedback: {addImpact: jest.fn()},
        client: {onPlayerDamageMob: handler => { self.handler = handler; }}};
    vm.runInNewContext(gameSource.slice(start, end), {self});
    return self;
}

test.each([0, -5])('server damage=%s does not produce a hit effect or damage number', damage => {
    const self = damageHandler({id: 7, x: 32, y: 48});
    self.handler(7, damage);
    expect(self.combatFeedback.addImpact).not.toHaveBeenCalled();
    expect(self.infoManager.addDamageInfo).not.toHaveBeenCalled();
});

test('confirmed mob damage produces exactly one effect and passes the target identity to text lanes', () => {
    const mob = {id: 7, x: 32, y: 48};
    const self = damageHandler(mob);
    self.handler(7, 5);
    expect(self.combatFeedback.addImpact).toHaveBeenCalledTimes(1);
    expect(self.combatFeedback.addImpact).toHaveBeenCalledWith(mob, 5, 1200, false);
    expect(self.infoManager.addDamageInfo).toHaveBeenCalledWith(5, 32, 33, 'inflicted', 7, false);
});

test('late damage for an already removed entity is ignored', () => {
    const self = damageHandler(undefined);
    self.handler(7, 5);
    expect(self.combatFeedback.addImpact).not.toHaveBeenCalled();
});

test('confirmed recoil points away from the attacker and leaves world positions untouched', () => {
    const {feedback, game, mob} = setup();
    Object.assign(game.player, {x: 24, y: 64});
    const position = {x: mob.x, y: mob.y};
    feedback.addImpact(mob, 10, 1000);
    expect(feedback.getOffset(mob, 1000)).toEqual({x: 2, y: 0});
    expect(feedback.getOffset(mob, 1080)).toEqual({x: 1, y: 0});
    expect(feedback.getOffset(mob, 1160)).toEqual({x: 0, y: 0});
    expect({x: mob.x, y: mob.y}).toEqual(position);
    Object.assign(game.player, {x: 40, y: 80});
    feedback.addImpact(mob, 10, 1200);
    expect(feedback.getOffset(mob, 1200)).toEqual({x: 0, y: -2});
});
test.each(['reduced', 'disabled', 'map', 'death', 'despawn', 'stop'])('recoil clears on %s', reason => {
    const {feedback, game, mob, settings} = setup();
    Object.assign(game.player, {x: 24, y: 64});
    feedback.addImpact(mob, 10, 1000);
    if (reason === 'reduced') settings.getReducedMotion = () => true;
    if (reason === 'disabled') settings.getCombatEffectsEnabled = () => false;
    if (reason === 'map') game.mapId = 'other';
    if (reason === 'death') mob.isDead = true;
    if (reason === 'despawn') delete game.entities[mob.id];
    if (reason === 'stop') game.isStopped = true;
    expect(feedback.getOffset(mob, 1010)).toEqual({x: 0, y: 0});
});

test('confirmed critical damage passes its status to the number without duplicating the hit effect', () => {
    const self = damageHandler({id: 7, x: 32, y: 48});
    self.handler(7, 15, true);
    expect(self.combatFeedback.addImpact).toHaveBeenCalledWith(expect.any(Object),15,1200,true);
    expect(self.infoManager.addDamageInfo).toHaveBeenCalledWith(15, 32, 33, 'inflicted', 7, true);
    expect(self.combatFeedback.addImpact).toHaveBeenCalledTimes(1);
});


test('authoritative remaining HP updates the mob immediately instead of estimating from damage',()=>{
    const mob={id:7,x:32,y:48,hitPoints:100,maxHitPoints:100};const self=damageHandler(mob);
    self.handler(7,15,false,{hp:70,maxHp:100});expect(mob.hitPoints).toBe(70);
});


test('only confirmed critical hits shake, with a bounded pulse that rapid hits cannot extend',()=>{
    const {feedback,mob}=setup();
    feedback.addImpact(mob,10,1000);expect(feedback.getFrame(1000).shake).toEqual({x:0,y:0});
    feedback.addImpact(mob,0,1000,true);expect(feedback.getFrame(1000).shake).toEqual({x:0,y:0});
    feedback.addImpact(mob,10,1000,true);expect(feedback.getFrame(1000).shake).toEqual({x:2,y:1});
    for(let t=1010;t<1180;t+=10){
        feedback.addImpact(mob,10,t,true);
        const shake=feedback.getFrame(t).shake;
        expect(Math.abs(shake.x)).toBeLessThanOrEqual(2);expect(Math.abs(shake.y)).toBeLessThanOrEqual(1);
    }
    expect(feedback.getFrame(1180).shake).toEqual({x:0,y:0});
});

test.each(['reduced','disabled','map','stop','death'])('critical shake clears on %s',reason=>{
    const {feedback,mob,game,settings}=setup();feedback.addImpact(mob,10,1000,true);
    if(reason==='reduced')settings.getReducedMotion=()=>true;
    if(reason==='disabled')settings.getCombatEffectsEnabled=()=>false;
    if(reason==='map')game.mapId='other';
    if(reason==='stop')game.isStopped=true;
    if(reason==='death')game.player.isDead=true;
    expect(feedback.getFrame(1010).shake).toEqual({x:0,y:0});
});

test('hiding the hit-target marker leaves targeting and impact feedback intact',()=>{
    const {feedback,mob,game,settings}=setup();settings.getHitTargetIndicatorEnabled=()=>false;
    feedback.addImpact(mob,10,1000);
    expect(feedback.getFrame(1000)).toMatchObject({target:null,impacts:[expect.any(Object)]});
    expect(game.player.target).toBe(mob);
    settings.getHitTargetIndicatorEnabled=()=>true;
    expect(feedback.getFrame(1010).target).not.toBeNull();
});
test('camera shake can be disabled during a pulse while hit bursts and recoil remain',()=>{
    const {feedback,mob,settings,game}=setup();game.player.x=24;game.player.y=64;
    settings.getCameraShakeEnabled=()=>true;
    feedback.addImpact(mob,10,1000,true);
    expect(feedback.getFrame(1000).shake).toEqual({x:2,y:1});
    settings.getCameraShakeEnabled=()=>false;
    expect(feedback.getFrame(1010)).toMatchObject({shake:{x:0,y:0},impacts:[expect.any(Object)]});
    expect(feedback.getOffset(mob,1010)).toEqual({x:2,y:0});
    feedback.addShake(1020);expect(feedback.getFrame(1020).shake).toEqual({x:0,y:0});
});
test('camera shake is independent of optional impact bursts and still respects reduced motion',()=>{
    const {feedback,mob,settings}=setup();
    settings.getCombatEffectsEnabled=()=>false;settings.getCameraShakeEnabled=()=>true;
    feedback.addImpact(mob,10,1000,true);
    expect(feedback.getFrame(1000)).toMatchObject({impacts:[],shake:{x:2,y:1}});
    settings.getReducedMotion=()=>true;
    expect(feedback.getFrame(1010).shake).toEqual({x:0,y:0});
});

function healthHandler() {
    const gameSource = fs.readFileSync(path.join(__dirname, 'game.js'), 'utf8');
    const start = gameSource.indexOf('self.client.onPlayerChangeHealth(function');
    const end = gameSource.indexOf('\n                    });', start) + '\n                    });'.length;
    const attacker = {id: 7};
    const player = {id: 1, x: 32, y: 48, hitPoints: 100, die: jest.fn()};
    const self = {
        player, currentTime: 1200, getEntityById: id => id === attacker.id ? attacker : undefined,
        combatFeedback: {addPlayerImpact: jest.fn()}, infoManager: {addDamageInfo: jest.fn()},
        audioManager: {playSound: jest.fn()}, storage: {addDamage: jest.fn()},
        playerhurt_callback: jest.fn(), updateBars: jest.fn(),
        client: {onPlayerChangeHealth: handler => { self.client.health_callback = handler; }}
    };
    vm.runInNewContext(gameSource.slice(start, end), {self});

    return {self, attacker};
}

test('a confirmed HP decrease produces one incoming impact and a single hurt sound', () => {
    const {self, attacker} = healthHandler();
    self.client.health_callback(80, false, attacker.id);
    self.client.health_callback(80, false, attacker.id);
    expect(self.combatFeedback.addPlayerImpact).toHaveBeenCalledTimes(1);
    expect(self.combatFeedback.addPlayerImpact).toHaveBeenCalledWith(20, 1200, attacker);
    expect(self.audioManager.playSound).toHaveBeenCalledTimes(1);
    expect(self.audioManager.playSound).toHaveBeenCalledWith('hurt');
    self.client.health_callback(75, false);
    expect(self.combatFeedback.addPlayerImpact).toHaveBeenLastCalledWith(5, 1200, null);
    self.client.health_callback(100, true);
    expect(self.combatFeedback.addPlayerImpact).toHaveBeenCalledTimes(2);
    expect(self.player.hitPoints).toBe(100);
});

test('lethal damage still uses the player death transition', () => {
    const {self} = healthHandler();
    self.client.health_callback(0, false, 7);
    expect(self.player.die).toHaveBeenCalledTimes(1);
    expect(self.combatFeedback.addPlayerImpact).not.toHaveBeenCalled();
    expect(self.playerhurt_callback).toHaveBeenCalledTimes(1);
});

test('only an explicitly marked armor deflection makes an impact at unchanged HP', () => {
    const {self, attacker} = healthHandler();
    self.client.health_callback(100, true);
    self.client.health_callback(100, false, attacker.id);
    expect(self.combatFeedback.addPlayerImpact).not.toHaveBeenCalled();
    self.client.health_callback(100, false, attacker.id, true);
    expect(self.combatFeedback.addPlayerImpact).toHaveBeenCalledTimes(1);
    expect(self.combatFeedback.addPlayerImpact).toHaveBeenCalledWith(0, 1200, attacker);
    expect(self.player.hitPoints).toBe(100);
    expect(self.infoManager.addDamageInfo).not.toHaveBeenCalled();
    expect(self.storage.addDamage).not.toHaveBeenCalled();
});

test.each([false, true])('target brackets and confirmed impact positions follow airborne actors (hit feel %s)', enabled => {
    const {feedback, game, mob} = setup();
    feedback.hitFeel.enabled = enabled;
    Object.assign(game.player, {x: 24, y: 64});
    game.worldFx = {lift: actor => actor === mob ? 14 : 6};
    feedback.addImpact(mob, 10, 1000);
    const frame = feedback.getFrame(1000);
    expect(frame.target.y).toBe(48);
    if (enabled) expect(frame.hitFeel[0]).toMatchObject({y: 54, sourceY: 64, dirX: 1, dirY: 0});
    else expect(frame.impacts[0].y).toBe(54);
    expect(mob.y).toBe(64);
});
