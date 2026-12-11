(function (factory) {
    if (typeof define === 'function' && define.amd) define(['../../shared/js/cabinet-cues'], factory);
    else if (typeof module !== 'undefined') module.exports = factory(require('../../shared/js/cabinet-cues'));
})(function ({interval}) {
    const id = 'outer-arcade-fx';
    const effects = new WeakMap();
    const luckyDuration = 440;
    const duration = {
        spaceowls: {flyby: 640, pickup: 470, wave: 600}
    };

    function cue(game, cabinet, type, level) {
        const {player, map, renderer, currentTime} = game;
        if (map?.mapId !== 'duckville' || !game.started || game.disconnected || game.isStopped ||
            game.minigameLoaded || !player || player.isDead || !Number.isFinite(currentTime) || !renderer) return;
        const trigger = map.triggers?.[cabinet];
        const kind = trigger?.minigame;
        // This cue comes from successful server settlement, never from a client CABINET_CUE.
        const ms = kind === 'luckyfunkz' && type === 'settled-light' && level === 0 ? luckyDuration :
            Object.hasOwn(duration, kind) && interval(kind, type, level) ? duration[kind][type] : 0;
        if (!ms) return;
        const anchor = trigger.promptAnchor;
        const scene = map.getCurrentScene({gridX: trigger.x, gridY: trigger.y});
        if (!Number.isSafeInteger(scene?.id) || map.getCurrentScene(player) !== scene ||
            !Number.isFinite(anchor?.x) || !Number.isFinite(anchor?.y)) return;
        const previous = effects.get(game);
        if (previous?.renderer !== renderer) renderer.registerExtension('outer-arcade-fx-worker.js');
        const entries = previous?.map === map ? previous.entries.filter(effect =>
            effect.cabinet !== cabinet && currentTime - effect.at < effect.duration) : [];
        entries.push({kind, type, cabinet, at: currentTime, duration: ms,
            scene: scene.id, x: anchor.x * 16, y: anchor.y * 16 - 4, level});
        effects.set(game, {renderer, map, entries});
        renderer.setExtensionData(id, entries);
    }

    return {cue};
});
