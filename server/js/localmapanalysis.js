const fs = require('fs');
const path = require('path');
const Types = require('../../shared/js/gametypes');
const {readDoors, gates} = require('./localdoorbuilder');
const {readBehavior, validateRoutine} = require('./localnpcbuilder');
const {readQuests} = require('./localquestbuilder');
const properties = require('./properties');
const {readEncounters} = require('./localencounterbuilder');
const fail = (message, status = 400) => {throw Object.assign(new Error(message), {status});};
const link = (screen, values = {}) => '#' + screen + '/?' + new URLSearchParams(values);
function maps(root) {return JSON.parse(fs.readFileSync(path.join(root, 'server/config.json'), 'utf8')).maps;}
function safe(root, relative) {
    const file = path.resolve(root, relative);
    for (let p = file; p !== path.resolve(root); p = path.dirname(p)) {
        if (!p.startsWith(path.resolve(root) + path.sep)) fail('Invalid map path.');
        if (fs.existsSync(p) && fs.lstatSync(p).isSymbolicLink()) fail('Map analysis does not follow symbolic links.');
    }
    return file;
}
function read(root, relative) {return require('./localmapfiles').readJson(safe(root, relative));}
function grid(map) {
    if (!Number.isInteger(map.width) || !Number.isInteger(map.height) || map.width < 1 || map.height < 1 || map.width * map.height > 2000000) fail('Map dimensions must contain at most 2 million tiles.');
    const blocked = new Set(map.collisions || []);
    return {blocked, inside: p => Number.isInteger(p?.x) && Number.isInteger(p?.y) && p.x > 0 && p.y > 0 && p.x < map.width && p.y < map.height,
        walkable(p) {return this.inside(p) && !blocked.has(p.y * map.width + p.x);}};
}
function reachable(map, terrain, mapId) {
    const seen = new Uint8Array(map.width * map.height), queue = new Int32Array(seen.length); let head = 0, tail = 0;
    function add(x,y) {const p={x,y};if (!terrain.walkable(p)) return; const i=y*map.width+x;if(!seen[i]) {seen[i]=1;queue[tail++]=i;}}
    for (const c of map.checkpoints || []) for (let y=Math.max(1,c.y);y<Math.min(map.height,c.y+(c.h||1));y++) for(let x=Math.max(1,c.x);x<Math.min(map.width,c.x+(c.w||1));x++) add(x,y);
    const portals = new Map();
    for (const d of map.doors || []) if ((!d.tmap || d.tmap === mapId) && !d.thttp_redirect && terrain.inside(d) && terrain.inside({x:d.tx,y:d.ty})) {const i=d.y*map.width+d.x;const list=portals.get(i)||[];list.push(d);portals.set(i,list);}
    while(head<tail) {const i=queue[head++],x=i%map.width,y=Math.floor(i/map.width);add(x-1,y);add(x+1,y);add(x,y-1);add(x,y+1);for(const d of portals.get(i)||[])add(d.tx,d.ty);}
    return {seen, count:tail, has: p => terrain.inside(p) && !!seen[p.y*map.width+p.x]};
}
function checkWalkthrough(root, mapId, query) {
    if (typeof mapId !== 'string' || !/^[A-Za-z0-9_-]+$/.test(mapId) || !maps(root).includes(mapId)) fail('Choose a configured map.');
    let map;
    try {map = read(root, 'server/maps/world_server_' + mapId + '.json');}
    catch (_) {fail('Build ' + mapId + ' first: its server map is missing or invalid.', 404);}
    const terrain = grid(map), names = ['Start', 'Spot', 'Exit approach'];
    const points = ['start','spot','exit'].map((name, i) => {
        const [x,y] = ['X','Y'].map(axis => {
            const value = query[name + axis];
            if (typeof value !== 'string' || !/^\d{1,8}$/.test(value)) fail('Enter tile X and Y for ' + names[i].toLowerCase() + '.');
            return Number(value);
        });
        return {x,y};
    });
    const onDoor = new Set((map.doors || []).map(({x,y}) => x + ',' + y));
    function problem(point, name) {
        if (!terrain.inside(point)) return name + ' is outside playable map bounds.';
        if (onDoor.has(point.x + ',' + point.y)) return name + ' is on a door. Pick the adjacent walkable approach tile.';
        if (!terrain.walkable(point)) return name + ' is on a collision tile.';
        return undefined;
    }
    const {find} = require('../../shared/js/mapmakerpath');
    const budget = 100000;
    const legs = points.slice(1).map((to,i) => {
        const from = points[i], error = problem(from,names[i]) || problem(to,names[i+1]);
        const result = error ? {path: [], error} : find(map,from,to,undefined,budget);
        return {...result, from, to};
    });
    return {mapId, points, legs};
}
async function analyze(root, mapId, options = {}) {
    const configured = maps(root);
    if (typeof mapId !== 'string' || !/^[A-Za-z0-9_-]+$/.test(mapId) || !configured.includes(mapId)) fail('Choose a configured map.');
    const serverPath='server/maps/world_server_'+mapId+'.json', clientPath='client/maps/world_client_'+mapId+'.json', tiledPath='tools/maps/tmx/'+mapId+'.tmx';
    let map;try {map=read(root,serverPath);}catch(error){fail('Build '+mapId+' first: its server map is missing or invalid. '+error.message,404);}
    const terrain=grid(map), objects=[], findings=[], checks=[];
    const finding=(severity,code,message,object,editor,details) => findings.push({id:code+':'+findings.length,severity,code,message,objectId:object?.id,x:object?.x,y:object?.y,editor:editor||object?.editor,details});
    const add=(type,id,name,p,extra={})=>{const row={type,id:type+':'+id,name,x:p.x,y:p.y,width:p.width||p.w||1,height:p.height||p.h||1,...extra};objects.push(row);return row;};
    let client=null;try{client=read(root,clientPath);}catch(_){finding('error','client-map','The built client map is missing or invalid.',null,link('build',{map:mapId}));}
    if(client && (client.width!==map.width||client.height!==map.height))finding('error','map-dimensions','Client and server map dimensions differ. Rebuild this map.',null,link('build',{map:mapId}));
    const sources={server:serverPath,client:clientPath,tiled:tiledPath,stale:false};
    try {sources.stale=fs.statSync(safe(root,tiledPath)).mtimeMs>Math.min(fs.statSync(safe(root,serverPath)).mtimeMs,client?fs.statSync(safe(root,clientPath)).mtimeMs:0)+1000;
        if(sources.stale)finding('warning','stale-build','The Tiled source is newer than its map exports. Build before relying on collision and placement checks.',null,link('build',{map:mapId}));}
    catch(_){finding('warning','tiled-missing','The Tiled source is unavailable. Built map geometry can still be inspected.',null,link('build',{map:mapId}));}
    const manifestFile=safe(root,'shared/js/mapmakerentities.json');const custom=fs.existsSync(manifestFile)?JSON.parse(fs.readFileSync(manifestFile,'utf8')):[];
    Types.registerMapmakerEntities(custom);
    const kind=value=>typeof value==='number'?value:Types.getKindFromString(value);
    const idFor=value=>Types.getKindAsString(kind(value))||String(value);
    const usedMobs=new Map(), assets=new Map();
    const exists=relative=>{if(!assets.has(relative))assets.set(relative,fs.existsSync(safe(root,relative)));return assets.get(relative);};
    for(const [index,value]of Object.entries(map.staticEntities||{})) {
        const i=Number(index)-1, k=kind(value), id=idFor(value), type=Types.isNpc(k)?'npc':Types.isMob(k)?'mob':Types.isItem(k)?'item':'entity';
        const row=add(type,index,id,{x:i%map.width+1,y:Math.floor(i/map.width)},{kind:id,editor:['npc','mob','item'].includes(type)?link(type==='npc'?'npcs':type==='mob'?'mobs':'items',{asset:id}):null,tiledLayer:'entity / mapmaker-entities'});
        if(k===undefined)finding('error','unknown-entity','Unknown gameplay type: '+id,row);
        else {
            const sprite=(type==='item'?'item-':'')+id;
            if(['npc','mob','item'].includes(type) && !exists('client/sprites/'+sprite+'.json'))finding('error','missing-sprite','Missing sprite definition for '+id+'.',row);
            if(['npc','mob','item'].includes(type) && !exists('client/img/1/'+sprite+'.png'))finding('error','missing-artwork','Missing 1× artwork for '+id+'.',row);
        }
        if(!terrain.walkable(row))finding('error','blocked-entity','Entity spawn is outside playable bounds or on a collision tile.',row);
        if(type==='mob')usedMobs.set(id,row);
    }
    const [encountersResult, doorsResult] = await Promise.allSettled([
        Promise.resolve().then(() => (options.readEncounters || readEncounters)(root, mapId)),
        Promise.resolve().then(() => (options.readDoors || readDoors)(root, mapId))
    ]);
    const sourceEncounters = encountersResult.value;
    if(encountersResult.status==='rejected')finding('warning','encounter-source','Chest and encounter source checks are unavailable: '+encountersResult.reason.message,null,link('encounters',{map:mapId}));
    const sourceSpawns = sourceEncounters?.objects.filter(row => row.kind === 'encounter') || [];
    for(const [index,area] of (map.roamingAreas||[]).entries()) {
        const id=idFor(area.type), row=add('spawn',area.id,id+' spawn area',area,{kind:id,editor:link('encounters',{map:mapId,object:String(area.objectId ?? sourceSpawns[index]?.id ?? '')}),tiledLayer:'roaming'});
        if(!Types.isMob(kind(area.type)))finding('error','unknown-spawn','Spawn area does not reference a registered mob: '+id,row);
        usedMobs.set(id,row);
        let free=false; for(let y=Math.max(1,area.y);y<Math.min(map.height,area.y+area.height)&&!free;y++)for(let x=Math.max(1,area.x);x<Math.min(map.width,area.x+area.width);x++)if(terrain.walkable({x,y})){free=true;break;}
        if(!free)finding('error','blocked-spawn','Spawn area has no walkable tiles.',row);
        if(!terrain.inside(row)||area.x+area.width>map.width||area.y+area.height>map.height)finding('warning','spawn-bounds','Spawn area extends beyond playable map bounds.',row);
    }
    for (const entry of sourceEncounters?.objects || []) {
        if (entry.kind === 'encounter') continue;
        if (entry.kind === 'survival') {
            const row=add('survival',entry.id,entry.name || 'Survival arena',entry,{
                editor:link('encounters',{map:mapId,object:entry.id}),tiledLayer:'survivalWaves',source:'Tiled source'});
            try {require('../world-definitions/survival-site').validate(entry,map);}
            catch (error) {finding('error','survival-site',error.message,row);}
            continue;
        }
        const row = add(entry.kind,entry.id,entry.name || (entry.kind === 'chest' ? 'Chest' : 'Clear-area reward'),entry,{editor:link('encounters',{map:mapId,object:entry.id}),tiledLayer:entry.kind === 'chest' ? 'chests' : 'chestareas',source:'Tiled source',loot:entry.loot});
        const target = entry.kind === 'chest' ? entry : {x:entry.rewardX,y:entry.rewardY};
        if(!terrain.walkable(target))finding('error','chest-position','Chest destination is blocked or outside playable bounds.',row);
        if(!entry.loot.length)finding('error','chest-loot','Chest needs at least one loot item.',row);
        for(const item of entry.loot) {
            if(!Types.isItem(kind(item.item)) || kind(item.item) === Types.Entities.CHEST)finding('error','chest-item','Unknown chest loot item: '+item.item,row);
            if(!Number.isFinite(item.weight)||item.weight<=0)finding('error','chest-weight','Loot weights must be greater than zero.',row);
        }
        if(entry.kind === 'reward') {
            const contains = p => p.x >= entry.x && p.y >= entry.y && p.x < entry.x + entry.width && p.y < entry.y + entry.height;
            const hasMob = objects.some(o => o.type === 'mob' && contains(o)) || sourceSpawns.some(o => o.x >= entry.x && o.y >= entry.y && o.x+o.width <= entry.x+entry.width && o.y+o.height <= entry.y+entry.height);
            if(!hasMob)finding('warning','reward-members','No static mob or fully enclosed roaming area was found. Include a whole encounter for a predictable clear reward.',row);
        }
    }
    checks.push('Tiled chest positions, registered loot, positive weights and clear-area membership');
    let zoneSource;
    try {zoneSource=await (options.readZones||require('./localzonebuilder').readZones)(root,mapId);}catch(error){finding('warning','zone-source','Checkpoint and zone source checks are unavailable: '+error.message,null,link('zones',{map:mapId}));}
    if(zoneSource) {
        const builder=require('./localzonebuilder'),choices=builder.catalog(root),ids=new Set();
        for(const area of zoneSource.objects) {
            const row=add(area.kind,area.id,area.name||require('../../shared/js/gameplayzones').kinds[area.kind].label,area,{editor:link('zones',{map:mapId,object:area.id}),tiledLayer:require('../../shared/js/gameplayzones').kinds[area.kind].layer,source:'Tiled source',properties:area});
            try{builder.validate(area,map,choices);}catch(error){finding('error','zone-definition',error.message,row);}
            if(area.kind==='checkpoint'){if(ids.has(area.checkpointId))finding('error','checkpoint-id','Checkpoint ID is duplicated. Keep saved IDs unique.',row);ids.add(area.checkpointId);}
        }
        for(let i=0;i<zoneSource.objects.length;i++)for(let j=i+1;j<zoneSource.objects.length;j++) {
            const a=zoneSource.objects[i],b=zoneSource.objects[j];if(a.kind===b.kind&&['checkpoint','trigger','music'].includes(a.kind)&&a.x<b.x+b.width&&b.x<a.x+a.width&&a.y<b.y+b.height&&b.y<a.y+a.height)finding('warning','zone-overlap','These '+a.kind+' areas overlap; the first matching area takes precedence.',objects.find(row=>row.id===a.kind+':'+a.id));
        }
        const checkpoints=zoneSource.objects.filter(row=>row.kind==='checkpoint');if(checkpoints.length&&!checkpoints.some(row=>row.starting))finding('warning','checkpoint-fallback','No starting checkpoint is marked. New arrivals fall back to the first checkpoint.',null,link('zones',{map:mapId,object:checkpoints[0].id}));
        checks.push('Tiled checkpoint IDs, spawn collisions, zone settings and same-type overlaps');
    } else {
        for(const c of map.checkpoints||[]) {const row=add('checkpoint',c.id,'Checkpoint '+c.id,c,{tiledLayer:'checkpoints',editor:link('zones',{map:mapId,object:c.objectId||''})});let free=false;for(let y=Math.max(1,c.y);y<Math.min(map.height,c.y+(c.h||1))&&!free;y++)for(let x=Math.max(1,c.x);x<Math.min(map.width,c.x+(c.w||1));x++)if(terrain.walkable({x,y})){free=true;break;}if(!free)finding('error','blocked-checkpoint','Checkpoint has no walkable spawn tiles.',row);}
        for(const t of map.triggers||[])add('trigger',t.id,'Trigger '+(t.trigger||t.id),t,{tiledLayer:'triggers',properties:t,editor:link('zones',{map:mapId,object:t.id})});
    }
    if(!map.checkpoints?.length)finding('warning','no-checkpoints','No checkpoints are exported. Reachability checks cannot establish a player starting area.',null,link('zones',{map:mapId}));
    for(const s of client?.scenes||map.scenes||[])add('scene',s.id,s.name||'Scene '+s.id,s,{tiledLayer:'scenes'});
    const sourceDoors = doorsResult.value;
    if(doorsResult.status==='rejected')finding('warning','door-source','Entrance source checks are unavailable: '+doorsResult.reason.message,null,link('doors',{map:mapId}));
    const doors=sourceDoors?sourceDoors.doors.map(d=>({id:d.id,x:d.tileX,y:d.tileY,portal:d.type==='portal',properties:d.properties})): (map.doors||[]).map((d,i)=>({id:'built-'+i,x:d.x,y:d.y,portal:!!d.p,properties:Object.fromEntries(Object.entries(d).filter(([k])=>k.startsWith('t')).map(([k,v])=>[k.slice(1),v]))}));
    const destinations=new Map([[mapId,terrain]]);
    for(const d of doors) {
        const p=d.properties,row=add('door',d.id,(d.portal?'Portal #':'Door #')+d.id,d,{properties:p,tiledLayer:'doors',editor:sourceDoors?link('doors',{map:mapId,object:d.id}):null,source:sourceDoors?'Tiled source':'Built map'});
        if(!terrain.inside(row))finding('error','door-bounds','Entrance is outside playable map bounds.',row);
        if(p.item&&!Types.isItem(kind(p.item)))finding('error','door-item','Entrance requires an unknown item: '+p.item,row);
        if(p.http_redirect)continue;
        const target=p.map||mapId;
        if(!configured.includes(target)){finding('error','door-map','Destination map is not configured: '+target,row);continue;}
        try {if(!destinations.has(target))destinations.set(target,grid(read(root,'server/maps/world_server_'+target+'.json')));const other=destinations.get(target), dest={x:Number(p.x),y:Number(p.y)};
            if(p.x===undefined||p.y===undefined||!other.walkable(dest))finding('error','door-destination','Destination '+target+' at '+p.x+', '+p.y+' is missing, blocked or outside playable bounds.',row);
        }catch(error){finding('error','door-map-file','Destination map could not be checked: '+target,row);}
        if(gates.filter(k=>Object.hasOwn(p,k)).length>1)finding('warning','door-priority','Several main conditions are set; only the first condition in runtime priority applies.',row);
        const tid=String(p.tid||'').replace(/^!/, '');if(tid&&!(map.triggers||[]).some(t=>String(t.trigger)===tid))finding('warning','door-trigger','No exported trigger matches '+tid+'. It may be set by a scripted flow.',row);
    }
    checks.push('Built map bounds, collision tiles, checkpoints, entity assets, spawn areas and entrance destinations');
    const reach=reachable(map,terrain,mapId);
    try {
        const fishing = await (options.readFishing || require('./localfishingbuilder').readFishing)(root,mapId);
        const geometry = {...(client || map),baseFishingTiles:client?.baseFishingTiles || client?.fishingTiles || {}};
        const Areas = require('./fishingareas');
        try {Areas.validate(fishing.objects,geometry);} catch(error) {finding('error','fishing-definition',error.message,null,link('fishing',{map:mapId}));}
        for (const area of fishing.objects) {
            const row = add('fishing',area.id,area.name || 'Fishing area',area,{editor:link('fishing',{map:mapId,object:area.id}),tiledLayer:'fishing',source:'Tiled source',level:area.level,fish:area.fish});
            try {Areas.validate([area],geometry);} catch(error) {finding('error','fishing-area',error.message,row);continue;}
            if (area.scope === 'closed') continue;
            const shore = Areas.cells(area,geometry).some(index => {const x=index%map.width,y=Math.floor(index/map.width);return [[1,0],[-1,0],[0,1],[0,-1],[2,0],[-2,0],[0,2],[0,-2]].some(([dx,dy])=>terrain.walkable({x:x+dx,y:y+dy}) && (!reach.count||reach.has({x:x+dx,y:y+dy})));});
            if(!shore)finding('warning','fishing-shore','No reachable walkable casting tile lies one or two tiles from this water. Move or resize the area, or add access to the shore.',row);
        }
        checks.push('Fishing tables, required rod levels, area overlaps and reachable casting positions');
    } catch(error) {finding('warning','fishing-source','Fishing source checks are unavailable: '+error.message,null,link('fishing',{map:mapId}));}
    if(reach.count)for(const row of objects.filter(o=>['npc','item'].includes(o.type))) {
        const near=row.type==='npc'?[row,{x:row.x-1,y:row.y},{x:row.x+1,y:row.y},{x:row.x,y:row.y-1},{x:row.x,y:row.y+1}]:[row];
        if(!near.some(p=>reach.has(p)))finding('warning','unreachable-entity','No base-collision route from a checkpoint reaches '+row.name+'. Dynamic layers and scripted travel are not simulated.',row);
    }
    try {const behavior=(options.readBehavior||readBehavior)(root,mapId);for(const routine of behavior.config.npcs){const row=add('routine',routine.key,routine.label,routine.origin,{kind:routine.kind,editor:link('npcs/behaviour',{map:mapId,routine:routine.key}),tiledLayer:'NPC routine origin'});try{validateRoutine(routine,behavior.config,map);}catch(error){finding('error','npc-routine',error.message,row);}}checks.push('NPC placements, route tiles, schedule areas and public building door pairs');}
    catch(error){finding('warning','npc-source','NPC routines could not be fully checked: '+error.message,null,link('npcs/behaviour',{map:mapId}));}
    try {const data=(options.readQuests||readQuests)(root,mapId);
        if(data.validationError)finding('error','quest-validation',data.validationError,null,link('quests',{map:mapId}));
        for(const q of [...data.quests,...data.existingQuests.map(q=>q.effective)]) {
            const npc=objects.find(o=>o.type==='npc'&&kind(o.kind)===kind(q.npc)), editor=link('quests',{map:mapId,quest:q.id});
            const row=npc?add('quest',q.id,q.name||q.id,npc,{editor,kind:q.id}):null;
            if(q.npc!==undefined&&!npc)finding('warning','quest-npc','Quest '+q.id+' has no matching placed NPC on this map. It may use a scripted spawn.',row,editor);
            if(q.reward?.item!==undefined&&!Types.isItem(kind(q.reward.item)))finding('error','quest-item','Quest '+q.id+' references an unknown reward item.',row,editor);
        }checks.push('Authored quest validation, prerequisites, quest NPCs and reward item references');
    }catch(error){finding('error','quest-source','Quest source could not be checked: '+error.message,null,link('quests',{map:mapId}));}
    try {
        const W=require('./localworldauthoring'),entries=W.readDocument(root,mapId).sequences;
        if(entries.length){const catalog=await W.catalog(root,mapId);for(const sequence of entries){
            const editor=link('sequences',{map:mapId,sequence:sequence.id}),p=sequence.when?.type==='area.entered'?sequence.when:sequence.steps.find(s=>Number.isFinite(s.x))||{x:1,y:1};
            const row=add('sequence',sequence.id,sequence.name,p,{editor,tiledLayer:'World sequences'});
            try{require('./scriptedsequenceconfig').validate([sequence],catalog);}catch(error){finding('error','sequence-definition',error.message,row);}
        }checks.push('Scripted sequence targets, NPC routines, audio references and timeline limits');}
    }catch(error){finding('error','sequence-source','Scripted sequences could not be checked: '+error.message,null,link('sequences',{map:mapId}));}
    for(const [id,row]of usedMobs){const drops=custom.find(e=>e.id===id)?.gameplay?.drops||properties[id]?.drops||{};let total=0;for(const [item,chance]of Object.entries(drops)){if(!Types.isItem(kind(item)))finding('error','drop-item','Drop table references an unknown item: '+item,row);if(!Number.isFinite(chance)||chance<0||chance>100)finding('error','drop-chance','Invalid drop chance for '+item+'.',row);total+=chance;}if(total>100)finding('error','drop-total','Drop chances total more than 100%.',row);}
    return {mapId,width:map.width,height:map.height,collisions:map.collisions||[],tiles:client?.data||[],tilesize:client?.tilesize||16,tileset:'/local/api/map-artwork?mapId='+encodeURIComponent(mapId),objects,findings,checks,sources,
        checkedAt:new Date().toISOString(),summary:{errors:findings.filter(f=>f.severity==='error').length,warnings:findings.filter(f=>f.severity==='warning').length,objects:objects.length},
        limitations:'Checks use built base collisions and current Tiled entrance properties. Dynamic layers, runtime events, ownership and scripted spawns are not simulated. A clean report does not replace a playtest.'};
}
function install(app,toolbox){
    app.get('/local/api/map-validation/walkthrough', (req, res) => {
        try {
            if (toolbox.job?.status === 'running') fail('Wait for the map build to finish, then check the route.', 409);
            res.json(checkWalkthrough(toolbox.root, req.query.mapId, req.query));
        } catch (error) {res.status(error.status || 500).json({error: error.message});}
    });
    app.get('/local/api/map-artwork',(req,res)=>{
        try {
            const id=req.query.mapId;
            if(typeof id!=='string'||!/^[A-Za-z0-9_-]+$/.test(id)||!maps(toolbox.root).includes(id))fail('Choose a configured map.');
            const sheet=['oadungeon','oaoverworld'].includes(id)?'oa':id;
            res.type('png').send(fs.readFileSync(safe(toolbox.root,'client/img/1/tilesheet_'+sheet+'.png')));
        } catch(error){res.status(error.status||404).json({error:error.message});}
    });
    for(const route of ['map-inspector','map-validation'])app.get('/local/api/'+route,async(req,res)=>{try{if(req.query.mapId===undefined)return res.json({maps:maps(toolbox.root)});if(toolbox.job?.status==='running')fail('Wait for the map build to finish, then refresh analysis.',409);let result=await analyze(toolbox.root,req.query.mapId);if(route==='map-validation'){const {tiles,collisions,tileset,...report}=result;return res.json(report);}try{const entities=require('./localentitybuilder');const source=await entities.readPlacements(toolbox.root,req.query.mapId);source.entries=require('./localassetbuilder').catalog(toolbox.root).entries;result=entities.overlay(result,source);delete result.placements.entries;}catch(error){result.placementError=error.message;}res.json(result);}catch(error){res.status(error.status||500).json({error:error.message});}});
}
module.exports={analyze,grid,reachable,checkWalkthrough,link,install};
