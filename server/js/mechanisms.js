// Inputs are sampled together, after the map's puzzle scenes have resolved player movement.
function validate(entries, map) {
    const fail = message => {throw Object.assign(new Error(message), {status:400});};
    const keys = (value, allowed) => value && typeof value === 'object' && !Array.isArray(value) &&
        Object.keys(value).every(key => allowed.includes(key));
    const validId = id => typeof id === 'string' && /^[a-zA-Z][a-zA-Z0-9_-]{0,63}$/.test(id) && !(id in Object.prototype);
    if (!Array.isArray(entries) || entries.length > 100) fail('Use up to 100 mechanisms per map.');
    if (!entries.length) return;
    const ids = new Set(), outputs = new Set(), controls = new Map(), walls = new Set(map.collisions);
    for (const row of entries) {
        if (!keys(row,['id','name','match','inputs','output']) || !validId(row.id) || ids.has(row.id)) fail('Use a unique mechanism ID.');
        ids.add(row.id);
        if (typeof row.name !== 'string' || !row.name.trim() || row.name.length > 100 || /[<>\x00-\x1f]/.test(row.name)) fail('Give the mechanism a plain text name.');
        if (!['all','any'].includes(row.match) || !Array.isArray(row.inputs) || !row.inputs.length || row.inputs.length > 12) {
            fail('Choose All or Any and 1–12 inputs.');
        }
        const target = row.output;
        if (!keys(target,['type','id']) || !['trigger','layer'].includes(target.type)) fail('Select a trigger or hidden layer.');
        if (target.type === 'layer') {
            if (!map.layers.includes(target.id)) fail('Choose a hidden layer from this map.');
        } else {
            if (!validId(target.id)) fail('Use a trigger ID starting with a letter, followed by letters, digits, _ or - (64 characters max).');
            if (map.areaTriggers.includes(target.id)) fail('This trigger is already controlled by a Tiled area.');
        }
        const key = target.type + ':' + target.id;
        if (outputs.has(key)) fail('Combine inputs in one mechanism per output.');
        outputs.add(key);
        for (const input of row.inputs) {
            if (keys(input,['type','id']) && input.type === 'signal') {
                if (!map.signals.includes(input.id)) fail('Choose a signal published by this map.');
            } else if (keys(input,['type','id']) && input.type === 'trigger') {
                // Keep trigger-to-trigger rules in the existing flow engine, which owns cycle checks.
                if (target.type !== 'layer' || !validId(input.id)) fail('Use trigger inputs for layers. Link triggers in Triggers & events.');
            } else {
                if (!keys(input,['type','x','y']) || !['plate','switch'].includes(input.type)) fail('Choose a floor control or signal.');
                const {x,y} = input;
                if (!Number.isInteger(x) || !Number.isInteger(y) || x < 1 || y < 1 || x >= map.width || y >= map.height || walls.has(y*map.width+x)) {
                    fail('Place controls on walkable tiles inside the map.');
                }
                const tile = y*map.width+x;
                if (controls.has(tile) && controls.get(tile) !== input.type) fail('A tile can only have one type of control.');
                controls.set(tile,input.type);
            }
        }
    }
}

function catalog(map, signals) {
    return {
        layers:Object.keys(map.hiddenLayers || {}),
        areaTriggers:Object.values(map.triggers || {}).map(t=>t.trigger).filter(Boolean),
        signals
    };
}

function createScene(world, entries) {
    const controls = new Map();
    function source(input) {
        if (input.type === 'signal') {
            const [scene, name] = input.id.split('.');
            return () => world.scenes.get(scene).signal(name);
        }
        if (input.type === 'trigger') return () => world.checkTriggerActive(input.id);
        const key = input.y * world.map.width + input.x;
        if (!controls.has(key)) controls.set(key, {...input, active:false, held:false});
        const control = controls.get(key);
        return () => control.active;
    }
    const bindings = entries.map(({inputs,match,output}) => {
        const read = inputs.map(source);
        let last = false;
        const {id,type} = output;
        const layer = type === 'layer' && world.map.hiddenLayers[id];
        return players => {
            const active = match === 'all' ? read.every(check => check()) : read.some(check => check());
            if (last === active) return;
            if (layer) {
                // A bridge may lose its power while someone is still crossing.
                if (!active && players().some(p => layer[p.y*world.map.width+p.x] != null)) return;
                if (active) world.showLayer(null,id);
                else world.hideLayer(null,id);
            } else if (active) world.activateTrigger(id);
            else world.deactivateTrigger(id);
            last = active;
        };
    });
    function tick(leaving) {
        // The last disconnect stops the world clock before another tick can release its plate.
        const players = () => Object.values(world.players).filter(p =>
            p !== leaving && p.hasEnteredGame && !p.isDead && !p.isBot());
        if (controls.size) {
            const occupied = new Set(players().map(p => p.y * world.map.width + p.x));
            for (const [key,control] of controls) {
                const held = occupied.has(key);
                if (control.type === 'plate') control.active = held;
                else if (held && !control.held) control.active = !control.active;
                control.held = held;
            }
        }
        for (const apply of bindings) apply(players);
    }
    function packet() {
        if (!controls.size) return;
        return {reportTileSteps:true, rendererExtensions:[
            {id:'floor-controls',script:'floor-controls-worker.js',data:Array.from(controls.values())}
        ]};
    }
    return {tick, packet, forget:tick};
}

function register(root, registry) {
    const authoring = require('./localworldauthoring');
    for (const mapId of authoring.maps(root)) {
        const entries = authoring.readDocument(root,mapId).mechanisms;
        if (!entries?.length) continue;
        registry.register(mapId, {id:'mapmaker-mechanisms', createScene(world) {
            const map = world.map;
            validate(entries, {...map, ...catalog(map,registry.signals(mapId))});
            return createScene(world,entries);
        }});
    }
}
module.exports = {catalog, validate, createScene, register};
