(function (factory) {
    if (typeof define === 'function' && define.amd) define(factory);
    else if (typeof module !== 'undefined') module.exports = factory();
}(function () {
    // Preserve the keys already stored in the player's local reply history.
    function key(group, option) {
        return JSON.stringify([group, option.goto, option.text]);
    }

    // Send compact FNV-1a fingerprints instead of revealing future reply text.
    function fingerprint(reply) {
        let hash = 2166136261;
        for (let i = 0; i < reply.length; i++) {
            hash = Math.imul(hash ^ reply.charCodeAt(i), 16777619);
        }
        return hash >>> 0;
    }

    return {key, fingerprint};
}));
