var cls = require("./lib/class"),
    url = require('url'),
    // wsserver = require("websocket-server"),
    // miksagoConnection = require('websocket-server/lib/ws/connection'),
    // worlizeRequest = require('websocket').request,
    http = require('http'),
    https = require('https'),
    Utils = require('./utils'),
    _ = require('underscore'),
    BISON = require('bison'),
    WS = {},
    useBison = false
cors = require('cors');

module.exports = WS;

const axios = require('axios');
const crypto = require('crypto');
const NodeCache = require("node-cache");
const dao = require('./dao.js');
const discord = require('./discord.js');
const Formulas = require('./formulas.js');
const {resolveAvatarAppearance, evolutionProgress, companionPortrait} = require('./avatarappearance');
const ens = require("./ens.js");
const chat = require("./chat.js");
const { SocialChat } = require('./socialchat');
const PlayerTitleController = require('./playertitlecontroller');
const PlayerMovementController = require('./playermovementcontroller');
const {EventEquipment, effectiveLevel, effectiveLevelInfo} = require('./eventequipment');
const {EventBoardController} = require('./eventboardcontroller');
const {FieldGuide} = require('./fieldguide');
const { ChatHistory, DEFAULT_RETENTION_DAYS } = require('./chathistory');
const { NpcMemory } = require('./npcmemory');
const path = require('path');
const quests = require("./quests/quests.js");
const Lakes = require("./lakes.js");
const AltNames = require("../../shared/js/altnames");
const Collectables = require('./collectables.js');
const Properties = require('./properties.js')
const Types = require("../../shared/js/gametypes");
const platform = require('./looperlandsplatformclient.js');
const {canEnterMap} = require('./mapaccess');
const luckyfunkz = require('../apps/luckyfunkz/luckyfunkz');
const MinigameController = require('./minigamecontroller.js');
const DialogueController = require('./dialoguecontroller.js');
const {npcForPlayer} = require('./npcinteraction');
const {visitChristmasPip} = require('./christmassnowball');
const {installHolidayPreview, npcForPreview} = require('./holidaypreview');
const HolidayPreviewDialogue = require('./holidaypreviewdialogue');
const TileActionsController = require('./tileactionscontroller.js');
const ActivityTracker = require('./activitytracker');
const {buildActivityCatalog} = require('./activitycatalog');
const dynamicnft = require('./dynamicnftcontroller.js');
const announcement = require('./announcementcontroller.js');
const {InventorySyncController} = require("./inventorysynccontroller.js");
const {getConsumableEffects, getConsumableCooldown} = require('./consumableeffects');
const PlayerClassController = require('./playerclasscontroller.js').PlayerClassController;
const cache = new NodeCache();

const APP_URL = process.env.APP_URL;
const GAMESERVER_NAME = process.env.GAMESERVER_NAME;
const LOOPERLANDS_PLATFORM_BASE_URL = process.env.LOOPERLANDS_PLATFORM_BASE_URL;
const LOOPERLANDS_PLATFORM_API_KEY = process.env.LOOPERLANDS_PLATFORM_API_KEY;
const CORNHOLE = '0xc00631db8eba1ab88589a599b67df7727ae39348f961c62c11dcd7992f62a2ad';

const platformClient = new platform.LooperLandsPlatformClient(LOOPERLANDS_PLATFORM_API_KEY, LOOPERLANDS_PLATFORM_BASE_URL);
const dynamicNFTcontroller = new dynamicnft.DynamicNFTController(cache, platformClient, Types);
const minigameController = new MinigameController(cache, platformClient);
const dialogueController = new DialogueController(cache, platformClient);
const tileActionsController = new TileActionsController(cache, platformClient);

// Local map builds restart this process; drain rewards below the normal batch sizes.
WS.flushLocalGameplay = function (server) {
    return server.localShutdownPromise ||= (async () => {
        const worlds = Object.values(server.worldsMap || {});
        const players = [...new Set(worlds.flatMap(world => Object.values(world.players || {})))];
        for (const player of players) {
            clearTimeout(player.clientReloadPending?.timer);
            clearTimeout(player.clientReloadPending?.freezeTimer);
            player.clientReloadPending = {localShutdown: true};
            player.invincible = true;
            clearInterval(player.flowInterval);
        }
        for (const world of worlds) for (const player of Object.values(world.players || {})) world.combat?.disable(player);
        const deadline = Date.now() + 10000;
        while (players.some(player => player.pendingMessages > 0)) {
            if (Date.now() >= deadline) throw new Error('Local gameplay requests did not finish before shutdown');
            await new Promise(resolve => setTimeout(resolve, 10));
        }
        for (const player of players) {
            await player.syncExperience?.();
            const equipment = player.getNFTWeapon?.();
            await equipment?.syncExperience?.();
            if (player.accumulatedExperience > 0) throw new Error('Local player experience is not saved yet');
            if (equipment?.accumulatedExperience > 0) throw new Error('Local equipment experience is not saved yet');
        }
        await dao.flushPendingWrites();
    })();
};

function extractDetails(inputUrl) {
    const parsedUrl = new URL(inputUrl);
    let protocol = parsedUrl.protocol;
    let host = parsedUrl.hostname;
    let port;

    if (protocol === 'http:') {
        port = Number(parsedUrl.port) || 8000;
    } else if (protocol === 'https:') {
        port = Number(parsedUrl.port) || 443;
    }

    protocol = protocol.replace(':', '');

    return {protocol, host, port};
}

// Example usage
const urlDetails = extractDetails(APP_URL);

/**
 * Abstract Server and Connection classes
 */
var Server = cls.Class.extend({
    _connections: {},
    _counter: 0,

    init: function (port) {
        this.port = port;
    },

    onConnect: function (callback) {
        this.connection_callback = callback;
    },

    onError: function (callback) {
        this.error_callback = callback;
    },

    broadcast: function (message) {
        throw "Not implemented";
    },

    forEachConnection: function (callback) {
        _.each(this._connections, callback);
    },

    addConnection: function (connection) {
        this._connections[connection.id] = connection;
    },

    removeConnection: function (id) {
        delete this._connections[id];
    },

    getConnection: function (id) {
        return this._connections[id];
    },

    connectionsCount: function () {
        return Object.keys(this._connections).length
    }
});


var Connection = cls.Class.extend({
    init: function (id, connection, server) {
        this._connection = connection;
        this._server = server;
        this.id = id;
    },

    onClose: function (callback) {
        this.close_callback = callback;
    },

    listen: function (callback) {
        this.listen_callback = callback;
    },

    broadcast: function (message) {
        throw "Not implemented";
    },

    send: function (message) {
        throw "Not implemented";
    },

    sendUTF8: function (data) {
        throw "Not implemented";
    },

    close: function (logError) {
        console.log("Closing connection to " + this._connection.remoteAddress + ". Error: " + logError);
        this._connection.close();
    }
});

/***************
 SOCKET.IO
 Author: Nenu Adrian
 http://nenuadrian.com
 http://codevolution.com
 ***************/
