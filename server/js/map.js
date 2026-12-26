
var fs = require('fs'),
    path = require('path'),
    _ = require('underscore'),
    Utils = require('./utils'),
    Checkpoint = require('./checkpoint');
const {Field} = require('../../client/js/watersurfaces');

module.exports = class Mapx {
    constructor(filepath) {
    	var self = this;
        const root = path.resolve(path.dirname(filepath), '../..');
    
    	this.isLoaded = false;
    
    	if( fs.lstatSync(filepath).isFile() ) {
     
            fs.readFile(filepath, async function(err, file) {
                var json = JSON.parse(file.toString());
                const clientPath = path.join(root, 'client/maps', path.basename(filepath).replace('world_server_', 'world_client_'));
                let companion;
                // Existing server exports omit scenes; their companion client export
                // contains the configured names and bounds used by the game camera.
                if (!json.scenes || !json.fishingTiles) {
                    try {
                        companion = JSON.parse(await fs.promises.readFile(clientPath, 'utf8'));
                        json.scenes ??= companion.scenes || [];
                        json.fishingTiles ??= companion.fishingTiles || {};
                    } catch (error) {
                        if (error.code !== 'ENOENT') console.warn('Unable to load map scene names:', clientPath);
                    }
                }
            
                if (require('./localplaytest').isLocalPlaytest()) {
                    const mapId = path.basename(filepath).replace(/^world_server_/, '').replace(/\.json$/, '');
                    const doc = require('./localworldauthoring').readDocument(root, mapId);
                    json.placedFx = doc.placedFx;
                    json.waterSurfaces = doc.waterSurfaces;
                    if (doc.waterSurfaces?.some(area => area.kind === 'ocean')) {
                        companion ??= JSON.parse(await fs.promises.readFile(clientPath, 'utf8'));
                        const tiles = require('./localtilebuilder');
                        const clientMap = tiles.applyMap({...companion, waterSurfaces: doc.waterSurfaces}, tiles.document(root, mapId));
                        json.waterSurfaces = require('./mapmakercontent').serverWaterSurfaces(clientMap);
                    }
                    json = require('./localworldauthoring').applyAtmosphere(require('./localworldscenes').applyScenes(json, doc.scenes, doc.sceneBaseline), doc.atmosphere, doc.weather);
                }
                self.initMap(json);
            });
        }
        else
        {
            console.error(filepath + " doesn't exist.");
        }
    }

    initMap(map) {
        this.width = map.width;
        this.height = map.height;
        this.collisions = map.collisions;
        this.scenes = map.scenes || [];
        this.pvpZones = map.pvpZones || [];
        this.waterSurfaces = map.waterSurfaces?.length ? new Field(map.waterSurfaces, map) : null;
        this.placedFx = require('../../shared/js/placedfxconfig').validate(map.placedFx || [], map);
        this.fishingTiles = map.fishingTiles || {};
        this.eventBoards = map.eventBoards || [];
        this.mobAreas = map.roamingAreas;
        this.survivalArena = map.survivalArena;
        this.chestAreas = map.chestAreas;
        this.staticChests = map.staticChests;
        this.staticEntities = map.staticEntities;
        this.doors = map.doors || [];
        this.isLoaded = true;
        this.hiddenLayers = map.hiddenLayers || {};
        this.collidingTiles = map.collidingTiles || {};
        this.toggledLayers = {};
        this.tileStages = {};
        this.getAdjacentGroupPositionsMap = {};

        // zone groups
    	this.zoneWidth = 28;
    	this.zoneHeight = 12;
    	this.groupWidth = Math.floor(this.width / this.zoneWidth);
        this.groupHeight = Math.floor(this.height / this.zoneHeight);
    
        this.initConnectedGroups(map.doors);
        this.initCheckpoints(map.checkpoints);
        this.initDoors(map.doors);

        if(map.triggers) {
            this.triggers = {}
            this.initTriggers(map.triggers)
        }
    
        if(this.ready_func) {
            this.ready_func();
        }
    }

    ready(f) {
    	this.ready_func = f;
    }

    getLakeName(x, y) {return this.fishingTiles[y * this.width + x];}

    getSceneAt(x, y) {
        return this.scenes.find(scene => x >= scene.x && y >= scene.y && x < scene.x + scene.w && y < scene.y + scene.h);
    }

    tileIndexToGridPosition(tileNum) {
        var x = 0,
            y = 0;
        
        var getX = function(num, w) {
            if(num == 0) {
                return 0;
            }
            return (num % w == 0) ? w - 1 : (num % w) - 1;
        }
    
        tileNum -= 1;
        x = getX(tileNum + 1, this.width);
        y = Math.floor(tileNum / this.width);
    
        return { x: x, y: y };
    }

    GridPositionToTileIndex(x, y) {
        return (y * this.width) + x + 1;
    }

    generateCollisionGrid() {
        this.grid = [];
    
        if(this.isLoaded) {
            const collisions = new Set(this.collisions);
            var tileIndex = 0;
            for(var	j, i = 0; i < this.height; i++) {
                this.grid[i] = [];
                for(j = 0; j < this.width; j++) {
                    if(collisions.has(tileIndex)) {
                        this.grid[i][j] = 1;
                    } else {
                        this.grid[i][j] = 0;
                    }
                    tileIndex += 1;
                }
            }
            //console.log("Collision grid generated.");
        }
    }

    isOutOfBounds(x, y) {
        return x <= 0 || x >= this.width || y <= 0 || y >= this.height;
    }

    isColliding(x, y) {
        if(this.isOutOfBounds(x, y)) {
            return false;
        }

        // Loop over keys of this.hiddenLayers
        for(var	i = 0; i < Object.keys(this.hiddenLayers).length; i++) {
            let layerName = Object.keys(this.hiddenLayers)[i]
            if(this.toggledLayers[layerName]) {

                // if layer has collision
                let tileIndex = this.GridPositionToTileIndex(x - 1, y);
                let tileType = this.hiddenLayers[layerName][tileIndex];
                if(tileType !== null && tileType !== undefined) {
                    return (this.collidingTiles[tileType] === true);
                }
            }
        }

        let collides;
        try {
            collides = this.grid[y][x] === 1;
        } catch (e) {
            x = Math.floor(x);
            y = Math.floor(y);
            collides = this.grid[y][x] === 1;
        }
        return collides;
    }
    
    GroupIdToGroupPosition(id) {
        var posArray = id.split('-');
        
        return pos(parseInt(posArray[0]), parseInt(posArray[1]));
    }
    
    forEachGroup(callback) {
        let width = this.groupWidth,
            height = this.groupHeight;
        
        for(let x = 0; x < width; x += 1) {
            for(let y = 0; y < height; y += 1) {
                callback(x+'-'+y);
            }
        }
    }
    
    getGroupIdFromPosition(x, y) {
        var w = this.zoneWidth,
            h = this.zoneHeight,
            gx = Math.floor((x - 1) / w),
            gy = Math.floor((y - 1) / h);

        return gx+'-'+gy;
    }
    
    getAdjacentGroupPositions(id) {

        if (this.getAdjacentGroupPositionsMap[id] !== undefined) {
            return this.getAdjacentGroupPositionsMap[id];
        }

        let self = this,
            position = this.GroupIdToGroupPosition(id),
            x = position.x,
            y = position.y,
            // surrounding groups
            list = [pos(x-1, y-1), pos(x, y-1), pos(x+1, y-1),
                    pos(x-1, y),   pos(x, y),   pos(x+1, y),
                    pos(x-1, y+1), pos(x, y+1), pos(x+1, y+1)];
        
        // groups connected via doors
        _.each(this.connectedGroups[id], function(position) {
            // don't add a connected group if it's already part of the surrounding ones.
            if(!_.any(list, function(groupPos) { return equalPositions(groupPos, position); })) {
                list.push(position);
            }
        });

        let ret = _.reject(list, function(pos) {
            return pos.x < 0 || pos.y < 0 || pos.x >= self.groupWidth || pos.y >= self.groupHeight;
        });

        this.getAdjacentGroupPositionsMap[id] = ret;
        return ret;
    }
    
    forEachAdjacentGroup(groupId, callback) {
        if(groupId) {
            let adjacentGroupPositions = this.getAdjacentGroupPositions(groupId);
            const length = adjacentGroupPositions.length;
            for (let i = 0; i < length; i++) {
                let pos = adjacentGroupPositions[i];
                callback(`${pos.x}-${pos.y}`);
            }
        }
    }
    
    initConnectedGroups(doors) {
        var self = this;

        this.connectedGroups = {};
        _.each(doors, function(door) {
            var groupId = self.getGroupIdFromPosition(door.x, door.y),
                connectedGroupId = self.getGroupIdFromPosition(door.tx, door.ty),
                connectedPosition = self.GroupIdToGroupPosition(connectedGroupId);
            
            if(groupId in self.connectedGroups) {
                self.connectedGroups[groupId].push(connectedPosition);
            } else {
                self.connectedGroups[groupId] = [connectedPosition];
            }
        });
    }

    initDoors(doors) {
        let self = this;
        this.tokenizedDoors = {};
        this.triggerDoors = {};

        doors.forEach(function(door) {
            //Tokenized doors
            if (door.tnft !== undefined) {
                if (self.tokenizedDoors[door.tnft] === undefined){
                    self.tokenizedDoors[door.tnft] = []; // can only push to a defined array
                }
                let tDoor = {x: door.x, y: door.y}
                self.tokenizedDoors[door.tnft].push(tDoor);
            }
            // Trigger doors
            if (door.ttid !== undefined) {
                let triggerId = door.ttid;
                if(triggerId.startsWith("!")) {
                    triggerId = triggerId.substring(1);
                }

                if (self.triggerDoors[triggerId] === undefined){
                    self.triggerDoors[triggerId] = []; // can only push to a defined array
                }
                let tDoor = {x: door.x, y: door.y}

                self.triggerDoors[triggerId].push(tDoor);
            }
        });
    }

    initCheckpoints(cpList) {
        var self = this;
        
        this.checkpoints = {};
        const blocked = new Set(this.collisions || []);
        this.startingAreas = [];
        
        _.each(cpList, function(cp) {
            var checkpoint = new Checkpoint(cp.id, cp.x, cp.y, cp.w, cp.h, (x,y)=>x>0&&y>0&&x<self.width&&y<self.height&&!blocked.has(y*self.width+x));
            self.checkpoints[checkpoint.id] = checkpoint; 
            if(cp.s === 1) {
                self.startingAreas.push(checkpoint);
            }
        });
    }

    initTriggers(triggers) {
        let self = this;

        triggers.forEach(function(trigger) {
            self.triggers[trigger.id] = {
                id: trigger.id,
                x: trigger.x,
                y: trigger.y,
                w: trigger.w,
                h: trigger.h,
                minigame: trigger.minigame,
                trigger: trigger.trigger,
                delay: trigger.delay
            };
        });
    }

    getCheckpointAt(x, y) {
        return Object.values(this.checkpoints).find(checkpoint => checkpoint.contains(x, y));
    }

    getCheckpoint(identifier) {
        let checkpoint = this.checkpoints[identifier];
        if (checkpoint === undefined) {
            return undefined;
        }
        checkpoint.x = Math.round(checkpoint.x);
        checkpoint.y = Math.round(checkpoint.y);
        checkpoint.width = Math.round(checkpoint.width);
        checkpoint.height = Math.round(checkpoint.height);
        return this.checkpoints[identifier];
    }
    
    getRandomStartingPosition() {
        // Some portal-only maps have checkpoints but no designated starting area.
        // Use their first checkpoint so death before visiting one can still revive.
        if (this.startingAreas.length === 0) {
            const checkpoint = Object.values(this.checkpoints)[0];
            if (!checkpoint) throw new Error('Map has no spawn checkpoints');
            return this.getCheckpoint(checkpoint.id).getRandomPosition();
        }
        let nbAreas = _.size(this.startingAreas);
        let i = Utils.randomInt(0, nbAreas-1);
        let area = this.startingAreas[i];
        if(area === undefined) {
            area = this.startingAreas[0];
        }
        return area.getRandomPosition();
    }

    getRequiredNFT(x, y) {
        return Object.keys(this.tokenizedDoors).find(key => 
            this.tokenizedDoors[key].find((element) => 
            element.x === x && element.y === y));
    }

    getDoorTrigger(x, y) {
        return Object.keys(this.triggerDoors).find(key => 
            this.triggerDoors[key].find((element) => 
            element.x === x && element.y === y));
    }

    findClosestCheckpoint(x, y) {
        let closestCheckpoint = null;
        let closestDistance = Infinity;

        for (let id in this.checkpoints) {
            let checkpoint = this.checkpoints[id];
            let distance = Utils.distanceTo(x, y, checkpoint.x, checkpoint.y);
            if (distance < closestDistance) {
                closestDistance = distance;
                closestCheckpoint = checkpoint;
            }
        }
        return closestCheckpoint;
    }
}

var pos = function(x, y) {
    return { x: x, y: y };
};

var equalPositions = function(pos1, pos2) {
    return pos1.x === pos2.x && pos2.y === pos2.y;
};
