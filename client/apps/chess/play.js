(() => {
    const guest = window.LooperArcadeGuest;
    const chat = window.LooperTableChat.create((text, scope) => guest.send('table-chat-send', {text, scope}));
    window.LooperTableChat.bindChess(chat);
    const board = document.querySelector('#board');
    const status = document.querySelector('#status');
    const filesLabel = document.querySelector('.files');
    const ranksLabel = document.querySelector('.ranks');
    const sides = {
        w: {name: document.querySelector('#white-player'), turn: document.querySelector('#white-turn'), avatar: document.querySelector('#white-avatar')},
        b: {name: document.querySelector('#black-player'), turn: document.querySelector('#black-turn'), avatar: document.querySelector('#black-avatar')}
    };
    const promotion = document.querySelector('#promotion');
    const claim = document.querySelector('#claim');
    const files = 'abcdefgh';
    const atlas = 'PNBRQKpnbrqk';
    const names = {p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king'};
    const modePicker = document.querySelector('#chess-modes');
    const playPerson = document.querySelector('#play-person');
    const cpuSettings = document.querySelector('#cpu-settings');
    const modesBack = document.querySelector('#chess-modes-back');
    const startFen = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
    let state, selected, promotions = [], focusIndex = 0, boardSide, worker, mode, playerName, showLocalChess;
    function playMoveSound(cue) {
        if (window.parent !== window) {
            guest.send('chess-sound', {cue});
            return;
        }
        // The standalone CPU board has no world AudioManager.
        const sound = new Audio('../../audio/sounds/' + cue + '.mp3');
        sound.volume = .18;
        sound.play()?.catch(() => {});
    }
    function onMatchState(handler) {
        showLocalChess = handler;
        guest.onChess(next => { if (mode === 'human') handler(next); });
    }
    function commands(action, input) {
        if (mode === 'cpu' && action === 'move') worker?.postMessage({type: 'move', move: input});
        if (mode === 'human') guest.send('chess-command', {action, input});
    }
    const colourName = color => color === 'w' ? 'White' : 'Black';

    const squares = Array.from({length: 64}, (_, index) => {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'square';
        button.tabIndex = index === 0 ? 0 : -1;
        board.append(button);
        return button;
    });

    function fenBoard(fen) {
        const cells = {};
        fen.split(' ')[0].split('/').forEach((rank, row) => {
            let column = 0;
            for (const piece of rank) {
                if (/^[1-8]$/.test(piece)) column += Number(piece);
                else cells[files[column++] + (8 - row)] = piece;
            }
        });
        return cells;
    }

    function choose(square) {
        if (!state?.legal?.length) return;
        promotion.hidden = true;
        const moves = selected ? state.legal.filter(move => move.startsWith(selected + square)) : [];
        if (moves.length > 1) {
            promotions = moves;
            promotion.hidden = false;
            promotion.querySelector('button').focus();
            return;
        }
        if (moves.length === 1) {
            selected = null;
            commands('move', moves[0]);
            renderBoard();
            return;
        }
        selected = state.legal.some(move => move.startsWith(square)) ? square : null;
        renderBoard();
    }

    function renderBoard() {
        const cells = fenBoard(state?.fen || startFen);
        const rotated = state?.colour === 'b';
        if (rotated !== boardSide) {
            boardSide = rotated;
            const labels = (parent, values) => parent.replaceChildren(...Array.from(values, value =>
                Object.assign(document.createElement('span'), {textContent: value})));
            labels(filesLabel, rotated ? 'hgfedcba' : files);
            labels(ranksLabel, rotated ? '12345678' : '87654321');
        }
        const legal = new Set((state?.legal || []).filter(move => selected && move.startsWith(selected)).map(move => move.slice(2, 4)));
        squares.forEach((button, index) => {
            const row = Math.floor(index / 8), col = index % 8;
            const square = files[rotated ? 7 - col : col] + (rotated ? 1 + row : 8 - row);
            const piece = cells[square];
            button.dataset.square = square;
            button.classList.toggle('dark', (row + col) % 2 === 1);
            button.classList.toggle('occupied', !!piece);
            const checked = state?.check && piece === (state.turn === 'w' ? 'K' : 'k');
            button.classList.toggle('checked', !!checked);
            button.classList.toggle('selected', selected === square);
            button.classList.toggle('legal', legal.has(square));
            button.classList.toggle('last', state?.last?.slice(0, 2) === square || state?.last?.slice(2, 4) === square);
            button.setAttribute('aria-label', [square, piece && colourName(/[A-Z]/.test(piece) ? 'w' : 'b') + ' ' + names[piece.toLowerCase()],
                legal.has(square) && 'legal destination', checked && 'in check'].filter(Boolean).join(', '));
            button.setAttribute('aria-pressed', String(selected === square));
            button.replaceChildren();
            if (piece) {
                const sprite = document.createElement('span');
                sprite.className = 'piece';
                sprite.setAttribute('aria-hidden', 'true');
                sprite.style.backgroundPosition = (atlas.indexOf(piece) * 100 / 11) + '% 0';
                button.append(sprite);
            }
        });
    }

    function restoreBoardFocus() { squares[focusIndex].focus(); }
    promotion.addEventListener('click', event => {
        const value = event.target.closest('button')?.value;
        const move = promotions.find(candidate => candidate.endsWith(value));
        if (!move) return;
        promotion.hidden = true;
        selected = null;
        commands('move', move);
        restoreBoardFocus();
    });
    function returnToModes(message = 'Choose an opponent.') {
        worker?.terminate();
        worker = undefined;
        mode = null;
        modePicker.hidden = false;
        modesBack.hidden = true;
        showLocalChess({seats: {}, fen: startFen});
        status.textContent = message;
        cpuSettings.querySelector('button').focus();
    }
    modesBack.addEventListener('click', () => returnToModes());
    window.addEventListener('pagehide', () => worker?.terminate());

    cpuSettings.addEventListener('submit', event => {
        event.preventDefault();
        if (mode) return;
        try {
            worker = new Worker('cpu-worker.mjs', {type: 'module'});
        } catch {
            returnToModes('CPU chess could not load. Try again or play a person.');
            return;
        }
        mode = 'cpu';
        modePicker.hidden = true;
        modesBack.hidden = false;
        status.textContent = 'Starting a private CPU game…';
        worker.onmessage = ({data}) => showLocalChess(data);
        worker.onerror = event => {
            event.preventDefault();
            returnToModes('CPU chess could not load. Try again or play a person.');
        };
        worker.postMessage({type: 'start', color: cpuSettings.elements.side.value,
            level: cpuSettings.elements.strength.value, name: playerName});
        restoreBoardFocus();
    });
    playPerson.addEventListener('click', () => {
        if (mode) return;
        mode = 'human';
        modePicker.hidden = true;
        status.textContent = 'Connecting to the table…';
        commands('open');
        restoreBoardFocus();
    });
    claim.addEventListener('click', () => commands('claim'));
    board.addEventListener('click', event => {
        const button = event.target.closest('button');
        if (button) choose(button.dataset.square);
    });
    board.addEventListener('focusin', event => {
        const index = squares.indexOf(event.target);
        if (index < 0 || index === focusIndex) return;
        squares[focusIndex].tabIndex = -1;
        event.target.tabIndex = 0;
        focusIndex = index;
    });
    function moveFocus(direction) {
        const row = Math.floor(focusIndex / 8), column = focusIndex % 8;
        const offset = {left: column > 0 ? -1 : 0, right: column < 7 ? 1 : 0,
            up: row > 0 ? -8 : 0, down: row < 7 ? 8 : 0}[direction];
        squares[focusIndex + offset].focus();
    }
    board.addEventListener('keydown', event => {
        if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.key)) return;
        event.preventDefault();
        moveFocus(event.key.slice(5).toLowerCase());
    });
    guest.onGamepad((button, down) => {
        if (!down) return;
        const direction = ['left', 'right', 'up', 'down'].includes(button);
        const panel = !modePicker.hidden ? modePicker : !promotion.hidden ? promotion : null;
        if (panel) {
            const choices = [...panel.querySelectorAll('button:enabled, select')];
            const current = choices.indexOf(document.activeElement);
            if (direction) {
                const step = button === 'left' || button === 'up' ? -1 : 1;
                const first = step < 0 ? choices.length - 1 : 0;
                choices[current < 0 ? first : (current + step + choices.length) % choices.length].focus();
            } else if (button === 'a') {
                const target = choices[current] || (panel === modePicker ? cpuSettings.querySelector('button') : choices[0]);
                if (target.tagName === 'SELECT') target.selectedIndex = (target.selectedIndex + 1) % target.options.length;
                else target.click();
            }
        } else if (direction) moveFocus(button);
        else if (button === 'a') {
            if (state?.result && mode === 'cpu') returnToModes();
            else squares[focusIndex].click();
        } else if (button === 'y' && !modesBack.hidden) modesBack.click();
        else if (button === 'x' && !claim.hidden) claim.click();
    });
    guest.onChessPortrait(({side, entityId, portrait}) => {
        if (state?.seats?.[side]?.entityId !== entityId || !sides[side]) return;
        const seat = sides[side];
        const {src, width, height, row} = portrait;
        const key = JSON.stringify([src, width, height, row]);
        if (seat.portrait?.key === key) return;
        const image = new Image();
        const request = seat.portrait = {key};
        image.onload = () => {
            if (request !== seat.portrait || width > image.naturalWidth || (row + 1) * height > image.naturalHeight) return;
            const canvas = seat.avatar;
            const ctx = canvas.getContext('2d');
            const scale = canvas.width / Math.max(width, height);
            const w = Math.round(width * scale), h = Math.round(height * scale);
            ctx.imageSmoothingEnabled = false;
            ctx.clearRect(0, 0, canvas.width, canvas.height);
            ctx.drawImage(image, 0, row * height, width, height, Math.round((canvas.width - w) / 2), canvas.height - h, w, h);
            canvas.hidden = false;
        };
        image.onerror = () => { if (seat.portrait === request) seat.portrait = null; };
        image.src = src;
    });
    onMatchState(next => {
        const lastFen = state?.fen;
        const previousSeats = state?.seats;
        if (mode) window.LooperChessMoveSounds(state, next).forEach(playMoveSound);
        state = next;
        if (lastFen !== next.fen || !next.legal?.length) {
            selected = null;
            promotion.hidden = true;
        }
        renderBoard();
        if (lastFen && next.fen !== lastFen && next.last && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
            const from = squares.find(button => button.dataset.square === next.last.slice(0, 2));
            const to = squares.find(button => button.dataset.square === next.last.slice(2, 4));
            const piece = to?.querySelector('.piece');
            if (from && piece?.animate) {
                const start = from.getBoundingClientRect(), end = to.getBoundingClientRect();
                piece.animate([{transform: 'translate(' + (start.x - end.x) + 'px,' + (start.y - end.y) + 'px)'},
                    {transform: 'translate(0,0)'}], {duration: 160, easing: 'steps(5, end)'});
            }
        }
        claim.hidden = !next.canClaimDraw;
        if (next.unavailable) {
            mode = null;
            modePicker.hidden = false;
            status.textContent = next.unavailable;
            playPerson.focus();
            return;
        }
        for (const [side, display] of Object.entries(sides)) {
            const {name, turn, avatar} = display;
            const seat = next.seats[side];
            if (seat?.entityId !== previousSeats?.[side]?.entityId) {
                display.portrait = null;
                avatar.hidden = true;
            }
            const active = next.started && !next.result && next.turn === side && next.seats.w?.connected && next.seats.b?.connected;
            name.textContent = seat?.name || 'Empty chair';
            turn.textContent = active ? 'To move' : seat && !seat.connected ? 'Rejoining' : '';
            name.closest('.seat').classList.toggle('turn', !!active);
        }
        status.textContent = next.error || (next.result
            ? (next.result.winner ? colourName(next.result.winner) + ' wins' : 'Draw') + ' · ' + next.result.reason
            : !next.started ? 'Waiting for a second player.'
                : !next.seats.w?.connected || !next.seats.b?.connected ? 'Opponent disconnected. Their chair is held for one minute.'
                    : (next.turn === next.colour ? 'Your turn' : next.cpu ? 'CPU is thinking…' : 'Opponent’s turn') + (next.check ? ' · Check' : ''));
    });
    renderBoard();
    if (window.parent === window) status.textContent = 'Play CPU here, or visit the Nexus Arcade to play a person.';
    else guest.connect({standaloneAvatar: false}).then(context => {
        playerName = context.name;
        playPerson.disabled = false;
        guest.send('loaded');
    }).catch(() => guest.send('error'));
})();
