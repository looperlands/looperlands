#!/usr/bin/env node

var util = require('util'),
    Log = require('log'),
    path = require("path"),
    fs = require("fs"),
    processMap = require('./processmap'),
    log = new Log(console.debug);
const addMidwayStations = require('./midwaytriggers');
const addBowlingLane = require('./bowlinglanetrigger');
const addChessChairs = require('./chesschairtriggers');
const addHighPostTable = require('./highposttrigger');
    
var source = process.argv[2],
    destination = process.argv[3],
    mode = process.argv[4];

if(!source || !destination) {
    util.puts("Usage : ./exportmap.js map_file json_file [mode]");
    util.puts("Optional parameter : mode. Values: \"server\" (default) or \"client\".");
    process.exit(0);
}

function main() {
    getTiledJSONmap(source, function(json) {
        const mapId = path.basename(destination).match(/^world_(?:client|server)_([A-Za-z0-9_-]+)(?:\.json)?$/)?.[1];
        const withStations = addMidwayStations(processMap(json, {mode: mode || "server"}), mapId);
        // All exports reuse the same trigger placement, including the worker script.
        const map = mapId === 'duckville' ? addChessChairs(addBowlingLane(withStations), mapId) : addHighPostTable(withStations, mapId);
        const jsonMap = JSON.stringify(map);
        
        if(mode === "client") {
            // map in a .json file for ajax loading
            fs.writeFile(destination+".json", jsonMap, function(err, file) {
                console.log("Finished processing map file: "+ destination + ".json was saved.");
            });
            
            // map in a .js file for web worker loading
            fs.writeFile(destination+".js", "var mapData = " + jsonMap, function(err, file) {
                console.log("Finished processing map file: "+ destination + ".js was saved.");
            });
        } else {
            fs.writeFile(destination, jsonMap, function(err, file) {
                console.log("Finished processing map file: "+ destination + " was saved.");
            });
        }
    });
}

// Loads the temporary JSON Tiled map converted by tmx2json.py
function getTiledJSONmap(filename, callback) {
    if (fs.existsSync(filename)) { 

        fs.readFile(source, function(err, file) {
            callback(JSON.parse(file.toString()));
        });
    } else {
        console.error(filename + " doesn't exist.")
        return;
    };
}

main();