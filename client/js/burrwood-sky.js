define(['burrwoodsky-worker'], function (Sky) {
    function preparation(game) {
        const sky = game.worldAmbience?.config?.sky, player = game.player;
        if (!sky?.active || game.mapId !== 'burrwood' || !player || player.isDead || player.isFishing) return;
        for (const scene of Sky.scenes) {
            const step = sky.preparations[scene.id] || 0;
            const target = scene.preps[step];
            if (!target || sky.done.includes(scene.id)) continue;
            if (Math.max(Math.abs(player.gridX - target.x), Math.abs(player.gridY - target.y)) <= 1) {
                return {target, token: 'prepare:' + scene.id + ':' + (step + 1)};
            }
        }
    }

    function prompt(game) {
        const action = preparation(game);
        if (!action) return false;
        const {target, token} = action, id = token.replace(/:/g, '-');
        if (game.lastActionBubbleId !== id || !game.bubbleManager.getBubbleById(id)) {
            if (game.lastActionBubbleId) game.destroyBubble(game.lastActionBubbleId);
            game.createBubble(id, game.getInteractionPrompt(target.label), () =>
                preparation(game)?.token === token, {duration: Infinity});
            game.assignBubbleTo({id, x: target.x * 16, y: target.y * 16});
            game.lastActionBubbleId = id;
        }
        return true;
    }

    function interact(game) {
        const action = preparation(game);
        if (!action) return false;
        game.client.sendWorldPhoto(0, [action.token]);
        return true;
    }

    function photoFocus(game) {
        const sky = game.worldAmbience?.config?.sky;
        if (!sky?.active || game.mapId !== 'burrwood') return;
        const {gridX, gridY} = game.player;
        const scene = Sky.scenes.find(({id, stand}) => !sky.done.includes(id) &&
            Math.hypot(gridX - stand.x, gridY - stand.y) <= Sky.focusRange);
        if (!scene) return;
        const {x, y} = Sky.boxes[scene.id];
        return {x: scene.x * 16 + x, y: scene.y * 16 + y};
    }

    // The exported tilesheet numbers its two-tile flowering shrubs in pairs.
    // Look only around the player's new cell, never across the map per frame.
    function flower(game) {
        const {map, player} = game;
        if (game.mapId !== 'burrwood') return;
        let closest, distance = 4;
        for (let y = player.gridY - 3; y <= player.gridY + 3; y++) {
            for (let x = player.gridX - 4; x <= player.gridX + 3; x++) {
                if (x < 0 || y < 0 || x >= map.width || y >= map.height) continue;
                const cell = map.data[y * map.width + x];
                if (!Array.isArray(cell) || !cell.some(id => id >= 1491 && id <= 1501 && id % 2)) continue;
                const d = Math.hypot(x + .5 - player.gridX, y - player.gridY);
                if (d < distance) {
                    closest = {x: x * 16 + 16, y: y * 16 + 2};
                    distance = d;
                }
            }
        }
        return closest;
    }

    function follow(game) {
        if (game.blueButterfly) game.renderer.setExtensionData('burrwood-blue', {flower: flower(game)});
    }

    function showCompanion(game, visible) {
        if (visible === !!game.blueButterfly) return;
        game.blueButterfly = visible;
        if (visible) {
            game.renderer.registerExtension('burrwood-sky-worker.js');
            follow(game);
        } else game.renderer.setExtensionData('burrwood-blue', null);
    }

    // The preference belongs to this avatar. Only the quest grants the companion.
    function companion(game, earned) {
        const {walletId, nftId} = game.storage;
        const owner = JSON.stringify([walletId, nftId]);
        if (owner !== game.butterflyPreference?.owner) {
            const key = walletId && nftId ? 'looperlands.blueButterfly.' + owner : null;
            let visible = true;
            try {
                if (key) visible = localStorage.getItem(key) !== 'false';
            } catch (_) { /* Private browsing can block storage. */ }
            game.butterflyPreference = {owner, key, visible};
        }
        game.blueButterflyEarned = earned;
        showCompanion(game, earned && game.butterflyPreference.visible);
    }

    function setButterflyVisible(game, visible) {
        if (!game.blueButterflyEarned) return;
        const preference = game.butterflyPreference;
        preference.visible = visible;
        showCompanion(game, visible);
        try {
            if (preference.key) localStorage.setItem(preference.key, String(visible));
        } catch (_) { /* Keep the choice for this session. */ }
    }

    return {prompt, interact, follow, photoFocus, setButterflyVisible,
        restore(game, quests) {
            companion(game, quests.some(row => row.id === Sky.id && row.status === 'COMPLETED'));
        },
        completed(game, name) {
            if (name === Sky.title) companion(game, true);
        }
    };
});
