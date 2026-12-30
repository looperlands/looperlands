define(['../../shared/js/gametypes', 'photowall', 'rye-bakery', 'mill-bench', 'wren-boot', 'burrwood-river-road', 'stitch-in-time', 'quartz-choir'], function (_, PhotoWall, RyeBakery, MillBench, WrenBoot, RiverRoad, StitchInTime, QuartzChoir) {
    return Class.extend({
        init: function (game) {
            this.game = game;
            this.stageDefinitions = {};
            this.activeStages = {};
            this.actionAnimations = {};
        },

        destroy: function () {
            if (this.isDisposed) return;
            this.isDisposed = true;
            this.stitch?.close(false);
            this.choir?.close(false);
            this.mill?.close(false);
            this.wall?.close();
            this.bakery?.close(false);
            this.kitchen?.close(false);
            Object.values(this.actionAnimations).forEach(cleanup => cleanup());
            this.actionAnimations = {};
            this.stageDefinitions = {};
            this.activeStages = {};
            this.localActionInProgress = false;
        },

        captureContext: function () {
            return {mapId: this.game.mapId, sessionId: this.game.sessionId, player: this.game.player};
        },

        isCurrent: function (context) {
            return !this.isDisposed && this.game.mapId === context.mapId &&
                this.game.sessionId === context.sessionId && this.game.player === context.player;
        },

        inspectAt: function (clickedX, clickedY) {
            if (this.isDisposed) return false;
            const {game} = this;
            const {x, y} = this.interactionLanding(clickedX, clickedY);
            const placed = game.map.authoringActions;
            const entry = placed?.[x + '.' + y];
            if (entry?.resource) return this.inspectNearby(x, y);
            const inspection = entry?.inspection;
            const view = inspection?.view;
            if (view === 'stitch-in-time' || view === 'quartz-choir') return this.inspectNearby(x, y);
            if (view === 'rye-pie' && this.inspectNearby(x, y)) return true;
            // Pies can sit on a walkable lip or on the three-row dining table.
            // Look across solid furniture to the first reachable edge.
            if (game.mapId === 'burrwood' && (view === 'rye-pie' || (!inspection && game.map.isColliding(x, y)))) {
                for (const direction of [1, -1]) {
                    for (let distance = 1; distance <= 3; distance++) {
                        const row = y + direction * distance;
                        if (game.map.isColliding(x, row)) continue;
                        const edge = placed?.[x + '.' + row]?.inspection?.view;
                        const pie = edge === 'rye-pie' && (!inspection || distance > 1);
                        const wool = edge === 'stitch-in-time' && !inspection && distance === 1;
                        if ((pie || wool) && this.inspectNearby(x, row)) return true;
                        break;
                    }
                }
                return false;
            }
            if (view !== 'mill-gears' &&
                !(game.mapId === 'burrwood' && inspection?.readingTitle && !view)) return false;
            return this.inspectNearby(x, y);
        },

        inspectNearby: function (x, y) {
            const {game} = this;
            const tile = game.map.findNearestActionTileAround(x, y, 0);
            if (!tile || !game.isNearTileAction(tile)) return false;
            game.runTileAction(tile);
            return true;
        },

        findCurrentStage: function (tileAction) {
            if (this.isDisposed) return Promise.resolve();
            if (tileAction.inspection) return Promise.resolve(this.getImmediateStage(tileAction));
            const context = this.captureContext();
            const url = '/session/' + this.game.sessionId + '/tileStage';
            return axios.post(url, {map: this.game.mapId, tileAction: tileAction})
                .then((response) => {
                    if (!this.isCurrent(context)) return;
                    this.cacheStage(tileAction, response.data);
                    return response.data;
                })
                .catch((error) => {
                    if (!this.isCurrent(context)) return;
                    console.error("Error while checking the trigger:", error);
                    throw error; // Ensure the error propagates
                });
        },

        // Resolve oversized artwork to the same reachable tile as E.
        interactionLanding: function (x, y) {
            const placed = this.game.map?.authoringActions;
            if (this.game.mapId !== 'burrwood' || !placed || placed[x + '.' + y]) return {x, y};
            for (let row = y + 1; row <= y + 3; row++) {
                const entry = placed[x + '.' + row];
                if (entry?.action === 'lookMorelPot' || (row === y + 1 && entry?.resource)) return {x, y: row};
                // A singing outcrop spans three columns and three rows above its landing.
                for (let col = x - 1; col <= x + 1; col++) {
                    if (placed[col + '.' + row]?.inspection?.view === 'quartz-choir') return {x: col, y: row};
                }
            }
            return {x, y};
        },

        getImmediateStage: function (tileAction) {
            if (tileAction.inspection) return {...tileAction.inspection, waiting: true};
            const cachedStage = this.stageDefinitions[this.getTileActionKey(tileAction)];
            if (cachedStage) {
                return cachedStage;
            }

            return {
                name: this.getDefaultStageName(tileAction),
                speculative: true,
            };
        },

        cacheStage: function (tileAction, stage) {
            if (this.isDisposed) return;
            const key = this.getTileActionKey(tileAction);
            if (stage) {
                this.stageDefinitions[key] = stage;
            } else {
                delete this.stageDefinitions[key];
            }
        },

        async inspectScenery(tile, stage, choice) {
            if (this.inspecting) return;
            const context = this.captureContext(), game = this.game;
            const current = () => this.isCurrent(context) && !game.player.isDead && game.isNearTileAction(tile);
            if (!current()) return;
            if (tile.action === 'raceWalnutBoats') return RiverRoad.launchRace(game, tile, stage, current);
            this.inspecting = true;
            try {
                const {data} = await axios.post('/session/' + context.sessionId + '/inspect',
                    {x: tile.gridX, y: tile.gridY, choice}, {timeout: 8000});
                if (!this.isCurrent(context)) return;
                if (data.solved) game.showMysterySolved(data.solved);
                if (data.passageDiscovered) game.app.fieldGuide.revealSecret(stage.readingTitle, 'Hidden passage found');
                if (!current()) return;
                if (data.destination) {
                    return await game.travelThroughLocalDoor({...data.destination,
                        orientation: data.leaving ? Types.Orientations.DOWN : Types.Orientations.UP});
                }
                const readingTitle = stage.readingTitle;
                if (data.choice || data.enter) {
                    if (data.enter && choice) game.audioManager.playSound('chest');
                    const proceed = {text: data.enter ? 'Step through' : data.choice};
                    game.app.showDialoguePopup({text: data.text || stage.message, options: [proceed, {text: 'Leave it'}]}, {
                        readingTitle, placement: data.enter ? 'bottom' : undefined,
                        onChoice: option => {
                            if (option === proceed && current()) this.inspectScenery(tile, stage, data.enter ? 'enter' : data.token);
                        }
                    });
                    return;
                }
                if (RiverRoad.present(game, tile.action, stage, data, current)) return;
                const text = choice ? data.text : [stage.message, data.text].filter(Boolean).join('\n\n');
                game.app.showReadingPopup(readingTitle, text);
            } catch {
                if (!current()) return;
                game.app.showReadingPopup(stage.readingTitle, stage.message);
                game.showNotification('Could not check the Field Guide. Inspect again to retry.');
            } finally {
                this.inspecting = false;
            }
        },

        executeStage: function (tileAction, stage, selectedItem) {
            if(this.isDisposed || !stage || stage.inProgress) {
                return;
            }

            if (stage.waiting) {
                if (stage.view === 'quartz-choir' && this.game.mapId === 'burrwood') {
                    this.choir ||= new QuartzChoir(this.game);
                    this.choir.open(tileAction);
                } else if (stage.view === 'stitch-in-time') {
                    this.stitch ||= new StitchInTime(this.game);
                    this.stitch.open(tileAction);
                } else if (stage.view === 'mill-gears' && (this.game.map.mill?.active || this.game.map.mill?.open)) {
                    this.mill ||= new MillBench(this.game);
                    this.mill.open(tileAction);
                } else if (stage.view === 'rye-pie') {
                    this.bakery ||= new RyeBakery(this.game);
                    this.bakery.open(tileAction);
                } else if (stage.view === 'photo-wall') {
                    this.wall ||= new PhotoWall(this.game);
                    this.wall.open(tileAction);
                } else if (stage.view === 'letters') {
                    const keys = Object.keys(this.game.map.authoringActions).filter(key => this.game.map.authoringActions[key].readable);
                    const stages = keys.map(key => this.game.tileStages[key]);
                    if (stages.some(entry => !entry)) {
                        this.game.showNotification('Still sorting your letters. Please try again in a moment.');
                    } else {
                        this.game.app.showLetterCollection(stage, stages.map(entry => entry.reading).filter(Boolean), keys.length);
                    }
                } else if (stage.view === 'map') {
                    this.game.app.toggleMiniMap();
                } else if (this.game.mapId === 'burrwood' && tileAction.action === 'lookMorelPot') {
                    const context = this.captureContext();
                    require(['midnight-kitchen'], Kitchen => {
                        if (!this.isCurrent(context)) return;
                        this.kitchen ||= new Kitchen(this.game);
                        this.kitchen.open(tileAction);
                    });
                } else if (this.game.mapId === 'burrwood' && tileAction.action === 'lookWrenBoot') {
                    this.game.app.showReadingPopup(stage.readingTitle, stage.message, WrenBoot.inspect(this.game));
                } else if (this.game.mapId === 'burrwood' && tileAction.inspection && !stage.view && stage.readingTitle) {
                    return this.inspectScenery(tileAction, stage);
                } else if (stage.readingTitle) {
                    this.game.app.showReadingPopup(stage.readingTitle, stage.message);
                } else if (stage.message) {
                    this.game.showNotification(stage.message);
                }
                this.cacheStage(tileAction, null);
                return;
            }

            if (this.localActionInProgress) return;
            const context = this.captureContext();

            const activeKey = this.getTileActionKey(tileAction);
            if (this.activeStages[activeKey]) {
                return;
            }

            if (stage.requirements && stage.requirements.tool && stage.hasTool === false) {
                this.game.showNotification("You need a " + this.getToolDisplayName(stage.requirements.tool) + ".");
                return;
            }

            if (selectedItem === undefined && stage.requirements && stage.requirements.items) {
                this.game.app.showSelectionPopup(stage.name, stage.requirements.items.map((item) => {
                    const choice = stage.itemChoices[item];
                    const imageItem = (choice.imageItem || item).toLowerCase();
                    return {
                        value: item,
                        title: choice.detail ? (choice.title + ' (' + choice.detail + ')') : choice.title,
                        description: choice.description,
                        image: 'img/3/item-' + imageItem + '.png',
                        count: choice.count,
                        disabled: choice.disabled || (choice.count <= 0),
                        callback: (selectedItem) => {
                            if (!this.isCurrent(context)) return;
                            return Promise.resolve(this.executeStage(tileAction, stage, item)).catch((error) => {
                                if (!this.isCurrent(context)) return;
                                console.error("Tile action failed", error);
                                this.game.showNotification("Could not complete this action. Please try again.");
                            });
                        }
                    };
                }));
            } else {
                const runStage = () => {
                    if (!this.isCurrent(context)) return;
                    const url = '/session/' + this.game.sessionId + '/tileStage/execute';
                    const optimisticState = this.applyOptimisticStage(tileAction, stage, selectedItem);
                    return axios.post(url, {map: this.game.mapId, tileAction: tileAction, item: selectedItem, expectedStage: stage.key, expectedRevision: stage.revision})
                        .then((response) => {
                            if (!this.isCurrent(context)) return;
                            this.cacheStage(tileAction, null);
                            if (response.data && response.data.success === false) {
                                this.revertOptimisticStage(optimisticState);
                                if (response.data.message) {
                                    this.game.showNotification(response.data.message);
                                }
                            } else {
                                if (tileAction.resource && response.data?.activity && !response.data.activity.failed) {
                                    this.game.audioManager?.playSound('loot');
                                }
                                if (response.data?.readingTitle) {
                                    const {success, reward, readingTitle, message, activity} = response.data;
                                    if (success && this.game.mapId === 'burrwood') {
                                        RiverRoad.playActivity(this.game, activity, () => this.isCurrent(context));
                                    }
                                    const item = success && reward && Types.mapmakerEntities.find(entry =>
                                        entry.type === 'item' && entry.kind === Number(reward.item));
                                    if (item) {
                                        this.game.app.showReadingPopup('Added to inventory', message, {
                                            name: item.name, quantity: reward.amount, image: 'img/3/' + item.sprite.id + '.png'
                                        });
                                        this.game.audioManager?.playSound('loot');
                                    } else {
                                        this.game.app.showReadingPopup(readingTitle, message);
                                    }
                                }
                                this.refreshInventory();
                            }
                            return response;
                        })
                        .catch((error) => {
                            if (!this.isCurrent(context)) return;
                            this.revertOptimisticStage(optimisticState);
                            this.cacheStage(tileAction, null);
                            throw error;
                        })
                        .finally(() => {
                            stage.inProgress = false;
                            delete this.activeStages[activeKey];
                        });
                };

                if (stage.playAnimation) {
                    stage.inProgress = true;
                    this.activeStages[activeKey] = true;
                    this.localActionInProgress = true;
                    const player = this.game.player;
                    const mapId = this.game.mapId;
                    const sessionId = this.game.sessionId;
                    return axios.post('/session/' + this.game.sessionId + '/tileStage/start', {
                        map: mapId, tileAction, expectedStage: stage.key, expectedRevision: stage.revision,
                    }).then(async (response) => {
                        if (!this.isCurrent(context)) return;
                        const result = response.data;
                        if (!result?.success) {
                            if (result?.message) this.game.showNotification(result.message);
                            return result;
                        }
                        if (this.game.player !== player || this.game.mapId !== mapId || this.game.sessionId !== sessionId || player.isDead || this.game.isStopped) return;
                        const completed = await this.showActionAnimation(result.animation);
                        if (!completed || !this.isCurrent(context)) return;
                        // Execute only after the approved animation; the server checks inventory again.
                        Object.assign(stage, result.stage);
                        return runStage();
                    }).catch(error => {
                        if (this.isCurrent(context)) throw error;
                    }).finally(() => {
                        stage.inProgress = false;
                        delete this.activeStages[activeKey];
                        this.localActionInProgress = false;
                    });
                }

                this.activeStages[activeKey] = true;
                return runStage();
            }
        },

        getTileActionKey: function (tileAction) {
            return tileAction.gridX + '.' + tileAction.gridY;
        },

        getDefaultStageName: function (tileAction) {
            if (tileAction.resource) return 'Gather ' + tileAction.resource;
            if (tileAction.name === "farm" || tileAction.name === "potFarm") {
                const key = this.getTileActionKey(tileAction);
                const hasStagedTile = Object.keys(this.game.tileStages || {}).some((stageKey) => {
                    return stageKey === key || stageKey.startsWith(key + ':');
                });
                return hasStagedTile ? "Tend plot" : "Prepare soil";
            }

            return "Use";
        },

        applyOptimisticStage: function (tileAction, stage, selectedItem) {
            if (this.isDisposed) return null;
            const optimisticStage = this.getOptimisticStage(stage, selectedItem);
            if (!optimisticStage || !this.game.handleTileStage) {
                return null;
            }

            const baseKey = this.getTileActionKey(tileAction);
            const previousStages = {};
            Object.keys(this.game.tileStages || {}).forEach((key) => {
                if (key === baseKey || key.startsWith(baseKey + ':')) {
                    previousStages[key] = this.game.tileStages[key];
                }
            });

            this.game.handleTileStage(Object.assign({
                x: tileAction.gridX,
                y: tileAction.gridY,
            }, optimisticStage));

            return {
                tileAction,
                previousStages,
                mapId: this.game.mapId,
                sessionId: this.game.sessionId,
                player: this.game.player,
                revision: this.game.tileStageRevisions?.[baseKey] || 0,
            };
        },

        revertOptimisticStage: function (optimisticState) {
            if (this.isDisposed || !optimisticState || !this.game.handleTileStage) {
                return;
            }

            if (!this.isCurrent(optimisticState)) return;
            const tileAction = optimisticState.tileAction;
            const baseKey = this.getTileActionKey(tileAction);
            if ((this.game.tileStageRevisions?.[baseKey] || 0) !== optimisticState.revision) return;
            this.game.handleTileStage({
                x: tileAction.gridX,
                y: tileAction.gridY,
                clear: true,
            });

            Object.keys(optimisticState.previousStages).forEach((key) => {
                this.game.tileStages[key] = optimisticState.previousStages[key];
            });
        },

        getOptimisticStage: function (stage, selectedItem) {
            if (selectedItem && stage.itemChoices && stage.itemChoices[selectedItem]) {
                return stage.itemChoices[selectedItem].optimisticStage;
            }

            return stage.optimisticStage;
        },

        refreshInventory: function () {
            if (this.isDisposed || !this.game.app) {
                return;
            }

            if (this.game.app.initResourcesDisplay) {
                this.game.app.initResourcesDisplay();
            }

            if (this.game.app.isInventoryVisible && this.game.app.showInventory) {
                this.game.app.showInventory();
            }
        },

        showActionAnimation: function (state) {
            if (this.isDisposed || !state) return Promise.resolve(false);
            const entity = this.game.getEntityById(state.entityId);
            if (!entity || entity.isDead || !Number.isFinite(state.duration) || state.duration <= 0 || state.duration > 30000) {
                return Promise.resolve(false);
            }
            if (this.actionAnimations[entity.id]) this.actionAnimations[entity.id]();
            const mapId = this.game.mapId;
            const sessionId = this.game.sessionId;
            const player = this.game.player;
            const previousOrientation = entity.orientation;
            const previousTool = entity.actionToolName;
            const sprite = this.game.sprites[state.animationSprite];
            const animation = 'atk_' + (state.orientation === Types.Orientations.LEFT
                ? 'right' : Types.getOrientationAsString(state.orientation));
            // Missing/incompatible art falls back to the equipped weapon.
            if (sprite?.animationData?.[animation]) entity.actionToolName = state.animationSprite;
            entity.orientation = state.orientation;
            entity.flipSpriteX = state.orientation === Types.Orientations.LEFT;
            entity.flipSpriteY = false;
            const previousSpeed = entity.getAnimationByName?.(animation)?.speed;
            entity.setAnimation(animation, 140);
            const actionAnimation = entity.currentAnimation;
            actionAnimation?.setSpeed?.(140);
            actionAnimation?.reset?.();
            this.game.toolImpactFeedback?.startAction(entity, state, actionAnimation);
            const isCurrent = () => !this.isDisposed && this.game.player === player && this.game.mapId === mapId && this.game.sessionId === sessionId && !this.game.isStopped && !entity.isDead &&
                this.game.getEntityById(entity.id) === entity && !entity.isMoving() &&
                entity.currentAnimation === actionAnimation;
            return new Promise((resolve) => {
                const cleanup = (completed = false) => {
                    clearTimeout(timeout);
                    clearInterval(watch);
                    if (this.actionAnimations[entity.id] !== cleanup) return;
                    delete this.actionAnimations[entity.id];
                    this.game.toolImpactFeedback?.stopAction(entity, !completed);
                    actionAnimation?.setSpeed?.(previousSpeed || entity.atkSpeed);
                    if (previousTool === undefined) delete entity.actionToolName;
                    else entity.actionToolName = previousTool;
                    if (entity.currentAnimation === actionAnimation && !entity.isDead && !entity.isMoving()) {
                        entity.idle(previousOrientation);
                    }
                    resolve(completed);
                };
                const timeout = setTimeout(() => cleanup(isCurrent()), state.duration);
                const watch = setInterval(() => {
                    if (!isCurrent()) cleanup();
                }, 50);
                this.actionAnimations[entity.id] = cleanup;
            });
        },

        getToolDisplayName: function (tool) {
            const names = {
                M88NSHOVEL: 'shovel',
                M88NWATERCAN: 'watering can',
            };

            return names[tool] || tool.toLowerCase();
        },

        getTileOrientation: function (tileAction) {
            if(tileAction.gridX < this.game.player.gridX) {
                return 'left';
            } else if(tileAction.gridX > this.game.player.gridX) {
                return 'right';
            } else if(tileAction.gridY < this.game.player.gridY) {
                return 'up';
            } else if(tileAction.gridY > this.game.player.gridY) {
                return 'down';
            } else {
                return Types.getOrientationAsString(this.game.player.orientation);
            }
        }
    });
});
