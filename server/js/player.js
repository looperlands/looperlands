const {effectiveLevel} = require('./eventequipment');

var cls = require("./lib/class"),
    _ = require("underscore"),
    Messages = require("./message"),
    Utils = require("./utils"),
    Properties = require("./properties"),
    Formulas = require("./formulas"),
    check = require("./format").check,
    Types = require("../../shared/js/gametypes"),
    dao = require('./dao.js'),
    AltNames = require("../../shared/js/altnames");

const TurtleSurfer = require('./turtlesurfer');
const relayPinballCue = require('./pinball-sound');
const relayMidway = require('./midway-relay');
const relaySkippingStone = require('./skipping-stone');
const photoWall = require('./photowall');
const photographs = require('./quests/photographs');
const {completed} = require('./quests/queststate');
const {id: courierQuest} = require('../../client/js/couriers-worker');
const relayCabinetCue = require('./cabinet-sound');
const discord = require('./discord.js');
const gameLog = require('./gameloglore');
const chat = require("./chat.js");
const {isHolidayCommand} = require('./holidaypreview');
const {effects} = require('../../shared/js/pixelfxcatalog');
const { gameplayNameFromSession } = require('./socialchat');
const NFTWeapon = require("./nftweapon.js");
const NFTSpecialItem = require("./nftspecialitem.js");
const PlayerEventBroker = require("./quests/playereventbroker.js");
const Lakes = require("./lakes.js");
const {completeFishingCatch} = require("./fishingresult");
const {rememberFishingWeapon, cancelFishing} = require("./fishingequipment");
const Collectables = require("./collectables.js");
const platform = require('./looperlandsplatformclient.js');
const PlayerClassModifiers = require('./playerclassmodifiers.js').PlayerClassModifiers;
const syncExperience = require('./experiencesync.js');
const {resolveAvatarAppearance} = require('./avatarappearance');
const {healAfterDamage} = require('./companionconsumables');
const {getConsumableCooldown} = require('./consumableeffects');

const LOOPERLANDS_PLATFORM_BASE_URL = process.env.LOOPERLANDS_PLATFORM_BASE_URL;
const LOOPERLANDS_PLATFORM_API_KEY = process.env.LOOPERLANDS_PLATFORM_API_KEY;

const BASE_SPEED = 120;
const COURIER_BOOTS_SPEED = 1.05;
// Movement is measured in milliseconds per tile: a larger floor means a lower top speed.
const MIN_PLAYER_TILE_DURATION = 48;
const BASE_ATTACK_RATE = 800;
const XP_BATCH_SIZE = 500;

const mapflows = require("./flows/mapflow.js");

const platformClient = new platform.LooperLandsPlatformClient(LOOPERLANDS_PLATFORM_API_KEY, LOOPERLANDS_PLATFORM_BASE_URL);

