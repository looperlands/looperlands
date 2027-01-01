/* LooperLands arcade host. Session credentials and score tickets stay outside the iframe. */
(function (root) {
    'use strict';
    let active = null;

    function avatarContext(game, baseURL) {
        const player = game.player;
        const sprite = player && (player.getArmorSprite ? player.getArmorSprite() : player.sprite);
        if (!sprite || !sprite.filepath || !sprite.animationData) {
            throw new Error('Your Looper is still loading. Try the cabinet again in a moment.');
        }
        const src = new URL(sprite.filepath, baseURL);
        if (!['http:', 'https:'].includes(src.protocol)) throw new Error('Unsupported avatar image.');
        const width = Number(sprite.width), height = Number(sprite.height);
        if (!(width > 0 && height > 0 && width <= 512 && height <= 512)) throw new Error('Invalid avatar dimensions.');
        // Static sprites may be loaded at 2x/3x by the world renderer. Dynamic NFTs use 1x.
        const sourceScale = sprite.dynamicNFT ? 1 : (Number(sprite.scale) || 1);
        return {
            name: String(player.name || 'Looper').slice(0, 40),
            muted: game.audioManager?.enabled === false,
            avatar: {src: src.href, config: {
                width: width * sourceScale, height: height * sourceScale,
                scale: 56 / (Math.max(width, height) * sourceScale),
                offset_x: 0, offset_y: 0,
                animations: JSON.parse(JSON.stringify(sprite.animationData))
            }}
        };
    }

    function chessPortrait(game, entityId, baseURL) {
        const player = entityId === game.player.id ? game.player : game.getEntityById(entityId);
        if (!player) return null;
        try {
            const {src, config} = avatarContext({player}, baseURL).avatar;
            const row = config.animations.idle_down?.row;
            return Number.isInteger(row) && row >= 0 ? {src, width: config.width, height: config.height, row} : null;
        } catch {
            return null;
        }
    }

    function isGuestMessage(event, frame, origin) {
        return event.source === frame.contentWindow && event.origin === origin &&
            event.data && event.data.channel === 'looper-arcade-v1';
    }

    // Each run captures its own server ticket, even if a replay starts before the first request returns.
    function scoreSession(highscores, boardId, present) {
        let run;
        return {
            start(play) {
                if (!Number.isSafeInteger(play) || play < 1 || (run && play <= run.play)) return;
                run = {play, ticket: highscores.startRun(boardId).catch(() => null)};
                return true;
            },
            finish(play, value) {
                if (!run || run.play !== play || run.finished) return;
                const final = run;
                final.finished = final.ticket.then(async ticket => {
                    if (!ticket) return false;
                    const receipt = await highscores.finishRun(boardId, ticket, value);
                    if (run === final) present?.(receipt, {boardId, runId:ticket, value});
                    return true;
                }).catch(() => false);
                return final.finished;
            },
            async open(stillOpen) {
                await run?.finished;
                if (stillOpen()) highscores.open(boardId);
            }
        };
    }

    // Share the world's deterministic pixel mask, including its reduced-motion fade.
    function dissolveAvatar(game) {
        const player = game.player;
        if (!Number.isFinite(game.currentTime)) return {duration: 0, finish() {}};
        const duration = game.app?.settings?.getReducedMotion?.() ? 120 : 600;
        const previous = player.pixelDissolve;
        const outgoing = {startedAt: game.currentTime, duration, incoming: false};
        player.pixelDissolve = outgoing;
        return {duration, finish(animate = true) {
            // Never overwrite a newer death/respawn effect or a replacement player.
            if (game.player !== player || player.pixelDissolve !== outgoing) return;
            player.pixelDissolve = animate && !player.isDead && !game.disconnected
                ? {startedAt: game.currentTime, duration, incoming: true} : (previous || null);
        }};
    }

    const cabinets = {
        highpost: {title: 'High Post', credit: 'BURRWOOD', avatar: false, boards: []},
        chess: {title: 'Nexus Chess', credit: 'DUCKVILLE', avatar: false, boards: []},
        bowling: {title: 'Nexus Bowling', credit: 'DUCKVILLE', avatar: false, boards: ['bowling.tenpin-solo-v1']},
        darts: {title: 'Nexus Darts', credit: 'DUCKVILLE', avatar: true, boards: ['darts.nexus-nine']},
        spaceowls: {title: 'Space Owls', credit: 'M88N LABS × LOOPERLANDS', avatar: true, boards: ['spaceowls.classic']},
        pocketpool: {title: 'Pocket Pool', credit: 'DUCKVILLE', avatar: false, boards: ['pocketpool.solo', 'pocketpool.cpu', 'pocketpool.duel']}
    };

    function open(game, options = {}, cabinetId = 'spaceowls') {
        const cabinet = cabinets[cabinetId];
        if (active) return active;
        if (!game.player || game.player.isDead || game.disconnected) throw new Error('Return to the world before opening the arcade.');
        const context = cabinet.avatar ? avatarContext(game, document.baseURI) : {name: String(game.player.name || '').slice(0, 40), muted: game.audioManager?.enabled === false};
        const highscores = window.LooperHighscores;
        context.globalScores = !!highscores;
        const sessions = new Map();
        let currentBoard;
        let container = document.getElementById('minigame');
        if (container?.classList.contains('active')) throw new Error('Close the other mini-game first.');
        const created = !container;
        if (!container) {
            container = document.createElement('div'); container.id = 'minigame';
            document.body.append(container);
        }
        if (!document.getElementById('looper-arcade-style')) {
            const style = document.createElement('link');
            style.id = 'looper-arcade-style'; style.rel = 'stylesheet';
            style.href = new URL('css/arcade.css', document.baseURI).href;
            document.head.append(style);
        }
        const previous = {
            classes: container.className, style: container.getAttribute('style'),
            loaded: game.minigameLoaded, focus: document.activeElement,
            children: [...container.children].map(child => [child, child.hidden]),
            music: game.audioManager?.currentMusic
        };
        previous.children.forEach(([child]) => { child.hidden = true; });
        container.className = 'active clickable ll-arcade-open';
        container.removeAttribute('style');
        const bowling = cabinetId === 'bowling';
        if (bowling) container.classList.add('ll-arcade-open--bowling');
        const darts = cabinetId === 'darts';
        const chess = cabinetId === 'chess';
        const highPost = cabinetId === 'highpost';
        if (highPost) {
            context.soundVolume = game.audioManager?.volumes?.sound ?? 1;
            context.reducedMotion = !!game.app?.settings?.getReducedMotion?.();
        }
        if (darts) {
            context.combatInfo = {
                combo: game.app.settings.isCombatInfoVisible('combo'),
                comboPraise: game.app.settings.isCombatInfoVisible('comboPraise')
            };
        }
        const transition = darts || chess || highPost ? {duration: 0, finish() {}} : dissolveAvatar(game);
        if (transition.duration) {
            container.classList.add('ll-arcade-entering');
            container.style.opacity = '0';
        }
        const entryTimer = setTimeout(() => {
            container.style.removeProperty('opacity');
            container.classList.remove('ll-arcade-entering');
        }, transition.duration ? transition.duration + 80 : 0);
        const panel = document.createElement('section');
        panel.className = 'll-arcade-panel game-panel'; panel.setAttribute('role', 'dialog');
        panel.setAttribute('aria-modal', 'true'); panel.setAttribute('aria-label', cabinet.title + ' arcade');
        panel.innerHTML = `<header class="ll-arcade-bar"><strong class="game-panel-title">${cabinet.title} <span>${cabinet.credit}</span></strong><button type="button" class="game-button">Return to world <kbd>Esc</kbd></button></header><p class="ll-arcade-loading" role="status">Bringing your Looper into the arcade…</p>`;
        // LL listens for world clicks on body; modal controls must not bubble there.
        for (const type of ['click', 'mousedown', 'mouseup', 'touchstart', 'touchend']) {
            panel.addEventListener(type, event => event.stopPropagation());
        }
        const closeButton = panel.querySelector('button');
        const chatbox = game.app?.socialChat?.panel;
        const chatHome = chatbox ? document.createComment('world chat position') : null;
        let worldChatButton;
        if (chatbox) {
            chatbox.before(chatHome);
            worldChatButton = document.createElement('button');
            worldChatButton.type = 'button';
            worldChatButton.className = 'game-button ll-arcade-world-chat';
            worldChatButton.textContent = 'World chat';
            worldChatButton.setAttribute('aria-controls', 'chatbox');
            closeButton.before(worldChatButton);
            game.app.socialChat.setArcadeBadge?.(worldChatButton);
            worldChatButton.addEventListener('click', () => {
                if (panel.contains(chatbox) && chatbox.classList.contains('active')) {
                    game.app.hideChat();
                } else {
                    active.resetGamepad();
                    panel.append(chatbox);
                    game.app.showChat();
                }
            });
        }
        const status = panel.querySelector('[role="status"]');
        const frame = document.createElement('iframe');
        frame.title = cabinet.title + ' — free play';
        frame.setAttribute('allow', 'autoplay');
        frame.referrerPolicy = 'no-referrer';
        frame.src = new URL(`apps/${cabinetId}/index.html?embedded=1`, document.baseURI).href;
        panel.append(frame); container.append(panel);
        game.keyboardHandler?.handleBlur?.();
        game.touchListener?.reset?.();
        game.player?.disengage?.();
        game.player?.stop?.();
        game.player.pathRequestId = (game.player.pathRequestId || 0) + 1;
        game.minigameLoaded = true;
        game.audioManager?.fadeOutCurrentMusic?.(0.05);
        let result = null, closed = false, chessPortraitTimer, bowlingAvatarTimer;
        function showLoadError() {
            status.hidden = false;
            status.textContent = cabinet.title + ' could not load. Return to the world and try again.';
        }
        const timeout = setTimeout(showLoadError, 15000);
        const close = (settings = {}) => {
            if (closed) return;
            closed = true;
            window.LooperRecords?.dismiss(panel);
            if (bowling) {
                game.audioManager?.stopBowlingRoll?.();
                game.client.sendMessage([Types.Messages.BOWLING, 'leave', 0, 0, 0, 0]);
            }
            if (darts) game.client.sendMessage([Types.Messages.DARTS, 'leave']);
            if (chess) game.client.sendMessage([Types.Messages.CHESS, 'leave', '']);
            if (highPost) {
                game.client.sendMessage([Types.Messages.HIGHPOST, 'leave', -1]);
                highscores?.close?.('highpost.long-table-v1');
            }
            for (const board of sessions.keys()) highscores.close?.(board);
            clearTimeout(timeout);
            clearTimeout(entryTimer);
            clearTimeout(chessPortraitTimer);
            clearTimeout(bowlingAvatarTimer);
            transition.finish(settings.rearm !== false);
            window.removeEventListener('message', onMessage);
            document.removeEventListener('keydown', onKey, true);
            if (chatHome) {
                game.app.socialChat.setArcadeBadge?.(null);
                if (panel.contains(chatbox)) game.app.hideChat();
                chatHome.replaceWith(chatbox);
            }
            // Destroying the browsing context stops all game loops, listeners and sound.
            panel.remove();
            if (created) container.remove();
            else {
                container.className = previous.classes;
                if (previous.style === null) container.removeAttribute('style');
                else container.setAttribute('style', previous.style);
                previous.children.forEach(([child, hidden]) => { child.hidden = hidden; });
            }
            game.minigameLoaded = previous.loaded;
            if (settings.resumeMusic !== false && previous.music && game.audioManager?.enabled) {
                game.audioManager.clearFadeOut?.(previous.music);
                game.audioManager.playMusic?.(previous.music);
            }
            active = null;
            game.arcadeSession = null;
            previous.focus?.focus?.({preventScroll: true});
            if (settings.rearm !== false) options.onClose?.(result);
        };
        function onKey(event) {
            if (!panel.contains(event.target) && event.target !== document.body) return;
            if (chatbox && panel.contains(chatbox) && chatbox.classList.contains('active')) {
                if (event.key === 'Escape' && chatbox.contains(event.target)) {
                    event.preventDefault(); event.stopImmediatePropagation();
                    game.app.hideChat();
                    worldChatButton.focus({preventScroll:true});
                    return;
                }
                if (event.key === 'Tab') return;
            }
            if (event.key === 'Escape') {
                event.preventDefault(); event.stopImmediatePropagation(); close();
            } else if (event.key === 'Tab') {
                if (worldChatButton && !event.shiftKey && event.target === worldChatButton) return;
                if (worldChatButton && event.shiftKey && event.target === closeButton) return;
                // Parent document focus stays in the modal. Guest handles its own boundary.
                event.preventDefault(); event.stopImmediatePropagation();
                frame.contentWindow.focus();
                frame.contentWindow.postMessage({channel: 'looper-arcade-v1', type: 'focus-entry', last: event.shiftKey}, window.location.origin);
            }
        }
        function receiveDarts(state) {
            const actor = state.actor && game.getEntityById(state.actor);
            let avatar;
            if (actor && actor !== game.player) {
                // A nearby player may still be loading their sprite when a turn begins.
                try { avatar = avatarContext({player: actor}, document.baseURI).avatar; } catch {}
            }
            frame.contentWindow.postMessage({channel: 'looper-arcade-v1', type: 'darts', state, avatar}, window.location.origin);
        }
        function receiveChess(state) {
            clearTimeout(chessPortraitTimer);
            frame.contentWindow.postMessage({channel: 'looper-arcade-v1', type: 'chess', state}, window.location.origin);
            const pending = new Map(Object.entries(state.seats || {}).filter(([, seat]) => seat?.entityId != null));
            function sendPortraits(attempt = 0) {
                for (const [side, seat] of pending) {
                    const portrait = chessPortrait(game, seat.entityId, document.baseURI);
                    if (!portrait) {
                        if (!seat.connected) pending.delete(side);
                        continue;
                    }
                    frame.contentWindow.postMessage({
                        channel: 'looper-arcade-v1', type: 'chess-portrait', side, entityId: seat.entityId, portrait
                    }, window.location.origin);
                    pending.delete(side);
                }
                // The nearby Looper can enter the room before their world sprite is available.
                if (pending.size && attempt < 20) chessPortraitTimer = setTimeout(() => sendPortraits(attempt + 1), 250);
            }
            sendPortraits();
        }
        function onMessage(event) {
            if (!isGuestMessage(event, frame, window.location.origin)) return;
            if (event.data.type === 'cabinet-cue' && (cabinetId === 'pocketpool' || cabinetId === 'spaceowls')) {
                const {cue, level} = event.data;
                if (typeof cue === 'string' && cue.length <= 16 && Number.isInteger(level) && level >= 0 && level <= 4) {
                    game.emitCabinetCue?.(cabinetId, cue, level);
                }
                return;
            }
            if ((chess || bowling) && event.data.type === 'table-chat-send') {
                const {text, scope} = event.data;
                if (typeof text === 'string' && text.length <= 240 && Number.isSafeInteger(scope)) {
                    game.client.sendMessage([Types.Messages.TABLE_CHAT, cabinetId, text, scope]);
                }
                return;
            }
            if (chess && event.data.type === 'chess-sound') {
                const {cue} = event.data;
                if (['chess-tap', 'chess-capture', 'chess-check', 'chess-mate'].includes(cue)) {
                    game.audioManager?.playSound(cue, false);
                }
                return;
            }
            if (highPost && event.data.type === 'open-highscores') {
                if (event.data.board === 'highpost.long-table-v1') highscores?.open(event.data.board);
                return;
            }
            if (highPost && event.data.type === 'highpost-command') {
                const {action, id = -1} = event.data;
                if (['open', 'join', 'join-classic', 'cpu', 'ready', 'draw', 'rematch'].includes(action) &&
                    Number.isInteger(id) && id >= -1 && id < 54) {
                    game.client.sendMessage([Types.Messages.HIGHPOST, action, id]);
                }
                return;
            }
            if (chess && event.data.type === 'chess-command') {
                const {action, input} = event.data;
                if (['open', 'claim'].includes(action)) game.client.sendMessage([Types.Messages.CHESS, action, '']);
                if (action === 'move' && typeof input === 'string' && /^[a-h][1-8][a-h][1-8][qrbn]?$/.test(input)) {
                    game.client.sendMessage([Types.Messages.CHESS, action, input]);
                }
                return;
            }
            if (bowling && event.data.type === 'bowling-command') {
                const {action, revision = 0, position = 0, angle = 0, power = 0} = event.data;
                return game.client.sendMessage([Types.Messages.BOWLING, action, revision, position, angle, power]);
            }
            if (darts && event.data.type === 'darts-open') return game.client.sendMessage([Types.Messages.DARTS, 'open']);
            if (darts && event.data.type === 'darts-actor') return receiveDarts({actor: event.data.actor});
            // Older Space Owls guests omit the board because the cabinet has only one.
            const board = event.data.board ?? (cabinet.boards.length === 1 ? cabinet.boards[0] : null);
            const scores = sessions.get(board);
            if (event.data.type === 'ready') {
                sessions.clear();
                currentBoard = null;
                window.LooperRecords?.dismiss(panel);
                if (highscores) for (const id of cabinet.boards) {
                    const session = scoreSession(highscores, id, (receipt, context) => {
                        if (!closed && currentBoard === id && sessions.get(id) === session) showRecord(receipt, context);
                    });
                    sessions.set(id, session);
                }
                frame.contentWindow.postMessage({channel: 'looper-arcade-v1', type: 'init', context}, window.location.origin);
            } else if (event.data.type === 'loaded') {
                clearTimeout(timeout); status.hidden = true; frame.contentWindow.focus();
            } else if (event.data.type === 'error') {
                clearTimeout(timeout); showLoadError();
            } else if (event.data.type === 'close') close();
            else if (event.data.type === 'focus-exit') closeButton.focus();
            else if (event.data.type === 'start-run' && !darts && !bowling && scores?.start(event.data.play)) {
                currentBoard = board;
                window.LooperRecords?.dismiss(panel);
            }
            else if (event.data.type === 'open-highscores') scores?.open(() => !closed);
            else if (event.data.type === 'result' && !bowling) {
                const {score, level} = event.data;
                if (Number.isSafeInteger(score) && score >= 0 && Number.isSafeInteger(level) && level > 0) {
                    result = {score, level, verified: false};
                    const play = event.data.play;
                    scores?.finish(play, score)?.then(saved => {
                        if (!closed && sessions.get(board) === scores) frame.contentWindow.postMessage({
                            channel: 'looper-arcade-v1', type: 'score-status', board, play, saved: !!saved
                        }, window.location.origin);
                    });
                }
            }
        }
        closeButton.addEventListener('click', event => {
            event.preventDefault(); event.stopPropagation(); close();
        });
        window.addEventListener('message', onMessage);
        document.addEventListener('keydown', onKey, true);
        closeButton.focus();
        function showRecord(receipt, context) {
            return window.LooperRecords?.show(receipt, {...context, scope:panel, reduced:game.app?.settings?.getReducedMotion?.()});
        }
        const whileOpen = receive => state => { if (!closed) receive(state); };
        active = game.arcadeSession = chess ? {close, blocksWorldGamepad: true, receiveChess: whileOpen(receiveChess)}
            : darts ? {close, blocksWorldGamepad: true, receiveDarts: whileOpen(receiveDarts)} : {close};
        active.resetGamepad = () => {
            if (!closed) frame.contentWindow.postMessage({channel: 'looper-arcade-v1', type: 'gamepad-reset'}, window.location.origin);
        };
        active.handleGamepad = (button, down) => {
            if (closed) return;
            if (chatbox && panel.contains(chatbox) && chatbox.classList.contains('active')) {
                if (button === 'b' && down) game.app.hideChat();
                return;
            }
            if (button === 'b') {
                if (down) close();
                return;
            }
            frame.contentWindow.postMessage({channel: 'looper-arcade-v1', type: 'gamepad', button, down}, window.location.origin);
        };
        if (highPost) {
            active.blocksWorldGamepad = true;
            active.receiveHighPost = whileOpen(state => frame.contentWindow.postMessage({
                channel: 'looper-arcade-v1', type: 'highpost', state
            }, window.location.origin));
        }
        active.receiveRecord = receipt => {
            if (!closed && (darts || bowling) && cabinet.boards.includes(receipt?.boardId)) showRecord(receipt, receipt);
        };
        if (bowling) {
            active.blocksWorldGamepad = true;
            active.receiveBowling = state => {
                if (closed) return;
                if (state.type === 'roll') game.audioManager?.playBowlingRoll?.(state);
                if (state.type === 'closed') game.audioManager?.stopBowlingRoll?.();
                frame.contentWindow.postMessage({channel: 'looper-arcade-v1', type: 'bowling', state}, window.location.origin);
                if (state.type === 'table' || state.type === 'closed' || state.type === 'busy') clearTimeout(bowlingAvatarTimer);
                if (state.type !== 'table' || !Array.isArray(state.actors)) return;
                const pending = new Set(state.actors);
                function sendAvatars(attempt = 0) {
                    if (closed) return;
                    for (const actorId of pending) {
                        const actor = actorId === game.player.id ? game.player : game.getEntityById(actorId);
                        try {
                            const {avatar} = avatarContext({player: actor}, document.baseURI);
                            frame.contentWindow.postMessage({
                                channel: 'looper-arcade-v1', type: 'bowling-avatar', actorId, avatar
                            }, window.location.origin);
                            pending.delete(actorId);
                        } catch {
                            // The player's world sprite can arrive after the room snapshot.
                        }
                    }
                    if (pending.size && attempt < 20) bowlingAvatarTimer = setTimeout(() => sendAvatars(attempt + 1), 250);
                }
                sendAvatars();
            };
        }
        return active;
    }
    const api = {open, avatarContext, chessPortrait, isGuestMessage, dissolveAvatar, scoreSession};
    if (typeof module !== 'undefined' && module.exports) module.exports = api;
    else root.LooperArcade = api;
})(typeof window !== 'undefined' ? window : globalThis);
