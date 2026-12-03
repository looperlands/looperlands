define(['jquery', 'storage', 'socialchat', 'eventboard', 'pointsstore', 'consumablehud', 'healthbarfeedback', 'dialoguetext', 'fieldguide', 'playername', 'questcelebration', 'progressioncards', 'equipmenticon', 'cardartwork', '../../shared/js/dialogueformat', 'growthanalytics', 'fishingcatch', 'worldtime-worker', 'diagonalwipe', 'christmaspostcards'], function ($, Storage, SocialChat, EventBoard, PointsStore, ConsumableHud, HealthBarFeedback, DialogueText, FieldGuide, PlayerName, QuestCelebration, ProgressionCards, EquipmentIcon, CardArtwork, DialogueFormat, GrowthAnalytics, FishingCatch, WorldTime, playDiagonalWipe, ChristmasPostcards) {

    var App = Class.extend({
        init: function () {
            this.growth = GrowthAnalytics;

            const urlParams = new URLSearchParams(window.location.search);
            const sessionId = urlParams.get('sessionId');
            if (sessionId === null || sessionId === undefined) {
                alert("No session id provided. Please go to the NFT picker page and select an NFT to play with.");
            }
            this.currentPage = 1;
            this.blinkInterval = null;
            this.previousState = null;
            this.isParchmentReady = true;
            this.ready = false;
            this.storage = new Storage(sessionId);
            this.sessionId = sessionId;
            this.watchNameInputInterval = setInterval(this.toggleButton.bind(this), 100);
            this.$playButton = $('.play');
            this.$playDiv = $('.play div');
            this.settings = new GameSettings(this);
            this.cooldownIntervals = [];
            this.cooldownMap = {};
            this.dynamicNFTIconURL = {};
            this.dynamicNFTData = {};
            this.timeOffset = 1000 * 60 * 15;
            this.inventoryToolTips = {};
            this.hideWindows();
            this.calculateTime();
        },

        calculateTime: function() {
            setInterval(() => this.updateClockDisplay(), 1000);
        },

        updateClockDisplay: function() {
            const minute = WorldTime.minuteOfDay(this.game?.getWorldTime() ?? this.timeOffset + performance.now());
            const time = String(Math.floor(minute / 60)).padStart(2, '0') + ':' + String(minute % 60).padStart(2, '0');
            $('#time').text(time);
            this.onClockDisplay?.(minute, time);
        },

        setGame: function (game) {
            this.fishingCatch?.destroy();
            this.fishingCatch = null;
            this.game = game;
            this.isMobile = this.game.renderer.mobile;
            this.isTablet = this.game.renderer.tablet;
            this.isDesktop = !(this.isMobile || this.isTablet);
            this.supportsWorkers = !!window.Worker;
            this.ready = true;
            this.progressionCards?.destroy();
            this.progressionCards = new ProgressionCards(this, game);
            this.game.sessionId = this.sessionId;
            this.socialChat = new SocialChat(this);
            this.eventBoard = new EventBoard(this);
            this.pointsStore = new PointsStore(this);
            this.christmasPostcards?.destroy();
            this.christmasPostcards = new ChristmasPostcards(game);
            if (!this.playerName && typeof PlayerName === 'function') this.playerName = new PlayerName(this);
            this.fieldGuide?.destroy();
            if (typeof FieldGuide === 'function') this.fieldGuide = new FieldGuide(this);
            this.consumableHud?.destroy();
            if (typeof ConsumableHud === 'function') {
                this.consumableHud = new ConsumableHud(this);
                this.refreshConsumableHud();
            }
        },

        center: function () {
            window.scrollTo(0, 1);
        },

        canStartGame: function () {
            if (this.isDesktop) {
                return (this.game && this.game.map && this.game.map.isLoaded);
            } else {
                return this.game;
            }
        },

        tryStartingGame: function (username, mapId, starting_callback) {
            var self = this,
                $play = this.$playButton;

            if (username !== '') {
                if (!this.ready || !this.canStartGame()) {
                    if (!this.isMobile) {
                        // on desktop and tablets, add a spinner to the play button
                        $play.addClass('loading');
                    }
                    this.$playDiv.unbind('click');
                    var watchCanStart = setInterval(function () {
                        if (self.game?.map?.loadError) {
                            clearInterval(watchCanStart);
                            $play.removeClass('loading');
                            return;
                        }
                        console.debug("waiting...");
                        if (self.canStartGame()) {
                            setTimeout(function () {
                                if (!self.isMobile) {
                                    $play.removeClass('loading');
                                }
                            }, 1500);
                            clearInterval(watchCanStart);
                            self.startGame(username, mapId, starting_callback);
                        }
                    }, 100);
                } else {
                    this.$playDiv.unbind('click');
                    this.startGame(username, mapId, starting_callback);
                }
            }
        },

        startGame: function (username, mapId, starting_callback) {
            var self = this;

            if (starting_callback) {
                starting_callback();
            }
            this.hideIntro(function () {
                if (!self.isDesktop) {
                    // On mobile and tablet we load the map after the player has clicked
                    // on the PLAY button instead of loading it in a web worker.
                    self.game.loadMap(mapId);
                }
                self.start(username);
            });
        },

        start: function (username) {
            var self = this,
                firstTimePlaying = !self.storage.hasAlreadyPlayed();

            if (username && !this.game.started) {

                let protocol = window.location.protocol;
                let host = window.location.hostname;
                let port = window.location.port;

                // Check if the port is not defined and assign default ports based on the protocol
                if (!port) {
                    if (protocol === 'http:') {
                        port = '8000';
                    } else if (protocol === 'https:') {
                        port = '443';
                    }
                }
                protocol = protocol.replace(":", "");
                this.game.setServerOptions(host, port, username, protocol);

                this.center();
                this.game.run(function () {
                    $('body').addClass('started');
                    self.clientUpdates?.completeRecovery?.();
                    if (firstTimePlaying || self.storage.f2p) {
                        self.toggleInstructions();
                    }
                    if (self.storage.f2p) {
                        setInterval(() => {
                            self.game.showNotification("F2P progress is not saved. Buy a premium Looper.");
                        }, 60000);
                    }
                });
            }
        },

        setMouseCoordinates: function (event) {
            var width = this.game.renderer.getWidth(),
                height = this.game.renderer.getHeight(),
                mouse = this.game.mouse,
                bounds = this.game.renderer.canvas.getBoundingClientRect();

            // Map viewport coordinates to canvas pixels, including CSS scaling and
            // borders. This also works when fullscreen has no transform applied.
            if (!bounds.width || !bounds.height) return;
            mouse.x = (event.clientX - bounds.left) * width / bounds.width;
            mouse.y = (event.clientY - bounds.top) * height / bounds.height;

            if (mouse.x <= 0) {
                mouse.x = 0;
            } else if (mouse.x >= width) {
                mouse.x = width - 1;
            }

            if (mouse.y <= 0) {
                mouse.y = 0;
            } else if (mouse.y >= height) {
                mouse.y = height - 1;
            }
        },

        initHealthBar: function () {
            this.healthBarFeedback?.dispose();
            this.healthBarFeedback = new HealthBarFeedback(document.getElementById('hitpoints'),
                document.getElementById('hitpoints-trail'));
            var scale = this.game.renderer.getScaleFactor(),
                healthMaxWidth = $("#healthbar").width() - (12 * scale);

            this.game.onPlayerHealthChange((hp, maxHp) => {
                const barWidth = maxHp > 0 ? Math.round(healthMaxWidth * Math.max(0, Math.min(1, hp / maxHp))) : 0;
                this.healthBarFeedback.update(barWidth, maxHp, this.settings.getReducedMotion());
            });

            this.game.onPlayerHurt(this.blinkHealthBar.bind(this));
        },

        blinkHealthBar: function () {
            var $hitpoints = $('#hitpoints');

            $hitpoints.addClass('white');
            setTimeout(function () {
                $hitpoints.removeClass('white');
            }, 500)
        },

        toggleButton: function () {
            var name = $('#parchment input').val(),
                $play = $('#createcharacter .play');

            if (name && name.length > 0) {
                $play.removeClass('disabled');
                $('#character').removeClass('disabled');
            } else {
                $play.addClass('disabled');
                $('#character').addClass('disabled');
            }
        },

        hideIntro: function (hidden_callback) {
            clearInterval(this.watchNameInputInterval);
            $('body').removeClass('intro');
            setTimeout(function () {
                $('body').addClass('game');
                hidden_callback();
            }, 1000);
        },

        isMapTransitionVisible: function () {
            return !!this.mapTransition && !this.mapTransition.overlay.hidden;
        },

        setMapTransition: function (active, message = 'Loading map…') {
            if (!active && !this.isMapTransitionVisible()) return;
            if (!this.mapTransition) {
                const overlay = document.createElement('div');
                overlay.id = 'map-transition';
                overlay.hidden = true;
                overlay.tabIndex = -1;
                overlay.setAttribute('role', 'dialog');
                overlay.setAttribute('aria-modal', 'true');
                overlay.setAttribute('aria-label', 'Map travel');
                overlay.setAttribute('aria-describedby', 'map-transition-status');
                const canvas = document.createElement('canvas');
                canvas.id = 'door-wipe';
                canvas.hidden = true;
                canvas.setAttribute('aria-hidden', 'true');
                document.getElementById('canvas').appendChild(canvas);
                const panel = document.createElement('div');
                panel.className = 'map-transition-panel';
                const status = document.createElement('p');
                status.id = 'map-transition-status';
                status.setAttribute('aria-atomic', 'true');
                const retry = document.createElement('button');
                retry.type = 'button';
                retry.textContent = 'Retry map travel';
                retry.hidden = true;
                const chooseCharacter = document.createElement('a');
                chooseCharacter.href = 'https://looperlands.io';
                chooseCharacter.textContent = 'Choose character';
                chooseCharacter.hidden = true;
                panel.appendChild(status);
                panel.appendChild(retry);
                panel.appendChild(chooseCharacter);
                overlay.appendChild(panel);
                overlay.addEventListener('click', event => event.stopPropagation());
                overlay.addEventListener('keydown', event => {
                    event.stopPropagation();
                    if (event.key === 'Tab') {
                        event.preventDefault();
                        const visibleControls = [retry, chooseCharacter].filter(control => !control.hidden);
                        const controls = visibleControls.length ? visibleControls : [overlay];
                        const index = controls.indexOf(document.activeElement);
                        const next = event.shiftKey ? (index <= 0 ? controls.length - 1 : index - 1) : (index + 1) % controls.length;
                        controls[next].focus({preventScroll: true});
                    }
                });
                document.body.appendChild(overlay);
                this.mapTransition = {overlay, canvas, panel, status, retry, chooseCharacter, container: document.getElementById('container')};
            }
            const transition = this.mapTransition;
            if (active) {
                const opening = transition.overlay.hidden;
                if (opening) {
                    transition.previousFocus = document.activeElement;
                    transition.previousInert = transition.container?.inert;
                }
                transition.status.setAttribute('role', 'status');
                transition.status.setAttribute('aria-live', 'polite');
                transition.status.textContent = message;
                transition.panel.hidden = !message;
                transition.overlay.setAttribute('data-loading', '');
                transition.retry.hidden = true;
                transition.chooseCharacter.hidden = true;
                transition.retry.onclick = null;
                transition.overlay.hidden = false;
                if (transition.container) {
                    transition.container.inert = true;
                    transition.container.setAttribute('aria-busy', 'true');
                }
                if (opening || document.activeElement === transition.retry || document.activeElement === transition.chooseCharacter) {
                    transition.overlay.focus({preventScroll: true});
                }
                if (opening) {
                    transition.canvas.hidden = false;
                    transition.covered = playDiagonalWipe(transition.canvas, this.game.renderer, false, this.settings.getReducedMotion());
                }
                return transition.covered;
            }

            transition.panel.hidden = true;
            return playDiagonalWipe(transition.canvas, this.game.renderer, true, this.settings.getReducedMotion()).then(() => {
                const restoreFocus = transition.overlay.contains(document.activeElement);
                transition.overlay.hidden = true;
                transition.canvas.hidden = true;
                transition.retry.onclick = null;
                if (transition.container) {
                    transition.container.inert = transition.previousInert || $('body').hasClass('death');
                    transition.container.removeAttribute('aria-busy');
                }
                if (restoreFocus && transition.previousFocus?.isConnected) transition.previousFocus.focus({preventScroll: true});
            });
        },

        showMapTransitionFailure: function (retryCallback, message = 'Could not load this map. Try again to continue.') {
            this.setMapTransition(true, message);
            const transition = this.mapTransition;
            transition.overlay.removeAttribute('data-loading');
            transition.status.setAttribute('role', 'alert');
            transition.status.setAttribute('aria-live', 'assertive');
            transition.chooseCharacter.hidden = false;
            if (typeof retryCallback === 'function') {
                transition.retry.hidden = false;
                transition.retry.onclick = () => {
                    this.setMapTransition(true);
                    retryCallback();
                };
                transition.retry.focus({preventScroll: true});
            } else {
                transition.chooseCharacter.focus({preventScroll: true});
            }
        },

        showChat: function () {
            if (this.game.started) {
                $('#chatbox').addClass('active');
                $('#chatinput').show().focus();
                this.resizeChatInput();
                $('#chatbutton').addClass('active');
                this.socialChat?.open();
            }
        },

        hideChat: function () {
            if (this.game.started) {
                $('#chatbox').removeClass('active');
                $('#chatinput').blur();
                $('#chatbutton').removeClass('active');
                this.socialChat?.close();
                this.game.destroyBubble("global");

                $('#emoteMenu').removeClass('active');
                $('#emoteMenuToggle').removeClass('active').attr('aria-expanded', 'false');
            }
        },

        sendChatMessage: function () {
            if (this.socialChat) {
                this.socialChat.send();
                return;
            }
            const chatInput = $('#chatinput');
            const message = chatInput.val();
            if (message.trim().length && this.game.player) {
                this.game.say(message);
                chatInput.val('');
                this.resizeChatInput();
            }
            this.hideChat();
            $('#foreground').focus();
        },

        handleChatKeyboardInput: function (event) {
            // Keep chat keystrokes out of the document's game shortcuts.
            event.stopPropagation();
            if (event.isComposing || event.originalEvent?.isComposing || event.which === 229) {
                return;
            }
            if (event.which === 13 && !event.shiftKey) {
                event.preventDefault();
                this.sendChatMessage();
            } else if (event.which === 27) {
                event.preventDefault();
                this.hideChat();
            }
        },

        resizeChatInput: function () {
            const input = document.getElementById('chatinput');
            if (!input) {
                return;
            }
            const lineHeight = parseFloat(window.getComputedStyle(input).lineHeight);
            const maxHeight = Math.max(lineHeight, Math.min(lineHeight * 6, window.innerHeight * 0.28));
            input.style.height = '0px';
            const height = Math.min(maxHeight, Math.max(lineHeight, input.scrollHeight));
            input.style.height = height + 'px';
            input.style.overflowY = input.scrollHeight > height ? 'auto' : 'hidden';

            const frame = document.getElementById('chatbox');
            const container = document.getElementById('canvasborder');
            if (frame && container) {
                container.style.setProperty('--chat-composer-height', frame.offsetHeight + 'px');
            }
        },


        toggleInstructions: function () {
            if ($('#achievements').hasClass('active')) {
                this.toggleAchievements();
                $('#achievementsbutton').removeClass('active');
            }
            $('#instructions').toggleClass('active');
        },

        toggleAchievements: function () {
            if (this.fieldGuide) {
                if (this.fieldGuide.opened && this.fieldGuide.view !== 'quests') this.fieldGuide.switchView('quests');
                else if (this.fieldGuide.opened) this.fieldGuide.close();
                else this.fieldGuide.open('quests');
                return;
            }
            if ($('#instructions').hasClass('active')) {
                this.toggleInstructions();
                $('#inventorybutton').removeClass('active');
            }

            if ($('body').hasClass('inventory')) {
                this.hideInventory();
            }
            if($('body').hasClass('settings')) {
                this.closeSettings();
            }

            this.resetPage();
            $('#achievements').toggleClass('active');
            if ($('#achievements').hasClass('active')) {
                this.currentPage = 1;
                this.game.initAchievements()
            }
        },

        showNewQuestPopup(quest) {
            let newQuestPopup = $('#new-achievement-popup');
            newQuestPopup.find('#new-achievement-name').text(quest.name);

            let questText = quest.longText ?? (_.isArray(quest.startText) ? quest.startText.join("<br/>") : quest.startText)
            newQuestPopup.find('#new-achievement-text').html(questText);
            DialogueText.presentInstant(newQuestPopup.find('#new-achievement-text')[0]);
            newQuestPopup.scrollTop(0);

            let eventTypeText = "";
            if(quest.type === "KILL_MOB") {
                eventTypeText = "Kill ";
            }
            else if(quest.type === "LOOT_ITEM") {
                eventTypeText = "Loot ";
            }

            newQuestPopup.removeClass("hidden");
        },

        showChoicesPopup(npcId, dialogue) {
            let self = this;
            let playerChoicePopup = $('#dialogue-popup');
            this.dialogueText?.cancel();
            if (!playerChoicePopup.hasClass('active')) this.previousDialogueFocus = document.activeElement;
            const npc = this.game.getEntityById?.(npcId);
            playerChoicePopup.find('#dialogue-speaker').text(npc?.name || 'Conversation');
            playerChoicePopup.attr({'aria-hidden': 'false', 'aria-label': npc?.name ? 'Conversation with ' + npc.name : 'Conversation'});
            let avatarDiv = playerChoicePopup.find('#avatar');
            const setPortraitFrames = (rest, talking) => {
                avatarDiv[0].style.setProperty('--dialogue-rest-position', rest);
                avatarDiv[0].style.setProperty('--dialogue-talking-position', talking);
            };
            const sprite = npc?.normalSprite;
            const spriteScale = sprite?.width > 0 && sprite?.height > 0 ? 60 / Math.max(sprite.width, sprite.height) : 0;
            
            // Enable avatar if provided otherwise reset
            if (dialogue.custom_css && dialogue.custom_css.avatar) {
                avatarDiv.css({
                    display: 'block',
                    "background-image": dialogue.custom_css.avatar,
                    "background-position": dialogue.custom_css.background_position || '',
                    "background-size": dialogue.custom_css.background_size || '',
                });
                setPortraitFrames(dialogue.custom_css.background_position || '0px 0px',
                    dialogue.custom_css.talking_background_position || dialogue.custom_css.background_position || '0px 0px');
            } else if (spriteScale && sprite.image?.src) {
                const row = sprite.animationData?.idle_down?.row || 0;
                avatarDiv.css({
                    display: 'block',
                    'background-image': 'url("' + sprite.image.src + '")',
                    'background-position': '0px ' + (-row * sprite.height * spriteScale) + 'px',
                    'background-size': (sprite.image.width / (sprite.scale || 1) * spriteScale) + 'px ' + (sprite.image.height / (sprite.scale || 1) * spriteScale) + 'px'
                });
                setPortraitFrames('0px ' + (-row * sprite.height * spriteScale) + 'px',
                    (sprite.animationData?.idle_down?.length > 1 ? -sprite.width * spriteScale : 0) + 'px ' + (-row * sprite.height * spriteScale) + 'px');
            } else {
                avatarDiv.css({
                    display: 'none', 
                    "background-image": '',
                    "background-position": '',
                    "background-size": ''
                });
            }

            // Set or Reset inline styles
            playerChoicePopup.css({
                width: dialogue.custom_css?.width || '',
                left: dialogue.custom_css?.left || '',
                height: dialogue.custom_css?.height || '',
                top: dialogue.custom_css?.top || ''
            });
            
            const question = playerChoicePopup.find('#question');
            question.html(Array.isArray(dialogue.text) ? dialogue.text.join('<br><br>') : dialogue.text);
            playerChoicePopup.find('#choices').empty();

            for (let i = 0; i < dialogue.options.length; i++) {
                let option = dialogue.options[i];

                let choice = $('<button type="button" class="choice" disabled></button>').html(option.text);
                DialogueText.presentInstant(choice[0]);
                choice.click((e) => {
                    this.closeChoicesPopup();
                    this.game.makeChoice(npcId, option.goto);

                    setTimeout(self.initResourcesDisplay.bind(self), 1000);
                    setTimeout(self.initResourcesDisplay.bind(self), 10000);

                    e.stopImmediatePropagation();
                    e.preventDefault();
                });
                if (i === 0) choice.addClass('selected');
                playerChoicePopup.find('#choices').append(choice);
            }
            playerChoicePopup.scrollTop(0);
            playerChoicePopup.removeClass("hidden").addClass('active');
            const reveal = playerChoicePopup.find('#dialogue-reveal').prop('hidden', false);
            playerChoicePopup.find('#dialogue-ready').prop('hidden', true);
            this.dialogueText = new DialogueText(question[0], {
                onSpeaking: speaking => avatarDiv.toggleClass('dialogue-speaking', speaking),
                onComplete: () => {
                    playerChoicePopup.find('.choice').prop('disabled', false);
                    const wasFocused = document.activeElement === reveal[0];
                    reveal.prop('hidden', true);
                    playerChoicePopup.find('#dialogue-ready').prop('hidden', false);
                    if (wasFocused) playerChoicePopup.find('.choice.selected').focus();
                }
            });
            reveal.off('click.dialogue').on('click.dialogue', event => {
                this.dialogueText.finish();
                event.preventDefault(); event.stopImmediatePropagation();
            });
            question.off('click.dialogue').on('click.dialogue', event => {
                if (this.dialogueText.isTyping) {
                    this.dialogueText.finish();
                    event.preventDefault(); event.stopImmediatePropagation();
                }
            });
            playerChoicePopup.off('keydown.dialogue').on('keydown.dialogue', event => {
                if (event.key !== 'Tab') return;
                const controls = playerChoicePopup.find('button:enabled:visible, a:visible');
                const first = controls[0], last = controls[controls.length - 1];
                if (event.shiftKey && (document.activeElement === first || document.activeElement === playerChoicePopup[0])) { last?.focus(); event.preventDefault(); }
                else if (!event.shiftKey && document.activeElement === last) { first?.focus(); event.preventDefault(); }
            });
            if (this.dialogueText.isTyping) playerChoicePopup.attr('tabindex', '-1').focus();
            else playerChoicePopup.find('.choice.selected').focus();
            playerChoicePopup.find('#close-dialogue-popup').off('click.dialogue').on('click.dialogue', function(e) {
                self.closeChoicesPopup();
                e.preventDefault();
                e.stopImmediatePropagation();
            });
        },

        showSelectionPopup(header, options) {
            let self = this;
            let selectionPopup = $('#selection-popup');

            selectionPopup.find('#selection-header').html(header);
            selectionPopup.find('#selection-choices').empty();

            for (let i = 0; i < options.length; i++) {
                let option = options[i];

                let choiceHtml = '';
                if (option.image) {
                    choiceHtml += `<div class="image-frame panelBorder"><div class="image-viewport"><img class="image" src="${option.image}" /></div></div>`;
                }

                if (option.title) {
                    choiceHtml += `<div class="body">${option.title}</div>`;
                }

                if (option.count !== undefined) {
                    choiceHtml += `<div class="count">${option.count}</div>`;
                }

                if (option.footer) {
                    choiceHtml += `<div class="footer">${option.footer}</div>`;
                }

                let choice = $('<div class="option"></div>').html(choiceHtml);
                if (option.description) {
                    $('<div class="description"></div>').text(option.description).insertAfter(choice.find('.body'));
                }
                const configureSelectionImage = function () {
                    const image = this;
                    const frameSize = image.naturalHeight;
                    const frameCount = frameSize > 0 ? Math.round(image.naturalWidth / frameSize) : 1;
                    if (frameCount > 1) {
                        $(image).parent()
                            .addClass('animated-strip')
                            .css({
                                '--selection-frame-count': frameCount,
                                '--selection-strip-distance': '-' + (48 * (frameCount - 1)) + 'px',
                                '--selection-strip-steps': frameCount - 1,
                                '--selection-strip-duration': Math.max(600, frameCount * 220) + 'ms',
                            });
                    }
                };
                choice.find('.image').on('load', configureSelectionImage).each(function () {
                    if (this.complete) {
                        configureSelectionImage.call(this);
                    }
                });

                if(!option.disabled) {
                    choice.click((e) => {
                        this.closeSelectionPopup();
                        option.callback(option.value)

                        e.stopImmediatePropagation();
                        e.preventDefault();
                    });
                } else {
                    choice.addClass('disabled');
                }

                selectionPopup.find('#selection-choices').append(choice);
            }
            selectionPopup.scrollTop(0);
            selectionPopup.removeClass("hidden").addClass('active');
            selectionPopup.find('#close-selection-popup').click(function(e) {
                self.closeSelectionPopup();
                e.preventDefault();
                e.stopImmediatePropagation();
            });
        },

        closeSelectionPopup() {
            let selectionPopup = $('#selection-popup');
            selectionPopup.addClass('hidden').removeClass('active');
        },

        closeChoicesPopup() {
            this.dialogueText?.cancel();
            this.game?.conversationHold?.stop();
            let playerChoicePopup = $('#dialogue-popup');
            playerChoicePopup.addClass('hidden').removeClass('active');
            document.getElementById('dialogue-popup')?.setAttribute('aria-hidden', 'true');
            this.previousDialogueFocus?.focus?.();
            this.previousDialogueFocus = null;
        },

        handleChoiceKeyboardInput(event) {
            if (!['w', 's', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Enter', 'e', ' ', 'Escape'].includes(event.key)) return;
            if (event.repeat && ['Enter', 'e', ' '].includes(event.key)) {
                event.stopImmediatePropagation(); event.preventDefault();
                return;
            }
            if (this.dialogueText?.isTyping && event.key !== 'Escape') {
                if (['Enter', 'e', ' '].includes(event.key)) this.dialogueText.finish();
                event.stopImmediatePropagation(); event.preventDefault();
                return;
            }
            // on W or up arrow, select the previous choice, on no selected choice, select the last choice
            // on S or down arrow, select the next choice, on no selected choice, select the first choice
            // on Enter, make selected choice
            // on ESC close the dialogue popup
            let choices = $('#choices').children();
            let selectedIndex = -1;
            let selectedChoice = null;
            for (let i = 0; i < choices.length; i++) {
                if (choices[i].classList.contains('selected')) {
                    selectedIndex = i;
                    selectedChoice = choices[i];
                    break;
                }
            }

            switch (event.key) {
                case 'w':
                case 'ArrowUp':
                case 'ArrowLeft':
                    selectedIndex = selectedIndex - 1;
                    if (selectedIndex < 0) {
                        selectedIndex = choices.length - 1;
                    }
                    break;
                case 's':
                case 'ArrowDown':
                case 'ArrowRight':
                    selectedIndex = selectedIndex + 1;
                    if (selectedIndex >= choices.length) {
                        selectedIndex = 0;
                    }
                    break;
                case 'Enter':
                case 'e':
                case ' ':
                    if(selectedChoice !== null) {
                        selectedChoice.click();
                    }
                    break;
                case 'Escape':
                    this.closeChoicesPopup();
                    break;
            }

            $('#choices .selected').removeClass('selected');
            $(choices[selectedIndex]).addClass('selected');
            if (event.key !== 'Escape') choices[selectedIndex]?.focus?.();

            event.stopImmediatePropagation();
            event.preventDefault();
        },

        handleSelectionKeyboardInput(event) {
            // on W or up arrow, select the previous choice, on no selected choice, select the last choice
            // on S or down arrow, select the next choice, on no selected choice, select the first choice
            // on Enter, make selected choice
            // on ESC close the dialogue popup
            let choices = $('#selection-choices').children();
            let selectedIndex = -1;
            let selectedChoice = null;
            for (let i = 0; i < choices.length; i++) {
                if (choices[i].classList.contains('selected')) {
                    selectedIndex = i;
                    selectedChoice = choices[i];
                    break;
                }
            }

            switch (event.key) {
                case 'w':
                case 'ArrowUp':
                case 'ArrowLeft':
                    selectedIndex = selectedIndex - 1;
                    if (selectedIndex < 0) {
                        selectedIndex = choices.length - 1;
                    }
                    break;
                case 's':
                case 'ArrowDown':
                case 'ArrowRight':
                    selectedIndex = selectedIndex + 1;
                    if (selectedIndex >= choices.length) {
                        selectedIndex = 0;
                    }
                    break;
                case 'Enter':
                case 'e':
                    if(selectedChoice !== null) {
                        selectedChoice.click();
                    }
                    break;
                case 'Escape':
                    this.closeChoicesPopup();
                    break;
            }

            $('#selection-choices .selected').removeClass('selected');
            $(choices[selectedIndex]).addClass('selected');

            event.stopImmediatePropagation();
            event.preventDefault();
        },

        resetPage: function () {
            var self = this,
                $achievements = $('#achievements');

            if ($achievements.hasClass('active')) {
                $achievements.bind(TRANSITIONEND, function () {
                    $('#lists').css({left: 0});
                    self.currentPage = 1;
                    $achievements.unbind(TRANSITIONEND);
                });
            }
        },

        initEquipmentIcons: function () {
            if (!this.game.player) {
                return;
            }

            const scale = this.game.renderer.getScaleFactor();
            const getIconPath = (spriteName) => {
                    let url = this.dynamicNFTIconURL[spriteName];
                    if (url !== undefined) {
                        return url;
                    } else {
                        return 'img/' + scale + '/item-' + spriteName + '.png';
                    }
                },
                weapon = this.game.player.getWeaponName(),
                armor = this.game.player.getSpriteName(),
                weaponPath = getIconPath(weapon);

            let armorPath;
            if (this.game.player.dynamicArmorNFTData !== undefined) {
                const { tokenHash } = this.game.player.dynamicArmorNFTData;
                armorPath = `https://looperlands.sfo3.digitaloceanspaces.com/assets/looper/3/${tokenHash}.png`;
            } else {
                armorPath = 'img/3/' + armor + '.png';
            }

            const weaponElement = document.getElementById('weapon'), iconRequest = {};
            this.equipmentIconRequest = iconRequest; CardArtwork.cancel(weaponElement);
            if (Types.isRangedWeapon(Types.getKindFromString(weapon))) {
                CardArtwork.render(weaponElement, CardArtwork.sources(this.game, this, 'weapon'), null, {slot: true});
            } else {
                const completeIcon = EquipmentIcon.get(weapon, scale);
                let preloaderImg = document.createElement("img");

                preloaderImg.onerror = () => {
                    if (this.equipmentIconRequest !== iconRequest) return;
                    preloaderImg.onerror = undefined;
                    const spriteWeaponPath = 'img/1/' + weapon + '.png';
                    $('#weapon').css({
                        'background-image': 'url("' + spriteWeaponPath + '")',
                        'background-size': 'initial',
                        'background-position': '-5px -402px'
                    });
                }
                preloaderImg.addEventListener('load', (event) => {
                    if (this.equipmentIconRequest !== iconRequest) return;
                    $('#weapon').css(completeIcon?.style || {
                        'background-image': 'url("' + weaponPath + '")',
                        'background-size': 'cover',
                        'background-position': '0 0'
                    });

                    preloaderImg = null;
                });
                preloaderImg.src = weaponPath;
            }

            if (armor !== 'firefox') {
                if (scale === 2) {
                    $('#armor').css('background-image', 'url("' + armorPath + '")').css('object-fit', 'cover').css('background-position', '-4px -311px');
                } else if (scale === 3) {
                    $("#armor").css('background-image', 'url("' + armorPath + '")').css('background-position', '-8px -468px'); //was -4px -408px, but new edit uses the idle frame 1 instead of walk frame 1
                }
            }
        },

        hideWindows: function () {
            this.pointsStore?.close();
            this.fieldGuide?.close();
            if ($('#achievements').hasClass('active')) {
                this.toggleAchievements();
                $('#achievementsbutton').removeClass('active');
            }
            if ($('#instructions').hasClass('active')) {
                this.toggleInstructions();
                $('#inventorybutton').removeClass('active');
            }
            if ($('body').hasClass('credits')) {
                this.closeInGameCredits();
            }
            if ($('body').hasClass('inventory')) {
                this.hideInventory();
            }
            if ($('body').hasClass('settings')) {
                this.closeSettings();
            }

            $('#new-achievement-popup').addClass('hidden')
            $('#shop-popup').addClass('hidden')
            $('#shop-confirmation').removeClass('visible').addClass('hidden');
            $("#keyboardCommands").hide();
            $("#gamepadCommands").hide();
            $("#announcement").hide();
            $("#playerClassSelection").hide();
            $("#avatarStats").hide();
            $("#miniMap").hide();
        },

        showLevelUpNotification: function (upgrades) {
            if (this.progressionCards) upgrades = upgrades.filter(upgrade => !['Avatar', 'Weapon', 'Tool'].includes(upgrade.label));
            if (!upgrades.length) return;
            const notification = $('#levelup-notification');
            clearTimeout(this.levelUpNotificationTimeout);
            // Keep simultaneous upgrades readable in a single compact notification.
            this.levelUpNotices = this.levelUpNotices || new Map();
            for (const upgrade of upgrades) this.levelUpNotices.set(upgrade.label, upgrade);
            notification.empty();
            $('<div class="levelup-title">').text('LEVEL UP').appendTo(notification);
            for (const upgrade of this.levelUpNotices.values()) {
                $('<div class="levelup-asset">').text(upgrade.label + ' · ' + upgrade.level).appendTo(notification);
            }
            notification.addClass('active');
            this.levelUpNotificationTimeout = setTimeout(() => {
                notification.removeClass('active');
                this.levelUpNotices.clear();
            }, 3200);
        },

        showEvolutionNotification: function (appearance, anticipating = false) {
            const notification = $('#evolution-notification');
            this.hideEvolutionNotification();
            notification.empty();
            $('<div class="evolution-eyebrow">').text(anticipating ? 'A NEW FORM AWAKENS' : 'EVOLUTION COMPLETE').appendTo(notification);
            $('<div class="evolution-title">').text(anticipating ? 'EVOLVING...' : 'EVOLVED!').appendTo(notification);
            const body = $('<div class="evolution-body">').appendTo(notification);
            if (!anticipating) {
                body.addClass('has-portrait');
                const art = $('<div class="evolution-art">').appendTo(body);
                $('<span class="evolution-pedestal" aria-hidden="true">').appendTo(art);
                const portrait = $('<span class="evolution-sprite" role="img" aria-label="Evolved avatar">').appendTo(art)[0];
                const status = $('<span class="evolution-art-status">').appendTo(art)[0];
                this.evolutionPortrait = portrait;
                // Reveal the displayed form, never a fallback to the original avatar.
                CardArtwork.render(portrait, CardArtwork.sources(this.game, this, 'avatar').slice(0, 1), status, {slot: true});
            }
            const copy = $('<div class="evolution-copy">').appendTo(body);
            $('<div class="evolution-detail">').text('Level ' + appearance.evolutionLevel + ' evolution' + (anticipating ? '' : ' unlocked')).appendTo(copy);
            $('<div class="evolution-note">').text(anticipating ? 'Your new form is awakening. Keep moving — your adventure continues.'
                : 'Your journey continues in a powerful new form.').appendTo(copy);
            notification.toggleClass('reduced-motion', this.settings?.getReducedMotion?.() === true).addClass('active');
            this.evolutionNotificationTimeout = setTimeout(() => this.hideEvolutionNotification(), anticipating ? 10000 : 8000);
        },

        hideEvolutionNotification: function () {
            clearTimeout(this.evolutionNotificationTimeout);
            if (this.evolutionPortrait) CardArtwork.cancel(this.evolutionPortrait);
            this.evolutionPortrait = null;
            $('#evolution-notification').removeClass('active');
        },

        updateWeaponAppearanceNotice: function () {
            const notice = document.getElementById('weapon-appearance-notice');
            if (notice) notice.hidden = this.game.player.canHoldWeapon !== false;
        },

        showAchievementNotification: function (questName, endText, xpReward, medal, reward) {
            this.showRewardCelebration({questName, endText, xpReward, medal, reward});
        },

        showRewardCelebration: function (notice) {
            if (!this.questCelebration) this.questCelebration = new QuestCelebration(this);
            this.questCelebration.show(notice);
        },

        displayUnlockedAchievement: function (id) {
            var $achievement = $('#achievements li.achievement' + id);

            var achievement = this.game.getAchievementById(id);
            if (achievement && achievement.hidden) {
                this.setAchievementData($achievement, achievement.name, achievement.desc);
            }
            $achievement.addClass('unlocked');
        },

        unlockAchievement: function (questName, endText, xpReward, medal, reward) {
            this.showAchievementNotification(questName, endText, xpReward, medal, reward);
        },

        initAchievementList: function (achievements) {
            var self = this,
                $lists = $('#lists'),
                $page = $('#page-tmpl'),
                $achievement = $('#achievement-tmpl'),
                page = 0,
                count = 0,
                $p = null;

            $('#achievements #lists').text('');

            let reversed_achievements = Object.values(achievements).reverse()
            _.each(reversed_achievements, function (achievement) {
                count++;

                var $a = $achievement.clone();
                $a.removeAttr('id');
                $a.addClass('achievement' + achievement.medal);
                $a.addClass('panelBorder');
                $a.click(function() {
                    $a.closest('ul').addClass('hidden');
                    self.openAchievement(achievement)
                })

                if (achievement.status === 'COMPLETED') {
                    $a.addClass('unlocked');
                }
                if (!achievement.hidden) {
                    if (achievement.progressCount !== undefined && achievement.amount !== undefined) {
                        achievement.name = achievement.progressCount + "/" + achievement.amount + " " + achievement.name;
                    }
                    self.setAchievementData($a, achievement.name, achievement.desc);
                }
                $a.show();

                if ((count - 1) % 4 === 0) {
                    page++;
                    $p = $page.clone();
                    $p.attr('id', 'page' + page);
                    $p.show();
                    $lists.append($p);
                }

                $p.append($a);
            });

            let totalAchievements = $('#achievements').find('li').length;
            $('#total-achievements').text(totalAchievements);
            if (totalAchievements <= 4) {
                $('#achievements #previous').hide();
                $('#achievements #next').hide();
            } else {
                $('#achievements #previous').show();
                $('#achievements #next').show();
            }

            $('#close-achievement-details').click(function() {
                $('#achievement-details').addClass('hidden');
                $('#achievements #lists ul').removeClass('hidden');
            });

            $('#close-new-achievement').click(function(e) {
                $('#new-achievement-popup').addClass('hidden');
                e.preventDefault();
                e.stopImmediatePropagation();
            });
        },

        initUnlockedAchievements: function (ids) {
            var self = this;

            _.each(ids, function (id) {
                self.displayUnlockedAchievement(id);
            });
            $('#unlocked-achievements').text(ids.length);
        },

        openAchievement: function (achievement) {
            let details = $('#achievement-details');

            details.find('#achievement-details-name').text(achievement.name);

            let questText = achievement.longDesc ?? achievement.desc;
            if(_.isArray(questText)) {
                questText = questText.join("<br/>");
            }
            details.find('#achievement-details-text').html(questText);
            DialogueText.presentInstant(details.find('#achievement-details-text')[0]);
            if (achievement.status === 'COMPLETED') {
                details.find('#achievement-details-status').text(achievement.status);
            } else {
                details.find('#achievement-details-status').text(achievement.progressCount + "/" + achievement.amount);
            }
            details.find('#achievement-details-level-number').text(achievement.level);

            let eventTypeText = "";
            if(achievement.type === "KILL_MOB") {
                eventTypeText = "Kill ";
            }
            else if(achievement.type === "LOOT_ITEM") {
                eventTypeText = "Loot ";
            }
            details.find('#achievement-details-objective-type').text(eventTypeText);
            details.find('#achievement-details-objective-amount').text(achievement.amount);
            details.find('#achievement-details-objective-target').text(achievement.targetName);

            details.removeClass('achievement1');
            details.removeClass('achievement2');
            details.removeClass('achievement3');
            details.removeClass('achievement4');
            details.removeClass('achievement5');
            details.removeClass('achievement6');
            details.removeClass('achievement7');
            details.removeClass('achievement8');
            details.removeClass('achievement9');
            details.removeClass('achievement10');
            details.removeClass('achievement11');
            details.removeClass('achievement12');
            details.removeClass('achievement13');
            details.removeClass('achievement14');
            details.removeClass('achievement15');
            details.removeClass('achievement16');
            details.removeClass('achievement17');
            details.removeClass('achievement18');
            details.removeClass('achievement19');
            details.removeClass('achievement20');

            details.addClass('achievement' + achievement.medal);
            if (achievement.status === 'COMPLETED') {
                details.addClass('unlocked');
            }

            details.removeClass('hidden');
        },

        setAchievementData: function ($el, name, desc) {
            $el.find('.achievement-name').html(name);

            if(_.isArray(desc)) {
                desc = desc.join(" ");
            }
            const plain = document.createElement('div');
            DialogueFormat.append(plain, desc);
            desc = plain.textContent;
            const maxDescriptionLength = 50;
            if (desc.length > maxDescriptionLength) {
                desc = desc.substring(0, maxDescriptionLength) + "...";
            }
            $el.find('.achievement-description').text(desc);
            $el.find('.achievement-description').attr('title', desc);
        },

        showDeath: function (message) {
            const local = ['127.0.0.1', 'localhost', '[::1]'].includes(window.location.hostname);
            this.hideWindows();
            this.hideChat();
            this.closeChoicesPopup();
            $('#container, #intro').prop('inert', true);
            $('#death-title').text(message ? 'Connection lost' : 'You fell');
            $('#death-description').text(message || 'Take a breath. Your adventure continues.');
            $('#death-status').text(message ? (local ? 'Return to local setup to try again.' : 'Choose your character to reconnect.') : 'Return to your last checkpoint.');
            $('#death a').attr('href', local ? '/' : 'https://looperlands.io').text(local ? 'Local setup' : 'Character selection');
            $('#respawn').prop('hidden', !!message).prop('disabled', false).text('Revive');
            $('#death').removeClass('reviving')
                .attr('aria-hidden', 'false').prop('inert', false).attr('aria-busy', 'false');
            $('body').removeClass('credits').addClass('death');
            if (message) document.querySelector('#death a').focus({preventScroll: true});
            else document.getElementById('respawn').focus({preventScroll: true});
        },

        setReviving: function () {
            $('#respawn').prop('disabled', true).text('Reviving…');
            $('#death').addClass('reviving').attr('aria-busy', 'true');
            $('#death-status').text('Returning to your checkpoint…');
        },

        showReviveFailure: function () {
            this.showDeath('Revive did not finish. Choose your character to reconnect.');
            $('#death-title').text('Revive interrupted');
        },

        hideDeath: function () {
            $('#intro').prop('inert', false);
            $('#container').prop('inert', this.isMapTransitionVisible());
            $('#death').attr('aria-hidden', 'true').prop('inert', true).attr('aria-busy', 'false');
            document.getElementById('respawn').blur();
            $('body').removeClass('death');
        },

        toggleCredits: function () {
            $('body').removeClass('death');
            var currentState = $('#parchment').attr('class');

            if (this.game.started) {
                $('#parchment').removeClass().addClass('credits');

                $('body').toggleClass('credits');
                /*
                if(!this.game.player) {
                    $('body').toggleClass('death');
                }
                */
                if ($('body').hasClass('inventory')) {
                    this.hideInventory();
                    $('#inventorybutton').removeClass('active');
                }
            } else {
                if (currentState !== 'animate') {
                    if (currentState === 'credits') {
                        this.animateParchment(currentState, this.previousState);
                    } else {
                        this.animateParchment(currentState, 'credits');
                        this.previousState = currentState;
                    }
                }
            }
        },

        isInventoryVisible: false,

        toggleInventory: function () {
            if (this.isInventoryVisible) {
                this.hideInventory();
            } else {
                this.showInventory();
            }
        },

        showInventory: function () {
            _this = this;

            let inventoryQuery = "/session/" + _this.storage.sessionId + "/inventory";
            let weaponInventory = [],
                specialInventory = [],
                consumablesInventory = {},
                botsInventory = [];

            axios.get(inventoryQuery).then(function(response) {
                _this.hideWindows();
                _this.isInventoryVisible = true;
                _this.inventoryToolTips = {};
                if (response.data){
                    weaponInventory = response.data.inventory;
                    specialInventory = response.data.special;
                    consumablesInventory = response.data.items;
                    botsInventory = response.data.bots;
                }

                const getItemURL = (item) => {
                    let url;
                    if (item.dynamicNFTData !== undefined) {
                        const spriteName = loadAssetSprites(item.dynamicNFTData, _this.game);

                        url = setDynamicNFTIconURL(item.dynamicNFTData, _this, spriteName);
                        _this.dynamicNFTData[spriteName] = item.dynamicNFTData;
                    } else {
                        url = "img/3/item-" + item.nftId + ".png";
                    }
                    item.imageURL = url;
                    return url;
                }

                let hasConsumable = false;
                const getInventoryItemHTML = (item) => {
                    let html = "";
                    if (consumablesInventory[item].cooldown) {
                        _this.cooldownMap[item] = consumablesInventory[item].cooldown;
                    }

                    let description = consumablesInventory[item].description;
                    let effectDescription = consumablesInventory[item].effect;
                    if (description || effectDescription) {
                        _this.inventoryToolTips[item] = {
                            header: description,
                            footer: effectDescription,
                        }
                    }

                    if (consumablesInventory[item].consumable) hasConsumable = true;
                    let cursor = consumablesInventory[item].consumable ? "pointer"
                        : Types.isTool(Number(item)) ? "default" : "not-allowed";
                    let draggable = consumablesInventory[item].consumable ? "true" : "false";
                    html += "<div id='item_" + item + "' class='item panelBorder " + (consumablesInventory[item].consumable ? 'consumable' : '') + "' draggable='" + draggable + "' data-item='" + item + "'>";
                    html += "<img id='" + item + "' draggable='false' style='width: 32px; height: 32px; object-fit: cover; object-position: 100% 0; cursor: " + cursor + ";' src='img/3/" + consumablesInventory[item].image + ".png' />";
                    html += "<div class='timer' id='timer_" + item + "'></div>";
                    html += "<p class='itemCount' id='count_" + item + "'>" + consumablesInventory[item].qty + "</p>"
                    html += "</div>";
                    return html;
                };

                let inventoryHtml = "";
                let columns = 0;

                inventoryHtml += "<div class='inventorySection' id='inventory-weapons'><div class='inventoryTitle'>Weapons</div>";
                inventoryHtml += "<div class='inventorySectionItems'>";
                inventoryHtml += "<p id='weapon-appearance-notice' class='weapon-appearance-notice' role='note'" +
                    (_this.game.player.canHoldWeapon === false ? "" : " hidden") + ">This form has built-in attacks and cannot display a held weapon. Keep a weapon selected: it still determines damage and traits, and earns XP.</p>";
                columns++;
                weaponInventory.forEach(function(item) {
                    let url = getItemURL(item);
                    let normalURL = url.replace("/3/", "/2/");
                    // error url is used to display ranged weapons
                    let errorURL = url.replace("/3/", "/1/").replace("item-", "");
                    if (item.dynamicNFTData?.assetType === "ranged_weapon") {
                        normalURL = "-1"; //cause error;
                    }
                    _this.inventoryToolTips[item.nftId] = {
                        header: 'Level ' + item.level,
                        body: item.name,
                        footer: item.trait,
                    };
                    imgTag = "<div class='item panelBorder' id='item_" + item.nftId + "'>" +
                        "<img id='" + item.nftId + "' style='width: 32px; height: 32px; object-fit: none; object-position: 0 4px; cursor: pointer;' src='"+ normalURL +"' onerror='this.onerror=null;this.src=\""+ errorURL + "\"; $(this).css({objectPosition: \"0 -400px\"});' />" +
                        "</div>";
                    inventoryHtml += imgTag;
                });
                inventoryHtml += "</div></div>";

                columns++;
                inventoryHtml += "<div class='inventorySection' id='inventory-tools'><div class='inventoryTitle'>Tools</div>";
                inventoryHtml += "<div class='inventorySectionItems'>"

                specialInventory.forEach(function(item) {
                    const itemURL = getItemURL(item);

                    _this.inventoryToolTips[item.nftId] = {
                        header: 'Level ' + item.level,
                        body: item.name,
                        footer: item.trait,
                    };

                    inventoryHtml += "<div class='item panelBorder' id='item_" + item.nftId + "'>" +
                    "<img id='" + item.nftId + "' style='width: 32px; height: 32px; object-fit: cover; cursor: pointer; object-position: 100% 0;' src='"+itemURL+"' /></div>";
                });
                Object.keys(consumablesInventory).forEach(item => {
                    if (Types.isTool(Number(item)) && consumablesInventory[item].qty > 0) {
                        inventoryHtml += getInventoryItemHTML(item);
                    }
                });
                inventoryHtml += "</div></div>";


                let itemHtml = "<div class='inventorySection' id='inventory-items'><div class='inventoryTitle'>Items</div>";
                itemHtml += "<div class='inventorySectionItems'>"
                let hasItem = false;

                Object.keys(consumablesInventory).forEach(item => {
                    if ((Types.isResource(Number(item)) && !consumablesInventory[item].consumable) || Types.isTool(Number(item))) {
                        return;
                    }
                    hasItem = true;

                    itemHtml += getInventoryItemHTML(item);
                });

                itemHtml += "</div></div>";

                if (hasItem) {
                    columns++;
                    inventoryHtml += itemHtml;
                }

                columns++;
                inventoryHtml += "<div class='inventorySection' id='inventory-companions'><div class='inventoryTitle'>Companions</div>";
                inventoryHtml += "<div class='inventorySectionItems'>"

                botsInventory.forEach(function(bot) {
                    if (bot) {
                        let url;
                        if (bot.dynamicNFTData !== undefined) {
                            url = `https://looperlands.sfo3.digitaloceanspaces.com/assets/companion/1/${bot.dynamicNFTData.tokenHash}.png`;
                        } else {
                            url = `img/1/${bot.nftId}.png`;
                        }

                        _this.inventoryToolTips[bot.nftId] = {
                            header: 'Level ' + bot.level,
                            body: bot.name,
                        }

                        imgTag = `<div class='item panelBorder' id="item_${bot.nftId}" data-nftId="${bot.nftId}"><img id=${bot.nftId} style='width: 32px; height: 32px; object-fit: none; cursor: pointer; object-position: 100% 0;' src='` + url + "'/></div>";
                        inventoryHtml += imgTag;
                    }
                });
                inventoryHtml += "</div></div>";
                let sidebar = '';
                if(hasConsumable) {
                    sidebar = '<div class="inventorySidebar panelBorder"><div class="header">Quick access slots</div><div class="slots">' +
                        '<div id="consumableSlot1" class="slot"><div class="itemContainer panelBorder"></div><div class="shortcut">1</div></div>' +
                        '<div id="consumableSlot2" class="slot"><div class="itemContainer panelBorder"></div><div class="shortcut">2</div></div>' +
                        '<div id="consumableSlot3" class="slot"><div class="itemContainer panelBorder"></div><div class="shortcut">3</div></div>' +
                        '<div id="consumableSlot4" class="slot"><div class="itemContainer panelBorder"></div><div class="shortcut">4</div></div>' +
                        '</div></div>';
                }

                $("#inventorycontent").html(inventoryHtml);
                _this.consumableHud?.sync(consumablesInventory);
                let inventorySlots = _this.settings.getInventorySlots();

                if (inventorySlots) {
                    Object.keys(_.first(inventorySlots, 4)).forEach(slot => {
                        let item = inventorySlots[slot];

                        if (item && consumablesInventory[item]) {
                            if (!consumablesInventory[item].consumable) {
                                return;
                            }

                            let url = "img/3/" + consumablesInventory[item].image + ".png";
                            let slotID = "consumableSlot" + (parseInt(slot) + 1);

                            setTimeout(() => $('#' + slotID + ' .itemContainer').append('<img src="' + url + '" />'), 50);
                        }
                    });
                }



                if (!$('.inventorySidebar').length) {
                   $('#inventory').before($(sidebar));
                } else {
                    $('.inventorySidebar').html($(sidebar).html());
                }

                if(hasConsumable) {
                    $(".inventorySectionItems .consumable").on('dragstart', (e) => {
                        e.originalEvent.dataTransfer.setData("text/plain", $(e.target).data('item'));
                    });

                    for(let i = 0; i < 4; i++) {
                        let slotEl = document.getElementById("consumableSlot" + (i + 1));
                        slotEl.addEventListener('dragover', (e) => {e.preventDefault();});
                        slotEl.addEventListener('dragenter', (e) => {e.preventDefault(); $(e.target).addClass('dragover');});
                        slotEl.addEventListener('dragleave', (e) => {e.preventDefault(); $(e.target).removeClass('dragover');});
                        slotEl.addEventListener('drop', (e) => {
                            $(e.target).removeClass('dragover');
                            let inventorySlots = _this.settings.getInventorySlots();
                            let dropItem = parseInt(e.dataTransfer.getData("text/plain"));
                            inventorySlots[i] = dropItem;
                            _this.settings.setInventorySlots(inventorySlots);
                            _this.consumableHud?.tick(Date.now());
                            let url = "img/3/" + consumablesInventory[dropItem].image + ".png";
                            $('#' + slotEl.id + ' .itemContainer').html('<img style="width: 32px; height: 32px; object-fit: cover; object-position: 100% 0; cursor: pointer;" src="' + url + '" />');
                        });
                    }
                }

                $('#inventorybutton').addClass('active');
                $("#inventorycontent").addClass("columns" + columns);

                let equipFunc = function (item) {
                    if (document.getElementById(item) !== null) {
                        let equip = function (e) {
                            let itemId = Types.getKindFromString(item);
                            let nftId = item.replace("NFT_", "0x");
                            _this.game.client.sendEquipInventory(itemId, nftId);
                            _this.game.player.switchWeapon(item);
                            _this.hideInventory();
                            const nftData = _this.dynamicNFTData[item];
                            if (nftData !== undefined) {
                                _this.game.player.dynamicWeaponNFTData = nftData;
                            }
                            e.preventDefault();
                            e.stopImmediatePropagation();
                        }
                        document.getElementById(item).addEventListener("click", equip);
                    }
                }

                let consumeFunc = function (item) {
                    if (document.getElementById(item) !== null) {
                        let consume = function (e) {
                            let count = parseInt(document.getElementById("count_" + item).innerHTML);
                            if (count > 0){
                                _this.consumeItem(item);
                            }
                            _this.hideInventory();
                            e.preventDefault();
                            e.stopImmediatePropagation();
                        }
                        document.getElementById(item).addEventListener("click", consume);
                    }
                }

                let updateCdDisplay = function (item) {
                    //inverted %, hence the 100 -
                    let remainingTime = Math.max(0, _this.cooldownMap[item] - new Date().getTime());
                    let cdPercent = 100 - Math.round(100*remainingTime/consumablesInventory[item].maxCooldown);

                    document.getElementById("timer_" + item).innerHTML = _this.game.msToTime(remainingTime);
                    $('#'+item).parent().attr('style', 'background: linear-gradient(#341e28 ' + cdPercent + '%, #5b0000 ' + cdPercent + '%) !important');
                }

                let cooldownTick = function (item) {
                    updateCdDisplay(item);
                    $('#'+item).css({'cursor':"not-allowed"});

                    let tickInterval = setInterval(function (){
                        if (new Date().getTime() >= _this.cooldownMap[item]) {
                            clearInterval(tickInterval);
                            document.getElementById("timer_" + item).innerHTML = "";
                            $('#'+item).css({'cursor':"pointer"});
                            $('#'+item).parent().attr('style', 'background:');

                            if (consumablesInventory[item].consumable) {
                                consumeFunc(item);
                                _this.markCooldownReady(item);
                            }
                        } else {
                            updateCdDisplay(item);
                        }
                    }, 1000);
                    _this.cooldownIntervals.push(tickInterval);
                }

                let newBot = function (item) {
                    if (item.nftId && document.getElementById(item.nftId) !== null) {
                        let spawnBot = function (e) {
                            const botNftId = item.nftId.replace("NFT_", "0x");
                            const postData = {
                                botNftId: botNftId,
                                dynamicNFTData : item.dynamicNFTData
                            };
                            axios.post("/session/" + _this.storage.sessionId + "/newBot", postData).then(function(response) {
                                console.log("new bot", response);
                            }).catch(function(error) {
                                console.log(error);
                                let errorMsg = error?.response?.data?.error;
                                _this.showMessage(errorMsg);
                            });
                            _this.hideInventory();
                            e.preventDefault();
                            e.stopImmediatePropagation();
                        }
                        document.getElementById(item.nftId).addEventListener("click", spawnBot);
                    }
                }

                weaponInventory.forEach(function (item) {
                    equipFunc(item.nftId);
                });

                specialInventory.forEach(function (item) {
                    equipFunc(item.nftId);
                });

                botsInventory.forEach(function (item) {
                    newBot(item);
                });

                Object.keys(consumablesInventory).forEach(item => {
                    if (new Date().getTime() < _this.cooldownMap[item]) {
                        cooldownTick(item);
                    } else if (consumablesInventory[item].consumable) {
                        consumeFunc(item);
                    }
                });

                // apply tooltip event listeners
                _.forEach(_this.inventoryToolTips, (tooltip, itemId) => {
                    const item = document.getElementById('item_' + itemId);
                    if (item) {
                        item.addEventListener('mouseover', () => {
                            _this.showTooltip(tooltip, item);
                        });
                        item.addEventListener('mouseout', () => {
                            _this.hideTooltip();
                        });
                    }
                })


                $('body').addClass('inventory');
            }).catch(function(error) {
                console.error(error);
            });

            this.isInventoryVisible = true;
        },

        consumeSlot: function(slot) {
            let inventorySlots = this.settings.getInventorySlots();
            let item = inventorySlots[slot];
            let cooldown = this.cooldownMap[item] !== undefined ? this.cooldownMap[item] : 0;
            if (!this.game.player?.isDead && item && new Date().getTime() >= cooldown) {
                this.consumeItem(String(item));
            }
        },

        refreshConsumableHud: function (delay = 0) {
            if (!this.consumableHud) return;
            clearTimeout(this.consumableHudRefreshTimer);
            if (delay) {
                this.consumableHudRefreshTimer = setTimeout(() => this.refreshConsumableHud(), delay);
                return;
            }
            const session = this.storage.sessionId;
            return axios.get('/session/' + session + '/inventory').then(response => {
                if (this.storage.sessionId === session) {
                    this.consumableHud.sync(response.data?.items || {});
                    this.consumableHud.syncEffects(response.data?.effects, response.data?.effectsUpdatedAt);
                }
            }).catch(error => console.error('Error while refreshing consumables', error));
        },

        markCooldownReady: function (item) {
            if (!this.isInventoryVisible || document.hidden) return;
            const elements = [document.getElementById('item_' + item)];
            (this.settings.getInventorySlots() || []).slice(0, 4).forEach((value, index) => {
                if (String(value) === String(item)) {
                    elements.push(document.getElementById('consumableSlot' + (index + 1))
                        ?.querySelector('.itemContainer'));
                }
            });
            for (const element of elements) {
                if (!element) continue;
                element.classList.add('cooldown-ready');
                setTimeout(() => element.classList.remove('cooldown-ready'), 450);
            }
        },

        hideInventory: function () {
            $('body').removeClass('inventory');
            if (!this.game.player) {
                $('body').addClass('death');
            }
            $('#inventorybutton').removeClass('active');
            this.isInventoryVisible = false;

            this.cooldownIntervals.forEach((interval) => {
                clearInterval(interval);
            });
            this.cooldownIntervals = [];
        },

        showTooltip: function(tooltip, item) {
            console.log('showTooltip');
            let tooltipDiv = document.getElementById('tooltip');
            if (!tooltipDiv) {
                tooltipDiv = document.createElement('div');
                tooltipDiv.id = 'tooltip';
                tooltipDiv.className = 'tooltip';
                document.body.appendChild(tooltipDiv);
            }

            let html = '';
            if(tooltip.header) {
                html += `<div class="header">${tooltip.header}</div>`;
            }
            if(tooltip.body) {
                html += `<div class="body">${tooltip.body}</div>`;
            }
            if(tooltip.footer) {
                html += `<div class="footer">${tooltip.footer}</div>`;
            }

            // Global screen position of item
            let itemScreenTop = item.getBoundingClientRect().top;
            let itemScreenLeft = item.getBoundingClientRect().left;
            tooltipDiv.innerHTML = html;
            tooltipDiv.style.display = 'block';
            tooltipDiv.style.left = (itemScreenLeft + (item.offsetWidth/2) - 100) + 'px';
            tooltipDiv.style.top = (itemScreenTop + item.offsetHeight + 10) + 'px';
        },

        highlightInventoryChange: function (item) {
            if (document.hidden) return;
            const elements = [document.getElementById('inventorybutton')];
            if (this.isInventoryVisible) {
                elements.push(document.getElementById('item_' + item), document.getElementById('count_' + item));
            }
            for (const element of elements) {
                if (!element) continue;
                element.classList.add('inventory-changed');
                clearTimeout(element.inventoryFeedbackTimer);
                element.inventoryFeedbackTimer = setTimeout(() => {
                    element.classList.remove('inventory-changed');
                    delete element.inventoryFeedbackTimer;
                }, 900);
            }
        },

        acknowledgePickup: function (item) {
            if (!item) return;
            this.highlightInventoryChange(item.kind);
            this.refreshConsumableHud?.(250);
        },

        hideTooltip: function() {
            console.log('hide tooltip');
            const tooltipDiv = document.getElementById('tooltip');
            tooltipDiv.style.display = 'none';
        },

        toggleSettings: function () {
            _this = this

            if ($('body').hasClass('settings')) {
                this.closeSettings();
            } else {
                this.hideWindows();
                $('body').addClass('settings');
            }

            if (!this.game.player) {
                $('body').toggleClass('death');
            }

        },

        toggleMiniMap: function(justUpdateDot) {
            // Get the player dot element and the image element
            const playerDot = document.getElementById('playerDot');
            const mapImage = document.querySelector('#miniMap .panelContent img');
            const panelContent = document.querySelector('#miniMap .panelContent');
        
            // Function to apply coordinates
            const applyCoordinates = () => {
                const playerX = this.game.player.x;
                const playerY = this.game.player.y;
                const naturalWidth = mapImage.naturalWidth;
                const naturalHeight = mapImage.naturalHeight;
                const clientWidth = mapImage.clientWidth;
                const clientHeight = mapImage.clientHeight;
        
                // Calculate the scale factor
                const scaleX = clientWidth / naturalWidth;
                const scaleY = clientHeight / naturalHeight;
        
                // Calculate the scaled player position
                const scaledPlayerX = playerX * scaleX;
                const scaledPlayerY = playerY * scaleY;
        
                // Set the player's position on the map
                playerDot.style.left = scaledPlayerX + 'px';
                playerDot.style.top = scaledPlayerY + 'px';
        
                // Scroll the panel to the player's Y position
                panelContent.scrollTop = scaledPlayerY - panelContent.clientHeight / 2 + playerDot.clientHeight / 2;
            }

            if (justUpdateDot) {
                applyCoordinates();
                return;
            }
        
            // Function to handle image loading error
            function handleImageError() {
                panelContent.innerHTML = "";
            }
        
            // Set the error handler for the image
            mapImage.onerror = handleImageError;
        
            // Set the image source and load the coordinates
            mapImage.src = `img/common/miniMap_${this.game.mapId}.png`;
        
            // Toggle the mini map visibility and use a callback
            $("#miniMap").toggle().promise().done(function() {
                if (mapImage.complete) {
                    applyCoordinates();
                } else {
                    mapImage.onload = applyCoordinates;
                }
            });
        },

        initResourcesDisplay: function () {
            _this = this;

            let inventoryQuery = "/session/" + _this.storage.sessionId + "/inventory";

            axios.get(inventoryQuery).then(function(response) {
                let resourcesInventory = response.data.resources;
                if (Object.keys(resourcesInventory).length > 0) {
                    Object.keys(resourcesInventory).forEach(item => {
                        if (Types.isResource(parseInt(item))) {
                            _this.game.updateResource(parseInt(item), resourcesInventory[item]);
                        }
                    });
                }
            });
        },

        consumeItem: function (item) {
            const _this = this;
            const session = this.storage.sessionId;

            let consumeQuery = "/session/" + _this.storage.sessionId + "/consumeItem/" + item;

            return axios.get(consumeQuery).then(function(response) {
                if (_this.storage.sessionId !== session) return;
                let items = response.data.items || [];
                let cooldown = response.data.cooldown;
                if (cooldown && items.length > 0) {
                    for (let i = 0; i < items.length; i++) {
                        _this.cooldownMap[items[i]] = cooldown;
                    }
                }
                if (response.data.consumed === true) _this.highlightInventoryChange(item);
                const changedEffects = _this.consumableHud?.syncEffects(response.data.effects, response.data.effectsUpdatedAt) || [];
                const newEffects = changedEffects.filter(effect => effect.id !== 'fish');
                if (response.data.consumed === true && newEffects.length) {
                    _this.game?.showNotification(newEffects.map(effect => effect.label + ' for ' +
                        Math.ceil(effect.duration / 1000) + 's').join(' · '));
                }
                _this.consumableHud?.tick(Date.now());
                _this.refreshConsumableHud();
                return response.data.consumed;
            }).catch(function (error) {
                console.error("Error while consuming item", error);
            });
        },

        closeInGameCredits: function () {
            $('body').removeClass('credits');
            $('#parchment').removeClass('credits');
            if (!this.game.player) {
                $('body').addClass('death');
            }
        },

        closeSettings: function () {
            $('body').removeClass('settings');
            if (!this.game.player) {
                $('body').addClass('death');
            }
            $('#mutebutton').removeClass('active');
        },

        togglePopulationInfo: function () {
            $('#population').toggleClass('visible');
            if ($('#population').hasClass('visible')) {
                $('#weaponStats').removeClass('visible');
                $('#avatarStats').removeClass('visible');
            }
        },

        toggleAvatarInfo: function (event) {
            return this.progressionCards.toggle('avatar', event);
        },

        toggleWeaponInfo: function (event) {
            return this.progressionCards.toggle('weapon', event);
        },

        openPopup: function (type, url) {
            var h = $(window).height(),
                w = $(window).width(),
                popupHeight,
                popupWidth,
                top,
                left;

            switch (type) {
                case 'twitter':
                    popupHeight = 450;
                    popupWidth = 550;
                    break;
                case 'facebook':
                    popupHeight = 400;
                    popupWidth = 580;
                    break;
            }

            top = (h / 2) - (popupHeight / 2);
            left = (w / 2) - (popupWidth / 2);

            newwindow = window.open(url, 'name', 'height=' + popupHeight + ',width=' + popupWidth + ',top=' + top + ',left=' + left);
            if (window.focus) {
                newwindow.focus()
            }
        },

        openShop: function(shopId, shopName) {
            let self = this;
            let shopPopup = $('#shop-popup');
            shopPopup.find('#shop-popup-name').text(shopName);

            let shopInventoryQuery = "/shop/" + shopId + "/inventory";
            return Promise.all([
                axios.get(shopInventoryQuery),
                axios.get('/session/' + self.storage.sessionId + '/inventory')
            ]).then(function([response, inventoryResponse]) {
                let items = response.data;
                const inventory = inventoryResponse.data;
                const availableResource = resource => {
                    const kind = Types.getKindFromString(resource);
                    return Number(inventory.resources?.[kind] ?? inventory.items?.[kind]?.qty ?? 0);
                };
                shopPopup.find('#shop-popup-items').html('');
                shopPopup.scrollTop(0);
                items.forEach(function (item) {

                    let itemHtml = "<div class='item'>";
                    itemHtml += "<div id='" + item.item + "' class='item-image' style='background: url(img/2/item-" + Types.getKindAsString(item.item) + ".png); background-size:cover;' />";

                    let levelInfo = "";
                    if (item.level) {
                        levelInfo = "<span class='level'>Lvl&nbsp;" + item.level + "</span>";
                    }

                    itemHtml += "<div class='name'>" + item.name + levelInfo + "</div>";
                    itemHtml += "<div class='desc'>" + item.description + "</div>";
                    itemHtml += "<div class='price'></div>";
                    itemHtml += "</div>";

                    let itemEl  = $(itemHtml);
                    let playerHasEnoughResources = true;
                    Object.keys(item.price).forEach(function (resource) {
                        let resourceEl = $('<div id="resource-' + resource + '" class="resource"><span class="img"></span><span class="amount"></span></div>');
                        let url = "img/1/item-" + resource + ".png";
                        resourceEl.find('.img').css('background-image', "url('" + url + "')");
                        resourceEl.find('.amount').text(item.price[resource]);
                        itemEl.find('.price').append(resourceEl);

                        // Shop prices can use both resources and collected inventory items.
                        if(availableResource(resource) < Number(item.price[resource])) {
                            playerHasEnoughResources = false;
                        }
                    });

                    let playerHasMinimumLevel = true;
                    if ((item.minPlayerLevel ?? 0) > 0) {
                        let resourceEl = $('<div class="minLevel"><span class="img">Lvl</span><span class="amount"> ' + item.minPlayerLevel + '</span></div>');
                        itemEl.find('.price').append(resourceEl);

                        if (self.game.player.level < (item.minPlayerLevel ?? 0)) {
                            playerHasMinimumLevel = false;
                        }
                    }

                    if(!playerHasEnoughResources || !playerHasMinimumLevel) {
                        itemEl.addClass('disabled');
                    } else {
                        itemEl.removeClass('disabled');
                    }

                    itemEl.on('click', function(e) {
                        e.preventDefault();
                        e.stopImmediatePropagation();

                        $('#shop-popup .selected').removeClass('selected');
                        $(e.currentTarget).addClass('selected');
                        $('#shop-confirmation-text').html('Are you sure you want to buy <span class="highlight">' + item.name + '</span>?');
                        $('#shop-confirmation-longtext').html(item.longDescription ?? item.description);
                        $('#shop-confirmation').removeClass('hidden');
                        $('#shop-confirmation-longtext').scrollTop(0);
                        $('#cancel-shop-purchase').off('click');
                        $('#cancel-shop-purchase').click(function(e) {
                            $('#shop-confirmation').addClass('hidden');
                            itemEl.removeClass('selected');
                            e.preventDefault();
                            e.stopImmediatePropagation();
                        });

                        const quantityInput = $('#shop-quantity').val(1);
                        $('#shop-quantity-controls').prop('hidden', false);
                        const updateTotal = () => {
                            const quantity = Number(quantityInput.val());
                            const valid = Number.isInteger(quantity) && quantity >= 1 && quantity <= 99;
                            const affordable = valid && Object.entries(item.price).every(([resource, price]) => {
                                const available = availableResource(resource);
                                return available >= Number(price) * quantity;
                            });
                            $('#shop-total').text(valid ? 'Total: ' + Object.entries(item.price).map(([resource, price]) => (Number(price) * quantity) + ' ' + resource).join(', ') : 'Choose a whole quantity from 1 to 99.');
                            $('#confirm-shop-purchase').toggleClass('disabled', !affordable || !playerHasMinimumLevel).attr('aria-disabled', !affordable || !playerHasMinimumLevel);
                            return affordable && playerHasMinimumLevel ? quantity : 0;
                        };
                        quantityInput.off('input change').on('input change', updateTotal);
                        let itemId = item.id;
                        $('#confirm-shop-purchase').off('click');
                        if(playerHasEnoughResources && playerHasMinimumLevel) {
                            $('#confirm-shop-purchase').click(function (e) {
                                const quantity = updateTotal();
                                if (!quantity) return;
                                $('#shop-confirmation').addClass('hidden');
                                itemEl.removeClass('selected');
                                e.preventDefault();
                                e.stopImmediatePropagation();
                                self.purchaseShopItem(shopId, itemId, quantity);
                            });

                            $('#shop-confirmation-text').show();
                            $('#confirm-shop-purchase').show();
                            $('#cancel-shop-purchase').show();
                            $('#confirm-shop-purchase').removeClass('disabled');
                        } else {
                            $('#shop-confirmation-text').hide();
                            $('#confirm-shop-purchase').hide();
                            $('#cancel-shop-purchase').hide();
                            $('#confirm-shop-purchase').addClass('disabled');
                        }
                        updateTotal();
                    })

                    shopPopup.find('#shop-popup-items').append(itemEl);
                });

                $('#close-shop').click(function(e) {
                    $('#shop-popup').addClass('hidden');
                    $('#shop-confirmation-longtext').html('');
                    $('#shop-confirmation').removeClass('visible').addClass('hidden');
                    e.preventDefault();
                    e.stopImmediatePropagation();
                });

                shopPopup.removeClass("hidden");
                setTimeout(() => {
                    $('#shop-confirmation').addClass('visible');
                }, 1000);
            }).catch(function(error) {
                console.error('Unable to load shop inventory', error);
                self.game.showNotification('Unable to load the shop. Please try again.');
            });
        },

        purchaseShopItem: function(shopId, itemId, quantity = 1) {
            let self = this;
            let shopInventoryQuery = "/session/" + self.storage.sessionId + "/shop/" + shopId + "/buy/" + itemId + "?quantity=" + quantity;
            return axios.get(shopInventoryQuery)
                .then(function(response) {
                    self.initResourcesDisplay();
                    self.openShop(shopId, $('#shop-popup-name').text());
                    self.game.audioManager.playSound("achievement");
                    self.game.showNotification("Purchase successful!");
                })
                .catch(function(error) {
                    console.error(error);
                    let errorMsg = error?.response?.data?.error;
                    self.game.audioManager.playSound("noloot");
                    self.game.showNotification(errorMsg);
                });
        },

        animateParchment: function (origin, destination) {
            var self = this,
                $parchment = $('#parchment'),
                duration = 1;

            if (this.isMobile) {
                $parchment.removeClass(origin).addClass(destination);
            } else {
                if (this.isParchmentReady) {
                    if (this.isTablet) {
                        duration = 0;
                    }
                    this.isParchmentReady = !this.isParchmentReady;

                    $parchment.toggleClass('animate');
                    $parchment.removeClass(origin);

                    setTimeout(function () {
                        $('#parchment').toggleClass('animate');
                        $parchment.addClass(destination);
                    }, duration * 1000);

                    setTimeout(function () {
                        self.isParchmentReady = !self.isParchmentReady;
                    }, duration * 1000);
                }
            }
        },

        animateMessages: function () {
            var $messages = $('#notifications div');

            $messages.addClass('top');
        },

        resetMessagesPosition: function () {
            $('#notifications div').removeClass('top');
            const previous = $('#message2')[0];
            const current = $('#message1')[0];
            current.replaceChildren(...Array.from(previous.childNodes));
            for (const name of ['dialogue-text', 'dialogue-instant']) current.classList.toggle(name, previous.classList.contains(name));
            previous.classList.remove('dialogue-text', 'dialogue-instant');
        },

        showMessage: function (message) {
            var $wrapper = $('#notifications div'),
                $message = $('#notifications #message2');

            this.animateMessages();
            const node = $message[0];
            node.classList.remove('dialogue-text', 'dialogue-instant');
            // Notifications can include player names and server errors. Keep arbitrary text literal.
            if (/<span\b/i.test(message) && DialogueFormat.isValid(message, 10000)) {
                node.replaceChildren();
                DialogueFormat.append(node, message);
                DialogueText.presentInstant(node);
            } else $message.text(message);
            if (this.messageTimer) {
                this.resetMessageTimer();
            }

            this.messageTimer = setTimeout(function () {
                $wrapper.addClass('top');
            }, 5000);
        },

        showAnnouncement: function(message, timeToShow) {
            $("#announcementContent").html(message);
            $("#announcement").show();
            if (Number.isInteger(timeToShow)) {
                setTimeout(()=> {
                    $("#announcement").hide();
                }, timeToShow * 1000)
            }
        },

        showPlayerClassSelection: function() {
            let currentIndex = 0;
            let classKeys = [];
            let classes = {};

            showClass = (index) => {
                const key = classKeys[index];
                const value = classes[key];
                value['playerClass'] = key;
                const displayKey = key.charAt(0).toUpperCase() + key.slice(1);
                const classDiv = `
                    <div class="class-container" id="${key}">
                        <div class="left">
                            <img src="img/classes/${key}.png" alt="${displayKey} Class">
                            <p>${value.description}</p>
                            <strong style="color : red">Please select carefully. Changing an avatar's class has a cost.</strong>
                            <button id="selectPlayerClass" value="${key}" class="panelBorder">Select ${displayKey}</button>
                        </div>
                        <div class="right">
                            <modifiers-table value='${JSON.stringify(value)}'></modifiers-table>
                        </div>
                    </div>
                `;
                $('#class-containers').html(classDiv);
                $('#selectPlayerClass').click((e) => {
                    const url = `/session/${this.sessionId}/setclass`;
                    const playerClass = $("#selectPlayerClass").val();
                    const postData = {
                        "playerClass" : playerClass
                    }
                    axios.post(url, postData).then((response) => {
                        console.log("Player class set response", response);
                        this.hideWindows();
                        $('#armor').click();
                    }).catch(error => {
                        console.error("Player class set error", error);
                        alert("Error while setting player class. Please reload game and try again");
                    })
                });
            }   

            axios.get("/playerclasses")
                .then((res) => {
                    classes = res.data;
                    classKeys = Object.keys(classes);
                    showClass(currentIndex);

                    $('#nextClass').click(() => {
                        currentIndex = (currentIndex + 1) % classKeys.length;
                        showClass(currentIndex);
                    });

                    $('#prevClass').click(() => {
                        currentIndex = (currentIndex - 1 + classKeys.length) % classKeys.length;
                        showClass(currentIndex);
                    });

                    $("#playerClassSelection").show();
                })
                .catch((error) => {
                    console.error('Error fetching player classes:', error);
                });
        },

        resetMessageTimer: function () {
            clearTimeout(this.messageTimer);
        },

        scheduleResize: function () {
            if (this.resizeFrame !== undefined) return;
            this.resizeFrame = window.requestAnimationFrame(() => {
                this.resizeFrame = undefined;
                this.resizeUi();
            });
        },

        fitGameToViewport: function () {
            const container = document.getElementById('container');
            // Portrait mode hides the frame. Wait for a visible layout to fit it.
            if (!container || !container.offsetWidth || !container.offsetHeight) return;

            const viewport = window.visualViewport;
            const width = viewport ? viewport.width : window.innerWidth;
            const height = viewport ? viewport.height : window.innerHeight;
            if (width <= 0 || height <= 0) return;
            const scale = this.settings.getFullscreen()
                ? Math.min(width / container.offsetWidth, height / container.offsetHeight) * 0.95
                : 1;

            // Safari can resize its visible viewport after the orientation event.
            // Use that same viewport for both fitting and centering the whole HUD.
            Object.assign(container.style, {
                position: 'fixed',
                margin: '0',
                left: ((viewport ? viewport.offsetLeft : 0) + width / 2) + 'px',
                top: ((viewport ? viewport.offsetTop : 0) + height / 2) + 'px',
                transform: 'translate(-50%, -50%) scale(' + scale + ')',
            });
        },

        resizeUi: function () {
            if (this.game) {
                if (this.game.started) {
                    this.game.resize();
                    this.initHealthBar();
                    this.game.updateBars();
                } else {
                    var newScale = this.game.renderer.getScaleFactor();
                    this.game.renderer.rescale(newScale);
                }
            }
            this.fitGameToViewport();
        },

        showFishingCatch: function (receipt, onReveal) {
            const game = this.game;
            if (!game.started || game.player.isDead || game.disconnected || game.mapTransition?.active || receipt?.mapId !== game.mapId) return false;
            if (!this.fishingCatch) this.fishingCatch = new FishingCatch(this);
            return this.fishingCatch.show(receipt, onReveal);
        },

        showFishing: function () {
            $('#fishingbar').addClass('active');
        },

        hideFishing: function () {
            $('#fishingbar').removeClass('hold');
            $('#fishingbar').removeClass('active');
            $('#bullseye').removeClass('active');
        },

        holdFishing: function (bullseye) {
            $('#fishingbar').removeClass('active');
            $('#fishingbar').addClass('hold');
            if (bullseye){
                $('#bullseye').addClass('active');
            }
        },

        setFishingTarget: function (barHeight, barMarginTop, bullseyeHeight, bullseyeMarginTop) {
            let scale = this.game.renderer.scale;

            $("#fishingtarget").css('height', barHeight * scale + "px");
            $("#fishingtarget").css('margin-top', barMarginTop * scale + "px");
            $("#fishingtargetbullseye").css('height', bullseyeHeight * scale + "px");
            $("#fishingtargetbullseye").css('margin-top', bullseyeMarginTop * scale + "px");
        },

        setFish: function (url) {
            document.getElementById("fish").style.backgroundImage = "url('" + url + "')";
        },

        setFishPos: function (pos) {
            let scale = this.game.renderer.scale;

            $("#fish-box").css('margin-top', pos * scale + "px");
        },

        setBackground(value) {
            $('#canvas').css('background', value);
        }
    });

    return App;
});
