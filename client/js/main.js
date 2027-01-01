
define(['jquery', 'app', 'clientupdates', 'fieldmenu', 'menunavigation', 'objective-guide', 'burrwood-guide', 'nowplaying', 'map-splash', 'sessionhistory'], function($, App, ClientUpdates, FieldMenu, MenuNavigation, ObjectiveGuide, BurrwoodGuide, NowPlaying, mapSplash, SessionHistory) {
    var app, game;
    const preview = new URLSearchParams(window.location.search);
    const localSession = ['localhost', '127.0.0.1', '[::1]'].includes(window.location.hostname) && preview.get('sessionId');
    const compareRenderers = localSession && preview.get('renderer') === 'webgpu';
    const gpuPreview = localSession && preview.get('burrwoodGPU') === '1';

    var initApp = function() {
        $(document).ready(function() {
        	app = new App();
            app.sessionHistory = new SessionHistory(window);
            app.clientUpdates = new ClientUpdates(app);

            app.clientUpdates.loadSession().then(() => {
                const data = app.storage.data;
                const {theme, message} = mapSplash(data.mapId);
                if (theme) document.getElementById('welcome').setAttribute('data-splash', theme);
                $('#welcomeMessage').text(message);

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
        
                $("#toggleInstructionsButton").click(function() {
                    app.hideWindows();
                    app.toggleInstructions();
                });

                $("#toggleMiniMapButton").click(function() {
                    app.hideWindows();
                    app.toggleMiniMap();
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
                if (compareRenderers && !preview.has('spot')) {
                    $('#welcomeMessage').text('Start a fresh local session to compare renderers.');
                    return;
                }
                if (compareRenderers || gpuPreview) {
                    // Local sessions are single-use. A reload needs a fresh character at the same stop.
                    const spot = preview.get('spot') || '';
                    const surfaces = compareRenderers && preview.get('surfaces') === '1';
                    const world = compareRenderers && preview.has('simulation');
                    const restart = (world ? '/world/' : surfaces ? '/surfaces/' : compareRenderers ? '/native/' : '/gpu/') +
                        (/^[a-z]+$/.test(spot) ? spot : '');
                    const settings = new URLSearchParams({sky: preview.get('sky') || '', art: preview.get('art') || ''});
                    if (world) {
                        settings.set('simulation', preview.get('simulation'));
                        settings.set('baseline', preview.get('baseline') || '0');
                    }
                    if (surfaces) {
                        settings.set('mode', preview.get('mode') || '1');
                        settings.set('wide', preview.get('wide') || '0');
                        if (preview.has('camera')) settings.set('camera', preview.get('camera'));
                    }
                    const url = compareRenderers ? restart + '?' + settings : restart;
                    if (error.response?.status === 404 && performance.getEntriesByType('navigation')[0]?.type === 'reload') {
                        window.location.replace(url);
                    } else {
                        $("#welcomeMessage").empty().append($('<a>').attr('href', url).text('Restart the Burrwood playtest'));
                    }
                    return;
                }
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
            const mode = preview.get('renderer');
            const proxyMode = preview.get('shadowProxies');
            const living = preview.has('living') && preview.get('previewClock') === '1';
            const inspectShadows = !living && (proxyMode === '1' || proxyMode === '0');
            // The landscape and Living World demos inspect the original compositor.
            game.compareRenderers = !!compareRenderers;
            const pinned = (localSession || preview.get('previewClock') === '1' || inspectShadows) &&
                (mode === 'webgl2' || mode === 'canvas');
            game.forceOriginalRenderer = !compareRenderers && (gpuPreview || living || pinned);
    		game.setup('#bubbles', canvas, background, foreground, input);
    		game.setStorage(app.storage);
    		app.setGame(game);
            game.nowPlaying = new NowPlaying(document.getElementById('now-playing'),
                () => game.audioManager.nextTrack(), () => game.audioManager.followAreaMusic());

            if (pinned) game.renderer.previewEnhancedLighting = mode === 'webgl2';
            const glowMode = preview.get('emissiveGlow');
            if (preview.get('previewClock') === '1' && (glowMode === '0' || glowMode === '1')) {
                app.settings.setEmissiveGlowPreview(glowMode === '1');
            }
            const localWebGL = localSession && mode === 'webgl2'
                && !preview.has('previewClock') && !preview.has('living') && !inspectShadows;
            if (compareRenderers) {
                require(['renderer-comparison'], function (previewUI) {previewUI.start(game, preview);});
            } else if (gpuPreview) {
                require(['burrwood-webgpu-preview'], function (demo) {demo.start(game, preview);});
            } else if (localWebGL) {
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
                game.renderer.worker.addEventListener('message', ({data}) => {
                    if (data.type !== 'renderBackend') return;
                    backend.hidden = false;
                    moonwave.hidden = data.backend !== 'webgl2';
                    backend.disabled = data.unavailable;
                    backend.title = data.unavailable ? 'WebGL2 unavailable' : 'Switch between GPU rendering and Canvas';
                    backend.textContent = data.backend === 'webgpu' ? 'WebGPU' : data.backend === 'webgl2' ? 'WebGL2' : 'Canvas';
                    backend.onclick = event => {
                        game.renderer.previewEnhancedLighting = data.backend === 'canvas';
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
                    app.fieldMenu = new FieldMenu(app);
                    app.menuNavigation = new MenuNavigation(app, game);
                    game.keyboardHandler = new KeyBoardHandler(game, app);
                    game.objectiveGuide = new ObjectiveGuide(game, {burrwood: BurrwoodGuide}, document.getElementById('objective-guide'));
                    if (new URLSearchParams(window.location.search).get('questHints') === '1') game.objectiveGuide.enabled = true;
                    game.touchListener = new TouchListener(game, document.getElementById('mobile-controls'));
                    game.gamepadListener = new GamePadListener(game);
                    if (app.usesMobileLayout()) app.sessionHistory.bindMobileBack(game);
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
                const label = count => count === 1 ? 'player' : 'players';
                $('#playercount .count').text(worldPlayers);
                $('#playercount .people-label').text(label(worldPlayers));
                $('#instance-population').text(worldPlayers + ' ' + label(worldPlayers) + ' in this world');
                $('#world-population').text(totalPlayers + ' ' + label(totalPlayers) + ' total');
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
                event.stopPropagation();
                if (app.menuNavigation?.back({toWorld: true})) return;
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
            document.addEventListener('fullscreenchange', resize);
            document.addEventListener('webkitfullscreenchange', resize);
            window.visualViewport?.addEventListener('resize', resize);
            window.visualViewport?.addEventListener('scroll', resize);
            app.resizeUi();

            $('body').unbind('click');
            $('body').click(function(event) {
                if (!$('body').hasClass('started') || app.christmasPostcards?.isOpen() || app.menuNavigation?.activePanel()) return;
                var hasClosedParchment = false;
                
                if($('#parchment').hasClass('credits')) {
                    if(game.started) {
                        app.closeInGameCredits();
                        hasClosedParchment = true;
                    } else {
                        app.toggleCredits();
                    }
                }
                
                if (game.started && !game.renderer.mobile && game.player && !hasClosedParchment) {
                    // On wide touch screens the controls can sit outside the canvas.
                    if (game.touchListener?.inControlArea(event)) return;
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

            $('#show-players').click(function() {
                app.hideWindows();
                app.showChat('players');
            });

            $('#emoteMenuToggle, #chat-emotes').click(function(event) {
                event.preventDefault();
                event.stopImmediatePropagation();
                if (app.menuNavigation.isSuspended() || $('#dialogue-popup').hasClass('active')) return;
                const opening = !$('#emoteMenu').hasClass('active');
                if (opening) {
                    app.hideWindows();
                    app.progressionCards.closeAll();
                }
                app.setEmotesOpen(opening);
            });

            for (var emotion in Types.emotions) {
                var emotionDiv = $('<button type="button" class="emote" data-emotion="' + emotion + '" aria-label="' + emotion + '">' + Types.emotions[emotion] + '</button>');
                if (Types.unlockableEmotions[emotion]) {
                    emotionDiv.prop('disabled',true).attr('title',Types.unlockableEmotions[emotion] === 'event' ? 'Unlock through an event' : 'Unlock at the Points Exchange');
                }
                emotionDiv.click(function(event) {
                    game.emote($(event.target).data('emotion'));
                    app.menuNavigation.back();

                    event.preventDefault();
                    event.stopImmediatePropagation();
                    return false;
                });
                $('#emoteMenu').append(emotionDiv);
            }

            if(game.renderer.tablet) {
                $('body').addClass('tablet');
            }
        });
    };
    
    initApp();
});
