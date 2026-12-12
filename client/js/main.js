
define(['jquery', 'app', 'clientupdates'], function($, App, ClientUpdates) {
    var app, game;

    var initApp = function() {
        $(document).ready(function() {
        	app = new App();
            app.clientUpdates = new ClientUpdates(app);

            app.center();

            app.clientUpdates.loadSession().then((data) => {

                $("#welcome").hide();

                if(Detect.isWindows()) {
                    // Workaround for graphical glitches on text
                    $('body').addClass('windows');
                }
                
                if(Detect.isOpera()) {
                    // Fix for no pointer events
                    $('body').addClass('opera');
                }
            
                $('body').click(function(event) {
                    if($('#parchment').hasClass('credits')) {
                        app.toggleCredits();
                    }
                    
                    if($('body').hasClass('inventory')) {
                        app.toggleInventory();
                    }

                    if($('#parchment').hasClass('settings')) {
                        app.toggleSettings();
                    }                    
                });
        
                $('.barbutton').click(function() {
                    $(this).toggleClass('active');
                });
        
                $('#chatbutton').click(function() {
                    if($('#chatbutton').hasClass('active')) {
                        app.showChat();
                    } else {
                        app.hideChat();
                    }
                });
        
                $('#inventorybutton').click(function() {
                    app.showInventory();
                });
        
                $('#achievementsbutton').click(function() {
                    app.toggleAchievements();
                    if(app.blinkInterval) {
                        clearInterval(app.blinkInterval);
                    }
                    $(this).removeClass('blink');
                });
                $('#achievementsbutton').on('keydown', function(event) {
                    if (!['Enter', ' '].includes(event.key)) return;
                    event.preventDefault(); event.stopImmediatePropagation(); app.toggleAchievements();
                });

                $("#toggleInstructionsButton").click(function() {
                    app.hideWindows();
                    app.toggleInstructions();
                });

                $("#toggleMiniMapButton").click(function() {
                    app.hideWindows();
                    app.toggleMiniMap();
                });

                $('#instructions').click(function() {
                    app.hideWindows();
                });
                
                $('#playercount').click(function() {
                    app.togglePopulationInfo();
                });
                
                $('#population').click(function() {
                    app.togglePopulationInfo();
                });

                $('#weapon').click(function(event) {
                    app.toggleWeaponInfo(event)

                    return false;
                });

                $('#armor').click(function(event) {
                    app.toggleAvatarInfo(event)

                    return false;
                });
        
                $('#turtle-surf-scores').click(() => window.LooperHighscores.open('turtlesurfer.precision'));

                $('.clickable').click(function(event) {
                    event.stopPropagation();
                });
        
                $('#toggle-credits').click(function() {
                    $('body').removeClass('death').addClass('credits');

                    let canvas = document.getElementById('creditsCanvas'),
                    context = canvas.getContext('2d'),
                    namesPosition = -50,
                    scrollUp = setInterval(function(){
                        namesPosition-= 1;
                        context.clearRect(0, 0, canvas.width, canvas.height);
                        context.beginPath();
                        ctx.globalAlpha = 0.2;
                        ctx.globalAlpha = 1.0;
                        context.closePath();
            
                        context.beginPath();
                        context.shadowColor = '#000';
                        context.shadowBlur = 5;
                        context.shadowOffsetX = 3;
                        context.shadowOffsetY = 3;
                        context.fillStyle = 'black';
                        context.fillText('Smileyphase - LoopWorms Lead/Platform',100,200+namesPosition);
                        context.fillText('Balkshamster - Lead Developer',100,230+namesPosition);
                        context.fillText('Kofit - LoopWorms Founder',100,260+namesPosition);                        
                        context.fillText('Peteszah - Community Growth',100,290+namesPosition);
                        context.fillText('ADammmHill - Head of Events/Tester',100,320+namesPosition);
                        context.fillText('Oracle - Hype Queen',100,350+namesPosition);
                        context.fillText('WizKing - Artist Tester',100,380+namesPosition);
                        context.fillText('Veni - Game Developer',100,410+namesPosition);
                        context.fillText('Bertle - Community Engagement',100,440+namesPosition);
                        context.fillText('Art Magic - Community Help',100,470+namesPosition);
                        context.fillText('Izitnu - Creator Advisory Board/Documentation',100,500+namesPosition);
                        context.fillText('Ordinary Adam - Creator Advisory Board',100,530+namesPosition);
                        context.fillText('Sage - Creator Advisory Board',100,560+namesPosition);
                        context.closePath();
                        if(namesPosition <= -440){
                            namesPosition = -50;
                        }
                    },62);                    
                });
        
                $('#create-new span').click(function() {
                    app.animateParchment('loadcharacter', 'confirmation');
                });
        
                $('.delete').click(function() {
                    app.storage.clear();
                    app.animateParchment('confirmation', 'createcharacter');
                });
        
                $('#cancel span').click(function() {
                    app.animateParchment('confirmation', 'loadcharacter');
                });
                
                $('.ribbon').click(function() {
                    app.toggleInventory();
                });

                $('#nameinput').bind("keyup", function() {
                    app.toggleButton();
                });
        
                $('#previous').click(function() {
                    if(app.currentPage === 1) {
                        $('#lists').css({left: 0});
                        return false;
                    } else {
                        app.currentPage -= 1;

                        let margin = parseInt($('#achievements-wrapper').css('marginLeft')) + parseInt($('#achievements-wrapper').css('marginRight'));
                        let width = $('#achievements-wrapper').width();

                        $('#lists').css({left: -1 * ((app.currentPage -1) * (width + margin))});
                    }
                });
        
                $('#next').click(function() {
                    var $lists = $('#lists'),
                        nbPages = $lists.children('ul').length;
            
                    if(app.currentPage === nbPages) {
                        $lists.css({left: 0});
                        app.currentPage = 1;
                        return false;
                    } else {
                        app.currentPage += 1;
                        let margin = parseInt($('#achievements-wrapper').css('marginLeft')) + parseInt($('#achievements-wrapper').css('marginRight'));
                        let width = $('#achievements-wrapper').width();

                        $lists.css({left: -1 * ((app.currentPage -1)* (width + margin))});
                    }
                });

                $('#notifications div').bind(TRANSITIONEND, app.resetMessagesPosition.bind(app));
        
                $('.close').click(function() {
                    app.hideWindows();
                });
            
                $('.twitter').click(function() {
                    var url = $(this).attr('href');

                app.openPopup('twitter', url);
                return false;
                });

                $('.facebook').click(function() {
                    var url = $(this).attr('href');

                app.openPopup('facebook', url);
                return false;
                });
            
                var data = app.storage.data;

                app.tryStartingGame(data.player.name ?? data.walletId.substring(0,9), data.mapId);
                if(data.hasAlreadyPlayed) {
                    if(data.player.name && data.player.name !== "") {
                        $('#playername').html(data.player.name);
                        $('#playerimage').attr('src', data.player.image);
                    }
                }
                
                $('.play div').click(function(event) {
                    var nameFromInput = $('#nameinput').val(),
                        nameFromStorage = $('#playername').html(),
                        name = nameFromInput || nameFromStorage;
                    
                    app.tryStartingGame(name, data.mapId);
                });

                $('#fishingbar').click(function() {
                    app.game.clickFishingBar();
                });
            
                document.addEventListener("touchstart", function() {},false);
                
                $('#resize-check').bind("transitionend", app.scheduleResize.bind(app));
                $('#resize-check').bind("webkitTransitionEnd", app.scheduleResize.bind(app));
                $('#resize-check').bind("oTransitionEnd", app.scheduleResize.bind(app));

                document.addEventListener("visibilitychange", () => {
                    if (!app.game) return;
                    if (document.visibilityState === 'hidden') {
                        app.game.windowHidden = true;
                        setTimeout(app.game.tick.bind(app.game), 60);
                    } else {
                        app.game.windowHidden = false;
                    }
                });

                console.log("App initialized.");
            
                initGame(data.mapId);
            }).catch((error) => {
                console.error(error);
                if (app.clientUpdates.recovering) {app.clientUpdates.failRecovery(); return;}
                if (error.response?.status === 404) {
                    $("#welcomeMessage").text("Session not found. Make sure you don't have two LooperLands open.");
                } else {
                    $("#welcomeMessage").text("Error loading your user data. Please try again later.");
                }
                window.location.href = "https://looperlands.io";
            });
        });
    };
    
    var initGame = function(mapId) {
        require(['game'], function(Game) {
            
            var canvas = document.getElementById("entities"),
        	    background = document.getElementById("background"),
        	    foreground = document.getElementById("foreground"),
        	    input = document.getElementById("chatinput");
                emoteToggle = document.getElementById("emoteToggle");


    		game = new Game(app);
    		game.setup('#bubbles', canvas, background, foreground, input);
    		game.setStorage(app.storage);
    		app.setGame(game);

            const preview = new URLSearchParams(window.location.search);
            const glowMode = preview.get('emissiveGlow');
            if (preview.get('previewClock') === '1' && (glowMode === '0' || glowMode === '1')) {
                app.settings.setEmissiveGlowPreview(glowMode === '1');
            }
            const proxyMode = preview.get('shadowProxies');
            const living = preview.has('living') && preview.get('previewClock') === '1';
            const inspectShadows = !living && (proxyMode === '1' || proxyMode === '0');
            const localWebGL = ['localhost', '127.0.0.1', '[::1]'].includes(window.location.hostname)
                && preview.get('sessionId') && preview.get('renderer') === 'webgl2'
                && !preview.has('previewClock') && !preview.has('living') && !inspectShadows;
            if (localWebGL) {
                // Pin the renderer before loading the optional meter, without changing saved preferences.
                game.renderer.previewEnhancedLighting = true;
                game.renderer.worker.postMessage({type: 'requireWebGL2'});
                require(['living-world'], function (world) {world.showWebGLStatus(game.renderer.worker);});
            } else if (living) {
                require(['living-world'], function (showcase) {showcase.start(game, preview);});
            } else if (preview.get('previewClock') === '1' || inspectShadows) {
                const controls = document.getElementById('shadow-preview');
                const clock = document.getElementById('shadow-preview-clock');
                const slider = document.getElementById('shadow-preview-time');
                const resume = document.getElementById('shadow-preview-live');
                const weather = document.getElementById('shadow-preview-weather');
                const preset = preview.get('weather');
                const weatherLabels = new Map(Array.from(weather.options, option => [option.value, option.text]));
                game.renderer.worker.addEventListener('message', ({data}) => {
                    if (data.type !== 'previewWeather' || weather.value) return;
                    weather.options[0].text = 'Default · ' + (data.phase === 'indoor' ? 'Sheltered' : weatherLabels.get(data.phase));
                });
                const backend = document.getElementById('renderer-preview');
                const moonwave = document.getElementById('moonwave-preview');
                // A cast temporarily takes priority over continuous materials such as lava.
                game.renderer.registerExtension('moonwave-worker.js');
                let playtest;
                if (preview.get('previewClock') === '1') {
                    require(['living-world'], function (world) {
                        playtest = world.playtest(game, controls);
                    });
                }
                let clearWave;
                moonwave.onclick = event => {
                    if (event.detail) moonwave.blur();
                    if (!game.started || !game.player || game.renderer.inspectShadowProxies) return;
                    const duration = 3400;
                    game.renderer.setExtensionData('moonwave', {
                        x: game.player.x + 8, y: game.player.y + 14, mapId: game.map.mapId,
                        start: game.currentTime, duration
                    });
                    clearTimeout(clearWave);
                    clearWave = setTimeout(() => game.renderer.setExtensionData('moonwave', null), duration);
                };
                const mode = preview.get('renderer');
                if (mode === 'canvas' || mode === 'webgl2') game.renderer.previewEnhancedLighting = mode === 'webgl2';
                game.renderer.worker.addEventListener('message', ({data}) => {
                    if (data.type !== 'renderBackend') return;
                    backend.hidden = false;
                    moonwave.hidden = data.backend !== 'webgl2';
                    backend.disabled = data.unavailable;
                    backend.title = data.unavailable ? 'WebGL2 unavailable' : 'Switch between enhanced lighting and Canvas';
                    backend.textContent = data.backend === 'webgl2' ? 'WebGL2' : 'Canvas';
                    backend.onclick = event => {
                        game.renderer.previewEnhancedLighting = data.backend !== 'webgl2';
                        if (event.detail) backend.blur();
                    };
                });
                if (preset && weatherLabels.has(preset)) weather.value = preset;
                game.localPreviewWeather = weather.value;
                weather.onchange = () => {
                    weather.options[0].text = weatherLabels.get('');
                    game.localPreviewWeather = weather.value;
                    playtest?.refresh();
                };
                controls.classList.add('active');
                for (const type of ['click', 'mousemove', 'touchstart', 'keydown']) {
                    controls.addEventListener(type, event => event.stopPropagation());
                }
                app.onClockDisplay = (minute, time) => {
                    playtest?.refresh();
                    clock.hidden = !game.localWorldTimeOverride;
                    slider.value = minute;
                    slider.setAttribute('aria-valuetext', time);
                    resume.disabled = game.localPreviewHour === undefined;
                };
                slider.oninput = () => {
                    game.localPreviewHour = slider.valueAsNumber / 60;
                    app.updateClockDisplay();
                };
                resume.onclick = () => {
                    game.localPreviewHour = undefined;
                    app.updateClockDisplay();
                };
            }
            if (inspectShadows) {
                const toggle = document.getElementById('shadow-proxy-toggle');
                let atlasReady = false;
                game.renderer.inspectShadowProxies = proxyMode === '1';
                const updateButton = () => {
                    toggle.textContent = game.renderer.inspectShadowProxies ? 'Show cast shadows' : 'Show shadow proxies';
                    document.getElementById('moonwave-preview').disabled = game.renderer.inspectShadowProxies;
                };
                game.renderer.worker.addEventListener('message', ({data}) => {
                    if (data.type !== 'shadowProxyAtlas') return;
                    toggle.hidden = data.available === false;
                    atlasReady = data.ready;
                    toggle.disabled = !!data.loading;
                    if (data.loading) {toggle.textContent = 'Loading shadow proxies…'; return;}
                    if (atlasReady) updateButton();
                    else toggle.textContent = 'Retry loading shadow proxies';
                });
                toggle.onclick = () => {
                    if (atlasReady) {
                        game.renderer.inspectShadowProxies = !game.renderer.inspectShadowProxies;
                        updateButton();
                    } else {
                        toggle.disabled = true;
                        toggle.textContent = 'Loading shadow proxies…';
                        game.renderer.worker.postMessage({type: 'retryShadowProxyAtlas'});
                    }
                };
            }
    		
    		if(app.isDesktop && app.supportsWorkers) {
    		    game.loadMap(mapId);
    		}
	
    		game.onGameStart(function() {
                app.clientUpdates = app.clientUpdates || new ClientUpdates(app);
                app.clientUpdates.start(game.client.connection);
                app.initEquipmentIcons();
                app.scheduleResize();
                if (!game.keyboardHandler) {
                    game.keyboardHandler = new KeyBoardHandler(game, app);
                    game.touchListener = new TouchListener(game);
                    game.gamepadListener = new GamePadListener(game);
                }
                if (new URLSearchParams(window.location.search).get('profileKills') === '1' && !window.__killAudioProbe) {
                    require(['kill-audio-probe'], function (probe) {
                        window.__killAudioProbe = probe.install(game);
                    });
                }
    		});
    		
            game.onDisconnect(function(message) {
                app.showDeath(message);
            });

            game.onPlayerDeath(function() {
                app.showDeath();
            });

    		game.onPlayerEquipmentChange(function() {
    		    app.initEquipmentIcons();
                setTimeout(() => game.renderStatistics(), 1000);
    		});
	
    		game.onPlayerInvincible(function() {
    		    $('#hitpoints').toggleClass('invincible');
    		});

    		game.onNbPlayersChange(function(worldPlayers, totalPlayers) {
    		    var setWorldPlayersString = function(string) {
        		        $("#instance-population").find("span:nth-child(2)").text(string);
        		        $("#playercount").find("span:nth-child(2)").text(string);
        		    },
        		    setTotalPlayersString = function(string) {
        		        $("#world-population").find("span:nth-child(2)").text(string);
        		    };
    		    
    		    $("#playercount").find("span.count").text(worldPlayers);
    		    
    		    $("#instance-population").find("span").text(worldPlayers);
    		    if(worldPlayers == 1) {
    		        setWorldPlayersString("player");
    		    } else {
    		        setWorldPlayersString("players");
    		    }
    		    
    		    $("#world-population").find("span").text(totalPlayers);
    		    if(totalPlayers == 1) {
    		        setTotalPlayersString("player");
    		    } else {
    		        setTotalPlayersString("players");
    		    }
    		});
	
            game.onAchievementUnlock(function(questName, endText, xpReward, medal, reward) {
                app.unlockAchievement(questName, endText, xpReward, medal, reward);
    		});

            game.onQuestHandout(function(questId) {
                app.showNewQuestPopup(questId);
            });

            game.onPlayerChoice(function(npcId, dialogue) {
                app.showChoicesPopup(npcId, dialogue);
            })

    		game.onNotification(function(message) {
    		    app.showMessage(message);
    		});
	
            app.initHealthBar();
            app.initResourcesDisplay();
	
            $('#nameinput').val('');
    		$('#chatbox').attr('value', '');
    		
            app.hideWindows();
            $('#foreground').click(function(event) {
                app.center();
                app.setMouseCoordinates(event);
                game.click();
                app.hideWindows();
            });

            $('#bubbles').on('click', '.interaction-prompt', function(event) {
                event.preventDefault();
                event.stopImmediatePropagation();
                if (game.keyboardHandler.movementIsBlocked()) return;
                game.touchListener.reset();
                if (this.dataset.tileX !== undefined && this.dataset.tileY !== undefined) {
                    game.interactAtTile(Number(this.dataset.tileX), Number(this.dataset.tileY));
                } else game.interact();
            });

            const resize = app.scheduleResize.bind(app);
            window.addEventListener('resize', resize);
            window.addEventListener('orientationchange', resize);
            window.visualViewport?.addEventListener('resize', resize);
            window.visualViewport?.addEventListener('scroll', resize);
            app.resizeUi();

            $('body').unbind('click');
            $('body').click(function(event) {
                if (app.christmasPostcards?.isOpen()) return;
                var hasClosedParchment = false;
                
                if($('#parchment').hasClass('credits')) {
                    if(game.started) {
                        app.closeInGameCredits();
                        hasClosedParchment = true;
                    } else {
                        app.toggleCredits();
                    }
                }
                
                if(game.started && !game.renderer.mobile && game.player && !hasClosedParchment) {
                    game.click();
                }
            });
            
            $('#respawn').click(function(event) {
                event.preventDefault();
                event.stopPropagation();
                game.restart();
            });
            $('#death').on('keydown', function(event) {
                event.stopPropagation(); // Keep native button keys out of chat/game shortcuts.
                if (event.key !== 'Tab') return;
                const controls = Array.from(this.querySelectorAll('button:not([hidden]):not(:disabled), a[href]'));
                const first = controls[0], last = controls[controls.length - 1];
                if (event.shiftKey && document.activeElement === first) {
                    event.preventDefault(); last.focus();
                } else if (!event.shiftKey && document.activeElement === last) {
                    event.preventDefault(); first.focus();
                }
            });
            
            $(document).mousemove(function(event) {
                if (app.christmasPostcards?.isOpen()) return;
            	app.setMouseCoordinates(event);
            	if(game.started) {
            	    game.movecursor();
            	}
            });

            $(document).keydown(function(e) {
            	var key = e.which;

                if(key === 13 && !$(e.target).closest('#chatbox').length) {
                    if($('#chatbox').hasClass('active')) {
                        app.hideChat();
                    } else {
                        app.showChat();
                    }
                }
            });
            
            $('#chatinput').attr('maxlength', Types.MAX_CHAT_LENGTH)
                .keydown(app.handleChatKeyboardInput.bind(app))
                .on('input', app.resizeChatInput.bind(app));
            window.addEventListener('resize', app.resizeChatInput.bind(app));
            $('#chatsend').click(app.sendChatMessage.bind(app));
            $('#chatbox').on('click touchstart', function (event) {
                event.stopPropagation();
            });
            $('#chatbox').on('keydown', function (event) {
                if (event.which === 27) app.hideChat();
                event.stopPropagation();
            });
            $('#bubbles').on('click touchstart', '.bubbleglobal, .chat-message', function (event) {
                event.stopPropagation();
            });

            $('#nameinput').keypress(function(event) {
                var name_el = $('#nameinput'),
                    name = name_el.val();


                if(event.keyCode === 13) {
                    if(name !== '') {
                        app.tryStartingGame(name, function() {
                            name_el.blur(); // exit keyboard on mobile
                        });
                        return false; // prevent form submit
                    } else {
                        return false; // prevent form submit
                    }
                }
            });

            $('#emoteMenuToggle').click(function(event) {
                event.preventDefault();
                event.stopImmediatePropagation();
                if (!$('#emoteMenu').hasClass('active')) app.hideChat();
                $('#emoteMenu').toggleClass('active');
                $(this).toggleClass('active', $('#emoteMenu').hasClass('active')).attr('aria-expanded', $('#emoteMenu').hasClass('active'));

                return false;
            });

            for (var emotion in Types.emotions) {
                var emotionDiv = $('<button type="button" class="emote" data-emotion="' + emotion + '" aria-label="' + emotion + '">' + Types.emotions[emotion] + '</button>');
                if (Types.unlockableEmotions[emotion]) {
                    emotionDiv.prop('disabled',true).attr('title',Types.unlockableEmotions[emotion] === 'event' ? 'Unlock through an event' : 'Unlock at the Points Exchange');
                }
                emotionDiv.click(function(event) {
                    game.emote($(event.target).data('emotion'));
                    $('#emoteMenu').removeClass('active');
                    $('#emoteMenuToggle').removeClass('active').attr('aria-expanded', 'false').focus();

                    event.preventDefault();
                    event.stopImmediatePropagation();
                    return false;
                });
                $('#emoteMenu').append(emotionDiv);
            }
            $('#game-emotes, #emoteMenu').on('keydown', function(event) {
                event.stopPropagation();
                if (event.key === 'Escape') {
                    $('#emoteMenu').removeClass('active');
                    $('#emoteMenuToggle').removeClass('active').attr('aria-expanded', 'false').focus();
                }
            });

            $('#mutebutton').click(function() {
                game.app.toggleSettings();
            });

            $('#keyboardCommandsButton').click(function(){
                setTimeout(function() {
                    $("#keyboardCommands").show();
                }, 250);
            });

            $('#gamepadCommandsButton').click(function(){
                console.log("sup");
                setTimeout(function() {
                    $("#gamepadCommands").show();
                }, 250);
            });            
            
            $(document).bind("keydown", function(e) {
                if ($(e.target).closest('#chatbox').length) {
                    return;
                }
                if ($(e.target).closest('#global').length && [32, 33, 34, 35, 36, 38, 40].indexOf(e.which) !== -1) {
                    return;
                }
            	var key = e.which,
            	    $chat = $('#chatinput');

                if($('#chatinput:focus').size() == 0 && $('#nameinput:focus').size() == 0) {
                    if(key === 13) { // Enter
                        if(game.ready) {
                            $chat.focus();
                            return false;
                        }
                    }
                    if(key === 32) { // Space
                        // game.togglePathingGrid();
                        return false;
                    }
                    if(key === 70) { // F
                        // game.toggleDebugInfo();
                        return false;
                    }
                    if(key === 27) { // ESC
                        app.hideWindows();
                        /*_.each(game.player.attackers, function(attacker) {
                            attacker.stop();
                        });*/
                        return false;
                    }
                    if(key === 65) { // a
                        // game.player.hit();
                        return false;
                    }
                } else {
                    if(key === 13 && game.ready) {
                        $chat.focus();
                        return false;
                    }
                }
            });
            
            if(game.renderer.tablet) {
                $('body').addClass('tablet');
            }
        });
    };
    
    initApp();
});
