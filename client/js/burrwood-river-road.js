define(['burrwood-river-race'], function (RiverRace) {
    // Both sheets have a 144 × 32 landscape and a 16 × 16 paper cutout on the right.
    function trial(game, name, position, duration = Infinity) {
        const canvas = document.createElement('canvas'), image = new Image();
        canvas.width = 144;
        canvas.height = 32;
        canvas.style.cssText = 'position:static;display:block;width:100%;max-width:432px;margin:10px auto 0;image-rendering:pixelated';
        const ctx = canvas.getContext('2d');
        const still = game.app.settings?.getReducedMotion?.();
        image.onload = () => {
            const start = performance.now();
            function draw(now) {
                if (!canvas.isConnected) return;
                const [x, y] = position(still ? 3000 : now - start);
                ctx.drawImage(image, 0, 0, 144, 32, 0, 0, 144, 32);
                ctx.drawImage(image, 144, 0, 16, 16, Math.round(x), Math.round(y), 16, 16);
                if (!still && now - start < duration) requestAnimationFrame(draw);
            }
            requestAnimationFrame(draw);
        };
        image.src = 'img/parallax/burrwood-' + name + '.png';
        return canvas;
    }

    function present(game, action, {readingTitle, message}, data, current) {
        const read = text => game.app.showReadingPopup(readingTitle, text);
        const sound = name => game.audioManager?.playSound(name);
        function taps(times, last) {
            times.forEach((time, i) => setTimeout(() => {
                if (current()) sound(i === times.length - 1 ? last : 'chess-tap');
            }, time));
        }
        if (action === 'turnWinch') {
            const jammed = game.map.mill?.jammed;
            taps([0, 240, 480], jammed ? 'chess-check' : 'toast-clink');
            read(message + '\n\n' + (jammed ? 'Click. Click. CLUNK. The third tooth catches against Pike’s brake.' :
                'Click. Click. Click. The red wool slips past your paw and the drum spins freely.'));
        } else if (action === 'knockPipe') {
            const knock = {text: 'Tap tap … tap'};
            game.app.showDialoguePopup({text: message, options: [knock, {text: 'Tap … tap tap'}]}, {
                readingTitle, onChoice: option => {
                    if (!current()) return;
                    if (option === knock) {
                        taps(data.text ? [0, 160, 600] : [0, 160, 600, 1100, 1260, 1700], 'toast-clink');
                        read(data.text || 'Pea taps back. A loose washer rattles somewhere in the pipe to the southeast.');
                    } else {
                        taps([0, 440, 600], 'chess-tap');
                        read('A single drop lands on your nose. The two close dents come first.');
                    }
                }
            });
        } else if (action === 'flyPaperPlane') {
            let x = 0;
            const illustration = trial(game, 'gust', ms => {
                x = Math.round(128 - Math.abs(ms % 4800 - 2400) * 128 / 2400);
                return [x, 8 + Math.sin(ms / 240) * 2];
            });
            const launch = {text: 'Launch'};
            game.app.showDialoguePopup({text: message, options: [launch, {text: 'Leave'}]}, {
                readingTitle, illustration, onChoice: option => {
                    if (option !== launch || !current()) return;
                    // The gust spans pixels 88–119. Judge the centre of the last visible pose.
                    const caught = x + 8 >= 88 && x + 8 < 120;
                    sound(caught ? 'toast-clink' : 'chess-tap');
                    read(caught ? 'A gust lifts the plane straight into Cob’s basket. A tiny green flag goes up!' :
                        'The plane loops back and lands behind your ear. Try another gust.');
                }
            });
        } else if (action === 'floatTestBoat') {
            const launch = {text: 'Let go'};
            game.app.showDialoguePopup({text: message, options: [launch, {text: 'Keep it dry'}]}, {
                readingTitle, onChoice: option => {
                    if (option !== launch || !current()) return;
                    sound('burrwood-splash');
                    const illustration = trial(game, 'eddy', ms => {
                        if (ms < 700) return [ms / 14, 8];
                        if (ms >= 2400) return [Math.min(128, 50 + (ms - 2400) / 7), 8];
                        const angle = (ms - 700) * 2 * Math.PI / 1700;
                        return [34 + 16 * Math.cos(angle), 8 + 5 * Math.sin(angle)];
                    }, 3000);
                    game.app.showDialoguePopup({text: 'One slow circle in the eddy, then straight through the bend. Minnow whistles from the wheel.', options: [{text: 'Close'}]},
                        {readingTitle, illustration});
                }
            });
        } else if (action === 'lookRiverBottle' && data.drawing) {
            const sail = data.drawing === 'sail';
            game.app.showReadingPopup(readingTitle, data.text, {name: sail ? 'Special delivery' : 'Twelve tails',
                image: sail ? 'img/parallax/burrwood-sail.png' : 'img/parallax/burrwood-swim.png'});
        } else return false;
        return true;
    }

    function playActivity(game, activity, current) {
        if (activity?.action !== 'millRingBell' || activity.failed) return;
        game.audioManager?.playSound('toast-clink');
        setTimeout(() => {
            if (current()) game.audioManager?.playSound('toast-clink');
        }, 420);
    }

    function launchRace(game, tile, stage, current) {
        RiverRace.start(game, () => {
            if (current()) game.showTileActionBubble(tile, stage);
        });
    }

    return {present, playActivity, launchRace};
});
