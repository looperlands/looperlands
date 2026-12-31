
define(['player', 'entityfactory', 'lib/bison', 'mob'], function(Player, EntityFactory, BISON, Mob) {

    var GameClient = Class.extend({
        init: function(host, port, protocol, sessionId, mapId) {
            this.connection = null;
            this.host = host;
            this.port = port;
            this.protocol = protocol;
            this.sessionId = sessionId;
            this.mapId = mapId;
            this.debugMessages = false;
            this.dynamicAppearances = new Map();
            this.visibleEntities = new Set();
            this.resetPendingSpawns();
            this.deferredEntityActions = new Set([
                Types.Messages.TURTLE_SURF, Types.Messages.MOVE, Types.Messages.LOOTMOVE, Types.Messages.ATTACK,
                Types.Messages.TELEPORT, Types.Messages.EQUIP, Types.Messages.NPC_STATE,
                Types.Messages.MOBEXITCOMBAT, Types.Messages.PLAYER_TITLE, Types.Messages.PLAYER_TRAIL, Types.Messages.AVATAR_APPEARANCE
            ]);

            console.log("Game client", this.host, this.port, this.protocol);
    
            this.connected_callback = null;
            this.spawn_callback = null;
            this.movement_callback = null;
        
            this.handlers = [];
            if (Number.isInteger(Types.Messages.MINIGAME_RECORD)) {
                this.handlers[Types.Messages.MINIGAME_RECORD] = data => this.minigameRecord?.(data[1]);
            }
            this.handlers[Types.Messages.BAND] = data => this.bandEvent?.(data[1]);
            this.handlers[Types.Messages.PIANO] = data => this.pianoEvent?.(data[1]);
            this.handlers[Types.Messages.CABINET_CUE] = data => this.cabinetCue?.(data[1], data[2], data[3]);
            this.handlers[Types.Messages.SKIPPING_STONE] = data => this.skippingStone?.(...data.slice(1));
            this.handlers[Types.Messages.PHOTO_WALL] = data => {
                if (data[1] < 0) this.wallDisplayReply?.(data[1], data[2]);
                else this.wallReply?.(data[1], data[2]);
            };
            this.handlers[Types.Messages.WORLD_PHOTO] = data => this.photoResult?.(data[1], data[2]);
            this.handlers[Types.Messages.MIDWAY] = data => this.midway?.(data[1], data[2], data[3], data[4], data[5]);
            this.handlers[Types.Messages.PINBALL_CUE] = data => this.pinballCue?.(data[1], data[2], data[3]);
            this.handlers[Types.Messages.BEACH_WAVES] = data => this.beachState?.(data[1]);
            this.handlers[Types.Messages.BOWLING] = data => this.bowlingEvent?.(data[1]);
            this.handlers[Types.Messages.DARTS] = data => this.dartsState?.(data[1]);
            this.handlers[Types.Messages.HIGHPOST] = data => this.highPostState?.(data[1]);
            this.handlers[Types.Messages.CHESS] = data => this.chessState?.(data[1]);
            this.handlers[Types.Messages.TURTLE_SURF] = data => this.surfState?.(data[1], data[2]);
            this.handlers[Types.Messages.WELCOME] = this.receiveWelcome;
            this.handlers[Types.Messages.MOVE] = this.receiveMove;
            this.handlers[Types.Messages.LOOTMOVE] = this.receiveLootMove;
            this.handlers[Types.Messages.ATTACK] = this.receiveAttack;
            this.handlers[Types.Messages.SPAWN] = this.receiveSpawn;
            this.handlers[Types.Messages.DESPAWN] = this.receiveDespawn;
            this.handlers[Types.Messages.SPAWN_BATCH] = this.receiveSpawnBatch;
            this.handlers[Types.Messages.HEALTH] = this.receiveHealth;
            this.handlers[Types.Messages.CHAT] = this.receiveChat;
            this.handlers[Types.Messages.PIXEL_FX] = data => this.pixelFx_callback?.(data[1]);
            this.handlers[Types.Messages.AVATAR_APPEARANCE] = data => this.avatarAppearance_callback?.(data[1], data[2], data[3] === true);
            this.handlers[Types.Messages.PLAYER_TRAIL] = data => this.playerTrail_callback?.(data[1], data[2], data[3] === true);
            this.handlers[Types.Messages.PLAYER_TITLE] = data => this.playerTitle_callback?.(data[1], data[2], data[3]);
            [Types.Messages.CHAT_STATE, Types.Messages.CHAT_MESSAGE, Types.Messages.CHAT_PLAYERS, Types.Messages.CHAT_ERROR, Types.Messages.CHAT_INVENTORY].forEach(type => {
                this.handlers[type] = this.receiveSocialChat;
            });
            this.handlers[Types.Messages.EMOTE] = this.receiveEmotion;
            this.handlers[Types.Messages.EQUIP] = this.receiveEquipItem;
            this.handlers[Types.Messages.DROP] = this.receiveDrop;
            this.handlers[Types.Messages.TELEPORT] = this.receiveTeleport;
            this.handlers[Types.Messages.DAMAGE] = this.receiveDamage;
            this.handlers[Types.Messages.POPULATION] = this.receivePopulation;
            this.handlers[Types.Messages.LIST] = this.receiveList;
            this.handlers[Types.Messages.DESTROY] = this.receiveDestroy;
            this.handlers[Types.Messages.KILL] = this.receiveKill;
            this.handlers[Types.Messages.FISHING_CATCH] = data => this.fishingCatch_callback?.(data[1]);
            this.handlers[Types.Messages.HP] = this.receiveHitPoints;
            this.handlers[Types.Messages.BLINK] = this.receiveBlink;
            this.handlers[Types.Messages.MOBDOSPECIAL] = this.receiveMobDoSpecial;
            this.handlers[Types.Messages.MOBEXITCOMBAT] = this.receiveMobExitCombat;
            this.handlers[Types.Messages.QUEST_COMPLETE] = this.receiveQuestComplete;
            this.handlers[Types.Messages.FOLLOW] = this.receiveFollow;
            this.handlers[Types.Messages.CAMERA] = this.receiveCamera;
            this.handlers[Types.Messages.SOUND] = this.receiveSound;
            this.handlers[Types.Messages.MUSIC] = this.receiveMusic;
            this.handlers[Types.Messages.LAYER] = this.receiveLayer;
            this.handlers[Types.Messages.ANIMATE] = this.receiveAnimate;
            this.handlers[Types.Messages.QUEST_COMPLETE] = this.receiveQuestComplete;
            this.handlers[Types.Messages.SPAWNFLOAT] = this.receiveSpawnFloat;
            this.handlers[Types.Messages.DESPAWNFLOAT] = this.receiveDespawnFloat;
            this.handlers[Types.Messages.NOTIFY] = this.receiveNotify;
            this.handlers[Types.Messages.BUFFINFO] = this.receiveBuffInfo;
            this.handlers[Types.Messages.RESOURCE] = this.receiveResource;
            this.handlers[Types.Messages.SPAWNPROJECTILE] = this.receiveSpawnProjectile;
            this.handlers[Types.Messages.OUTOFAMMO] = this.receiveOutOfAmmo;
            this.handlers[Types.Messages.ANNOUNCEMENT] = this.receiveAnnouncement;
            this.handlers[Types.Messages.INDICATOR] = this.receiveIndicatorUpdate;
            this.handlers[Types.Messages.TILESTAGE] = this.receiveTileStage;
            this.handlers[Types.Messages.TILE_ACTION] = this.receiveTileAction;
            this.handlers[Types.Messages.NPC_STATE] = this.receiveNpcState;
            this.handlers[Types.Messages.WORLD_AMBIENCE] = this.receiveWorldAmbience;
            this.handlers[Types.Messages.WORLD_TIME] = data => this.worldTime_callback?.(data[1]);

            this.useBison = false;
            this.enable();
        },
    
        enable: function() {
            if (this.isDisposed) return;
            this.isListening = true;
        },
    
        disable: function() {
            this.isListening = false;
            this.resetPendingSpawns();
        },

        resetPendingSpawns: function() {
            this.pendingSpawns = new Map();
        },

        closeConnection: function() {
            const connection = this.connection;
            this.connection = null;
            if (!connection) return;
            connection.removeAllListeners();
            connection.disconnect();
        },

        dispose: function() {
            if (this.isDisposed) return;
            this.sequencePlayer?.destroy();
            this.isDisposed = true;
            this.disable();
            this.dynamicAppearances?.clear();
            this.closeConnection();
        },
        
        connect: function(dispatcherMode) {
            if (this.isDisposed) return;
            this.closeConnection();
             var url = this.protocol + "://" + this.host + ":" + this.port + "/",
             self = this;
             console.log(url);

             
            const connection = this.connection = io(url, {'force new connection':true, query: {mapId: this.mapId, sequenceInput: this.sequencePlayer ? 1 : 0}});
            const current = () => !self.isDisposed && self.connection === connection;
            self.sequencePlayer?.connect(connection);
            connection.on('connection', function(socket){
                if (!current()) return;
                console.log("Connected to server " + url);
            });

            /******
                Dispatcher is a system where you could have another server you connect to first
                which then provides an IP and port for the client to connect to the game server
             ******/
            if(dispatcherMode) {

                const dispatcher = this.connection;
                dispatcher.on("dispatched", function(reply) {
                    if (!current()) return;
                    console.log("Dispatched: ")
                    console.log(reply)
                    if(reply.status === 'OK') {
                        self.closeConnection();
                        self.dispatched_callback(reply.host, reply.port);
                    } else if(reply.status === 'FULL') {
                        console.log("LooerpQuest is currently at maximum player population. Please retry later.");
                    } else {
                        console.log("Unknown error while connecting to LooperLands.");
                    }
                });
                dispatcher.on('connect', () => {if (current()) dispatcher.emit('dispatch', true);});
                
            } else {

                connection.on("message", function(data) {
                    if (!current()) return;

                    if(data === "go") {
                        if(self.connected_callback) {
                            self.connected_callback();
                        }
                        return;
                    }
                    if(data === 'timeout') {
                        self.isTimeout = true;
                        return;
                    }
                    
                    self.receiveMessage(data);
                });

                /*this.connection.onerror = function(e) {
                    console.error(e, true);
                };*/

                connection.on("disconnect", function() {
                    if (!current() || self.isReloading || self.isRecovering) return;
                    self.resetPendingSpawns();
                    console.debug("Connection closed");
                    $('#container').addClass('error');

                    if(self.disconnected_callback) {
                        if(self.isTimeout) {
                            self.disconnected_callback("You have been disconnected for being inactive for too long");
                        } else {
                            self.disconnected_callback("The connection to LooperLands has been lost");
                        }
                    }
                });
            }
        },

        sendCliffDive: function() {
            this.sendMessage([Types.Messages.CLIFF_DIVE]);
        },

        sendSkippingStone: function(x, y) {
            if (this.supportsSkippingStone) this.sendMessage([Types.Messages.SKIPPING_STONE, x, y]);
        },

        sendWorldPhoto: function(shot, subjects) {
            if (this.supportsPhotoQuests) this.sendMessage([Types.Messages.WORLD_PHOTO, shot, subjects]);
        },

        sendCompanionHealing: function(enabled) {
            this.sendMessage([Types.Messages.COMPANION_HEALING, enabled]);
        },

        sendCourierTrail: function(enabled) {
            if (this.supportsCourierTrail) this.sendMessage([Types.Messages.COURIER_TRAIL, enabled]);
        },

        sendMessage: function(json) {
            if (this.sequencePlayer?.locked && ![Types.Messages.CHAT, Types.Messages.WHO, Types.Messages.ZONE,
                Types.Messages.HURT, Types.Messages.COMPANION_HEALING, Types.Messages.COURIER_TRAIL].includes(Number(json[0]))) return;
            if(!this.isDisposed && this.connection?.connected) {
                this.connection.emit("message", json);
            }
        },

        receiveMessage: function(message) {
        
            if(this.isListening) {
       
                if (this.debugMessages) {
                    console.debug("data:", message);
                }

                if(message instanceof Array) {
                    if(message[0] instanceof Array) {
                        // Multiple actions received
                        this.receiveActionBatch(message);
                    } else {
                        // Only one action received
                        this.receiveAction(message);
                    }
                }
            }
        },
    
        receiveAction: function(data) {
            if (this.isDisposed) return;
            var action = data[0];
            const pending = this.pendingSpawns.get(data[1]);
            if (pending && this.deferredEntityActions.has(action)) {
                // Keep only the latest action of each type, in arrival order.
                // Asset loading must not replay an unbounded history of movement.
                const key = action === Types.Messages.EQUIP
                    ? `${action}:${Types.isArmor(data[2]) ? 'armor' : 'weapon'}` : action;
                pending.actions.delete(key);
                pending.actions.set(key, data);
                return;
            }
            if(this.handlers[action] && _.isFunction(this.handlers[action])) {
                try {
                    this.handlers[action].call(this, data);
                } catch (error) {
                    // One broken callback must not discard the remaining server actions,
                    // especially despawns that remove already-dead mobs and opened chests.
                    console.error("Failed to process game action", action, error);
                }
            }
            else {
                console.error("Unknown action : " + action);
            }
        },
    
        receiveActionBatch: function(actions) {
            var self = this;

            _.each(actions, function(action) {
                self.receiveAction(action);
            });
        },
    
        receiveWelcome: function(data) {
            this.supportsSkippingStone = data[8]?.skippingStone === true;
            this.supportsCourierTrail = data[8]?.courierTrail === true;
            this.photoWall = data[8]?.photoWall;
            this.supportsPhotoQuests = data[8]?.photoQuests === true;
            var id = data[1],
                name = data[2],
                x = data[3],
                y = data[4],
                hp = data[5];
                title = data[6]
                serverTime = data[7]
        
            if(this.welcome_callback) {
                this.welcome_callback(id, name, x, y, hp, title, serverTime, data[8], data[9]);
            }
            this.isRecovering = false;
        },
    
        receiveMove: function(data) {
            var id = data[1],
                x = data[2],
                y = data[3];
        
            if(this.move_callback) {
                this.move_callback(id, x, y);
            }
        },
    
        receiveLootMove: function(data) {
            var id = data[1], 
                item = data[2];
        
            if(this.lootmove_callback) {
                this.lootmove_callback(id, item);
            }
        },
    
        receiveAttack: function(data) {
            var attacker = data[1], 
                target = data[2];
        
            if(this.attack_callback) {
                this.attack_callback(attacker, target);
            }
        },
    
        readSpawnState: function(data) {
            const state = {id: data[1], kind: data[2], x: data[3], y: data[4]};
            if (Types.isPlayer(state.kind)) {
                Object.assign(state, {name: data[5], orientation: data[6], armor: data[7],
                    weapon: data[8], title: data[9], level: data[10], target: data[11], selectedTrail: data[12] || null,
                    avatarAppearance: data[13] || null, invincible: data[14], courierTrail: data[15] === true});
            } else if (Types.isMob(state.kind)) {
                Object.assign(state, {orientation: data[5], level: data[6], target: data[7]});
            } else if (Types.isNpc(state.kind)) {
                Object.assign(state, {indicator: data[5], behavior: data[6], orientation: data[6]?.orientation});
            }
            return state;
        },

        receiveSequenceActor: function(state) {
            this.receiveSpawn([Types.Messages.SPAWN, ...state], true);
        },

        releaseSequenceActors: function(ids) {
            for (const id of ids) {
                if (!this.visibleEntities.has(id)) this.receiveDestroy([Types.Messages.DESTROY, id]);
            }
        },

        syncHolidayPreviewActors: function(actors) {
            const previous = this.holidayPreviewActors || new Set();
            const current = new Set(actors.map(([id]) => id));
            this.holidayPreviewActors = current;
            this.releaseSequenceActors([...previous].filter(id => !current.has(id)));
            for (const actor of actors) if (!previous.has(actor[0])) this.receiveSequenceActor(actor);
        },

        receiveSpawn: function(data, fromSequence = false) {
            if (this.isDisposed) return;
            const state = this.readSpawnState(data);
            const {id, kind, x, y} = state;
            if (!fromSequence) this.visibleEntities.add(id);
            // Reconcile an existing object without constructing it or reloading NFTs.
            if (this.entity_state_callback?.(state)) {
                this.pendingSpawns.delete(id);
                return;
            }
            if (Types.isItem(kind)) {
                var item = EntityFactory.createEntity(kind, id);
            
                if(this.spawn_item_callback) {
                    this.spawn_item_callback(item, x, y);
                }
            } else if(Types.isChest(kind)) {
                var item = EntityFactory.createEntity(kind, id);
            
                if(this.spawn_chest_callback) {
                    this.spawn_chest_callback(item, x, y);
                }
            } else if(Types.isFieldEffect(kind)) {
                var fieldEffect = EntityFactory.createEntity(kind, id);
            
                if(this.spawn_fieldEffect_callback) {
                    this.spawn_fieldEffect_callback(fieldEffect, x, y);
                }
            } else {
                const appearance = JSON.stringify([kind, state.armor, state.weapon, state.avatarAppearance]);
                const loading = this.pendingSpawns.get(id);
                if (loading?.appearance === appearance) {
                    // A newer snapshot supersedes earlier state, sharing the asset load.
                    loading.state = state;
                    loading.actions.clear();
                    return;
                }
                const pending = {appearance, state, actions: new Map()};
                this.pendingSpawns.delete(id);
                var character = EntityFactory.createEntity(kind, id, state.name);
                if (!character) return;
                this.pendingSpawns.set(id, pending);
                const current = () => !this.isDisposed && this.pendingSpawns.get(id) === pending;
                const load = (kind, apply) => {
                    const cached = this.dynamicAppearances.get(kind);
                    if (cached) { apply(cached); return; }
                    let delivered = false;
                    const request = loadDynamicNFTByKind(kind, this.sessionId, nft => {
                        if (this.isDisposed) return;
                        this.dynamicAppearances.set(kind, nft);
                        if (!current()) return;
                        delivered = true;
                        apply(nft);
                    });
                    // The loader handles HTTP failures without invoking its callback.
                    // Release the ticket so the next visibility snapshot can retry.
                    request?.then?.(() => {
                        if (!delivered && current()) this.pendingSpawns.delete(id);
                    }, error => {
                        if (this.isDisposed) return;
                        if (current()) this.pendingSpawns.delete(id);
                        console.error('Failed to load entity appearance', id, error);
                    });
                };
                const complete = () => {
                    if (!current()) return;
                    this.pendingSpawns.delete(id);
                    const latest = pending.state;
                    if (latest.name !== undefined) character.name = latest.name;
                    if (latest.title !== undefined) character.title = latest.title;
                    if (latest.selectedTrail !== undefined) character.selectedTrail = latest.selectedTrail;
                    if (latest.courierTrail !== undefined) character.courierTrail = latest.courierTrail;
                    if (latest.level !== undefined) character.level = latest.level;
                    character.avatarAppearance = latest.avatarAppearance;
                    if (latest.invincible) character.startInvincibility();
                    if (Types.isNpc(kind)) {
                        character.setShowIndicator(latest.indicator);
                        character.applyBehaviorState(latest.behavior);
                    }
                    this.spawn_character_callback?.(character, latest.x, latest.y, latest.orientation, latest.target);
                    for (const action of pending.actions.values()) this.receiveAction(action);
                };

                if(character instanceof Player) {
                    character.weaponName = Types.getKindAsString(state.weapon);
                    character.spriteName = Types.getKindAsString(state.armor);
                    character.networkArmor = state.armor;
                    character.networkWeapon = state.weapon;
                }
                if(this.spawn_character_callback) {
                    const loadArmor = character.spriteName === undefined || Types.isDynamicNFT(state.armor);
                    const loadWeapon = character.weaponName === undefined || Types.isDynamicNFT(state.weapon);
                    if (character instanceof Player && (loadArmor || loadWeapon)) {
                        const loadDynamicNFTWeapon = () => {
                            load(state.weapon, weaponNFTData => {
                                console.log("load dynamic weapon", weaponNFTData);
                                character.weaponName = weaponNFTData.nftId.replace("0x", "NFT_");
                                character.dynamicWeaponNFTData = weaponNFTData;
                                complete();
                            });
                        };
                        if (loadArmor) {
                            load(state.armor, armorNFTData => {
                                character.spriteName = armorNFTData.nftId.replace("0x", "NFT_");
                                character.dynamicArmorNFTData = armorNFTData;
                                if (loadWeapon) {
                                    loadDynamicNFTWeapon();
                                } else {
                                    complete();
                                }
                            });
                        } else if (loadWeapon) {
                            loadDynamicNFTWeapon();
                        }

                    } else {
                        complete();
                    }
                } else {
                    this.pendingSpawns.delete(id);
                }
            }
        },
    
        receiveDespawn: function(data) {
            var id = data[1];
            this.pendingSpawns.delete(id);
        
            if(this.despawn_callback) {
                this.despawn_callback(id);
            }
        },
    
        receiveHealth: function(data) {
            var points = data[1],
                isRegen = false;
        
            if(data[2]) {
                isRegen = true;
            }
        
            if(this.health_callback) {
                this.health_callback(points, isRegen, data[3], data[4] === true);
            }
        },
    
        receiveSocialChat: function(data) {
            if (this.socialChat_callback) this.socialChat_callback(data[0], data[1], data[2]);
        },

        receiveChat: function(data) {
            var id = data[1],
                text = data[2];
        
            if(this.chat_callback) {
                this.chat_callback(id, text, data[3]);
            }
        },


        receiveEmotion: function(data) {
            var id = data[1],
                emotion = data[2];

            if(this.emotion_callback) {
                this.emotion_callback(id, emotion);
            }
        },


        receiveEquipItem: function(data) {
            var id = data[1],
                itemKind = data[2];
        
            if(this.equip_callback) {
                this.equip_callback(id, itemKind);
            }
        },
    
        receiveDrop: function(data) {
            var mobId = data[1],
                id = data[2],
                kind = data[3];
        
            var item = EntityFactory.createEntity(kind, id);
            item.wasDropped = true;
            item.playersInvolved = data[4];
        
            if(this.drop_callback) {
                this.drop_callback(item, mobId);
            }
        },
    
        receiveTeleport: function(data) {
            var id = data[1],
                x = data[2],
                y = data[3];
        
            if(this.teleport_callback) {
                if (data[4] === 'dive') this.teleport_callback(id, x, y, 'dive');
                else this.teleport_callback(id, x, y);
            }
        },
    
        receiveDamage: function(data) {
            var id = data[1],
                dmg = data[2];
        
            if(this.dmg_callback) {
                if (Number.isFinite(data[3]?.hp)) this.dmg_callback(id,dmg,data[3].critical===true,data[3]);
                else if (data[3]?.critical === true) this.dmg_callback(id, dmg, true);
                else this.dmg_callback(id, dmg);
            }
        },
    
        receivePopulation: function(data) {
            var worldPlayers = data[1],
                totalPlayers = data[2];
        
            if(this.population_callback) {
                this.population_callback(worldPlayers, totalPlayers);
            }
        },
    
        receiveKill: function(data) {
            let mobKind = data[1],
                xp = data[2];

        
            if(this.kill_callback) {
                this.kill_callback(mobKind, xp);
            }
        },
    
        receiveList: function(data) {
            data = data.slice(1);
            this.visibleEntities = new Set(data);
            // Client-only actors survive a refresh of the server's visible entities.
            data = [...new Set([...data, ...(this.sequencePlayer?.actorIds() || []), ...(this.holidayPreviewActors || [])])];
            const visible = new Set(data);
            for (const id of this.pendingSpawns.keys()) {
                if (!visible.has(id)) this.pendingSpawns.delete(id);
            }
        
            if(this.list_callback) {
                this.list_callback(data);
            }
        },
    
        receiveDestroy: function(data) {
            var id = data[1];
            this.visibleEntities.delete(id);
            if (this.sequencePlayer?.ownsActor(id)) return;
            this.pendingSpawns.delete(id);
        
            if(this.destroy_callback) {
                this.destroy_callback(id);
            }
        },
    
        receiveHitPoints: function(data) {
            var maxHp = data[1];
        
            if(this.hp_callback) {
                this.hp_callback(maxHp);
            }
        },
    
        receiveBlink: function(data) {
            var id = data[1];
        
            if(this.blink_callback) {
                this.blink_callback(id);
            }
        },

        receiveMobDoSpecial: function(data) {
            var id = data[1];
        
            if(this.mobDoSpecial_callback) {
                this.mobDoSpecial_callback(id);
            }
        },

        receiveMobExitCombat: function(data) {
            var id = data[1];
        
            if(this.mobExitCombat_callback) {
                this.mobExitCombat_callback(id);
            }
        },

        receiveQuestComplete: function(data) {
            let questName = data[1],
                endText = data[2],
                xpReward = data[3],
                medal = data[4],
                reward = data[5] || undefined;

            if (this.questComplete_callback) {
                this.questComplete_callback(questName, endText, xpReward, medal, reward);
            }
        },

        receiveFollow: function(data) {
            let entityId = data[1]

            if (this.follow_callback) {
                this.follow_callback(entityId);
            }
        },

        receiveCamera: function(data) {
            let x = parseInt(data[1]),
                y = parseInt(data[2]);

            if (this.camera_callback) {
                this.camera_callback(x, y);
            }
        },

        receiveSound: function(data) {
            var sound = data[1];

            if(this.sound_callback) {
                this.sound_callback(sound);
            }
        },

        receiveMusic: function(data) {
            var music = data[1];

            if(this.music_callback) {
                this.music_callback(music);
            }
        },

        receiveLayer: function(data) {
            var layer = data[1];
            var show = data[2];

            if(this.layer_callback) {
                this.layer_callback(layer, show);
            }
        },

        receiveTileStage: function(data) {
          var stage = data[1];

          if(this.tileStage_callback) {
              this.tileStage_callback(stage);
          }
        },

        receiveAnimate: function(data) {
          var entityId = data[1];
          var animation = data[2];

          if(this.animate_callback) {
              this.animate_callback(entityId, animation);
          }
        },

        receiveTileAction: function(data) {
            if (this.tileAction_callback) this.tileAction_callback(data[1]);
        },

        onTileAction: function(callback) { this.tileAction_callback = callback; },

        receiveNpcState: function(data) {
            if (this.npcState_callback) this.npcState_callback(data[1], data[2]);
        },

        receiveWorldAmbience: function(data) {
            if (this.worldAmbience_callback) this.worldAmbience_callback(data[1]);
        },

        onNpcState: function(callback) { this.npcState_callback = callback; },
        onWorldAmbience: function(callback) { this.worldAmbience_callback = callback; },
        onWorldTime: function(callback) { this.worldTime_callback = callback; },

        receiveSpawnFloat: function(data) {
            const [, id, rod, x, y, floatSprite] = data;
            this.spawnFloat_callback?.(id, rod, x, y, floatSprite);
        },

        receiveDespawnFloat: function(data) {
            let id = data[1];
        
            if(this.despawnFloat_callback) {
                this.despawnFloat_callback(id);
            }
        },

        receiveSpawnProjectile: function(data) {
            let playerId = data[1];
            let kind = data[2];
            let target = data[3];

            if(this.spawnProjectile_callback) {
                this.spawnProjectile_callback(playerId, kind, target);
            }
        },

        receiveOutOfAmmo: function(data) {
            if(this.outOfAmmo_callback) {
                this.outOfAmmo_callback();
            }
        },

        receiveNotify: function(data) {
            if(this.notify_callback) {
                this.notify_callback(data[1], data[2]);
            }
        },

        receiveBuffInfo: function(data) {
            let stat = data[1],
                percent = data[2],
                expireTime = data[3];

            if(this.buffInfo_callback) {
                this.buffInfo_callback(stat, percent, expireTime);
            }
        },

        receiveResource: function(data) {
            let resource = data[1],
                amount = data[2];

            if(this.resource_updated_callback) {
                this.resource_updated_callback(resource, amount);
            }
        },

        receiveAnnouncement: function(data) {
            if (this.on_announcement_callback) {
                this.on_announcement_callback(data[1], data[2]);
            }
        },

        receiveIndicatorUpdate: function(data) {
            if (this.on_indicator_update_callback) {
                this.on_indicator_update_callback(data[1], data[2]);
            }
        },

        onDispatched: function(callback) {
            this.dispatched_callback = callback;
        },

        onConnected: function(callback) {
            this.connected_callback = callback;
        },
        
        onDisconnected: function(callback) {
            this.disconnected_callback = callback;
        },

        onWelcome: function(callback) {
            this.welcome_callback = callback;
        },

        onSpawnCharacter: function(callback) {
            this.spawn_character_callback = callback;
        },

        onEntityState: function(callback) {
            this.entity_state_callback = callback;
        },
    
        onSpawnItem: function(callback) {
            this.spawn_item_callback = callback;
        },
    
        onSpawnChest: function(callback) {
            this.spawn_chest_callback = callback;
        },

        onSpawnFieldEffect: function(callback) {
            this.spawn_fieldEffect_callback = callback;
        },

        onDespawnEntity: function(callback) {
            this.despawn_callback = callback;
        },

        onEntityMove: function(callback) {
            this.move_callback = callback;
        },

        onEntityAttack: function(callback) {
            this.attack_callback = callback;
        },
    
        onPlayerChangeHealth: function(callback) {
            this.health_callback = callback;
        },
    
        onPlayerEquipItem: function(callback) {
            this.equip_callback = callback;
        },
    
        onPlayerMoveToItem: function(callback) {
            this.lootmove_callback = callback;
        },
    
        onPlayerTeleport: function(callback) {
            this.teleport_callback = callback;
        },
    
        onPlayerTrail: function(callback) {this.playerTrail_callback = callback;},

        onPlayerTitle: function(callback) {
            this.playerTitle_callback = callback;
        },

        onChatMessage: function(callback) {
            this.chat_callback = callback;
        },

        onSocialChat: function(callback) {
            this.socialChat_callback = callback;
        },

        onEmotion: function(callback) {
            this.emotion_callback = callback;
        },

        onDropItem: function(callback) {
            this.drop_callback = callback;
        },
    
        onPlayerDamageMob: function(callback) {
            this.dmg_callback = callback;
        },
    
        onPlayerKillMob: function(callback) {
            this.kill_callback = callback;
        },

        onFishingCatch: function(callback) {
            this.fishingCatch_callback = callback;
        },
    
        onPopulationChange: function(callback) {
            this.population_callback = callback;
        },
    
        onEntityList: function(callback) {
            this.list_callback = callback;
        },
    
        onEntityDestroy: function(callback) {
            this.destroy_callback = callback;
        },
    
        onPlayerChangeMaxHitPoints: function(callback) {
            this.hp_callback = callback;
        },
    
        onItemBlink: function(callback) {
            this.blink_callback = callback;
        },

        onMobDoSpecial: function(callback) {
            this.mobDoSpecial_callback = callback;
        },

        onMobExitCombat: function(callback) {
            this.mobExitCombat_callback = callback;
        },

        onQuestComplete: function(callback) {
            this.questComplete_callback = callback;
        },

        onFollow: function(callback) {
            this.follow_callback = callback;
        },

        onCamera: function(callback) {
            this.camera_callback = callback;
        },

        onSound: function(callback) {
            this.sound_callback = callback;
        },

        onMusic: function(callback) {
            this.music_callback = callback;
        },

        onLayer: function(callback) {
            this.layer_callback = callback;
        },

        onTileStage: function(callback) {
            this.tileStage_callback = callback;
        },

        onAnimate: function(callback) {
            this.animate_callback = callback;
        },

        onSpawnFloat: function(callback) {
            this.spawnFloat_callback = callback;
        },

        onDespawnFloat: function(callback) {
            this.despawnFloat_callback = callback;
        },

        onSpawnProjectile: function(callback) {
            this.spawnProjectile_callback = callback;
        },

        onOutOfAmmo: function(callback) {
            this.outOfAmmo_callback = callback;
        },

        onNotify: function(callback) {
            this.notify_callback = callback;
        },

        onBuffInfo: function(callback) {
            this.buffInfo_callback = callback;
        },

        onResourceUpdated: function(callback) {
            this.resource_updated_callback = callback;
        },

        onAnnouncement: function(callback) {
            this.on_announcement_callback = callback;
        },

        onIndicatorUpdate: function(callback) {
          this.on_indicator_update_callback = callback;
        },

        sendHello: function(player) {
            this.sendMessage([Types.Messages.HELLO,
                              player.name,
                              Types.getKindFromString(player.getSpriteName()),
                              Types.getKindFromString(player.getWeaponName()),
                              this.sessionId]);
        },

        sendMove: function(x, y) {
            this.sendMessage([Types.Messages.MOVE,
                              x,
                              y]);
        },
    
        sendLootMove: function(item, x, y) {
            this.sendMessage([Types.Messages.LOOTMOVE,
                              x,
                              y,
                              item.id]);
        },
    
        sendAggro: function(mob) {
            this.sendMessage([Types.Messages.AGGRO,
                              mob.id]);
        },
    
        sendAttack: function(mob) {
            this.sendMessage([Types.Messages.ATTACK,
                              mob.id]);
        },
    
        sendHit: function(mob) {
            this.sendMessage([Types.Messages.HIT, mob.id]);
        },

        sendShoot: function(mob) {
            this.sendMessage([Types.Messages.SHOOT, mob.id]);
        },

        sendHurt: function(mob, botId) {
            if (botId === undefined) {
                botId = 0;
            }
            this.sendMessage([Types.Messages.HURT,
                              mob.id, botId]);
        },
    
        sendChat: function(text) {
            this.sendMessage([Types.Messages.CHAT, text]);
        },

        sendSocialChat: function(channel, target, text, requestId) {
            this.sendMessage([Types.Messages.CHAT_SEND, channel, target, text, requestId]);
        },

        syncChat: function() {
            this.sendMessage([Types.Messages.CHAT_SYNC]);
        },

        requestChatInventory: function() {
            this.sendMessage([Types.Messages.CHAT_INVENTORY_REQUEST]);
        },

        sendChatGift: function(target, text, item, quantity, requestId) {
            this.sendMessage([Types.Messages.CHAT_GIFT, target, text, item, quantity, requestId]);
        },

        sendEmotion: function(emotion) {
            this.sendMessage([Types.Messages.EMOTE, emotion]);
        },
    
        sendLoot: function(item) {
            this.sendMessage([Types.Messages.LOOT,
                              item.id]);
        },
    
        sendTeleport: function(x, y) {
            this.sendMessage([Types.Messages.TELEPORT,
                              x,
                              y]);
        },
    
        sendWho: function(ids) {
            ids.unshift(Types.Messages.WHO);
            this.sendMessage(ids);
        },
    
        sendZone: function() {
            this.sendMessage([Types.Messages.ZONE]);
        },
    
        sendOpen: function(chest) {
            this.sendMessage([Types.Messages.OPEN,
                              chest.id]);
        },
    
        sendCheck: function(id) {
            this.sendMessage([Types.Messages.CHECK,
                              id]);
        },

        sendTrigger: function(id, activated) {
            this.sendMessage([Types.Messages.TRIGGER, id, activated]);
        },

        sendEquipInventory: function(kind, nftId) {
            this.sendMessage([Types.Messages.EQUIP_INVENTORY,
                              kind,
                              nftId]);
        },

        sendFishingResult: function(result, bullseye) {
            this.sendMessage([Types.Messages.FISHINGRESULT,
                              result,
                              bullseye]);
        },

        sendSelectProjectile: function(projectileType) {
            this.sendMessage([Types.Messages.SELECTPROJECTILE, projectileType]);
        }
    });
    
    return GameClient;
});
