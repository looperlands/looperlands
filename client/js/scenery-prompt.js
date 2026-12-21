define([], function () {
    return function prompt(game, nearby) {
        const action = nearby(game);
        if (!action) return false;
        const {target, token} = action, id = token.replace(/:/g, '-');
        if (game.lastActionBubbleId !== id || !game.bubbleManager.getBubbleById(id)) {
            if (game.lastActionBubbleId) game.destroyBubble(game.lastActionBubbleId);
            game.createBubble(id, game.getInteractionPrompt(target.label), () =>
                nearby(game)?.token === token, {duration: Infinity});
            game.assignBubbleTo({id, x: target.x * 16, y: target.y * 16});
            game.lastActionBubbleId = id;
        }
        return true;
    };
});