WS.socketIOServer = Server.extend({
    init: function ({listenPort, access} = {}) {
        self = this;
        self.protocol = urlDetails.protocol;
        self.host = urlDetails.host;
        self.port = urlDetails.port;
        const port = urlDetails.port;
        const host = self.host;

        require('./fishingareas').installDefinitions(path.resolve(__dirname, '../..'), Lakes);
        this.cache = cache;
        // World startup, player entry and cooldown ticks share the controller used by the action routes.
        this.tileActionsController = tileActionsController;
        this.inventoryExchanges = new (require('./inventoryexchanges'))(dao, cache);
        this.activity = new ActivityTracker(platformClient);
        this.fieldGuide = new FieldGuide(cache, () => this.worldsMap || {}, platformClient);
        const closeFieldGuide = () => this.fieldGuide.close().catch(error => console.error('[field-guide]', error.message));
        platformClient.beforeShutdown = () => Promise.all([this.activity.close(), closeFieldGuide()]);
        this.eventEquipment = new EventEquipment(platformClient);
        process.once('beforeExit', () => this.activity.close());
        process.once('beforeExit', closeFieldGuide);
        // Configured platform clients own shutdown and await beforeShutdown above.
        if (!platformClient.platformDefined) for (const signal of ['SIGTERM', 'SIGINT']) process.once(signal, async () => {
            if (platformClient.localPlaytest) await WS.flushLocalGameplay(this);
            await this.activity.close();
            await closeFieldGuide();
            process.kill(process.pid, signal);
        });
        this.npcMemory = new NpcMemory(process.env.NPC_MEMORY_FILE || path.resolve(__dirname, '../../data/chat/npcs/memory.json'));
        const history = new ChatHistory(
            process.env.CHAT_HISTORY_FILE || path.resolve(__dirname, '../../data/chat/history.json'),
            Number(process.env.CHAT_HISTORY_RETENTION_DAYS ?? DEFAULT_RETENTION_DAYS)
        );
        this.socialChat = new SocialChat(cache, dao, history);
        chat.setHistory(history);
        var express = require('express');
        var app = express();
        this.app = app;
        access?.install(app);
        const updates = require('./hotreload').current();
        updates?.attach(app, process.env.LIVE_UPDATE_KEY || process.env.LOOPWORMS_API_KEY);
        if (updates?.clients) {
            updates.clients.notify = packet => self.io?.emit('client-update', packet);
            updates.clients.ready = () => !self.clientReloads?.rebooting && Object.keys(self.worldsMap || {}).length > 0 &&
                Object.values(self.worldsMap).every(world => world.map?.isLoaded);
            updates.clients.attach(app, () => updates.manifest.revision);
        }
        if (require('./localplaytest').isLocalPlaytest()) {
            app.get('/', (req, res, next) => req.query.sessionId ? next() : res.redirect(process.env.LOOPERLANDS_TOOLBOX_URL || '/local/'));
        }
        if (require('./localplaytest').isLocalPlaytest()) require('./localworldauthoring').installRuntime(app, path.resolve(__dirname,'../..'), () => self.worldsMap);
        app.use("/", express.static(__dirname + "/../../client-build"));

        let httpInclude = require('http');
        let http = new httpInclude.Server(app);


        console.log("APP_URL", APP_URL);
        self.io = require('socket.io')(http, {
            allowEIO3: true,
            ...(access && {allowRequest: (req, accept) => accept(null, access.allowed(req))}),
            cors: {origin: APP_URL, credentials: true}
        });

        require('../apps/pocketpool').installPocketPool(self.io);
        require('../apps/darts').installDarts(self.io, () => Object.values(self.worldsMap || {}));
        app.use(express.json())
        function activePlayer(sessionId) {
            const session = cache.get(sessionId);
            return session?.entityId && self.worldsMap[session.mapId]?.getPlayerById(session.entityId);
        }
        installHolidayPreview(app, {appUrl: APP_URL, activePlayer});
        require('./worlddefinitions').definitions.installHttp(app, {cache, inventoryExchanges: this.inventoryExchanges,
            worlds: () => self.worldsMap, fieldGuide: this.fieldGuide, platformClient});
        if (updates?.clients) {
            this.clientReloads = new (require('./clientreloadcontroller').ClientReloadController)(this, () => dao.flushPendingWrites());
            this.clientReloads.attach(app, updates.clients);
            updates.rebootHandoffs = revision => this.clientReloads.reboot(revision);
            updates.cancelReboot = () => this.clientReloads.cancelReboot();
        }
        this.pointsStore = new (require('./pointsstorecontroller'))(cache, () => self.worldsMap, platformClient, self.socialChat, () => self.activity.flush());
        app.get('/session/:sessionId/chat/locate/:targetId', (req, res) => {
            const location = self.socialChat.locate(req.params.sessionId, req.params.targetId);
            res.set('Cache-Control', 'no-store');
            if (!location) return res.sendStatus(404);
            res.json(location);
        });
        app.get('/session/:sessionId/points-store/progress', (req,res) => self.pointsStore.progress(req,res));
        app.get('/session/:sessionId/points-store', (req,res) => self.pointsStore.list(req,res));
        app.post('/session/:sessionId/points-store/purchases', (req,res) => self.pointsStore.buy(req,res));
        app.get('/session/:sessionId/rewards', (req,res) => self.pointsStore.rewards(req,res));
        app.put('/session/:sessionId/rewards/hit', (req,res) => self.pointsStore.hit(req,res));
        app.put('/session/:sessionId/rewards/trail', (req,res) => self.pointsStore.trail(req,res));
        app.put('/session/:sessionId/rewards/title', (req,res) => self.pointsStore.title(req,res));
        const playerTitles = new PlayerTitleController(cache, () => self.worldsMap, platformClient, self.socialChat);
        app.put('/session/:sessionId/title', (req, res) => playerTitles.save(req, res));
        app.post('/session/:sessionId/title/prompt', (req, res) => playerTitles.prompt(req, res));
        const playerMovement = new PlayerMovementController(cache, () => self.worldsMap);
        app.put('/session/:sessionId/movement-speed-limit', (req, res) => playerMovement.save(req, res));
        app.get('/session/:sessionId/field-guide', (req, res) => self.fieldGuide.list(req, res));
        const fishingCatalog = require('./fishingcatalog').buildFishingCatalog(self.fieldGuide.catalog, Lakes, map => {
            const file = require('path').join(__dirname, '../../client/maps/world_client_' + map + '.json');
            return require('fs').existsSync(file) ? JSON.parse(require('fs').readFileSync(file, 'utf8')) : {};
        });
        app.get('/fishing-catalog', (req, res) => res.json(fishingCatalog));
        app.get('/activity-catalog', (req, res) => res.json(buildActivityCatalog(Types, tileActionsController.stageDefinitions, Object.keys(self.worldsMap || {}), Lakes, AltNames.getName, Collectables.isTransferable)));

        require('./minigamehighscores').installMinigameHighscores(app, cache, () => self.worldsMap, platformClient);

        const eventBoard = new EventBoardController(cache, () => self.worldsMap, platformClient, data => {
            for (const event of data.events) {
                event.rules = event.rules.map(rule => ({...rule, targetLabel: (Array.isArray(rule.target) ? rule.target : [rule.target]).map(target => {
                    if (target === '*') return rule.type === 'fishing' ? 'All fish' : 'All targets';
                    if (rule.type === 'fishing' && target.startsWith('rarity:')) {
                        const rarity = target.slice('rarity:'.length);
                        return rarity.charAt(0).toUpperCase() + rarity.slice(1) + ' fish';
                    }
                    return AltNames.getName(/^\d+$/.test(target) ? Types.getKindAsString(Number(target)) || target : target) || target;
                }).join(', ')}));
                event.prizes = event.prizes.map(prize => ({...prize, itemLabel: prize.item ? AltNames.getName(/^\d+$/.test(prize.item) ? Types.getKindAsString(Number(prize.item)) || prize.item : prize.item) || prize.item : null}));
            }
            const base = process.env.LOOPERLANDS_WEBSITE_BASE_URL || 'https://looperlands.io';
            data.websiteUrl = /^https?:\/\//.test(base) ? base.replace(/\/$/, '') : 'https://looperlands.io';
            return data;
        });
        app.get('/session/:sessionId/events', (req, res) => eventBoard.list(req, res));
        app.get('/session/:sessionId/events/live', (req, res) => eventBoard.list(req, res, true));
        app.post('/session/:sessionId/events/:eventId/:runId/:action', (req, res) => eventBoard.register(req, res));

        platformClient.createOrUpdateGameServer(host, port, GAMESERVER_NAME);

        async function newSession(body, teleport) {
            const id = crypto.randomBytes(20).toString('hex');
            // this prevents failed logins not being able to login again
            body.isDirty = false;
            if (!teleport) {
                delete body.holidayPreview;
                delete body.sceneProgress;
            }
            //console.log("New Session", id, body);
            if (body.mapId === undefined) {
                body.mapId = "main";
            }
            if (body.x !== undefined && body.y !== undefined && (teleport || body.checkpointId === undefined)) {
                // A map crossing owns its arrival checkpoint. Ordinary coordinate spawns (including
                // companions) keep their existing spawn semantics.
                if (teleport) body.checkpointId = self.worldsMap[body.mapId]?.map.getCheckpointAt(body.x, body.y)?.id ?? 1;
                await dao.saveAvatarMapAndCheckpoint(body.nftId, body.mapId, body.checkpointId ?? 1);
            }

            if (body.f2p === true && !teleport) {
                body.xp = 0;
            } else {
                body.xp = parseInt(body.xp);
            }

            cache.set(id, body);
            let responseJson = {
                "sessionId": id
            }
            return responseJson;
        }

        const createSession = async (req, res) => {
            if (this.clientReloads?.rebooting) return res.status(503).json({status: false, error: 'Server update is in progress'});
            const body = req.body;
            const apiKey = req.headers['x-api-key'];

            if (!process.env.LOOPWORMS_API_KEY || apiKey !== process.env.LOOPWORMS_API_KEY) {
                console.error("Invalid api key");
                return res.status(401).json({
                    status: false,
                    "error": "invalid api key",
                    user: null
                });
            }

            const walletAllowed = await dao.walletHasNFT(body.walletId, body.nftId, {fresh: true});
            if (this.clientReloads?.rebooting) return res.status(503).json({status: false, error: 'Server update is in progress'});
            if (walletAllowed !== true) {
                console.error("Wallet not allowed", body.walletId, body.nftId);
                res.status(401).json({
                    status: false,
                    error: "Your wallet does not own the avatar you are trying to play with",
                    user: null
                });
                return;
            }
            ;

            if (this.inventoryExchanges?.isPending(body.nftId)) return res.status(503).json({status: false, error: 'An inventory exchange is finishing. Please retry shortly.'});
            // A saved checkpoint may outlive collection access. Let the player
            // sign in on Main without granting access to the saved destination.
            try {
                if (!await canEnterMap(body.mapId, body, platformClient)) {
                    body.mapId = 'main';
                    body.checkpointId = 1;
                    delete body.x;
                    delete body.y;
                }
            } catch {
                return res.status(503).json({error: 'Ownership could not be checked. Please try again.'});
            }
            await platformClient.prepareSession?.(body);

            let nftId = body.nftId.replace("0x", "NFT_");
            let bot = Types.isBot(Types.getKindFromString(nftId));
            if (bot) {
                try {
                    // Bots skip GET /session. Use the platform's fresh snapshot, never
                    // artwork forwarded by the bot relay. Older platforms only relay XP.
                    const {companion, ...gameData} = await dao.loadAvatarGameData(body.nftId);
                    body.gameData = gameData;
                    body.avatar = companion?.appearance;
                    if (companion) {
                        body.f2p = false;
                        body.xp = companion.xp;
                        body.resolvedName = companion.name;
                    }
                } catch (error) {
                    return res.status(503).json({status: false, error: 'Game data unavailable. Please try again.', user: null});
                }
            } else {
                // Keep the reserved session until its exchange has settled. A
                // new session must not reload the unreserved pre-trade balance.
                if (this.inventoryExchanges?.isPending(body.nftId)) return res.status(503).json({status: false, error: 'An inventory exchange is finishing. Please retry shortly.'});
                try {this.clientReloads?.revokeWallet(body.walletId);}
                catch (error) {return res.status(503).json({status: false, error: 'Session recovery is unavailable'});}
                // Only a login can start presence. Check before closing a replaced connection.
                body.newLogin = !self.socialChat.isOnline(body.walletId);
                let cacheKeys = cache.keys();
                for (i in cacheKeys) {
                    let key = cacheKeys[i];
                    let cachedBody = cache.get(key);
                    let sameWallet = cachedBody.walletId === body.walletId;
                    if (sameWallet) {
                        cache.del(key);
                        if (cachedBody.isDirty === true) {
                            let player = self.worldsMap[cachedBody.mapId]?.getPlayerById(cachedBody.entityId);
                            if (player !== undefined) {
                                player.connection.close('A new session from another device created');
                            }
                        }
                        break;
                    }
                }
            }


            let responseJson = await newSession(body);

            res.status(200).send(responseJson);
        };
        app.post('/session', createSession);

        app.post('/session/:sessionId/teleport', async (req, res) => {
            const sessionId = req.params.sessionId;
            const sessionData = cache.get(sessionId);
            if (sessionData === undefined) {
                res.status(404).json({
                    status: false,
                    error: "No session with id " + sessionId + " found",
                    user: null
                });
                return;
            }

            const {x, y, map} = req.body;
            if (x === undefined || y === undefined || typeof map !== 'string') {
                res.status(400).json({
                    status: false,
                    error: "Invalid teleport request",
                    user: null
                });
                return;
            }

            try {
                if (!await canEnterMap(map, sessionData, platformClient, sessionData.mapId)) {
                    return res.status(403).json({error: 'Collection access required.'});
                }
            } catch {
                return res.status(503).json({error: 'Ownership could not be checked. Please try again.'});
            }

            // A new login can revoke the source while the collection lookup is pending.
            if (!cache.get(sessionId)) return res.status(404).json({status: false, error: 'Session expired', user: null});

            // Only the destination comes from the browser. In particular, never
            // accept a save, recovery state or source-session id in the payload.
            const sourcePlayer = activePlayer(sessionId);
            const body = {
                x, y, mapId: map, travelFrom: sessionId,
                nftId: sessionData.nftId,
                walletId: sessionData.walletId,
                xp: sessionData.xp,
                title: sessionData.title,
                f2p: sessionData.f2p,
                trait: sessionData.trait,
                localDoorAccess: sessionData.localDoorAccess,
                wallGrant: sessionData.wallGrant,
                movementSpeedLimit: sessionData.movementSpeedLimit,
                avatar: sessionData.avatar,
                holidayPreview: sourcePlayer ? sourcePlayer.holidayPreview : sessionData.holidayPreview,
                // A retry can use a destination ticket before its player has joined.
                sceneProgress: sourcePlayer?.sessionId === sessionId ? sourcePlayer.sceneProgress : sessionData.sceneProgress
            };

            let responseJson = await newSession(body, true);

            res.status(200).send(responseJson);
        });

        app.get('/session/:sessionId', async (req, res) => {
            const sessionId = req.params.sessionId;
            const sessionData = cache.get(sessionId);
            if (sessionData === undefined) {
                res.status(404).json({
                    status: false,
                    error: "No session with id " + sessionId + " found",
                    user: null
                });
                return;
            }
            const {nftId, walletId, travelFrom} = sessionData;
            const reloadPending = sessionData.resumeState?.expiresAt > Date.now();
            if (sessionData.isDirty === true && !reloadPending) {
                return res.status(409).json({
                    status: false,
                    error: "Your wallet has an active session",
                    user: null
                });
            }

            const loadProgress = () => {
                const reload = this.clientReloads?.data(sessionData);
                if (reload) return reload;
                if (sessionData.f2p === true) return {mobKills: {}, items: {}, quests: {}, consumables: {}};

                // The original socket stays live until the destination is ready.
                // Its kill totals include the current, not-yet-flushed batch.
                const source = travelFrom && cache.get(travelFrom);
                if (source?.isDirty && source.walletId === walletId && source.nftId === nftId) {
                    const player = activePlayer(travelFrom);
                    const mobKills = source.gameData?.mobKills;
                    if (player?.hasEnteredGame && !player.disconnected && player.sessionId === travelFrom && mobKills) {
                        return dao.loadAvatarGameData(nftId, {mobKills});
                    }
                }
                return dao.loadAvatarGameData(nftId);
            };

            let weapon, gameData, ensName, name;
            try {
                [weapon, gameData, ensName] = await Promise.all([
                    dao.loadWeapon(walletId, nftId),
                    loadProgress(),
                    ens.getEnsName(walletId)
                ]);
                if (!gameData) throw new Error('Avatar game data is unavailable');
                name = await ens.getEns(walletId);
            } catch (error) {
                return res.status(503).json({status: false, error: 'Game data unavailable. Please try again.', user: null});
            }

            // A second login may have revoked the ticket while we were loading.
            const current = cache.get(sessionId);
            if (!current) return res.status(404).json({status: false, error: 'Session expired', user: null});
            if (current.isDirty && !reloadPending) {
                return res.status(409).json({status: false, error: 'Your wallet has an active session', user: null});
            }
            delete sessionData.travelFrom;
            Object.assign(sessionData, {isDirty: true, gameData, ensName, resolvedName: name, equippedWeapon: weapon});
            cache.set(sessionId, sessionData);

            res.status(200).json({
                looperlands: true,
                nftId,
                walletId,
                hasAlreadyPlayed: sessionData.xp > 0,
                player: {name, weapon, armor: nftId.replace("0x", "NFT_"), image: ""},
                achievements: {unlocked: [], ratCount: 0, skeletonCount: 0, totalKills: 0, totalDmg: 0, totalRevives: 0},
                mapId: sessionData.mapId,
                f2p: sessionData.f2p,
                localAllowAllDoors: require('./localdooraccess').allowAll(sessionData)
            });
        });

        app.get("/session/:sessionId/inventory", async (req, res) => {
            const sessionId = req.params.sessionId;
            const sessionData = cache.get(sessionId);
            if (sessionData === undefined) {
                //console.error("Session data is undefined for session id, params: ", sessionId, req.params);
                res.status(404).json({
                    status: false,
                    "error": "session not found",
                    user: null
                });
                return;
            }
            const walletId = sessionData.walletId;

            let inventory = [];
            let special = [];
            let bots = [];
            const nftId = sessionData.nftId;

            let rcvInventory;
            try {
                rcvInventory = await dao.getInventory(walletId, nftId);
            } catch (error) {
                console.warn('Inventory platform request failed', error.code || 'request_failed');
                return res.status(503).json({error: 'inventory_unavailable'});
            }
            if (rcvInventory) {
                const activeCompanion = sessionData.botSessionId && cache.get(sessionData.botSessionId);
                const prepareItemList = async (item) => {
                    if (item) {
                        const nftId = item.nftId.replace("0x", "NFT_");
                        const kind = Types.Entities[nftId];
                        const isDynamicNFT = Types.isDynamicNFT(kind);
                        const companion = item.appearance?.assetType === 'companion' && item.appearance.nftId === item.nftId
                            ? item.appearance : undefined;
                        if (companion) {
                            // Inventory can be opened before the next XP batch has been saved.
                            if (activeCompanion?.nftId === item.nftId) item.xp = Math.max(item.xp, activeCompanion.xp);
                            if (kind === undefined) Types.addDynamicNFT(companion);
                            if (kind === undefined || isDynamicNFT) item.dynamicNFTData = companion;
                            delete item.appearance;
                        } else if (kind === undefined) {
                            try {
                                const nftData = await platformClient.getNFTDataForGame(item.nftId);
                                Types.addDynamicNFT(nftData);
                                item.dynamicNFTData = nftData;
                            } catch (e) {
                                console.error(e, item);
                                return;
                            }
                        } else if (isDynamicNFT) {
                            const nftData = await platformClient.getNFTDataForGame(item.nftId);
                            item.dynamicNFTData = nftData;
                        }
                        item.nftId = nftId;
                        if (Types.isFishingRod(kind)) {
                            item.level = Formulas.calculateToolPercentageToNextLevel(item.xp).currentLevel;
                        } else {
                            item.level = Formulas.calculatePercentageToNextLevel(item.xp).currentLevel;
                        }
                        if (companion) item.evolutionSprite = resolveAvatarAppearance(companion, item.level)?.tokenHash;

                        const eventPlayer = this.worldsMap?.[sessionData.mapId]?.getPlayerById(sessionData.entityId);
                        if (eventPlayer && Types.isWeapon(Types.getKindFromString(item.nftId))) {
                            item.normalLevel = item.level;
                            item.level = effectiveLevel(eventPlayer, 'weaponLevel', item.level);
                        }

                        return item;
                    }
                };

                inventory = rcvInventory.weapons ? rcvInventory.weapons.map(prepareItemList) : [];
                inventory = await Promise.all(inventory);
                if (inventory.length > 0) {
                    inventory = inventory.filter(item => {
                        if (item && Types.isWeapon(Types.getKindFromString(item.nftId))) {
                            return item;
                        }
                    });
                }

                special = rcvInventory.tools ? rcvInventory.tools.map(prepareItemList) : [];
                special = await Promise.all(special);
                if (special.length > 0) {
                    special = special.filter(item => {
                        if (item && Types.isSpecialItem(Types.getKindFromString(item.nftId))) {
                            return item;
                        }
                    });
                }

                bots = rcvInventory.companions ? rcvInventory.companions.map(prepareItemList) : [];
                bots = await Promise.all(bots);
                if (bots.length > 0) {
                    bots = bots.filter(item => {
                        if (item && Types.isBot(Types.getKindFromString(item.nftId))) {
                            return item;
                        }
                    });
                }
            }

            let items = {...sessionData.gameData?.items};
            let resources = {};
            Object.keys(items).forEach(item => {
                if (Types.isResource(parseInt(item))) {
                    resources[item] = items[item];
                    if (!Collectables.isConsumable(item)) {
                        delete items[item];
                        return;
                    }
                }

                if (Types.isWeapon(parseInt(item)) && items[item] > 0) {
                    let levelInfo = Properties.getWeaponLevel(item);
                    let weaponLevel = 0;
                    if (typeof levelInfo === "object") {
                        let sortedLevelInfo = _(levelInfo).chain().sortBy("level").reverse().value()
                        for (let i = 0; i < sortedLevelInfo.length; i++) {
                            let level = sortedLevelInfo[i];
                            if (items[Types.getKindFromString(level.consumable)] > 0) {
                                weaponLevel = level.level;
                                break;
                            }
                        }
                    } else {
                        weaponLevel = levelInfo;
                    }
                    inventory.push({
                        nftId: Types.getKindAsString(item),
                        weaponName: Properties.getWeaponName(item),
                        level: weaponLevel,
                        trait: "regular",
                    });
                }

                if (!item || !Collectables.isCollectable(item) || items[item] <= 0) {
                    delete items[item];
                } else {
                    let remainingCooldown = 0;
                    const cooldownData = Collectables.getCooldownData(item);
                    const cooldownGroup = cooldownData?.group;
                    if (cooldownGroup) {
                        remainingCooldown = self.worldsMap[sessionData.mapId].getConsumeGroupCooldown(sessionData.nftId, cooldownGroup);
                    }

                    items[item] = {
                        qty: items[item],
                        consumable: Collectables.isConsumable(item),
                        image: Collectables.getCollectableImageName(item),
                        description: Collectables.getInventoryDescription(item),
                        effect: Collectables.getEffectDescription(item),
                        cooldown: remainingCooldown, //this is either a date or 0
                        maxCooldown: cooldownData.duration
                    };
                }
            });

            inventory = _(inventory).chain().sortBy("level").reverse().sortBy("trait").value();
            special = _(special).chain().sortBy("level").reverse().sortBy("trait").value();
            const world = self.worldsMap[sessionData.mapId];
            const player = world?.getPlayerById(sessionData.entityId);
            if (player?.sessionId === sessionId && player?.hasEnteredGame) Object.assign(items, world.scenes?.inventoryItems?.(player));
            res.status(200).json({
                inventory: inventory,
                special: special,
                items: items,
                bots: bots,
                resources: resources,
                ...getConsumableEffects(player)
            });
        });

        app.get("/session/:sessionId/quests", async (req, res) => {
            const sessionId = req.params.sessionId;
            const sessionData = cache.get(sessionId);
            if (sessionData === undefined) {
                //console.error("Session data is undefined for session id, params: ", sessionId, req.params);
                res.status(404).json({
                    status: false,
                    "error": "session not found",
                    user: null
                });
                return;
            }

            // Loop over this.quests and check if they are completed / available by lookup at session game quest data
            let availableQuests = [];
            const preview = activePlayer(sessionId)?.holidayPreview;
            const isPreview = quest => preview && quest.availabilityEvent === preview.pack;
            const gameData = quest => isPreview(quest) ? preview.session.gameData : sessionData.gameData;
            const {completed, hasChoices} = require('./quests/queststate');

            if (quests && (preview || sessionData.gameData?.quests)) {
                _.each(quests?.questsByID, function (quest) {
                    if (completed(gameData(quest), quest.id)) {

                        availableQuests.push({
                            id: quest.id,
                            name: quest.name,
                            desc: quest.questLogText ?? quest.startText,
                            longDesc: quest.longText ?? quest.startText,
                            type: quest.eventType,
                            target: quest.target,
                            medal: quest.medal,
                            amount: quest.amount,
                            level: quest.level,
                            status: "COMPLETED"
                        });
                    }
                });
                _.each(quests?.questsByID, function (quest) {
                    const date = isPreview(quest) ? preview.date : undefined;
                    if (!require('./contentavailability').isAvailable(quest.availability, date)) return;
                    if (completed(gameData(quest), quest.id)) {
                        return;
                    }
                    // A private album can still show the photos in a book set aside at Iris.
                    const paused = req.query?.includePaused === '1' &&
                        _.findIndex(gameData(quest).quests?.IRIS_PAUSED, {questKey: quest.id}) !== -1;
                    if (paused || _.findIndex(gameData(quest).quests?.IN_PROGRESS, {questKey: quest.id}) !== -1) {

                        let progressCount = 0;
                        if (quest.eventType === "LOOT_ITEM") {
                            let itemCount = gameData(quest).items?.[quest.target];
                            if (itemCount !== undefined) {
                                progressCount = itemCount;
                            }
                        } else if (quest.eventType === "KILL_MOB") {
                            let mobCount = gameData(quest).mobKills?.[quest.target];
                            if (mobCount !== undefined) {
                                progressCount = mobCount;
                            }
                        }

                        if (progressCount >= quest.amount) {
                            progressCount = quest.amount;
                        }

                        availableQuests.push({
                            id: quest.id,
                            name: quest.name,
                            desc: quest.questLogText ?? quest.startText,
                            longDesc: quest.longText ?? quest.startText,
                            type: quest.eventType,
                            target: quest.target,
                            medal: quest.medal,
                            level: quest.level,
                            progressCount: progressCount,
                            amount: quest.amount,
                            status: paused ? 'IRIS_PAUSED' : 'IN_PROGRESS'
                        });
                    }
                });
            }

            const mapsForQuest = require('./quests/questmaps').mapResolver(self.worldsMap, require('./worlddefinitions').definitions);
            for (const entry of availableQuests) {
                const definition = quests.questsByID[entry.id];
                if (isPreview(definition)) entry.name += ' (Preview)';
                entry.mapIds = mapsForQuest(definition);
                if (!definition.objectives) continue;
                const objectives = require('./quests/objectives');
                const data = gameData(definition);
                const progress = objectives.progress(data, definition);
                entry.objectives = progress.map(o => ({id: o.id, label: o.label || o.id, count: o.count, amount: o.amount || 1,
                    done: o.done, ...(o.eventType === 'PHOTO_TAKEN' && o.photoName ? {photoName: o.photoName} : {})}));
                entry.amount = progress.length; entry.progressCount = progress.filter(o => o.done).length;
                if (entry.status === 'COMPLETED') {
                    entry.desc = definition.endText || definition.startText;
                } else if (entry.status === 'IN_PROGRESS' && definition.returnHint && objectives.ready(data, definition) &&
                    hasChoices(data, definition.requiredChoices)) {
                    entry.readyToReport = true;
                    entry.desc = definition.returnHint;
                } else {
                    entry.desc = progress.find(o => !o.done)?.label || definition.inProgressText || definition.startText;
                }
            }
            res.status(200).json(availableQuests);
        });

        app.get("/session/:sessionId/owns/:nftId", async (req, res) => {
            const sessionId = req.params.sessionId;
            const nftId = req.params.nftId;
            const sessionData = cache.get(sessionId);
            if (sessionData === undefined) {
                //console.error("Session data is undefined for session id, params: ", sessionId, req.params);
                res.status(404).json({
                    status: false,
                    "error": "session not found",
                    user: null
                });

            } else {
                const walletId = sessionData.walletId;
                try {
                    const result = await platformClient.checkOwnership(nftId, walletId, sessionData);
                    res.status(200).json(result);
                } catch {res.status(503).json({error: 'Ownership could not be checked. Please try again.'});}
            }

        });

        app.get("/session/:sessionId/ownsItem/:itemId", async (req, res) => {
            const sessionId = req.params.sessionId;
            const itemId = req.params.itemId;
            const entityItemId = Types.getKindFromString(itemId);

            const sessionData = cache.get(sessionId);
            if (sessionData === undefined) {
                //console.error("Session data is undefined for session id, params: ", sessionId, req.params);
                res.status(404).json({
                    status: false,
                    "error": "session not found",
                    user: null
                });

            } else {
                if (!sessionData.gameData) {
                    return res.status(503).json({status: false, error: 'Game data unavailable. Please try again.', user: null});
                }
                let owns = Number(sessionData.gameData.items?.[entityItemId]) > 0;
                res.status(200).json(owns);
                return;
            }
        });

        app.get("/session/:sessionId/completedQuest/:questId", async (req, res) => {
            const sessionId = req.params.sessionId;
            const questId = req.params.questId;

            const sessionData = cache.get(sessionId);
            if (sessionData === undefined) {
                //console.error("Session data is undefined for session id, params: ", sessionId, req.params);
                res.status(404).json({
                    status: false,
                    "error": "session not found",
                    user: null
                });
            } else {
                let completed = require('./quests/queststate').completed(sessionData.gameData, questId);
                res.status(200).json(completed);

                return;
            }
        });

        app.get("/session/:sessionId/ownsNFTCollection/:collectionName", async (req, res) => {
            const sessionId = req.params.sessionId;
            const collectionName = req.params.collectionName;
            const sessionData = cache.get(sessionId);
            if (sessionData === undefined) {
                //console.error("Session data is undefined for session id, params: ", sessionId, req.params);
                res.status(404).json({
                    status: false,
                    "error": "session not found",
                    user: null
                });
            } else {
                const walletId = sessionData.walletId;
                try {
                    const world = self.worldsMap[sessionData.mapId];
                    const access = world?.scenes?.get?.('collection-doors');
                    if (access?.covers(collectionName)) {
                        const player = world.getPlayerById(sessionData.entityId);
                        return res.status(200).json(await access.authorize(player, sessionData, platformClient));
                    }
                    const result = await platformClient.checkOwnershipOfCollection(collectionName, walletId, sessionData);
                    res.status(200).json(result);
                } catch {res.status(503).json({error: 'Ownership could not be checked. Please try again.'});}
            }
        });

        app.get("/:mapId/player/:playerId/owns/:nftId", async (req, res) => {
            const mapId = req.params.mapId;
            const playerId = req.params.playerId;
            const nftId = req.params.nftId;

            let player = self.worldsMap[mapId].getPlayerById(playerId);
            if (player === undefined) {
                return res.status(404).json({
                    status: false,
                    error: "Player not found",
                    user: null
                });
            }
            let result = dao.walletHasNFT(player.walletId, nftId);
            if (result === undefined) {
                res.status(400).json({
                    status: false,
                    error: "Could not get player NFT info",
                    user: null
                });
                return;
            }

            res.status(200).json(result);
        });

        function companionStatistics(owner, session) {
            if (!session.botSessionId || !owner?.hasEnteredGame || owner.disconnected || owner.isDead) return;
            const bot = cache.get(session.botSessionId);
            if (!bot || bot.owner !== owner.id || bot.mapId !== session.mapId ||
                !session.walletId || bot.walletId?.toLowerCase() !== session.walletId.toLowerCase()) return;

            const companion = owner.server.getPlayerById(bot.entityId);
            if (!companion?.hasEnteredGame || companion.disconnected || !companion.isBot() ||
                companion.sessionId !== session.botSessionId || companion.companionOwnerId !== owner.id ||
                companion.nftId !== bot.nftId) return;

            const progress = Formulas.calculatePercentageToNextLevel(bot.xp);
            const info = {...progress, assetId: bot.nftId, entityId: bot.entityId, name: bot.resolvedName || bot.name || 'Companion'};
            if (bot.avatar?.assetType === 'companion' && bot.avatar.nftId === bot.nftId) {
                const dynamic = Types.isDynamicNFT(Types.getKindFromString(bot.nftId.replace('0x', 'NFT_')));
                const tokenHash = companionPortrait(bot.avatar, progress.currentLevel, dynamic);
                if (tokenHash) info.tokenHash = tokenHash;
                const evolution = evolutionProgress(bot.avatar, progress.currentLevel);
                if (evolution) info.evolution = evolution;
            }
            if (companion.isDead && Number.isFinite(bot.companionDefeatedAt)) {
                // Mirrors the relay's isRecoveringFromDeath window. The relay authorizes the next summon.
                info.recoveryMs = Math.max(0, bot.companionDefeatedAt + 60000 - Date.now());
            }
            return {info, xp: Number(bot.xp)};
        }

        app.get("/session/:sessionId/statistics", async (req, res) => {
            const sessionId = req.params.sessionId;
            const sessionData = cache.get(sessionId);
            if (sessionData === undefined) {
                //console.error("Session data is undefined for session id, params: ", sessionId, req.params);
                res.status(404).json({
                    status: false,
                    "error": "session not found",
                    user: null
                });
            } else {
                const player = self.worldsMap[sessionData.mapId].getPlayerById(sessionData.entityId);
                const earned = Formulas.calculatePercentageToNextLevel(sessionData.xp);
                const avatarLevelInfo = effectiveLevelInfo(player || {}, 'avatarLevel', earned);
                let maxHp = Formulas.hp(avatarLevelInfo.currentLevel);
                let weaponInfo = self.worldsMap[sessionData.mapId].getNFTWeaponStatistics(sessionData.entityId);
                if (weaponInfo !== undefined) {
                    if (weaponInfo.constructor === "NFTWeapon") {
                        weaponInfo['weaponLevelInfo'] = Formulas.calculatePercentageToNextLevel(weaponInfo.experience);
                    } else if (weaponInfo.constructor === "NFTSpecialItem") {
                        weaponInfo['weaponLevelInfo'] = Formulas.calculateToolPercentageToNextLevel(weaponInfo.experience);
                    }
                } else {
                    weaponInfo = {};
                    weaponInfo['weaponLevelInfo'] = self.worldsMap[sessionData.mapId].getItemWeaponStatistics(sessionData.entityId, sessionData);
                }

                if (weaponInfo.weaponLevelInfo && weaponInfo.constructor === 'NFTWeapon') {
                    weaponInfo.weaponLevelInfo = effectiveLevelInfo(player || {}, 'weaponLevel', weaponInfo.weaponLevelInfo);
                }

                weaponInfo.assetId = player?.getNFTWeapon()?.nftId ?? player?.weapon;

                const companion = player?.sessionId === sessionId ? companionStatistics(player, sessionData) : undefined;

                // These cached totals include unsynced combat XP and persisted farming
                // receipts. The client observes gains without inventing an award amount.
                const experience = [{id: sessionData.nftId, type: 'avatar', xp: Number(sessionData.xp)}];
                if (weaponInfo.assetId != null && weaponInfo.experience != null) experience.push({
                    id: weaponInfo.assetId, type: weaponInfo.constructor === 'NFTSpecialItem' ? 'tool' : 'weapon', xp: Number(weaponInfo.experience)
                });
                if (companion) experience.push({id: companion.info.assetId, type: 'companion', xp: companion.xp});
                let ret = {
                    experience: experience.filter(asset => asset.id != null && Number.isFinite(asset.xp)),
                    avatarLevelInfo: avatarLevelInfo,
                    maxHp: maxHp,
                    weaponInfo: weaponInfo,
                    botInfo: companion?.info ?? {}
                }
                const avatar = sessionData.avatar;
                if (avatar?.assetType === 'looper' && avatar.nftId === sessionData.nftId) {
                    const evolution = evolutionProgress(avatar, earned.currentLevel);
                    if (evolution) ret.avatarEvolution = evolution;
                }
                res.status(200).json(ret);
            }
        });

        app.get("/session/:sessionId/polling", async (req, res) => {
            const sessionId = req.params.sessionId;
            const sessionData = cache.get(sessionId);
            if (sessionData === undefined) {
                res.status(404).json({
                    status: false,
                    error: "No session with id " + sessionId + " found",
                    user: null
                });
                return;
            }
            const playerId = sessionData.entityId;
            let ret = self.worldsMap[sessionData.mapId].getPollingInfo(playerId);
            if (ret === undefined) {
                res.status(500).json({
                    status: false,
                    error: "Could not get polling information",
                    user: null
                });
                return;
            }
            res.status(200).json(ret);
        });

        app.post('/setxpmultiplier', async (req, res) => {
            const body = req.body;
            const apiKey = req.headers['x-api-key'];

            if (apiKey !== process.env.LOOPWORMS_API_KEY) {
                res.status(401).json({
                    status: false,
                    "error": "invalid api key",
                    user: null
                });
                return;
            }

            Formulas.setXPMultiplier(body.multiplier, body.duration);
            res.status(200).send(true);
        });

        const corsOptions = {
            origin: '*',
            methods: [],
            allowedHeaders: [],
            exposedHeaders: [],
            credentials: true
        };

        app.get("/players", cors(corsOptions), async (req, res) => {
            let players = []
            let cacheKeys = cache.keys();
            for (i in cacheKeys) {
                let key = cacheKeys[i];
                let cachedBody = cache.get(key);
                let player = self.worldsMap[cachedBody.mapId]?.getPlayerById(cachedBody.entityId);
                if (cachedBody.isDirty === true && player !== undefined && !player.isBot()) {
                    const identity = self.socialChat.identity(player);
                    if (!identity) continue;
                    let publicPlayer = {
                        id: identity.id,
                        name: identity.label,
                        wallet: identity.walletShort,
                        avatar: cachedBody.nftId,
                        mapId: cachedBody.mapId,
                        xp: cachedBody.xp
                    }
                    players.push(publicPlayer);
                }
            }
            res.status(200).json(players);
        });

        app.get("/session/:sessionId/requestTeleport/:triggerId", async (req, res) => {
            const sessionId = req.params.sessionId;
            const triggerId = req.params.triggerId;
            const sessionData = cache.get(sessionId);
            if (sessionData === undefined) {
                res.status(404).json({
                    status: false,
                    "error": "session not found",
                    user: null
                });
            } else {
                let triggerState = self.worldsMap[sessionData.mapId].checkTriggerActive(triggerId);
                if (triggerState === undefined) {
                    res.status(400).json({
                        status: false,
                        error: "Could not get trigger state",
                        user: null
                    });
                    return;
                }
                res.status(200).send(triggerState);
            }
        });

        app.get("/session/:sessionId/npc/:npcId", async (req, res) => {
            const sessionId = req.params.sessionId;
            const npcId = req.params.npcId;
            const sessionData = cache.get(sessionId);

            if (sessionData === undefined) {
                res.status(404).json({
                    status: false,
                    "error": "session not found",
                    user: null
                });
                return;
            }

            const world = self.worldsMap[sessionData.mapId];
            const player = world?.getPlayerById(sessionData.entityId);
            const previewNpc = npcForPreview(world, player, npcId, req.query.entityId);
            if (previewNpc) {
                const preview = new HolidayPreviewDialogue(player.holidayPreview, sessionData);
                return res.status(202).json(await preview.talk(previewNpc) || '');
            }
            const npc = npcForPlayer(world, player, npcId, req.query.entityId);
            if (!npc) return res.status(409).json({error: 'Move closer to this NPC to talk.'});
            const npcKey = npc.behaviorState?.key || 'placed:' + npc.id;
            void visitChristmasPip(player, npcKey, platformClient, message => {
                if (!player.disconnected) world.sendNotifications(player, message);
            });
            const behaviorDialogue = world.npcBehavior?.interact(player, npcId, npc.id);
            const post = world.scenes?.get('burrwood-couriers')?.conversation(player, npc);
            try {await player.playerEventBroker.npcTalked(npcId, '', npcKey);}
            catch (error) {return res.status(409).json({error: error.message});}
            if (post) world.sendNotifications(player, post);

            if (behaviorDialogue?.inWorld) return res.status(202).json({text: behaviorDialogue.text});
            const mysteries = world.scenes?.get('mysteries');
            const recordedChoices = [];
            const withQuestions = node => mysteries?.dialogue(player, npc, node, recordedChoices) || node;
            const builderQuest = !dialogueController.findDialogueTree(sessionData.mapId,npcId,npcKey)?.localBuilder && quests.handleMapmakerNPCClick(cache, sessionId, parseInt(npcId));
            if (builderQuest) return res.status(202).json(withQuestions(builderQuest));

            if (dialogueController.hasDialogueTree(sessionData.mapId, npcId, npcKey)) {
                if (!await dialogueController.commitBookTransition(sessionData.mapId, npcId, cache, sessionId, npcKey)) {
                    return res.status(202).json({text: '“I couldn’t save your place. Your book hasn’t changed. Let’s try again.”'});
                }
                const node = dialogueController.processDialogueTree(sessionData.mapId, npcId, cache, sessionId, npcKey,
                    choice => recordedChoices.push(choice));
                if (node) {
                    res.status(202).json(withQuestions(world.npcBehavior?.decorateDialogue(npc, node, behaviorDialogue) || node));
                    return
                }
            }

            let questData = quests.handleNPCClick(cache, sessionId, parseInt(npcId));

            if (questData) {
                // The authoritative interaction already emitted NPC_TALKED above.
            }
            res.status(202).json(questData || (behaviorDialogue?.text ? behaviorDialogue : ""));
        });

        app.post('/session/:sessionId/npc/:npcId/listen', (req, res) => {
            const session = cache.get(req.params.sessionId);
            const world = session && self.worldsMap[session.mapId];
            const player = world?.getPlayerById(session.entityId);
            if (npcForPreview(world, player, req.params.npcId, req.query.entityId)) return res.sendStatus(204);
            const npc = npcForPlayer(world, player, req.params.npcId, req.query.entityId);
            if (!npc) return res.sendStatus(409);
            world.npcBehavior?.listen(player, npc.id, req.body?.active !== false);
            return res.sendStatus(204);
        });

        app.get("/session/:sessionId/npc/:npcId/dialogue/:gotoNode", async (req, res) => {
            const sessionId = req.params.sessionId;
            const npcId = req.params.npcId;
            const gotoNode = req.params.gotoNode;
            const sessionData = cache.get(sessionId);

            if (sessionData === undefined) {
                res.status(404).json({
                    status: false,
                    "error": "session not found",
                    user: null
                });
                return;
            }

            const world = self.worldsMap[sessionData.mapId];
            const player = world?.getPlayerById(sessionData.entityId);
            const previewNpc = npcForPreview(world, player, npcId, req.query.entityId);
            if (previewNpc) {
                const preview = new HolidayPreviewDialogue(player.holidayPreview, sessionData);
                if (!preview.choose(previewNpc, gotoNode)) return res.sendStatus(409);
                return res.status(200).json({});
            }
            const npc = npcForPlayer(world, player, npcId, req.query.entityId);
            if (!npc) return res.sendStatus(409);
            const npcKey = npc.behaviorState?.key || 'placed:' + npc.id;
            const mysteries = world.scenes?.get('mysteries');
            if (mysteries && gotoNode.startsWith('mystery-')) {
                try {
                    const reply = await mysteries.reply(player, npc, gotoNode);
                    if (!reply?.text) return res.sendStatus(409);
                    const current = cache.get(sessionId);
                    if (current?.currentNpcKey === npcKey) {
                        current.currentNode = null;
                        current.dialogueTransitions = [];
                        cache.set(sessionId, current);
                    }
                    return res.json(reply);
                } catch (error) {
                    console.error('[mysteries] Unable to save reply:', error.message);
                    return res.sendStatus(503);
                }
            }
            if (!dialogueController.goto(sessionData.mapId, npcId, gotoNode, cache, sessionId, npcKey)) return res.sendStatus(409);

            res.status(200).json({});
        });

        app.post('/activateTrigger', async (req, res) => {
            const body = req.body;
            const apiKey = req.headers['x-api-key'];

            if (apiKey !== process.env.LOOPWORMS_API_KEY) {
                res.status(401).json({
                    status: false,
                    "error": "invalid api key",
                    user: null
                });
                return;
            }
            if (body.mapId === undefined) {
                body.mapId = "main";
            }
            self.worldsMap[body.mapId].activateTrigger(body.triggerId);
            res.status(200).send(true);
        });

        app.post('/deactivateTrigger', async (req, res) => {
            const body = req.body;
            const apiKey = req.headers['x-api-key'];

            if (apiKey !== process.env.LOOPWORMS_API_KEY) {
                res.status(401).json({
                    status: false,
                    "error": "invalid api key",
                    user: null
                });
                return;
            }
            if (body.mapId === undefined) {
                body.mapId = "main";
            }
            self.worldsMap[body.mapId].deactivateTrigger(body.triggerId);
            res.status(200).send(true);
        });

        app.get("/chat", async (req, res) => {
            let msgs = chat.getMessages();
            res.status(200).json(msgs);
        });

        app.get("/nftcommited/:shortnftid", cors(corsOptions), async (req, res) => {
            let nftId = req.params.shortnftid;
            nftId = nftId.replace("0x", "NFT_");
            if (fs.existsSync('./client/img/3/' + nftId + '.png')) {
                res.status(200).send(true);
            } else {
                res.status(404).send(false);
            }
        });

        app.get("/session/:sessionId/requestFish/:lakeName/:x/:y", async (req, res) => {
            const result = await require('./fishingrequest').requestFish(cache.get(req.params.sessionId), self.worldsMap, req.params, Date.now(), {
                getInventory: dao.getInventory,
                createRod: (wallet, kind) => new (require('./nftspecialitem').NFTSpecialItem)(wallet, kind)
            });
            res.status(result.status).send(result.body);
        });

        app.post("/session/:sessionId/newBot", async (req, res) => {
            const sessionId = req.params.sessionId;
            const sessionData = cache.get(sessionId);

            if (!sessionData) {
                console.error(`[newBot] Session not found: ${sessionId}`);
                return res.status(404).send({});
            }
            
            const botNftId = req.body?.botNftId;
            if (typeof botNftId !== 'string' || !botNftId) return res.status(400).send({error: 'Choose a companion.'});
            let ownedBots;
            try {
                ownedBots = await dao.getBots(sessionData.walletId);
                if (!Array.isArray(ownedBots)) throw new Error('Invalid companion list');
            } catch {
                return res.status(503).send({error: 'Your companions could not be loaded. Please try again.'});
            }
            const botInfo = ownedBots.find(bot => bot?.nftId === botNftId && bot.assetType === 'companion');
            if (botInfo) {
                const world = self.worldsMap[sessionData.mapId];

                if (!world) {
                    console.error(
                        `[newBot] World not found: mapId=${sessionData.mapId}, sessionId=${sessionId}`
                    );
                    return res.status(404).send({});
                }
        
                const owner = world.getPlayerById(sessionData.entityId);
        
                if (!owner) {
                    console.error(
                        `[newBot] Player not found in world: ` +
                        `sessionId=${sessionId}, mapId=${sessionData.mapId}, entityId=${sessionData.entityId}`
                    );
                    return res.status(404).send({});
                }

                // Register the same identity in both servers, even on a direct summon
                // before the owner has opened their inventory.
                const dynamicNFTData = {nftId: botNftId, assetType: botInfo.assetType,
                    tokenHash: botInfo.token?.tokenHash, options: botInfo.options};
                Types.addDynamicNFT(dynamicNFTData);
                const newBot = await dao.newBot(
                    sessionData.mapId,
                    botNftId,
                    botInfo.gameData?.xp ?? 0,
                    botInfo.name,
                    sessionData.walletId,
                    sessionData.entityId,
                    owner.x,
                    owner.y,
                    APP_URL,
                    dynamicNFTData
                );
                if (newBot?.sessionId) {
                    // Damage, potion use and XP can change the owner during the relay request.
                    const current = cache.get(sessionId);
                    if (!current || current.entityId !== owner.id) return res.status(409).send({error: 'Your session changed.'});
                    current.botSessionId = newBot.sessionId;
                    cache.set(sessionId, current);
                    res.status(200).send({});
                } else {
                    res.status(500).send(newBot);
                }
            } else {
                console.error("Bot not found " + sessionData);
                res.status(404).send({});
            }
        });

        app.get("/shop/:shopId/inventory", async (req, res) => {
            const shopId = req.params.shopId;
            let shopInventory = await dao.getShopInventory(shopId);
            res.status(200).json(shopInventory);
        });

        app.get("/session/:sessionId/shop/:shopId/buy/:itemId", async (req, res) => {
            const sessionId = req.params.sessionId;
            let sessionData = cache.get(sessionId);
            if (sessionData === undefined) {
                res.status(404).json({
                    status: false,
                    error: "No session with id " + sessionId + " found",
                    user: null
                });
                return;
            }

            const quantity = req.query.quantity === undefined ? 1 : Number(req.query.quantity);
            if (!Number.isInteger(quantity) || quantity < 1 || quantity > 99) {
                res.status(400).json({status: false, error: 'Quantity must be a whole number from 1 to 99.'});
                return;
            }
            let player = self.worldsMap[sessionData.mapId]?.getPlayerById(sessionData.entityId);
            if (!player) {
                res.status(404).json({status: false, error: 'Player is no longer connected.'});
                return;
            }
            const nftId = sessionData.nftId;
            const shopInventory = await dao.getShopInventory(req.params.shopId);
            // Catalog lookup can yield while another action reserves or spends
            // inventory. NodeCache returns clones, so use current balances.
            sessionData = cache.get(sessionId);
            player = sessionData && self.worldsMap[sessionData.mapId]?.getPlayerById(sessionData.entityId);
            if (!player || sessionData.nftId !== nftId) return res.status(404).json({status: false, error: 'Player is no longer connected.'});
            const gameData = sessionData.gameData;
            const item = shopInventory.find(item => String(item.id) === req.params.itemId);
            if (!item) {
                res.status(404).json({status: false, error: 'Shop item not found.'});
                return;
            }

            if (gameData.items === undefined) {
                gameData.items = {};
            }

            // Check player min level
            let minPlayerLvl = parseInt(item.minPlayerLevel ?? 0);
            if (minPlayerLvl !== undefined && !_.isNaN(minPlayerLvl) && minPlayerLvl > 0 && minPlayerLvl > player.level) {
                res.status(400).json({
                    status: false,
                    error: "You're almost there! Achieve level " + item.minPlayerLevel + " to unlock this item.",
                    user: null
                });

                return;
            }

            // Loop over all keys of price and check if player has enough of that resource
            for (const [key, value] of Object.entries(item.price)) {
                let resourceId = Types.getKindFromString(key);
                let cost = parseInt(value) * quantity;
                let resource = parseInt(gameData.items[resourceId]);
                if (_.isNaN(resource) || !_.isNumber(resource) || (resource < cost)) {
                    res.status(400).json({
                        status: false,
                        error: "Not enough " + key,
                        user: null
                    });

                    return;
                }
            }

            // Loop over all keys of price again and remove that amount of resource from player
            for (const [key, value] of Object.entries(item.price)) {
                let resourceId = Types.getKindFromString(key);
                let cost = parseInt(value) * quantity;
                dao.saveConsumable(nftId, resourceId, -1 * cost);
                gameData.items[resourceId] = gameData.items[resourceId] - cost;
            }

            // Add item to player inventory
            let providedItem = Collectables.getCollectItem(item.item);
            let providedAmount = (Collectables.getCollectAmount(item.item) ?? 1) * item.amount * quantity;
            dao.saveConsumable(nftId, providedItem, providedAmount);

            let itemCount = gameData.items[providedItem];
            if (itemCount) {
                gameData.items[providedItem] = itemCount + providedAmount;
            } else {
                gameData.items[providedItem] = providedAmount;
            }

            // Store changes in session data
            sessionData.gameData = gameData;
            cache.set(sessionId, sessionData);
            self.fieldGuide.observe(player, 'obtain', providedItem, providedAmount);

            res.status(200).send({});
        });

        app.get("/session/:sessionId/consumeItem/:item", async (req, res) => {
            const sessionId = req.params.sessionId;
            const item = req.params.item;
            const sessionData = cache.get(sessionId);

            if (sessionData === undefined) {
                res.status(404).json({
                    status: false,
                    "error": "session not found",
                    user: null
                });
            } else {
                const player = self.worldsMap[sessionData.mapId]?.getPlayerById(sessionData.entityId);
                if (!player?.hasEnteredGame) {
                    res.status(409).json({consumed: false, error: 'Player is not connected'});
                    return;
                }

                const world = self.worldsMap[sessionData.mapId];
                if (world.scenes?.consumeInventoryItem && player.sessionId === sessionId) {
                    try {
                        const result = world.scenes.consumeInventoryItem(player, item);
                        if (result) return res.status(200).send({...result, ...getConsumableEffects(player)});
                    } catch (error) {
                        console.error('Scene item unavailable', error.message);
                        return res.status(503).send({consumed: false, error: 'Could not confirm item use.'});
                    }
                }
                const consumed = player.consumeItem(item);
                const response = {consumed,
                    ...getConsumableCooldown(self.worldsMap[sessionData.mapId], player.nftId, item),
                    ...getConsumableEffects(player)};
                res.status(200).send(response);
            }
        });

        // MINIGAME CONTROLLER
        app.post('/session/:sessionId/minigame', (req, res) => {
            minigameController.handleRequest(req, res);

            // Reset player timeout so LooperLands knows player is still active while in minigame
            const sessionId = req.params.sessionId;
            const sessionData = cache.get(sessionId);
            const player = self.worldsMap[sessionData.mapId].getPlayerById(sessionData.entityId);
            player.resetTimeout();

        });

        // LUCKYFUNKZ 
        app.get('/session/:sessionId/getSpin/:linesPlayed/:bet', async (req, res) => {
            try {
                const wager = luckyfunkz.parseWager(req.params.linesPlayed, req.params.bet);
                if (!wager) return res.status(400).json({message: 'Invalid LuckyFUNKZ wager'});
                const {linesPlayed, betPerLine, spinCost} = wager;
                const sessionId = req.params.sessionId;
                const sessionData = cache.get(sessionId);

                if (sessionData === undefined) {
                    res.status(404).json({
                        error: "No session with id " + sessionId + " found",
                    });
                    return;
                }

                // Reset player timeout so LooperLands knows player is still active while in minigame
                const player = self.worldsMap[sessionData.mapId].getPlayerById(sessionData.entityId);
                player.resetTimeout();

                // MAKE SURE PLAYER CAN AFFORD SPIN
                const playerBalance = await dao.getResourceBalance(sessionData.nftId, Types.Entities.GOLD);

                // LOG BALANCE BEFORE SPIN
                //console.log(`DAO, ${playerBalance}, SESSION, ${sessionData.gameData.items[Types.Entities.GOLD]}, PRIOR TO SPIN`);

                if (spinCost > playerBalance) {
                    res.status(400).json({
                        message: "Not Enough Gold",
                    });
                    return;
                }

                // GET SPIN
                const spinResponse = await luckyfunkz.getSpin(platformClient, linesPlayed, betPerLine);
                const {chosenSpin, payout, winningLines} = spinResponse;

                const spinResult = payout - spinCost;
                if (spinResult !== 0) {

                    //send message to discord if player won 1337+
                    if (spinResult >= 1337) {
                        let name = await ens.getEns(sessionData.walletId);
                        if (name && sessionData.mapId === "bitcorn") {
                            discord.sendMessage(`🎰 **${name} won ${spinResult}** playing LuckyFUNKZ at the cornHOLE!`);
                        }
                    }

                    // UPDATE BALANCES
                    let transferSuccess = false;
                    await player.incrementResourceAmount(Types.Entities.GOLD, spinResult);                      // UPDATE SESSIONDATA BALANCE
                    if (spinResult > 0) {
                        transferSuccess = await dao.transferResourceFromTo(CORNHOLE, sessionData.nftId, spinResult);              // UPDATE DAO BALANCE (PLAYER WIN)
                    } else {
                        transferSuccess = await dao.transferResourceFromTo(sessionData.nftId, CORNHOLE, Math.abs(spinResult));    // UPDATE DAO BALANCE (PLAYER LOSE)
                    }
                    if (!transferSuccess) {
                        res.status(400).json({message: "DAO transfer failed"});
                        return;
                    }
                }

                luckyfunkz.recordSettledSpin(platformClient, sessionData.nftId, spinResponse, spinCost)
                    .catch(error => console.warn('LuckyFUNKZ score recording failed:', error.message));

                const response = {
                    spinData: chosenSpin,
                    valueToPayout: payout,
                    winningLines: winningLines
                };
                res.status(200).send(response);
            } catch (error) {
                console.error('Error during getSpin:', error);
                res.status(500).json({message: 'Internal server error'});
            }
        });

        app.get('/session/:sessionId/completePartnerTask/:taskId', async (req, res) => {
            const sessionId = req.params.sessionId;
            const taskId = req.params.taskId;
            const sessionData = cache.get(sessionId);
            if (sessionData === undefined) {
                res.status(404).json({
                    status: false,
                    error: "No session with id " + sessionId + " found",
                    user: null
                });
                return;
            }

            const walletId = sessionData.walletId;
            let currentState = await dao.getPartnerTask(walletId, taskId);
            let completedTask = false;
            if (currentState.taskStatus !== "true") {
                await dao.completePartnerTask(walletId, taskId);
                completedTask = true;
            }
            res.status(200).send(completedTask);
        });

        app.get("/session/:sessionId/dynamicnft/:nftId/nftid", dynamicNFTcontroller.getNFTData);
        app.get("/session/:sessionId/dynamicnft/:kindId/kindid", dynamicNFTcontroller.getNFTDataByKindId);

        let announcementController;
        app.post('/inventory/refresh', async (req, res) => {
            if (!process.env.LOOPWORMS_API_KEY || req.headers['x-api-key'] !== process.env.LOOPWORMS_API_KEY) return res.status(401).json({success:false});
            const items = req.body.items;
            if (!Array.isArray(items) || !items.length || items.length > 40 || items.some(item => typeof item.nftId !== 'string' || typeof item.item !== 'string')) return res.status(400).json({success:false});
            try {
                const refreshed = await dao.refreshInventoryItems(items);
                for (const item of refreshed) {
                    for (const sessionId of cache.keys()) {
                        const session = cache.get(sessionId);
                        if (session?.nftId === item.nftId) this.socialChat.setQuantity(session.walletId, item.nftId, item.item, item.quantity);
                    }
                }
                return res.json({success:true});
            } catch (error) { return res.status(503).json({success:false,error:'Inventory refresh pending'}); }
        });

        app.post("/announce", async (req, res) => {
            if (announcementController === undefined) {
                announcementController = new announcement.AnnouncementController(self.worldsMap);
            }
            announcementController.sendAnnouncement(req, res);
        });


        app.get("/playerclasses", async (req, res) => {
            const playerClassController = new PlayerClassController(platformClient, cache, this.worldsMap);
            return await playerClassController.getPlayerClasses(req, res);
        });

        app.get("/session/:sessionId/playerclassmodifiers", async (req, res) => {
            const playerClassController = new PlayerClassController(platformClient, cache, this.worldsMap);
            return await playerClassController.getPlayerModifiers(req, res);
        });

        app.post("/session/:sessionId/setclass", async (req, res) => {
            const playerClassController = new PlayerClassController(platformClient, cache, this.worldsMap);
            return playerClassController.setLooperClass(req, res);
        });

        app.post("/session/:sessionId/tileStage", async (req, res) => {
            const body = req.body;
            const sessionId = req.params.sessionId;
            const session = cache.get(sessionId);
            if (!session || session.mapId !== body.map) return res.status(403).send({success: false, message: 'Invalid active session.'});
            const world = self.worldsMap[body.map];
            const player = world?.getPlayerById(session.entityId);
            if (!player?.hasEnteredGame || player.sessionId !== sessionId ||
                !Number.isInteger(body.tileAction?.gridX) || !Number.isInteger(body.tileAction?.gridY)) {
                return res.status(403).send({success: false, message: 'Invalid tile action.'});
            }
            try {
                const stage = await tileActionsController.findCurrentStage(session.nftId, body.map, body.tileAction, world, player);
                res.status(200).send(stage);
            } catch (error) {
                console.error('[tileStage] stage lookup failed', error.message);
                res.status(500).send({success: false, message: 'Unable to check this plot.'});
            }
        });

        app.post("/session/:sessionId/tileStage/start", async (req, res) => {
            const body = req.body;
            const sessionId = req.params.sessionId;
            const session = cache.get(sessionId);
            if (!session || session.mapId !== body.map) return res.status(403).send({success: false, message: 'Invalid active session.'});
            const world = self.worldsMap[body.map];
            const player = world?.getPlayerById(session.entityId);
            const tile = body.tileAction;
            if (!player?.hasEnteredGame || player.sessionId !== sessionId ||
                !Number.isInteger(tile?.gridX) || !Number.isInteger(tile?.gridY) ||
                Math.max(Math.abs(player.x - tile.gridX), Math.abs(player.y - tile.gridY)) > 1) {
                return res.status(403).send({success: false, message: 'Move next to the tile to use it.'});
            }
            try {
                res.status(200).send(await tileActionsController.startStage(player, body.map, tile, world, body.expectedStage, body.expectedRevision));
            } catch (error) {
                console.error('[tileStage] animation start failed', error.message);
                res.status(500).send({success: false, message: 'Unable to start this action.'});
            }
        });

        app.post("/session/:sessionId/tileStage/execute", async (req, res) => {
            const body = req.body;
            const sessionId = req.params.sessionId;
            const sessionData = cache.get(sessionId);
            if (!sessionData || sessionData.mapId !== body.map) return res.status(403).send({success: false, message: 'Invalid active session.'});
            const world = self.worldsMap[body.map];
            const player = world?.getPlayerById(sessionData.entityId);
            const tile = body.tileAction;
            if (!player?.hasEnteredGame || player.sessionId !== sessionId || !Number.isInteger(tile?.gridX) || !Number.isInteger(tile?.gridY) || Math.max(Math.abs(player.x - tile.gridX), Math.abs(player.y - tile.gridY)) > 1) {
                return res.status(403).send({success: false, message: 'Move next to the tile to use it.'});
            }
            const result = await tileActionsController.executeStage(sessionData.nftId, body.map, body.tileAction, body.item, world, body.expectedStage, body.expectedRevision, player);
            if (result?.success && result.activity) {
                try { self.activity.record(player, 'tile', result.activity); }
                catch (error) { console.error('[activity] tile recording failed', error.message); }
            }
            res.status(200).send(result || { success: true });
        });

        app.post("/inventorysync", async (req, res) => {
            const inventorySyncController = new InventorySyncController(dao, cache);
            return inventorySyncController.syncPlayer(req, res);
        });

        app.post("/music", async (req, res) => {
            try {
                const music = await platformClient.loadMusic(req.body.map);
                res.status(200).send(music);
            } catch (error) {
                console.warn('Music platform request failed', error.code || 'request_failed', error.response?.status);
                res.status(503).json({error: 'music_unavailable'});
            }
        });

        require('./localplaytestlauncher').installLocalLauncher(app, {
            worlds: () => self.worldsMap || {}, platform: platformClient, createSession,
            appUrl: APP_URL, apiKey: process.env.LOOPWORMS_API_KEY
        });

        self.io.on('connection', function (connection) {
            //console.log('a user connected');

            connection.remoteAddress = connection.handshake.address.address

            var c = new WS.socketIOConnection(self._createId(), connection, self);

            if (self.connection_callback) {
                self.connection_callback(c);
            }
            self.addConnection(c);
        });


        self.io.on('error', function (err) {
            console.error(err.stack);
            self.error_callback()

        })

        http.listen(listenPort ?? port, process.env.LOOPERLANDS_BIND_ADDRESS, function () {
            console.log('listening on *:' + (listenPort ?? port));
        });
    },

    _createId: function () {
        return '5' + Utils.random(99) + '' + (this._counter++);
    },


    broadcast: function (message) {
        self.io.emit("message", message)
    },

    onRequestStatus: function (status_callback) {
        this.status_callback = status_callback;
    }
});

WS.socketIOConnection = Connection.extend({
    init: function (id, connection, server) {

        var self = this

        this._super(id, connection, server);

        // HANDLE DISPATCHER IN HERE
        connection.on("dispatch", function (message) {
            //console.log("Received dispatch request")
            self._connection.emit("dispatched", {"status": "OK", host: server.host, port: server.port})
        });

        connection.on("message", function (message) {
            if (self.listen_callback)
                self.listen_callback(message)
        });

        connection.on("disconnect", function () {
            if (self.close_callback) {
                self.close_callback();
            }
            delete self._server.removeConnection(self.id);
        });

    },

    broadcast: function (message) {
        throw "Not implemented";
    },

    send: function (message) {
        this._connection.emit("message", message);
    },

    sendUTF8: function (data) {
        this.send(data)
    },

    close: function (logError) {
        //console.log("Closing connection to socket"+". Error: " + logError);
        this._connection.disconnect();
    }

});
