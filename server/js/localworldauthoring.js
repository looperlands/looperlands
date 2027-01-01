const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const Contract = require('../../shared/js/mapmakerauthoring');
const PlacedFx = require('../../shared/js/placedfxconfig');
const GpuEffects = require('../../client/js/gpueffects');
const {validateScenes, applyScenes} = require('./localworldscenes');
const {validateDialogue} = require('./localquestdialogue');
const DialogueFormat = require('../../shared/js/dialogueformat');
const fail = (message, status = 400) => {throw Object.assign(new Error(message), {status});};
const tools = {events: 'rules', dialogues: 'dialogues', atmosphere: 'atmosphere', scenes: 'scenes', sequences: 'sequences', ambient: 'ambientSounds', fx: 'placedFx', water: 'waterSurfaces'};
const empty = () => ({version: 1, rules: [], dialogues: [], atmosphere: [], sequences: [], ambientSounds: [], placedFx: []});
const object = value => value && typeof value === 'object' && !Array.isArray(value);
const hash = value => crypto.createHash('sha256').update(JSON.stringify(value)).digest('hex');
function fields(value, allowed, label) {if (!object(value) || Object.keys(value).some(k => !allowed.includes(k))) fail(label + ' contains unsupported fields.');}
function list(value, max, label) {if (!Array.isArray(value) || value.length > max) fail(label + ' must contain at most ' + max + ' entries.');}
function text(value, label, max = 120) {if (typeof value !== 'string' || !value.trim() || value.length > max || /[<>\u0000-\u001f]/.test(value)) fail(label + ' must contain 1–' + max + ' plain-text characters.');}
function id(value, label) {if (typeof value !== 'string' || !/^[A-Za-z][A-Za-z0-9_-]{0,63}$/.test(value) || ['constructor','prototype','__proto__'].includes(value)) fail(label + ' must start with a letter and contain up to 64 letters, numbers, underscores or hyphens.');}
function number(value, min, max, label, integer = false) {if (!Number.isFinite(value) || value < min || value > max || (integer && !Number.isInteger(value))) fail(label + ' must be ' + (integer ? 'a whole number ' : '') + 'between ' + min + ' and ' + max + '.');}
function maps(root) {return JSON.parse(fs.readFileSync(path.join(root, 'server/config.json'), 'utf8')).maps;}
function safe(root, relative) {
    root = path.resolve(root); const file = path.resolve(root, relative);
    if (!file.startsWith(root + path.sep)) fail('Invalid authoring source path.');
    for (let p = file; p !== root; p = path.dirname(p)) if (fs.existsSync(p) && fs.lstatSync(p).isSymbolicLink()) fail('Authoring sources must not contain symbolic links.');
    return file;
}
function source(root, mapId) {
    if (typeof mapId !== 'string' || !/^[A-Za-z0-9_-]+$/.test(mapId) || !maps(root).includes(mapId)) fail('Choose a configured map.');
    return safe(root, 'tools/worlds/' + mapId + '.json');
}
// The on-disk document combines all sections. Each editor submits just one.
function checkDocumentSize(json) {
    if (Buffer.byteLength(json) > 384 * 1024) fail('World authoring source exceeds 384 KB.');
}
function readDocument(root, mapId) {
    const file = source(root, mapId);
    if (!fs.existsSync(file)) return empty();
    const raw = fs.readFileSync(file, 'utf8');
    checkDocumentSize(raw);
    let value;try {value = JSON.parse(raw);} catch (_) {fail('Repair tools/worlds/' + mapId + '.json: invalid JSON.', 422);}
    fields(value, ['version','rules','dialogues','atmosphere','scenes','sceneBaseline','sequences','weather','ambientSounds','placedFx','waterSurfaces','midwayStations','chessChairs'], 'World authoring source');
    if (value.midwayStations !== undefined) {
        if (mapId !== 'duckville') fail('Midway stations require Duckville.');
        list(value.midwayStations, 100, 'Midway stations');
    }
    if (value.chessChairs !== undefined) {
        if (mapId !== 'duckville') fail('Chess chairs require Duckville.');
        list(value.chessChairs, 2, 'Chess chairs');
        if (value.chessChairs.length !== 2) fail('Nexus Chess needs exactly two chairs.');
        for (const chair of value.chessChairs) {
            fields(chair, ['id','x','y'], 'Chess chair');
            number(chair.id, 1, Number.MAX_SAFE_INTEGER, 'Chess chair ID', true);
            for (const coordinate of ['x','y']) number(chair[coordinate], 0, Number.MAX_SAFE_INTEGER, 'Chess chair coordinate', true);
        }
    }
    if (value.weather != null) require('../../client/js/sceneenvironment').weather(value.weather, mapId);
    if (value.sceneBaseline !== undefined) validateScenes(value.sceneBaseline, {width: Number.MAX_SAFE_INTEGER, height: Number.MAX_SAFE_INTEGER});
    if (value.version !== 1) fail('World authoring source requires version: 1.');
    for (const key of Object.values(tools)) {
        const entries = key === 'scenes' && value[key] === null ? [] : value[key];
        list(entries === undefined ? [] : entries, key === tools.fx ? PlacedFx.maxPlacements : 100, key);
    }
    return {...empty(), ...value};
}
function reference(value, spec, catalog) {
    if(spec.optional&&(value===undefined||value===''))return;
    if (spec.number) return number(value, spec.min, spec.max, spec.label, true);
    if (spec.multiline) {validateDialogue(value, spec.label);if (/\{\{|\}\}/.test(value)) fail('This dialogue has no quest-progress counters. Use plain text or styles.');return;}
    if (spec.source && !spec.free) {
        if (!['string','number'].includes(typeof value) || String(value).length > 100) fail('Choose ' + spec.label + '.');
        if (catalog && !(catalog[spec.source] || []).some(row => String(row.id) === String(value))) fail('Unknown ' + spec.label + ': ' + value);
        return;
    }
    text(value, spec.label);
}
function block(value, vocabulary, catalog, condition = false) {
    fields(value, condition ? ['type','options','not'] : ['type','options'], 'Rule block');
    const spec = Object.hasOwn(vocabulary,value.type) && vocabulary[value.type];if (!spec) fail('Choose a supported rule block.');
    fields(value.options, spec.fields.map(f => f.key), spec.label);
    if (value.not !== undefined && typeof value.not !== 'boolean') fail('Condition inversion must be true or false.');
    for (const field of spec.fields) reference(value.options[field.key], field, catalog);
}
function validateRules(rules, catalog) {
    list(rules, 100, 'Rules');const ids = new Set(), graph = new Map();
    for (const rule of rules) {
        fields(rule, ['id','name','enabled','when','conditions','actions'], 'Rule');id(rule.id, 'Rule ID');text(rule.name, 'Rule name');
        if (ids.has(rule.id)) fail('Rule IDs must be unique.');ids.add(rule.id);
        if (typeof rule.enabled !== 'boolean') fail('Rule enabled must be true or false.');
        block(rule.when, Contract.events, catalog);list(rule.conditions, 12, 'Rule conditions');list(rule.actions, 20, 'Rule actions');if (!rule.actions.length) fail('Each rule needs at least one action.');
        rule.conditions.forEach(c => block(c, Contract.conditions, catalog, true));rule.actions.forEach(a => block(a, Contract.actions, catalog));
        if (rule.enabled && rule.when.type.startsWith('trigger.')) {
            const from = rule.when.options.trigger;
            const next = graph.get(from) || new Set();for (const a of rule.actions) if (a.type.startsWith('trigger.')) next.add(a.options.trigger);graph.set(from, next);
        }
    }
    const visiting = new Set(), done = new Set();
    function visit(key) {if (visiting.has(key)) fail('Trigger rules contain a cycle at ' + key + '. Remove the feedback loop.');if (done.has(key)) return;visiting.add(key);for (const next of graph.get(key) || []) visit(next);visiting.delete(key);done.add(key);}
    for (const key of graph.keys()) visit(key);
    return rules;
}
function validateDialogues(trees, catalog) {
    list(trees, 100, 'Conversations');const ids = new Set(), scopes = new Set();
    for (const tree of trees) {
        fields(tree, ['id','name','npc','key','start','nodes'], 'Conversation');id(tree.id, 'Conversation ID');text(tree.name, 'Conversation name');
        if (ids.has(tree.id)) fail('Conversation IDs must be unique.');ids.add(tree.id);
        number(Number(tree.npc),1,Number.MAX_SAFE_INTEGER,'NPC kind',true);reference(tree.npc, {source:'npcs',label:'NPC'}, catalog);
        if (tree.key !== undefined && tree.key !== '') {
            text(tree.key, 'NPC routine key', 100);
            if (catalog && !catalog.routines.some(r => r.id === tree.key && Number(r.npc) === Number(tree.npc))) fail('The selected routine must belong to this NPC type.');
        }
        const scope = tree.npc + ':' + (tree.key || '');if (scopes.has(scope)) fail('Only one conversation may target the same NPC type and routine.');scopes.add(scope);
        if (!object(tree.nodes) || !Object.keys(tree.nodes).length || Object.keys(tree.nodes).length > 100) fail('Each conversation needs 1–100 nodes.');
        const keys = Object.keys(tree.nodes), target = key => {if (!keys.includes(key)) fail('Conversation ' + tree.id + ' links to missing node: ' + key);};target(tree.start);
        for (const [key, node] of Object.entries(tree.nodes)) {
            id(key, 'Node ID');fields(node, ['text','goto','options','actions'], 'Conversation node ' + key);validateDialogue(node.text, 'Node ' + key + ' dialogue');
            if (/\{\{|\}\}/.test(node.text)) fail('Conversation nodes have no quest-progress counters.');
            if (node.goto && node.options?.length) fail('Node ' + key + ' must use either Continue or choices.');
            if (node.goto) target(node.goto);list(node.options || [], 12, 'Node choices');list(node.actions || [], 12, 'Node actions');
            for (const option of node.options || []) {
                fields(option, ['text','goto','conditions'], 'Choice');DialogueFormat.validate(option.text, 'Choice label', 240);target(option.goto);list(option.conditions || [], 12, 'Choice conditions');
                for (const c of option.conditions || []) {
                    const kind=c.if_not||c.if;const spec = Object.hasOwn(Contract.dialogueConditions,kind)&&Contract.dialogueConditions[kind];if (!spec || (!!c.if === !!c.if_not)) fail('Choose a supported dialogue condition.');
                    fields(c, ['if','if_not',spec.field,...(spec.amount ? ['amount'] : [])], 'Choice condition');
                    reference(c[spec.field], {...spec,label:spec.label,min:1,max:1000}, catalog);if (spec.amount) number(c.amount, 1, 100000, 'Condition amount', true);
                }
            }
            for (const a of node.actions || []) {const spec = Object.hasOwn(Contract.dialogueActions,a.type)&&Contract.dialogueActions[a.type];if (!spec) fail('Choose a supported dialogue action.');fields(a, ['type',spec.field], 'Dialogue action');reference(a[spec.field], {...spec,label:spec.label}, catalog);}
        }
        const reachable = new Set();function walk(key) {if (reachable.has(key)) return;reachable.add(key);const node=tree.nodes[key];if (node.goto) walk(node.goto);for(const o of node.options||[])walk(o.goto);}walk(tree.start);
        if (reachable.size !== keys.length) fail('Conversation contains unreachable nodes: ' + keys.filter(k => !reachable.has(k)).join(', '));
    }
    return trees;
}
function validateAtmosphere(entries, catalog) {
    list(entries, 100, 'Atmosphere overrides');const ids = new Set();
    for (const row of entries) {
        fields(row, ['sceneId','cycle','dayDarkness','nightDarkness','color','music','particles','dayNight','weather','parallax','bioluminescentFish','gpuEffects'], 'Atmosphere override');
        if (row.gpuEffects !== undefined) GpuEffects.validate(row.gpuEffects);
        if (typeof row.sceneId !== 'string' || !/^(?:\*|[A-Za-z0-9_-]{1,100})$/.test(row.sceneId) || ids.has(row.sceneId)) fail('Choose a unique scene for each atmosphere override.');ids.add(row.sceneId);
        if (catalog && row.sceneId !== '*' && !catalog.scenes.some(s => String(s.id) === row.sceneId)) fail('This scene no longer exists. Reload or remove its override.');
        // A switch-only override inherits all lighting, sound and weather settings.
        if (row.gpuEffects && Object.keys(row).every(key => key === 'sceneId' || key === 'gpuEffects')) continue;
        if (typeof row.cycle !== 'boolean') fail('Day/night cycle must be enabled or disabled.');
        if (row.bioluminescentFish !== undefined && typeof row.bioluminescentFish !== 'boolean') fail('Bioluminescent fish must be enabled or disabled.');
        number(row.dayDarkness, 0, 1, 'Day darkness');number(row.nightDarkness, 0, 1, 'Night darkness');
        if (!/^#[0-9a-f]{6}$/i.test(row.color)) fail('Lighting color must be a six-digit hex color.');
        if (row.music !== null && row.music !== '') reference(row.music, {source:'music',label:'Music'}, catalog);
        require('../../client/js/worldfxconfig').ambient(row.particles);
        const environment = require('../../client/js/sceneenvironment');
        if (row.weather !== undefined) environment.weather(row.weather, catalog?.mapId);
        for (const key of ['dayNight', 'parallax']) if (row[key] !== undefined) environment[key](row[key]);
    }
    return entries;
}
const validate = {water:require('../../client/js/watersurfaces').validate,fx:PlacedFx.validate,ambient:require('../../client/js/ambientconfig').validate,events:validateRules,dialogues:validateDialogues,atmosphere:validateAtmosphere,sequences:require('./scriptedsequenceconfig').validate};
let baseline;
function bundled() {return baseline ||= require('../world-definitions').register(new (require('./worlddefinitions').WorldDefinitions)(), {local:false});}
// A placed seasonal actor has a stable interaction key even when it stands still.
function seasonalActors(root, mapId) {
    const Types = require('../../shared/js/gametypes');
    const {events} = require('./seasonalcontent').readDocument(root, mapId);
    return events.flatMap(event => event.actors.map(actor => ({
        id: actor.key, name: actor.label, npc: Types.getKindFromString(actor.kind), x: actor.x, y: actor.y,
        availability: {...event.availability, enabled: event.enabled}
    })));
}
async function catalog(root, mapId) {
    source(root, mapId);const assets = require('./localquestbuilder').buildCatalog(root, mapId);
    const server = require('./localmapfiles').readJson(safe(root, 'server/maps/world_server_' + mapId + '.json'));
    const builtClient = require('./localmapfiles').readJson(safe(root, 'client/maps/world_client_' + mapId + '.json'));
    const doc = readDocument(root, mapId);
    const client = applyScenes(builtClient, doc.scenes, doc.sceneBaseline);
    const doors = await require('./localdoorbuilder').readDoors(root, mapId);
    const routines = require('./localnpcbuilder').readBehavior(root, mapId).config.npcs;
    const Types = require('../../shared/js/gametypes');
    const quests = bundled().quests.map(q => ({id:q.id,name:q.name||q.id}));
    for (const map of maps(root)) {const file=safe(root,'tools/quests/'+map+'.json');if(fs.existsSync(file)){try{for(const q of JSON.parse(fs.readFileSync(file,'utf8')).quests||[])quests.push({id:q.id,name:q.name||q.id});}catch(_){/* The Quest builder reports malformed quest sources. */}}}
    function audio(folder) {
        const files=fs.readdirSync(safe(root,'client/audio/'+folder));const groups=new Map();
        for(const file of files){if(!/\.(mp3|ogg)$/.test(file))continue;const id=file.replace(/\.(mp3|ogg)$/,'');if(!groups.has(id)||file.endsWith('.mp3'))groups.set(id,{id,name:id,url:'/audio/'+folder+'/'+encodeURIComponent(file)});}
        const sourceText=fs.readFileSync(safe(root,'client/js/audio.js'),'utf8'),match=sourceText.match(new RegExp('this\\.'+(folder==='music'?'musicNames':'soundNames')+' = \\[([\\s\\S]*?)\\];'));
        const names=new Set((match?.[1].replace(/\/\/[^\n]*/g,'').match(/["'][^"']+["']/g)||[]).map(s=>s.slice(1,-1)));
        return [...groups.values()].filter(row=>names.has(row.id)).sort((a,b)=>a.name.localeCompare(b.name));
    }
    return {...assets,mapId,customSounds:require('./localambientassets').catalog(root),quests:[...new Map(quests.map(q=>[q.id,q])).values()],routines:routines.map(r=>({id:r.key,name:r.label,npc:Types.getKindFromString(r.kind),x:r.origin.x,y:r.origin.y})).concat(seasonalActors(root, mapId)),
        // Dialogue checks inventory keys, including catches. Loot event triggers require numeric item kinds.
        inventory: [...assets.items, ...assets.fish],
        triggers:[...new Set([...(server.triggers||[]).map(t=>String(t.trigger)),...doors.doors.map(d=>String(d.properties.tid||'').replace(/^!/,''))].filter(Boolean))].map(id=>({id,name:id})),
        doors:doors.doors.map(d=>({id:d.id,name:(d.type==='portal'?'Portal #':'Door #')+d.id,trigger:String(d.properties.tid||'').replace(/^!/,''),inverted:String(d.properties.tid||'').startsWith('!'),x:d.tileX,y:d.tileY})),
        scenes:client.scenes||[],builtScenes:builtClient.scenes||[],width:client.width,height:client.height,collisions:server.collisions||[],music:audio('music'),sounds:audio('sounds'),bundledDialogues:bundled().dialogues(mapId).map(d=>({npc:d.npc,name:d.name||String(d.npc),start:d.start,nodeCount:Object.keys(d.nodes).length}))};
}
function sectionValue(doc, tool, catalog) {
    return tool === 'scenes' ? {scenes:doc.scenes ?? null, sceneBaseline:doc.sceneBaseline ?? null, atmosphere:doc.atmosphere, weather:doc.weather ?? null, builtScenes:catalog.builtScenes,width:catalog.width,height:catalog.height} : doc[tools[tool]] ?? [];
}
function sceneEntries(doc, catalog) {
    const orphan = doc.atmosphere.find(row => row.sceneId !== '*' && !catalog.scenes.some(scene => String(scene.id) === row.sceneId) &&
        !(doc.sceneBaseline || []).some(scene => String(scene.id) === row.sceneId && !catalog.builtScenes.some(built => String(built.id) === row.sceneId)));
    if (orphan) fail('Atmosphere refers to missing scene ' + orphan.sceneId + '. Remove its override through the atmosphere API or repair the source before editing scenes.', 422);
    return [{sceneId:'*'}, ...catalog.scenes.map(({id,name,x,y,w,h,weatherExposure}) => ({sceneId:String(id),name:name||'',x,y,w,h,...(weatherExposure === undefined ? {} : {weatherExposure})}))]
        .map(scene => ({...scene, atmosphere:doc.atmosphere.find(row => row.sceneId === scene.sceneId) || null}));
}
async function readTool(root, mapId, tool, options) {
    if (!Object.hasOwn(tools,tool)) fail('Choose a world authoring tool.');const doc=readDocument(root,mapId);options ||= await catalog(root,mapId);
    const entries=tool==='scenes'?sceneEntries(doc,options):doc[tools[tool]] ?? [];
    return {mapId,tool,entries,...(tool==='scenes'?{weather:doc.weather ?? null}:{}),revision:hash(sectionValue(doc,tool,options)),source:'tools/worlds/'+mapId+'.json',catalog:options};
}
async function saveTool(root, input, beforeWrite = () => {}) {
    fields(input,['mapId','tool','revision','entries','weather'],'Authoring request');if(!Object.hasOwn(tools,input.tool))fail('Choose a world authoring tool.');
    const options=await catalog(root,input.mapId),doc=readDocument(root,input.mapId),section=tools[input.tool];
    if(input.revision!==hash(sectionValue(doc,input.tool,options)))fail('This section changed on disk. Keep your draft, reload, then apply your edits again.',409);
    let changes;
    if(input.tool==='scenes') {
        list(input.entries,101,'Scene manager entries');
        for(const row of input.entries) fields(row,['sceneId','name','x','y','w','h','weatherExposure','atmosphere'],'Scene manager entry');
        if(input.entries.filter(row=>row.sceneId==='*').length!==1)fail('Keep one whole map default.');
        const scenes=input.entries.filter(row=>row.sceneId!=='*').map(({sceneId,name,x,y,w,h,weatherExposure})=>({id:sceneId,name,x,y,w,h,...(weatherExposure === undefined ? {} : {weatherExposure})}));
        validateScenes(scenes,options);
        const atmosphere=input.entries.filter(row=>row.atmosphere!==null).map(row=>{
            if(!object(row.atmosphere)||row.atmosphere.sceneId!==row.sceneId)fail('Atmosphere must belong to its scene.');
            return row.atmosphere;
        });
        validateAtmosphere(atmosphere,{...options,scenes});require('./localparallaxassets').validateLayers(root,atmosphere);changes={scenes,atmosphere,sceneBaseline:require('./localworldscenes').sceneBaseline(options.builtScenes)};
        if (Object.hasOwn(input,'weather')) {
            if (input.weather !== null) require('../../client/js/sceneenvironment').weather(input.weather, input.mapId);
            // Null explicitly clears an authored forecast. Keep an absent forecast absent.
            if (input.weather !== null || doc.weather !== undefined) changes.weather=input.weather;
        }
    } else {validate[input.tool](input.entries,options);if(input.tool==='atmosphere')require('./localparallaxassets').validateLayers(root,input.entries);if(input.tool==='fx')require('./localfxassets').validateSprites(root,input.entries);changes={[section]:input.entries};}
    // Recheck after asynchronous catalog reads so concurrent saves cannot overwrite each other.
    const latest=readDocument(root,input.mapId);
    if(input.tool==='scenes') {
        const built=JSON.parse(fs.readFileSync(safe(root,'client/maps/world_client_'+input.mapId+'.json'),'utf8'));
        options.builtScenes=built.scenes||[];options.width=built.width;options.height=built.height;
    }
    if(hash(sectionValue(latest,input.tool,options))!==input.revision)fail('This section changed on disk. Reload before saving.',409);Object.assign(latest,changes);
    const finalJson = JSON.stringify(latest, null, 2) + '\n';
    checkDocumentSize(finalJson);
    beforeWrite();
    const file=source(root,input.mapId);fs.mkdirSync(path.dirname(file),{recursive:true});const temp=file+'.'+crypto.randomUUID()+'.tmp';
    try{fs.writeFileSync(temp,finalJson,{flag:'wx'});fs.renameSync(temp,file);}finally{fs.rmSync(temp,{force:true});}
    return readTool(root,input.mapId,input.tool);
}
function loadFlows(root,mapId) {mapId=mapId.replace(/^world_/,'');const rows=readDocument(root,mapId).rules;validateRules(rows);return Contract.compile(rows);}
function registerDialogues(root, target) {
    for (const mapId of maps(root)) {
        try {
            const entries = readDocument(root, mapId).dialogues;
            if (!entries.length) continue;
            validateDialogues(entries);
            const actors = seasonalActors(root, mapId);
            const dialogues = entries.map(entry => {
                const npc = Number(entry.npc);
                const actor = actors.find(actor => actor.id === entry.key && actor.npc === npc);
                return {...entry, npc, localBuilder: true, ...(actor && {availability: actor.availability})};
            });
            target.register(mapId, {id: 'local-dialogue-builder', dialogues});
        } catch (error) {
            console.error('Could not load local conversations for ' + mapId + ': ' + error.message);
        }
    }
}
function applyAtmosphere(map,entries,weather) {
    if(!entries.length&&weather===undefined)return map;validateAtmosphere(entries);
    const environment=require('../../client/js/sceneenvironment');
    if(weather)environment.weather(weather);
    const scenes=(map.scenes||[]).map(s=>({...s}));
    const defaults = entries.find(row => row.sceneId === '*');
    if(weather||defaults) {
        let id='mapmaker-default';while(scenes.some(s=>String(s.id)===id))id+='-fallback';
        const fallback = {id, x: 0, y: 0, w: map.width, h: map.height, darkness: 0};
        // A GPU-only fallback must not announce a new place or force outdoor weather.
        if (weather || defaults?.cycle !== undefined) {
            fallback.name = 'Map atmosphere default';
            fallback.weatherExposure = 'outdoor';
        } else fallback.dn_cycle = false;
        scenes.push(fallback);
    }
    for(const scene of scenes){
        // Resolve exposure before a lighting override changes the original day/night flag.
        if(weather!==undefined)scene.weather=weather&&environment.outdoors(scene)?JSON.parse(JSON.stringify(weather)):null;
        const override = entries.find(r => r.sceneId === String(scene.id));
        // Resolve switches individually. An explicit false turns off an inherited effect.
        if (defaults?.gpuEffects || override?.gpuEffects) {
            scene.gpuEffects = {...defaults?.gpuEffects, ...override?.gpuEffects};
        }
        const row = override?.cycle !== undefined ? override : defaults;
        if (row?.cycle === undefined) continue;
        scene.authoringAtmosphere={cycle:row.cycle,dayDarkness:row.dayDarkness,nightDarkness:row.nightDarkness,color:row.color};scene.dn_cycle=row.cycle;scene.darkness=row.dayDarkness;scene.ambience=row.particles;scene.authoringMusic=row.music;
        for (const key of ['dayNight', 'weather', 'bioluminescentFish']) if (row[key] !== undefined) scene.authoringAtmosphere[key]=JSON.parse(JSON.stringify(row[key]));
        scene.parallax=row.parallax ? JSON.parse(JSON.stringify(row.parallax)) : null;
    }
    return {...map,scenes};
}

function installRuntime(app,root,getWorlds=()=>({})) {
    // Scenery profiles can be changed and inspected on the next local playtest load.
    app.use('/img/common/height-proxies', require('express').static(path.join(root, 'client/img/common/height-proxies'),
        {setHeaders: res => res.setHeader('Cache-Control', 'no-store')}));
    app.use('/img/parallax',require('express').static(path.join(root,'client/img/parallax')));
    // Authoring uploads must be playable immediately, before the next client build.
    app.use('/audio/ambient', require('express').static(path.join(root, 'client/audio/ambient')));
    app.use('/maps',(req,res,next)=>{
        const match=req.path.match(/^\/world_client_([A-Za-z0-9_-]+)\.(json|js)$/);
        if(!match)return next();
        try {
            const mapId=match[1],doc=readDocument(root,mapId),tiles=require('./localtilebuilder'),tileDoc=tiles.document(root,mapId);
            const map=JSON.parse(fs.readFileSync(safe(root,'client/maps/world_client_'+mapId+'.json'),'utf8'));
            const value=require('./mapmakercontent').applyMap(root,mapId,map);
            // A fresh client map load must also refresh the already-running server's
            // area lookup, including when the local layout was removed or restored.
            const worlds=getWorlds()||{},world=worlds[mapId]||worlds['world_'+mapId];
            if(world?.map){world.map.scenes=value.scenes||[];world.map.placedFx=value.placedFx||[];world.placedFx?.configure(world.map.placedFx);}
            if(doc.scenes==null&&!doc.atmosphere.length&&!doc.weather&&!doc.ambientSounds.length&&!doc.placedFx.length&&!map.placedFx?.length&&!doc.waterSurfaces?.length&&!map.waterSurfaces?.length&&!tileDoc.placements.length)return next();
            res.setHeader('Cache-Control','no-store');
            if(match[2]==='js')return res.type('application/javascript').send('var mapData = '+JSON.stringify(value)+';');
            res.json(value);
        } catch(error) {res.status(error.status||500).json({error:error.message});}
    });
}

function install(app,toolbox) {
    app.get('/local/api/world-authoring',async(req,res)=>{try{res.json(req.query.mapId===undefined?{maps:maps(toolbox.root)}:await readTool(toolbox.root,req.query.mapId,req.query.tool));}catch(error){res.status(error.status||500).json({error:error.message});}});
    app.post('/local/api/world-authoring',async(req,res)=>{try{if(toolbox.closed)fail('The toolbox is shutting down.',503);if(toolbox.job?.status==='running')fail('Wait for the build to finish before saving.',409);res.json(await saveTool(toolbox.root,req.body,()=>{if(toolbox.closed)fail('The toolbox is shutting down.',503);if(toolbox.job?.status==='running')fail('Wait for the build to finish before saving.',409);}));}catch(error){res.status(error.status||500).json({error:error.message});}});
    app.use('/audio',require('express').static(path.join(toolbox.root,'client/audio')));
}
module.exports={readDocument,readTool,saveTool,catalog,validateRules,validateDialogues,validateAtmosphere,loadFlows,registerDialogues,applyAtmosphere,installRuntime,install};