module.exports = Player = Character.extend({
    init: function (connection, worldServer) {
        this.server = worldServer;
        this.connection = connection;

        this._super(this.connection.id, "player", Types.Entities.WARRIOR, 0, 0, "");

        this.hasEnteredGame = false;
        this.disconnected = false;
        this.isDead = false;
        this.haters = {};
        this.lastCheckpoint = null;
        this.formatChecker = new FormatChecker();
        this.disconnectTimeout = null;
        this.pendingFish = null;
        this.fishingSpot = null;
        this.consumableBuff = {};
        this.invincible = false;
        this.companionHealing = false;

        this.moveSpeed = BASE_SPEED;
        this.movementSpeedLimit = 100;
        this.attackRate = BASE_ATTACK_RATE;
        this.accumulatedExperience = 0;

        this.selectedProjectile = null;

        this.playerEventBroker = new PlayerEventBroker.PlayerEventBroker(this);

        this.connection.listen(async message => {
            if (this.clientReloadPending) return;
            this.pendingMessages = (this.pendingMessages || 0) + 1;
            try {return await this.handleMessage(message);}
            finally {this.pendingMessages--;}
        });
        this.connection.onClose(() => this.handleDisconnect());
        this.connection.sendUTF8("go"); // Notify client that the HELLO/WELCOME handshake can start
    },

    handleMessage: async function (message) {
        const self = this, connection = this.connection;
        if (self.clientReloadPending || self.disconnected) return;

        var action = parseInt(message[0]);
        // Reserve preview commands before a legacy chat packet reaches history or Discord.
        if ((action === Types.Messages.CHAT && isHolidayCommand(message[1])) ||
            (action === Types.Messages.CHAT_SEND && isHolidayCommand(message[3])) ||
            (action === Types.Messages.CHAT_GIFT && isHolidayCommand(message[2]))) return;

        // console.debug("Received: " + message, "from " + self.connection.id);
        if (!check(message)) {
            self.connection.close("Invalid " + Types.getMessageTypeAsString(action) + " message format: " + message);
            return;
        }

        if (!self.hasEnteredGame && action !== Types.Messages.HELLO) { // HELLO must be the first message
            // Legacy companion clients send follow immediately after HELLO, while
            // equipment registration is still pending. Keep only the latest move.
            if (self.entering && action === Types.Messages.SUMMON_FOLLOW && self.isBot()) {
                self.pendingCompanionFollow = message.slice();
                return;
            }
            self.connection.close("Invalid handshake message: " + message);
            return;
        }
        if (self.hasEnteredGame && !self.isDead && action === Types.Messages.HELLO) { // HELLO can be sent only once
            self.connection.close("Cannot initiate handshake twice: " + message);
            return;
        }

        self.resetTimeout();
        if (action === Types.Messages.COMPANION_HEALING) {
            if (!self.isBot()) self.companionHealing = message[1] === true;
            return;
        }
        if (action === Types.Messages.COURIER_TRAIL) {
            if (!self.hasCourierBoots || self.isBot() || !!self.courierTrail === message[1]) return;
            self.courierTrail = message[1];
            if (!self.isDead && !self.beachRun) self.broadcast(new Messages.PlayerTrail(self));
            return;
        }
        if (action === Types.Messages.BEACH_WAVES) return self.server.beachWaves?.command(self, message[1], message[2], message[3]);
        if (self.beachRun) {
            if (action === Types.Messages.HIT) self.beachRun.hit(self, message[1]);
            if (action === Types.Messages.SHOOT && Types.isRangedWeapon(self.weapon)) self.beachRun.hit(self, message[1], true);
            return;
        }
        if (self.sequenceLock && ![Types.Messages.CHAT,Types.Messages.WHO,Types.Messages.ZONE,Types.Messages.HURT].includes(action)) return;

        // A dead player keeps its authenticated socket and equipment. Revive does
        // not repeat async login work or register chat/activity a second time.
        if (self.hasEnteredGame && self.isDead) {
            if (action === Types.Messages.HELLO && message[4] === self.sessionId) self.revive();
            return;
        }

        if (self.isPerforming() &&
            [Types.Messages.AGGRO, Types.Messages.ATTACK, Types.Messages.HIT, Types.Messages.SHOOT, Types.Messages.HURT].includes(action)) return;
        if (action === Types.Messages.TABLE_CHAT) {
            if (message[1] === 'chess') self.server.chess?.talk(self, message[2], message[3]);
            else if (message[1] === 'bowling') self.server.bowling?.talk(self, message[2], message[3]);
            return;
        }
        if (action === Types.Messages.BOWLING) return self.server.bowling?.command(self, message[1], message[2], message[3], message[4], message[5], platformClient);
        if (action === Types.Messages.PIANO) return self.server.pianoRoom?.command(self, message[1], message[2], platformClient);
        if (action === Types.Messages.BAND) return self.server.band?.command(self, message[1], message[2], message[3]);
        if (action === Types.Messages.CABINET_CUE) return relayCabinetCue(self, message[1], message[2], message[3]);
        if (action === Types.Messages.SKIPPING_STONE) return relaySkippingStone(self, message[1], message[2]);
        if (action === Types.Messages.PHOTO_WALL) return photoWall.command(self, platformClient, message[1], message[2]);
        // Older cameras include a digest. Journal credit only needs the framed subjects.
        if (action === Types.Messages.WORLD_PHOTO_PRINT || action === Types.Messages.WORLD_PHOTO) {
            return photographs.record(self, message[1], message[2]);
        }
        if (action === Types.Messages.MIDWAY) return relayMidway(self, message[1], message[2], message[3], message[4]);
        if (action === Types.Messages.PINBALL_CUE) return relayPinballCue(self, message[1], message[2], message[3]);
        if (action === Types.Messages.TURTLE_SURF) return TurtleSurfer.command(self, message[1], platformClient);
        if (action === Types.Messages.HIGHPOST) return self.server.highPost?.command(self, message[1], message[2], platformClient);
        if (action === Types.Messages.CHESS) return self.server.chess?.command(self, message[1], message[2]);
        if (action === Types.Messages.DARTS) {
            if (message[1] === 'open') self.server.darts?.open(self, platformClient);
            if (message[1] === 'leave') self.server.darts?.leave(self);
            return;
        }
        if (self.turtleRide && ![Types.Messages.WHO, Types.Messages.ZONE, Types.Messages.HURT,
            Types.Messages.CHAT, Types.Messages.CHAT_SEND, Types.Messages.CHAT_SYNC].includes(action)) return;

        const doors = self.server.scenes?.get?.('collection-doors');
        const mill = self.server.scenes?.get?.('burrwood-mill');
        if ((doors || mill) && [Types.Messages.MOVE, Types.Messages.LOOTMOVE].includes(action) &&
            (doors?.canWalk(self, message[1], message[2]) === false || mill?.canWalk(self, message[1], message[2]) === false)) return;

        if (action === Types.Messages.HELLO) {
            if (self.entering || self.server.server.clientReloads?.rebooting) return;
            self.entering = true;
            self.sessionId = message[4];
            let playerCache = self.server.server.cache.get(self.sessionId);
            if (playerCache === undefined) {
                connection.close("Invalid session id: " + self.sessionId);
                return;
            }
            const sessionWorld = self.server.server.worldsMap?.[playerCache.mapId];
            const activePlayer = sessionWorld?.getPlayerById(playerCache.entityId) || sessionWorld?.beachWaves?.detached.get(playerCache.entityId);
            if (activePlayer && activePlayer !== self && activePlayer.hasEnteredGame) {
                connection.close('This session already has an active player');
                return;
            }
            if ('world_' + playerCache.mapId !== self.server.id) {
                connection.close('Session map does not match this world');
                return;
            }
            if (!playerCache.gameData) {
                connection.close('Game data unavailable. Please reconnect.');
                return;
            }
            const equipped = Types.getKindAsString(message[3]);
            if (equipped?.startsWith('NFT_') && (equipped !== playerCache.equippedWeapon ||
                !(Types.isWeapon(message[3]) || Types.isSpecialItem(message[3])))) {
                connection.close('Equipment changed. Please reconnect.');
                return;
            }
            let resumeState;
            try { resumeState = self.server.server.clientReloads?.claim(self.sessionId, self.id); }
            catch (error) { connection.close('Client reload ticket expired. Please reconnect.'); return; }
            self.name = gameplayNameFromSession(playerCache);
            self.walletId = playerCache.walletId;
            self.hasWallGrant = !!playerCache.wallGrant;
            self.nftId = playerCache.nftId;
            playerCache.xp = parseInt(playerCache.xp);
            self.level = Formulas.level(playerCache.xp);
            // Only the authenticated platform session supplies creator configuration.
            self.avatarDefinition = playerCache.avatar?.nftId === self.nftId &&
                playerCache.avatar.assetType === (self.isBot() ? 'companion' : 'looper') ? playerCache.avatar : null;
            self.avatarAppearance = self.avatarDefinition ? resolveAvatarAppearance(self.avatarDefinition, self.level) : null;
            self.playerClassModifiers = new PlayerClassModifiers(platformClient, self.nftId, playerCache.trait);
            if (playerCache.gameData.quests && completed(playerCache.gameData, courierQuest)) {
                self.grantCourierBoots();
            }
            self.mapId = playerCache.mapId;
            self.setMovementSpeedLimit(playerCache.movementSpeedLimit);
            self.holidayPreview = playerCache.holidayPreview;
            delete playerCache.holidayPreview;
            try { await self.server.server.eventEquipment?.register(self); }
            catch (error) { self.connection.close('Event equipment service unavailable. Please reconnect.'); return; }
            if (self.disconnected) {
                self.server.server.eventEquipment?.unregister(self);
                return;
            }
            if (self.server.server.clientReloads?.rebooting) {connection.close('Server update in progress. Please reconnect.'); return;}

            self.kind = Types.Entities.WARRIOR;
            self.equipArmor(message[2]);
            self.equipWeapon(message[3]);
            self.orientation = Utils.randomOrientation();

            if (playerCache.checkpointId !== undefined) {
                let checkpoint = self.server.map.getCheckpoint(playerCache.checkpointId);
                if (checkpoint !== undefined) {
                    self.lastCheckpoint = checkpoint;
                }
            }

            if (playerCache.x !== undefined && playerCache.y !== undefined &&
                (!resumeState || self.server.isValidPosition(playerCache.x, playerCache.y))) {
                self.setPosition(playerCache.x, playerCache.y);
            } else {
                self.updatePosition();
            }

            mill?.checkSpawn(self);
            if (doors) {
                await doors.checkSpawn(self, playerCache, platformClient);
                if (self.disconnected) return;
            }

            if (resumeState) {
                try {self.server.server.clientReloads.complete(self); delete playerCache.resumeState;}
                catch (error) {connection.close('Client reload could not be completed. Please reconnect.'); return;}
            }
            if (self.server.addPlayer(self) === false) return;
            self.server.enter_callback(self);

            // Consume once so reload tickets copied from this session stay silent.
            const newLogin = playerCache.newLogin === true;
            delete playerCache.newLogin;
            playerCache.isDirty = true;
            playerCache.entityId = self.id;
            playerCache.x = undefined;
            playerCache.y = undefined;
            self.server.server.cache.set(self.sessionId, playerCache);
            self.title = playerCache.title;
            self.updateHitPoints();
            if (resumeState) {
                self.restoreClientState(resumeState);
            }
            self.send([Types.Messages.WELCOME, self.id, self.name, self.x, self.y, resumeState?.dead ? self.maxHitPoints : self.hitPoints, self.title, performance.now()]);
            self.hasEnteredGame = true;
            self.server.beachWaves?.introduce(self);
            require('./worldclock').syncPlayer(self);
            self.isDead = !!resumeState?.dead;
            if (self.isDead) {
                self.server.handlePlayerVanish(self);
                self.send(new Messages.Health(0, false));
            }
            self.server.server.fieldGuide?.reconcile(self).catch(error => console.error('[field-guide]', error.message));
            if (!self.isBot() && !resumeState) {
                discord.sendMessage(...gameLog.join(self, playerCache.mapId));
            }
            dao.saveAvatarMapAndCheckpoint(playerCache.nftId, playerCache.mapId, playerCache.checkpointId);
            self.mapId = playerCache.mapId;
            self.server.server.activity?.start(self);
            self.server.server.socialChat?.register(self, {newLogin});
            self.server.server.pointsStore?.refreshPlayer(self).catch(error => console.error('[rewards]',error.message));
            self.playerEventBroker.setPlayer(self);

            const pendingFollow = self.pendingCompanionFollow;
            delete self.pendingCompanionFollow;
            if (pendingFollow) await self.handleMessage(pendingFollow);
            if (self.disconnected) return;

            await self.startFlowPolling();

            if (!resumeState && !self.disconnected) self.playerEventBroker.spawnEvent(self, playerCache.checkpointId);

        }
        else if (action === Types.Messages.WHO) {
            message.shift();
            self.server.pushSpawnsToPlayer(self, message);
        }
        else if (action === Types.Messages.ZONE) {
            self.zone_callback();
        }
        else if (action === Types.Messages.CHAT) {
            var msg = Utils.sanitize(message[1].slice(0, Types.MAX_CHAT_LENGTH));

            // Sanitized messages may become empty. No need to broadcast empty chat messages.
            if (msg && msg !== "") {
                if (self.server.server?.socialChat) {
                    if (self.server.server.socialChat.send(self, 'world', '', message[1])) {
                        self.server.npcBehavior?.hear?.(self, msg);
                        self.broadcastToZone(new Messages.Chat(self, msg), false);
                    }
                } else {
                    self.broadcastToZone(new Messages.Chat(self, msg), false);
                    chat.addMessage(self.name, msg);
                }
            }
        }
        else if (action === Types.Messages.CHAT_SYNC) {
            self.server.server.socialChat.sync(self);
        }
        else if (action === Types.Messages.CHAT_SEND) {
            const [type, channel, target, text, requestId] = message;
            const sent = self.server.server.socialChat.send(self, channel, target, text, requestId.slice(0, 80));
            if (sent && channel !== 'direct') {
                if (channel === 'world') self.server.npcBehavior?.hear?.(self, text);
                self.broadcastToZone(new Messages.Chat(self, Utils.sanitize(text.slice(0, Types.MAX_CHAT_LENGTH))), false);
            }
        }
        else if (action === Types.Messages.CHAT_INVENTORY_REQUEST) {
            self.server.server.socialChat.sendInventory(self);
        }
        else if (action === Types.Messages.CHAT_GIFT) {
            const [type, target, text, item, quantity, requestId] = message;
            await self.server.server.socialChat.sendGift(self, target, text, item, quantity, requestId);
        }
        else if (action === Types.Messages.EMOTE) {
            var emotion = Utils.sanitize(message[1]);
            if (!await self.server.server.pointsStore?.canEmote(self,emotion) && Object.hasOwn(Types.unlockableEmotions,emotion)) return;
            if (!Object.hasOwn(Types.emotions,emotion)) return;
            if (emotion === 'midnightfirework') {
                const now = Date.now();
                if (now < self.nextFireworkAt) return;
                self.nextFireworkAt = now + effects['explosions/firework-rocket'].duration;
            }
            self.broadcastToZone(new Messages.Emote(self, emotion), false);
            let emoticon = Types.emotions[emotion];
            discord.sendMessage(`**${self.name}** ${emoticon}`);
        }
        else if (action === Types.Messages.MOVE || action === Types.Messages.CLIFF_DIVE) {
            if (!self.move_callback) return;
            const diving = action === Types.Messages.CLIFF_DIVE;
            const target = diving ? self.server.scenes?.get?.('burrwood-cliff')?.landing(self) : {x: message[1], y: message[2]};
            if (!target || !self.server.isValidPosition(target.x, target.y)) return;

            const changedPosition = self.x !== target.x || self.y !== target.y;
            self.setPosition(target.x, target.y);
            self.clearTarget();
            if (diving) self.broadcast(new Messages.Teleport(self, 'dive'), false);
            else self.broadcast(new Messages.Move(self));
            self.move_callback(self.x, self.y);
            if (changedPosition) self.server.server.activity?.meaningful(self);
            self.zone_callback();
        }
        else if (action === Types.Messages.SUMMON_FOLLOW) {
            if (!self.isBot() || !self.move_callback) return;
            const [, x, y] = message;
            if (mill?.canWalk(self, x, y) === false) return;
            const crossing = doors?.canWalk(self, x, y) === false;
            if (crossing && !doors.canJoinOwner(self, x, y)) return;

            const target = {x, y};
            const usual = {x: x - 1, y: y - 1};
            const sides = [{x: x + 1, y}, {x: x - 1, y}, {x, y: y + 1}, {x, y: y - 1}];
            // Stairs can block the usual tile. Keep both sprites visible on arrival.
            const positions = crossing ? [usual, ...sides, target] : [usual, target, ...sides];
            const landing = positions.find(pos => self.server.isValidPosition(pos.x, pos.y) &&
                doors?.canWalk(target, pos.x, pos.y) !== false && mill?.canWalk(target, pos.x, pos.y) !== false);
            if (!landing) return;

            self.setPosition(landing.x, landing.y);
            self.clearTarget();
            if (crossing) {
                // Nearby clients may still see both floors. Refresh the position without pathfinding between them.
                self.server.releasePlayerAggro(self);
                self.broadcast(new Messages.Spawn(self));
            } else {
                self.broadcast(new Messages.Move(self));
                self.move_callback(self.x, self.y);
            }
            self.zone_callback();
        }
        else if (action === Types.Messages.LOOTMOVE) {
            if (self.lootmove_callback) {
                self.setPosition(message[1], message[2]);

                var item = self.server.getEntityById(message[3]);
                if (item) {
                    self.clearTarget();
                    if (Types.isWeapon(item.kind) && self.getNFTWeapon() !== undefined) {
                        console.log("Todo: increment NFT item experience")
                    } else {
                        self.broadcast(new Messages.LootMove(self, item));
                        self.lootmove_callback(self.x, self.y);
                    }

                }
            }
        }
        else if (action === Types.Messages.AGGRO) {
            if (self.move_callback) {
                const baseHateAggroHate = 5;
                const hate = self.playerClassModifiers.hate * baseHateAggroHate;
                if (self.server.handleMobHate(message[1], self.id, hate)) {
                    // Start encounter specials only after server-authorized aggro.
                    self.server.handleMobSpecial(self.server.getEntityById(message[1]));
                }
            }
        }
        else if (action === Types.Messages.ATTACK) {
            var mob = self.server.getEntityById(message[1]);
            if (mob) {
                self.setTarget(mob);
                self.server.broadcastAttacker(self);
            }
        }
        else if (action === Types.Messages.SELECTPROJECTILE) {
            self.selectedProjectile = message[1];
        }
        else if (action === Types.Messages.SHOOT) {
            let nftWeapon = self.getNFTWeapon();
            if (nftWeapon !== undefined && !(nftWeapon instanceof NFTWeapon.NFTWeapon)) {
                return;
            }
            var mob = self.server.getEntityById(message[1]);
            if (mob) {
                let usedProjectile = self.getProjectileToUse();
                if (usedProjectile === null) {
                    self.server.pushToPlayer(self, new Messages.OutOfAmmo());
                    return;
                }

                let projectileCount = self.getResourceAmount(usedProjectile);
                if (projectileCount > 0) {
                    self.server.announceSpawnProjectile(self, self.currentProjectileType, message[1]);
                    self.consumeItem(usedProjectile);
                } else {
                    self.server.pushToPlayer(self, new Messages.OutOfAmmo());
                }
            }
        }
        else if (action === Types.Messages.HIT) {
            let nftWeapon = self.getNFTWeapon();
            if (nftWeapon !== undefined && !(nftWeapon instanceof NFTWeapon.NFTWeapon)) {
                return;
            }

            var mob = self.server.getEntityById(message[1]);

            if (mob) {
                let newAttackRate = BASE_ATTACK_RATE;

                if (mob instanceof Player) {
                    mob.handleHurt(self);
                } else {
                    let level = self.getLevel();
                    let totalLevel = (self.getWeaponLevel() + level);
                    let buff = self.getActiveBuff();
                    if (buff && buff.stat === "atk") {
                        totalLevel = totalLevel * (100 + buff.percent) / 100;
                    }

                    let weaponTrait = self.getNFTWeaponActiveTrait();

                    //console.log(self.name, "Total level ", totalLevel, "Level", level, "Weapon level", self.getWeaponLevel(), "Active Trait", weaponTrait);

                    function handleDamage(mob, totalLevel, multiplier, critical = false) {
                        // Local trainers use fixed encounter damage, including when caught in splash.
                        if (self.server.combatPrototype?.mobIds.has(Number(mob.id))) return 0;
                        let dmg = Formulas.dmg(totalLevel, mob.armorLevel);
                        dmg *= multiplier;
                        dmg = Math.round(dmg);

                        if (dmg > 0) {
                            let damageDealtModifier = 1;
                            if (self.getNFTWeapon()?.isRanged()) {
                                damageDealtModifier = self.playerClassModifiers.rangedDamageDealt;
                            } else {
                                damageDealtModifier = self.playerClassModifiers.meleeDamageDealt;
                            }
                            dmg = Math.round(damageDealtModifier * dmg);
                            mob.receiveDamage(dmg, self.id);
                            //console.log("Player "+self.id+" hit mob "+mob.id+" for "+dmg+" damage.", mob.type);
                            const hate = dmg * self.playerClassModifiers.hate;
                            self.server.handleMobHate(mob.id, self.id, hate);
                            self.server.handleHurtEntity(mob, self, dmg, critical);
                        }
                        self.incrementNFTWeaponExperience(dmg);
                        return dmg;
                    }

                    if (weaponTrait === "aoe") {
                        const group = self.server.groups[self.group];
                        if (group === undefined) {
                            handleDamage(mob, totalLevel, 1);
                        } else {
                            let entityIds = Object.keys(group.entities);
                            let totalCleaveDmg = 0;
                            entityIds.forEach(function (id) {
                                let entity = group.entities[id];
                                if (entity && entity.type !== undefined && entity.type === 'mob' && !Properties[Types.getKindAsString(entity.kind)].friendly) {
                                    let distance = Utils.distanceTo(self.x, self.y, entity.x, entity.y);
                                    if (mob.id === entity.id) {
                                        handleDamage(mob, totalLevel, 1);
                                    }
                                    else if (distance <= 1) {
                                        totalCleaveDmg += handleDamage(entity, totalLevel, 0.8);
                                    }
                                }
                            });
                            if (totalCleaveDmg > 0) {
                                let hpHealed = Math.round(Math.min(totalCleaveDmg * 0.25, self.maxHitPoints * 0.1))

                                if (self.hitPoints + hpHealed > self.maxHitPoints) {
                                    self.hitPoints = self.maxHitPoints;
                                } else {
                                    self.hitPoints += hpHealed;
                                }
                                self.server.pushToPlayer(self, self.health());
                            }
                        }
                    } else if (weaponTrait === "crit") {
                        handleDamage(mob, totalLevel, 3, true);
                    } else if (weaponTrait === "speed") {
                        handleDamage(mob, totalLevel, 1);
                        newAttackRate = BASE_ATTACK_RATE - Formulas.getSpeedTraitBonus(self.getWeaponLevel());
                    } else {
                        handleDamage(mob, totalLevel, 1);
                    }
                }

                if (newAttackRate != self.getAttackRate()) {
                    self.setAttackRate(newAttackRate);
                }
            }
        }
        else if (action === Types.Messages.HURT) {
            let mob = self.server.getEntityById(message[1]);
            let botId = message[2];
            if (botId !== 0) {
                let bot = self.server.getEntityById(botId);
                if (bot !== undefined) {
                    bot.handleHurt(mob);
                }
            } else if (mob instanceof Mob) {
                let kindString = Types.getKindAsString(mob.kind);
                let aoeProps = Properties[kindString].aoe;

                if (aoeProps !== undefined && aoeProps.onHit) {
                    self.server.doAoe(mob);
                } else {
                    self.handleHurt(mob);
                }
            } else {
                self.handleHurt(mob);
            }
        }
        else if (action === Types.Messages.LOOT) {
            var item = self.server.getEntityById(message[1]);

            if (item) {
                var kind = item.kind;

                if (Types.isItem(kind)) {
                    self.playerEventBroker.lootEvent(item, 1);
                    self.broadcast(item.despawn());
                    self.server.removeEntity(item);

                    if (kind === Types.Entities.LOOPRING || kind === Types.Entities.COBCORN || kind === Types.Entities.EYEBALL || kind === Types.Entities.ENERGYDRINK) {
                        self.startInvincibility();
                        self.updateHitPoints();
                        self.send(new Messages.HitPoints(self.maxHitPoints).serialize());
                    } else if (Types.isHealingItem(kind)) {
                        let amount;

                        switch (kind) {
                            case Types.Entities.POTION:
                            case Types.Entities.FLASK:
                            case Types.Entities.COBAPPLE:
                            case Types.Entities.POPCORN:
                            case Types.Entities.REDPOTION:
                                amount = 40;
                                break;
                            case Types.Entities.TAIKOBOOST:
                            case Types.Entities.GREYPOTION:
                                amount = 100;
                                break;
                        }

                        if (!self.hasFullHealth()) {
                            self.regenHealthBy(amount);
                            self.server.pushToPlayer(self, self.health());
                        }
                    } else if (Types.isWeapon(kind) && self.getNFTWeapon() === undefined) {
                        self.equipItem(item);
                        self.broadcast(self.equip(kind));
                    }

                    if (Types.isResource(kind)) {
                        let resourceKind = Collectables.getCollectItem(kind);
                        let message = new Messages.Resource(resourceKind, self.getResourceAmount(resourceKind));
                        self.server.pushToPlayer(self, message);
                    }
                }
            }
        } else if (action === Types.Messages.EQUIP_INVENTORY) {
            let playerCache = self.server.server.cache.get(self.sessionId);
            const kind = message[1];
            const nftId = message[2];
            const name = Types.getKindAsString(kind);
            if (!playerCache || !name) return;
            if (name.startsWith('NFT_') || nftId.startsWith('0x')) {
                // Both assets can share an artwork hash. Check the actual equipment ID, never the avatar's.
                if (!name.startsWith('NFT_') || name.replace('NFT_', '0x') !== nftId ||
                    !(Types.isWeapon(kind) || Types.isSpecialItem(kind))) return;
                try {
                    if (await dao.walletHasNFT(playerCache.walletId, nftId, {fresh: true}) !== true) return;
                } catch (error) {
                    console.error('Asset validation error:', error);
                    return;
                }
            } else if (!(self.getResourceAmount(kind) > 0 || await dao.getItemCount(playerCache.nftId, kind) > 0)) {
                return;
            }
            if (self.disconnected || self.isDead) return;
            self.equipItem({kind});
            self.broadcast(self.equip(kind));
        }
        else if (action === Types.Messages.TELEPORT) {
            let _self = self;
            var x = message[1],
                y = message[2];

            let requiredNft = self.server.map.getRequiredNFT(x, y);
            let requiredTrigger = self.server.map.getDoorTrigger(x, y);

            function teleport() {
                if (_self.server.isValidPosition(x, y)) {
                    _self.setPosition(x, y);
                    _self.visitCheckpoint(_self.server.map.getCheckpointAt(x, y));
                    // End local practice only after a teleport is authorized and accepted.
                    // Keep the destination and current HP; discard old movement/combo state.
                    if (_self.server.combatPrototype) _self.server.combatPrototype.disable(_self, false);
                    else _self.server.combat?.teleport(_self);
                    _self.clearTarget();

                    _self.broadcast(new Messages.Teleport(_self));
                    _self.server.handlePlayerVanish(_self);
                    _self.server.pushRelevantEntityListTo(_self);
                } else {
                    console.error("Invalid teleport position : " + x + ", " + y);
                }
            }

            const playerSession = self.server.server.cache.get(self.sessionId);
            const allowAllDoors = require('./localdooraccess').allowAll(playerSession);
            if (!allowAllDoors && (doors?.canTeleport(self, x, y) === false || mill?.canTeleport(self, x, y) === false)) {
                self.send(new Messages.Teleport(self).serialize());
                return;
            }
            let triggerActive = true;
            if (requiredTrigger !== undefined && !allowAllDoors) {
                triggerActive = self.server.checkTriggerActive(requiredTrigger);
            }
            if (requiredNft !== undefined && !allowAllDoors) {
                let playerCache = self.server.server.cache.get(self.sessionId);
                platformClient.checkOwnership(requiredNft, playerCache.walletId, playerCache)
                    .then(function (ownsNFT) {
                        if (ownsNFT === true) {
                            if (triggerActive) {
                                teleport();
                            }
                        }
                    })
                    .catch(function (error) {
                        console.error("Asset validation error: " + error);
                    });
            } else {
                if (triggerActive) {
                    teleport();
                }
            }
        }
        else if (action === Types.Messages.OPEN) {
            var chest = self.server.getEntityById(message[1]);
            if (chest && chest instanceof Chest) {
                self.server.handleOpenedChest(chest, self);
            }
        }
        else if (action === Types.Messages.CHECK) {
            self.visitCheckpoint(self.server.map.getCheckpoint(message[1]));
        } else if (action === Types.Messages.TRIGGER) {
            var trigger = self.server.triggerAreas[message[1]];
            if (trigger) {
                if (message[2] === true) {
                    if (self.triggerDeactivationTimer) {
                        clearTimeout(self.triggerDeactivationTimer);
                    }

                    if (!self.area || self.area.id !== trigger.id) {
                        trigger.addToArea(self);
                        self.playerEventBroker.enteredArea(trigger).catch(error => self.server.pushToPlayer(self, new Messages.Chat(self, error.message, true)));
                        if (trigger.trigger) {
                            self.server.activateTrigger(trigger.trigger);
                        }
                    }
                } else {
                    trigger.removeFromArea(self);
                    self.playerEventBroker.leftArea(trigger).catch(error => self.server.pushToPlayer(self, new Messages.Chat(self, error.message, true)));
                    if (trigger.trigger) {
                        if (trigger.delay) {
                            self.triggerDeactivationTimer = setTimeout(() => {
                                if (trigger.isEmpty()) {
                                    self.server.deactivateTrigger(trigger.trigger);
                                }
                            }, trigger.delay);
                        } else {
                            if (trigger.isEmpty()) {
                                self.server.deactivateTrigger(trigger.trigger);
                            }
                        }
                    }
                }
            }
        } else if (action === Types.Messages.FISHINGRESULT) {
            const active = self.fishingRequest || self.pendingFish;
            self.fishingRequest = null;
            const completion = completeFishingCatch(self, message[1], message[2], {lakes: Lakes, messages: Messages, discord, names: AltNames});
            if (active) self.server.announceDespawnFloat(self);
            try {
                await completion;
            } catch (error) {
                console.error('[fishing] catch award failed:', error.message);
            }
        }
        else {
            if (self.message_callback) {
                self.message_callback(message);
            }
        }
    },

    handleDisconnect: function () {
        const self = this;
        if (self.disconnected) return;
        self.disconnected = true;
        self.server.beachWaves?.forgetPlayer(self);
        self.server.darts?.leave(self, true);
        cancelFishing(self);
        delete self.pendingCompanionFollow;
        self.server.server.clientReloads?.disconnected(self);
        self.server.server.activity?.stop(self);
        self.server.server.eventEquipment?.unregister(self);
        self.server.server?.socialChat?.unregister(self);
        if (self.loopringTimeout) {
            clearTimeout(self.loopringTimeout);
        }
        clearTimeout(self.disconnectTimeout);
        clearTimeout(self.dropOverrideTimeout);
        clearTimeout(self.dropTableOverrideTimeout);
        if (self.exit_callback) {
            self.exit_callback();
        }
    },

    restoreClientState: function (state) {
        this.orientation = state.orientation;
        const buff = state.consumableBuff;
        if (buff?.buff && Number.isFinite(buff.expireTime) && buff.expireTime > Date.now()) {
            this.consumableBuff = {buff: buff.buff, expireTime: buff.expireTime};
            this.applyConsumableBuff();
            this.consumableBuff.buffTimeout = setTimeout(() => {
                this.removeConsumableBuff(); this.consumableBuff = {};
            }, buff.expireTime - Date.now());
            this.send(new Messages.Buffinfo(buff.buff.stat, buff.buff.percent, buff.expireTime - Date.now()).serialize());
        }
        this.hitPoints = Math.max(0, Math.min(this.maxHitPoints, state.hp));
        if (state.dropTableOverride?.expiresAt > Date.now()) {
            this.setDropTableOverride(state.dropTableOverride.drops, state.dropTableOverride.expiresAt - Date.now(), state.dropTableOverride.mob);
        } else if (state.dropOverride?.expiresAt > Date.now()) {
            this.setDropOverride(state.dropOverride.item, state.dropOverride.expiresAt - Date.now());
        }
        if (Number.isFinite(state.invincibilityExpiresAt) && state.invincibilityExpiresAt > Date.now()) {
            this.invincible = true;
            this.invincibilityExpiresAt = state.invincibilityExpiresAt;
            this.broadcast(this.equip(Types.Entities.FIREFOX), false);
            this.loopringTimeout = setTimeout(() => {
                this.broadcast(this.equip(this.armor), false); this.invincible = false;
                this.loopringTimeout = null; delete this.invincibilityExpiresAt;
            }, state.invincibilityExpiresAt - Date.now());
        }
        this.server.consumeCooldowns[this.nftId] = this.server.consumeCooldowns[this.nftId] || {};
        for (const [group, until] of Object.entries(state.cooldowns || {})) {
            if (Number.isFinite(until) && until > Date.now()) this.server.consumeCooldowns[this.nftId][group] = Math.max(until, this.server.consumeCooldowns[this.nftId][group] || 0);
        }
    },

    incrementNFTWeaponExperience: function (damage) {
        let nftWeapon = this.getNFTWeapon();
        if (nftWeapon !== undefined && (nftWeapon instanceof NFTWeapon.NFTWeapon)) {
            nftWeapon.incrementExperience(damage);
        }
    },

    incrementNFTSpecialItemExperience: function (experience, nftWeapon = this.getNFTWeapon()) {
        if (nftWeapon !== undefined && (nftWeapon instanceof NFTSpecialItem.NFTSpecialItem)) {
            nftWeapon.incrementExperience(experience);
        }
    },

    isPerforming: function () {
        return this.server?.pianoRoom?.isSeated(this) || this.server?.band?.isPlaying(this);
    },

    handleHurt: function (mob, damage) {
        if (this.isPerforming() || (this.turtleRide && TurtleSurfer.sheltered(this, mob)) || mob?.turtleRide) return;
        if (mob && this.hitPoints > 0 && !this.invincible && !this.clientReloadPending) {
            const melee = damage === undefined && mob.type === 'mob';
            if (damage === undefined) {
                let level = this.getLevel();
                let totalLevel = Math.round(level * 0.5);
                let attackerLevel;
                let damageDealtModifier = 1;
                if (mob instanceof Player) {
                    attackerLevel = (mob.getWeaponLevel() + mob.getLevel());
                    damageDealtModifier = mob.playerClassModifiers.pvpDamageDealt(mob.getNFTWeapon()?.isRanged());
                    let mobBuff = mob.getActiveBuff();
                    if (mobBuff && mobBuff.stat === "atk") {
                        attackerLevel = attackerLevel * (100 + mobBuff.percent) / 100;
                    }
                } else {
                    attackerLevel = mob.getWeaponLevel();
                }
                damage = Formulas.dmg(attackerLevel, totalLevel);
                const taken = mob instanceof Player ? this.playerClassModifiers.pvpDamageTaken : this.playerClassModifiers.meleeDamageTaken;
                damage = damage * taken * damageDealtModifier;
                damage = Math.round(damage);
            }
            this.applyDamage(mob, damage);
            if (melee && damage > 0 && !this.isDead) this.server.scenes?.itemEffects?.meleeHit(this, mob, damage);
        }
    },

    applyDamage: function (mob, damage) {
        this.hitPoints -= damage;
        if (this.hitPoints <= 0 && this.turtleRide) this.revivePosition = this.turtleRide.dock;
        this.server.handleHurtEntity(this, mob, damage);
        if (damage > 0 && this.companionHealing) {
            const healing = healAfterDamage(this);
            if (healing) this.notifyCompanionHeal(healing);
        }

        if (mob instanceof Player) {
            mob.incrementNFTWeaponExperience(damage);
        }

        if (this.hitPoints <= 0) {
            let kindString = Types.getKindAsString(mob.kind);
            let killer = mob.type === 'hazard' ? (mob.name || 'a map hazard') : AltNames.getName(kindString);

            if (mob instanceof Player) {
                discord.sendMessage(...gameLog.death(this, {type: 'pvp', name: mob.name}));
                this.updatePVPStats(mob);
            } else {
                discord.sendMessage(...gameLog.death(this, {type: mob.type, kind: kindString, name: killer}));
            }

            this.isDead = true;
            cancelFishing(this);
            if (this.loopringTimeout) {
                clearTimeout(this.loopringTimeout);
            }
        }
    },

    visitCheckpoint: function (checkpoint) {
        if (!checkpoint || this.isDead || this.disconnected || !checkpoint.contains(this.x, this.y)) return;
        if (this.lastCheckpoint?.id === checkpoint.id) return;
        const cache = this.server.server.cache;
        const session = cache.get(this.sessionId);
        if (!session || session.nftId !== this.nftId || session.mapId !== this.mapId) return;
        this.lastCheckpoint = checkpoint;
        session.checkpointId = checkpoint.id;
        cache.set(this.sessionId, session);
        dao.saveAvatarMapAndCheckpoint(this.nftId, this.mapId, checkpoint.id);
    },

    revive: function () {
        if (!this.hasEnteredGame || !this.isDead) return false;
        this.clearTarget();
        const checkpointId = this.revivePosition ? undefined : this.lastCheckpoint?.id;
        if (this.revivePosition) {
            this.setPosition(this.revivePosition.x, this.revivePosition.y);
            this.revivePosition = null;
        } else this.updatePosition();
        this.isDead = false;
        this.updateHitPoints();
        this.server.addEntity(this);
        this.send([Types.Messages.WELCOME, this.id, this.name, this.x, this.y, this.hitPoints, this.title, performance.now()]);
        require('./worldclock').syncPlayer(this);
        this.server.pushRelevantEntityListTo(this);
        this.server.pushToggledLayersTo(this);
        this.server.pushTileStagesTo(this);
        this.startFlowPolling().then(() => {
            if (!this.isDead) this.playerEventBroker.spawnEvent(this, checkpointId);
        });
        return true;
    },

    startFlowPolling: async function () {
        if (this.flowInterval) clearInterval(this.flowInterval);
        const load = () => mapflows.loadFlow(this.mapId, this.playerEventBroker, this.server).catch(console.error);
        await load();
        if (!this.isDead) this.flowInterval = setInterval(load, 60 * 1000);
    },

    handleExperience: async function (experience) {
        experience = Math.ceil(experience);

        let session = this.server.server.cache.get(this.sessionId);

        this.accumulatedExperience += experience;
        session.xp = session.xp + experience;

        this.server.server.cache.set(this.sessionId, session);

        this.updateEarnedLevel(session.xp);

        if (this.accumulatedExperience > XP_BATCH_SIZE) {
            await this.syncExperience();
        }
    },

    updateEarnedLevel: function (xp) {
        const level = Formulas.level(xp);
        if (level <= Formulas.MAX_LEVEL && this.level < level) {
            this.level = level;
            discord.sendMessage(...gameLog.level(this, level));
            this.updateHitPoints();
            this.updateAvatarAppearance();
        }
    },

    updateAvatarAppearance: function () {
        if (!this.avatarDefinition) return;
        const appearance = resolveAvatarAppearance(this.avatarDefinition, this.level);
        const previous = this.avatarAppearance;
        if (JSON.stringify(previous) === JSON.stringify(appearance)) return;
        this.avatarAppearance = appearance;
        if (this.hasEnteredGame) {
            this.broadcast(new Messages.AvatarAppearance(this,
                appearance.evolutionLevel > (previous?.evolutionLevel ?? 1)), false);
        }
    },

    // Farming XP is already committed by the platform; never enqueue it again.
    applyPersistedExperience: async function (xp) {
        const session = this.server.server.cache.get(this.sessionId);
        if (!session || !Number.isSafeInteger(xp)) return;
        session.xp = Math.max(session.xp, xp + this.accumulatedExperience);
        this.server.server.cache.set(this.sessionId, session);
        await this.handleExperience(0);
    },

    syncExperience: async function () {
        try {
            await syncExperience(
                this,
                XP_BATCH_SIZE,
                xp => dao.updateExperience(this.nftId, xp),
                xp => {
                    const session = this.server.server.cache.get(this.sessionId);
                    if (session !== undefined) {
                        session.xp = Math.max(session.xp, xp);
                        this.server.server.cache.set(this.sessionId, session);
                        this.updateEarnedLevel(session.xp);
                    }
                }
            );
        } catch (error) {
            console.error("Error synching avatar experience", this.nftId, error);
        }
    },

    syncAvatarAndWeaponExperience: async function () {
        this.syncExperience();
        if (this.getNFTWeapon() !== undefined) {
            this.getNFTWeapon().syncExperience();
        }
    },

    destroy: function () {
        this.turtleRide = null;
        var self = this;

        this.forEachAttacker(function (mob) {
            mob.clearTarget();
        });
        this.attackers = {};

        this.forEachHater(function (mob) {
            mob.forgetPlayer(self.id);
        });
        this.haters = {};
        this.syncAvatarAndWeaponExperience();

        if (self.consumableBuff.buffTimeout) {
            clearTimeout(self.consumableBuff.buffTimeout);
        }
        self.consumableBuff = {};

        if (self.flowInterval) {
            clearInterval(self.flowInterval);
        }
    },

    getState: function () {
        var basestate = this._getBaseState(),
            state = [this.name, this.orientation, this.armor, this.weapon, this.title, this.getLevel()];

        if (this.target) {
            state.push(this.target);
        } else {
            state.push(null);
        }
        state.push(this.selectedTrail || null);
        state.push(this.avatarAppearance || null);
        state.push(!!this.invincible);
        state.push(!!this.courierTrail);

        return basestate.concat(state);
    },

    send: function (message) {
        if (Array.isArray(message) && message[0] === Types.Messages.WELCOME) {
            const release = require('./hotreload').current?.()?.manifest;
            const builtAt = release?.builtAt || process.env.GAME_BUILD_DATE;
            // Optional trailing metadata keeps existing clients compatible.
            const meta = {companionHealing: true, courierTrail: true, ...(builtAt && {builtAt, revision: release?.revision})};
            if (this.server?.map?.waterSurfaces) meta.skippingStone = true;
            if (photoWall.enabled(this.server?.id, this.hasWallGrant)) meta.photoWall = photoWall.tile;
            if (photographs.supported(this.server?.id)) meta.photoQuests = true;
            message = [...message, meta];
            if (this.avatarAppearance) message.push(this.avatarAppearance);
        }
        this.connection.send(message);
    },

    broadcast: function (message, ignoreSelf) {
        if (this.broadcast_callback) {
            this.broadcast_callback(message, ignoreSelf === undefined ? true : ignoreSelf);
        }
    },

    broadcastToZone: function (message, ignoreSelf) {
        if (this.broadcastzone_callback) {
            this.broadcastzone_callback(message, ignoreSelf === undefined ? true : ignoreSelf);
        }
    },


    onExit: function (callback) {
        this.exit_callback = callback;
    },

    onMove: function (callback) {
        this.move_callback = callback;
    },

    onLootMove: function (callback) {
        this.lootmove_callback = callback;
    },

    onZone: function (callback) {
        this.zone_callback = callback;
    },

    onOrient: function (callback) {
        this.orient_callback = callback;
    },

    onMessage: function (callback) {
        this.message_callback = callback;
    },

    onBroadcast: function (callback) {
        this.broadcast_callback = callback;
    },

    onBroadcastToZone: function (callback) {
        this.broadcastzone_callback = callback;
    },

    equip: function (item) {
        return new Messages.EquipItem(this, item);
    },

    addHater: function (mob) {
        if (mob) {
            if (!(mob.id in this.haters)) {
                this.haters[mob.id] = mob;
            }
        }
    },

    removeHater: function (mob) {
        if (mob && mob.id in this.haters) {
            delete this.haters[mob.id];
        }
    },

    forEachHater: function (callback) {
        _.each(this.haters, function (mob) {
            callback(mob);
        });
    },

    equipArmor: function (kind) {
        this.armor = kind;
        this.armorLevel = Properties.getArmorLevel(kind);
    },

    equipWeapon: function (kind) {
        if (Types.isSpecialItem(kind)) {this.equipSpecialItem(kind);return;}
        this.fishingWeapon = null;
        this.fishingSpot = null;
        this.weapon = kind;
        const kindString = Types.getKindAsString(kind);
        if (kindString.startsWith("NFT")) {
            this.nftWeapon = new NFTWeapon.NFTWeapon(this.walletId, kindString, this);
            this.nftWeapon.loadWeaponData();
        } else {
            this.nftWeapon = undefined;
            if (this.nftWeapon === undefined) {
                this.weaponLevel = this.getWeaponLevel(kindString);
            }
        }
    },

    getProjectileToUse: function () {
        const projectiles = {
            bow: { short: Types.Entities.SHORT_ARROW, medium: Types.Entities.MEDIUM_ARROW, long: Types.Entities.LONG_ARROW },
            gun: { short: Types.Entities.SHORT_BULLET, medium: Types.Entities.MEDIUM_BULLET, long: Types.Entities.LONG_BULLET },
            wand: { short: Types.Entities.SHORT_MANA, medium: Types.Entities.MEDIUM_MANA, long: Types.Entities.LONG_MANA },
        }

        if (!this.getNFTWeapon()?.weaponClass) {
            this.currentProjectileType = null;
            return null;
        }

        if (this.selectedProjectile) {
            this.currentProjectileType = this.selectedProjectile;
            return projectiles[this.getNFTWeapon().weaponClass][this.selectedProjectile];
        }

        const classProjectiles = projectiles[this.getNFTWeapon().weaponClass]

        for (let i = 0; i < Object.keys(classProjectiles).length; i++) {
            let projectileType = Object.keys(classProjectiles)[i];
            let projectile = classProjectiles[projectileType];
            let projectileCount = this.getResourceAmount(projectile);
            if (projectileCount > 0) {
                this.currentProjectileType = projectileType;
                return projectile;
            }
        }

        return null;
    },


    equipSpecialItem: function (kind) {
        rememberFishingWeapon(this);
        this.lastFishingRod = kind;
        this.weapon = kind;
        const kindString = Types.getKindAsString(kind);
        this.nftWeapon = new NFTSpecialItem.NFTSpecialItem(this.walletId, kindString);
        this.fishingRodReady = this.nftWeapon.loadItemData();
        this.fishingRodReady?.catch(error => console.error('[fishing] rod load failed:', error.message));
    },

    equipItem: function (item) {
        if (item) {
            if (this.fishingRequest || this.pendingFish) cancelFishing(this);
            //console.debug(this.name + " equips " + Types.getKindAsString(item.kind));
            if (this.getNFTWeapon() !== undefined) {
                this.getNFTWeapon().syncExperience();
            } // this applies to both Weapon and Special item. 
            // Technically it should be inside Else ifs below but we dont use armor items anyway

            if (Types.isArmor(item.kind)) {
                this.equipArmor(item.kind);
                this.updateHitPoints();
            } else if (Types.isWeapon(item.kind)) {
                this.equipWeapon(item.kind);
                let playerCache = this.server.server.cache.get(this.sessionId);
                dao.saveWeapon(playerCache.walletId, playerCache.nftId, Types.getKindAsString(item.kind));
            } else if (Types.isSpecialItem(item.kind)) {
                this.equipSpecialItem(item.kind);
            }
        }
    },

    maxHpWithoutFish: function () {
        return Formulas.hp(this.getLevel()) * this.playerClassModifiers.maxHp;
    },

    updateHitPoints: function () {
        this.resetHitPoints(this.maxHpWithoutFish());
        this.send(new Messages.HitPoints(this.maxHitPoints).serialize());
    },

    updatePosition: function () {
        if (this.requestpos_callback) {
            var pos = this.requestpos_callback();
            this.setPosition(pos.x, pos.y);
        }
    },

    getResourceAmount: function (kind) {
        let cache = this.server.server.cache.get(this.sessionId);
        let gameData = cache.gameData;

        let items = gameData.items;
        if (items === undefined) {
            return 0;
        }

        return items[kind] || 0;
    },

    incrementResourceAmount: function (kind, amount) {
        let cache = this.server.server.cache.get(this.sessionId);
        let gameData = cache.gameData;

        if (gameData.items === undefined) {
            gameData.items = {};
        }

        let itemCount = gameData.items[kind];
        if (itemCount) {
            gameData.items[kind] = itemCount + amount;
        } else {
            gameData.items[kind] = amount;
        }

        cache.gameData = gameData;
        this.server.server.cache.set(this.sessionId, cache);
        this.server.server.fieldGuide?.observe(this, 'obtain', kind, amount);
    },

    onRequestPosition: function (callback) {
        this.requestpos_callback = callback;
    },

    resetTimeout: function () {
        clearTimeout(this.disconnectTimeout);
        this.disconnectTimeout = setTimeout(this.timeout.bind(this), 1000 * 60 * 60 * 4); // 4 hours min.
    },

    receiveDamage: function (points, playerId) {
        this.hitPoints -= points;
    },

    timeout: function () {
        this.connection.sendUTF8("timeout");
        this.connection.close("Player was idle for too long");
    },

    increaseHateFor: function (mobId, points) {
        return;
    },

    getLevel: function () {
        return effectiveLevel(this, 'avatarLevel', this.level);
    },

    getPowerUpActive: function () {
        return this.loopringTimeout !== null && this.loopringTimeout !== undefined;
    },

    getAttackRate: function () {
        return Math.round(this.attackRate / this.playerClassModifiers.attackRate);
    },

    setAttackRate: function (rate) {
        return this.attackRate = rate;
    },

    getMoveSpeed: function () {
        const adjustedLevel = this.getLevel() * this.playerClassModifiers.moveSpeed;
        const minimumDuration = Math.ceil(MIN_PLAYER_TILE_DURATION * 100 / (this.movementSpeedLimit || 100));
        // Class and temporary boosts alter level scaling. Boots increase actual tiles per second.
        const duration = BASE_SPEED - (adjustedLevel - 1) * 0.33;
        return Math.max(minimumDuration, Math.round(duration / this.playerClassModifiers.movementSpeedMultiplier));
    },

    setMovementSpeedLimit: function (limit) {
        this.movementSpeedLimit = Number.isInteger(limit) && limit >= 50 && limit <= 100 ? limit : 100;
    },

    getStealth: function () {
        return this.playerClassModifiers.stealth;
    },

    pushEntityList: function () {
        let now = new Date().getTime();
        if (this.entityListPush !== undefined) {
            if (now - this.entityListPush > 1000) {
                this.server.pushRelevantEntityListTo(this);
            }
        }
        this.entityListPush = now;
    },

    updatePVPStats: async function (playerKiller) {
        this.server.server.activity?.record(playerKiller, 'pvp', {target: 'kill', quantity: 1});
        await dao.updatePVPStats(this.walletId, this.nftId, 0, 1);
        dao.updatePVPStats(playerKiller.walletId, playerKiller.nftId, 1, 0);
    },

    getWeaponLevel: function (kind) {
        const nftWeapon = this.getNFTWeapon();
        if (nftWeapon !== undefined) {
            if (nftWeapon.isRanged()) {
                let projectile = this.getProjectileToUse();
                if (projectile === null) {
                    return 0;
                }
                return Math.ceil(nftWeapon.getLevel() * Properties[Types.getKindAsString(projectile)].damage);
            }

            return nftWeapon.getLevel();
        }

        if (kind === undefined) {
            kind = this.weapon;
        } else {
            kind = Types.getKindFromString(kind);
        }

        let levelInfo = Properties.getWeaponLevel(kind);
        let weaponLevel = 0;
        if (typeof levelInfo === "object") {
            let sortedLevelInfo = _(levelInfo).chain().sortBy("level").reverse().value()
            for (let i = 0; i < sortedLevelInfo.length; i++) {
                let level = sortedLevelInfo[i];
                if (this.getResourceAmount(Types.getKindFromString(level.consumable)) > 0) {
                    weaponLevel = level.level;
                    break;
                }
            }
        } else {
            weaponLevel = levelInfo;
        }

        return effectiveLevel(this, 'weaponLevel', weaponLevel);

    },

    getWeaponRange: function () {
        const nftWeapon = this.getNFTWeapon();
        if (nftWeapon !== undefined) {
            if (nftWeapon.isRanged()) {
                let projectile = this.getProjectileToUse();
                if (projectile === null) {
                    return 1;
                }
                return Properties[Types.getKindAsString(projectile)].range;
            }
        }
        return 1;
    },

    getNFTWeapon: function () {
        return this.nftWeapon;
    },

    getNFTWeaponActiveTrait: function () {
        let nftWeapon = this.getNFTWeapon();
        if (nftWeapon !== undefined && nftWeapon.isTraitActive()) {
            return nftWeapon.getTrait();
        } else {
            return undefined;
        }
    },

    getNFTSpecialItemActiveTrait: function () {
        return this.getNFTWeaponActiveTrait();
    },

    grantCourierBoots: function () {
        this.hasCourierBoots = true;
        this.playerClassModifiers.movementSpeedMultiplier = COURIER_BOOTS_SPEED;
    },

    handleCompletedQuests: function (completedQuests) {
        if (this.completedQuestsIDs === undefined) {
            this.completedQuestsIDs = [];
        }
        for (const quest of completedQuests) {
            if (!this.completedQuestsIDs.includes(quest.id)) {
                if (quest.id === courierQuest) this.grantCourierBoots();
                let xpReward = quest.noExperience ? 0 : Formulas.xpPercentageOfLevel(quest.level, 5);
                xpReward = Math.ceil(xpReward * this.playerClassModifiers.xp);
                if (!quest.noExperience) this.handleExperience(xpReward);
                let msg = new Messages.QuestComplete(quest.name, quest.endText, xpReward, quest.medal, quest.reward ? {
                    item: quest.reward.item, amount: quest.reward.amount,
                    name: Properties[Types.getKindAsString(quest.reward.item)]?.inventoryDescription
                } : undefined);
                this.server.pushToPlayer(this, msg);
                this.completedQuestsIDs.push(quest.id);

                this.playerEventBroker.questCompleteEvent(quest, xpReward);
            }
        }
        setTimeout(() => this.updateIndicators(), 100);
    },

    addConsumable: function (consumable) {
        dao.saveConsumable(this.nftId, consumable, 1);
        let cache = this.server.server.cache.get(this.sessionId);
        let gameData = cache.gameData;

        if (gameData.items === undefined) {
            gameData.items = {};
        }

        let itemCount = gameData.items[consumable];
        if (itemCount) {
            gameData.items[consumable] = itemCount + 1;
        } else {
            gameData.items[consumable] = 1;
        }

        cache.gameData = gameData;
        this.server.server.cache.set(this.sessionId, cache);
    },

    notifyCompanionHeal: function ({item, name, healed}) {
        this.server.pushToPlayer(this, this.health());
        const message = 'Companion used ' + name + ' (+' + healed + ' HP)';
        const usage = {item, ...getConsumableCooldown(this.server, this.nftId, item)};
        this.server.pushToPlayer(this, new Messages.Notify(message, {companionHeal: usage}));
    },

    consumeItem: function (item) {
        let cache = this.server.server.cache.get(this.sessionId);
        let gameData = cache.gameData;
        if (gameData.items === undefined) {
            gameData.items = {};
        }
        let itemCount = gameData.items[item];

        let cooldownData = Collectables.getCooldownData(item);
        let cooldownGroup = cooldownData.group !== undefined ? cooldownData.group : "";
        let onCooldown = cooldownGroup ? this.checkCooldown(cooldownGroup) : false;

        if (itemCount > 0 && (Collectables.isConsumable(item) || Types.isProjectile(item))) {
            const properties = Properties[Types.getKindAsString(item)];
            if (this.server.scenes?.itemEffects?.conflictsWithItem(this, properties?.consumeEffects ?? properties?.scriptedEffects)) {
                this.server.pushToPlayer(this, new Messages.Notify('Let your brew wear off first.'));
                return false;
            }
            let cooldownDuration = cooldownData.duration;
            if (onCooldown) {
                if (!cooldownData.extendOnce || this.isDead) return false;
                const extension = this.playerClassModifiers.extendOnce(item);
                if (!extension) return false;
                const end = this.server.getConsumeGroupCooldown(this.nftId, cooldownGroup);
                cooldownDuration = end - Date.now() + extension.cooldownBonusMs;
            } else {
                this.getFishBuff(item);
                Collectables.consume(item, this);
            }
            dao.saveConsumable(this.nftId, item, -1);

            gameData.items[item] = itemCount - 1;
            cache.gameData = gameData;
            this.server.server.cache.set(this.sessionId, cache);

            if (Types.isResource(Number(item))) {
                this.server.pushToPlayer(this, new Messages.Resource(Number(item), gameData.items[item]));
            }
            if (cooldownGroup && cooldownDuration > 0) {
                this.applyCooldown(cooldownGroup, cooldownDuration);
            }
            return true;
        } else {
            return false;
        }
    },

    getFishBuff: function (fish) {
        let self = this;
        let buffData = Lakes.getBuffByFish(fish);
        if (buffData) {
            let buffDuration = buffData.duration;
            let newBuff = true;

            if (self.consumableBuff) {
                clearTimeout(self.consumableBuff.buffTimeout);
                if (buffData.stat === self.consumableBuff.buff?.stat && buffData.percent === self.consumableBuff.buff?.percent) {
                    newBuff = false;
                    let oldDurationLeft = self.consumableBuff.expireTime - new Date().getTime();
                    if (oldDurationLeft > 0) {
                        buffDuration = Math.min(buffDuration + oldDurationLeft, 3599999); //cap at 59:59 to not overcomplicate things in the ui
                    }
                } else {
                    self.removeConsumableBuff();
                }
            }

            self.consumableBuff.expireTime = new Date().getTime() + buffDuration;
            self.consumableBuff.buffTimeout = setTimeout(function () {
                self.removeConsumableBuff();
                self.consumableBuff = {};
            }.bind(self), buffDuration);

            if (newBuff) {
                self.consumableBuff.buff = buffData;
                self.applyConsumableBuff();
            }

            self.send(new Messages.Buffinfo(self.consumableBuff.buff?.stat, self.consumableBuff.buff?.percent, buffDuration).serialize());
        }
    },

    applyConsumableBuff: function () {
        let buff = this.getActiveBuff(); // soon to be active ;)
        if (buff) {
            let buffStat = buff.stat;
            if (buffStat === 'hp') {
                this.maxHitPoints = Math.round(this.maxHitPoints * (100 + buff.percent) / 100);
                this.send(new Messages.HitPoints(this.maxHitPoints).serialize());
            }
            //atk and exp buff also exists but it's handled in different part of the code (it doesn't directly increase stats)
        }
    },

    removeConsumableBuff: function () {
        let buff = this.getActiveBuff();
        if (buff) {
            let buffStat = buff.stat;
            if (buffStat === 'hp') {
                this.maxHitPoints = this.maxHpWithoutFish();
                this.hitPoints = Math.min(this.hitPoints, this.maxHitPoints);
                this.send(new Messages.HitPoints(this.maxHitPoints).serialize());
            }
        }
        this.send(new Messages.Buffinfo(0, 0, 0).serialize()); //clears the buff data client side
    },

    getActiveBuff: function () {
        return this.consumableBuff.buff; //can be undefined!
    },

    setPosition: function (x, y) {
        if ((this.x !== x || this.y !== y) && (this.fishingSpot || this.fishingRequest || this.pendingFish)) {
            cancelFishing(this);
        }
        this._super(x, y);
        this.server?.server?.socialChat?.updateLocation(this);
    },

    isBot: function () {
        if (this._isBot === undefined) {
            let nftId = this.nftId.replace("0x", "NFT_");
            this._isBot = Types.isBot(Types.getKindFromString(nftId));
        }
        return this._isBot;
    },

    onCheckCooldown: function (callback) {
        this.checkCooldown_callback = callback;
    },

    onApplyCooldown: function (callback) {
        this.applyCooldown_callback = callback;
    },

    checkCooldown: function (group) {
        if (this.checkCooldown_callback) {
            return this.checkCooldown_callback(group);
        }
    },

    applyCooldown: function (group, duration) {
        if (this.applyCooldown_callback) {
            this.applyCooldown_callback(group, duration);
        }
    },

    startInvincibility: function () {
        let self = this;

        if (self.loopringTimeout !== null && self.loopringTimeout !== undefined) {
            /* Issue #195: If the player is already a firefox when picking a loopring
            Then cancel the queued "return to normal"
            New timeout will start and refresh the duration */
            clearTimeout(self.loopringTimeout);
            self.loopringTimeout = null;
        }
        else {
            self.broadcast(self.equip(Types.Entities.FIREFOX), false);
            self.invincible = true;
        }

        self.invincibilityExpiresAt = Date.now() + Types.timeouts[Types.Entities.FIREFOX];
        self.loopringTimeout = setTimeout(function () {
            self.broadcast(self.equip(self.armor), false); // return to normal
            self.loopringTimeout = null;
            self.invincible = false;
            delete self.invincibilityExpiresAt;
        }, Types.timeouts[Types.Entities.FIREFOX]);
    },

    onReleaseMob: function (callback) {
        this.releaseMob_callback = callback;
    },

    releaseMob: function (kind) {
        if (this.releaseMob_callback) {
            return this.releaseMob_callback(kind);
        }
    },

    onReleaseNpc: function (callback) {
        this.releaseNpc_callback = callback;
    },

    releaseNpc: function (kind, timeToLive) {
        if (this.releaseNpc_callback) {
            return this.releaseNpc_callback(kind, timeToLive);
        }
    },

    onReleaseItem: function (callback) {
        this.releaseItem_callback = callback;
    },

    releaseItem: function (kind) {
        if (this.releaseItem_callback) {
            return this.releaseItem_callback(kind);
        }
    },

    sendAnnoucement: function (message, timeToShow) {
        this.send(new Messages.Announcement(message, timeToShow).serialize());
    },

    setDropOverride: function (item, timeout) {
        clearTimeout(this.dropTableOverrideTimeout);
        delete this.dropTableOverride;
        clearTimeout(this.dropOverrideTimeout);
        this.dropOverride = item;
        this.dropOverrideExpiresAt = Date.now() + timeout;
        this.dropOverrideTimeout = setTimeout(() => {
            delete this.dropOverride;
            delete this.dropOverrideExpiresAt;
            delete this.dropOverrideTimeout;
        }, timeout);
    },

    setDropTableOverride: function (drops, timeout, mob = null) {
        clearTimeout(this.dropOverrideTimeout);
        delete this.dropOverride;
        delete this.dropOverrideExpiresAt;
        clearTimeout(this.dropTableOverrideTimeout);
        this.dropTableOverride = {drops: {...drops}, mob, expiresAt: Date.now() + timeout};
        this.dropTableOverrideTimeout = setTimeout(() => {
            delete this.dropTableOverride;
            delete this.dropTableOverrideTimeout;
        }, timeout);
    },

    //loop over all npcs and check if they need to show an indicator now
    updateIndicators: function () {
        for (let id in this.server.entities) {
            let entity = this.server.entities[id];
            if (entity instanceof Npc) {
                let hadIndicator = entity.showIndicator;
                entity.checkIndicator(this.sessionId, this.server.server.cache);
                if (hadIndicator !== entity.showIndicator) {
                    this.send(new Messages.Indicator(entity.id, entity.showIndicator).serialize())
                }
            }
        }
    },

    getBot: function(playerCache = this.server.server.cache.get(this.sessionId)) {
        if (playerCache?.botSessionId) {
            let botCache = this.server.server.cache.get(playerCache.botSessionId);
            let bot = botCache && this.server.getPlayerById(botCache.entityId);
            return bot
        }
    }
});

if (typeof process !== 'undefined' && process.env.LIVE_UPDATES_ENABLED === '1') require('./hotreload').capture(module, expression => eval(expression));
