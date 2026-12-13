const fs = require('fs');
const path = require('path');
const os = require('os');

// Start the regular game worlds against the local playtest provider.
function startWorldPreview({name, port, page, maps, dataDirectory, appUrl = `http://127.0.0.1:${port}`, access}) {
    const root = path.resolve(__dirname, '..');
    process.chdir(root);
    const data = dataDirectory || path.join(os.tmpdir(), 'looperlands-' + name);
    fs.mkdirSync(data, {recursive: true});
    Object.assign(process.env, {
        NODE_ENV: 'development', LOOPERLANDS_LOCAL_PLAYTEST: '1',
        APP_URL: appUrl, LOOPERLANDS_BIND_ADDRESS: '127.0.0.1',
        GAMESERVER_NAME: 'local-' + name, LOOPWORMS_API_KEY: 'local-' + name + '-only',
        LOOPERLANDS_LOCAL_DATA_DIR: data,
        CHAT_HISTORY_FILE: path.join(data, 'chat.json'), NPC_MEMORY_FILE: path.join(data, 'npcs.json'),
        FIELD_GUIDE_SPOOL_PATH: path.join(data, 'field-guide.json'), ACTIVITY_SPOOL_PATH: path.join(data, 'activity.jsonl'),
        LOOPERLANDS_TOOLBOX_URL: appUrl + page
    });
    delete process.env.DISCORD_TOKEN;
    require('../server/world-definitions').register();
    const WS = require('../server/js/ws');
    const World = require('../server/js/worldserver');
    const server = new WS.socketIOServer({listenPort: port, access});
    server.worldsMap = {};
    for (const mapId of maps) {
        const world = new World('world_' + mapId, 20, server);
        new (require('../server/js/combatcontroller'))(world);
        server.worldsMap[mapId] = world;
        world.run(path.join(root, 'server/maps/world_server_' + mapId + '.json'));
    }
    server.onConnect(connection => {
        const world = server.worldsMap[connection._connection.handshake.query.mapId];
        if (!world) return connection.close('Map unavailable in this local preview');
        const player = new Player(connection, world);
        world.combat?.bind(player);
        world.connect_callback(player);
    });
    server.onRequestStatus(() => JSON.stringify(Object.values(server.worldsMap).map(world => world.playerCount)));
    server.onError(error => console.error(error));
    return server;
}

module.exports = {startWorldPreview};
