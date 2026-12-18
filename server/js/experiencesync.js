// Keep one XP write in flight per asset and combine rewards from the same attack.
const syncStates = new WeakMap();

// A failed increment is restored to the balance. Only a completed sync
// distinguishes newly earned XP from a write whose outcome is unknown.
function hasUnconfirmedExperience(owner) {
    const state = syncStates.get(owner);
    return state ? !state.confirmed : owner?.accumulatedExperience > 0;
}

function syncExperience(owner, batchSize, saveExperience, applyExperience) {
    const pending = syncStates.get(owner);
    if (pending?.promise) {
        pending.flushRequested = true;
        return pending.promise;
    }

    const state = { flushRequested: true, confirmed: false };
    syncStates.set(owner, state);
    state.promise = (async () => {
        // AoE targets are processed synchronously; collect their XP before sending.
        await Promise.resolve();
        while (state.flushRequested || owner.accumulatedExperience > batchSize) {
            state.flushRequested = false;
            const xp = owner.accumulatedExperience;
            if (!Number.isFinite(xp)) {
                throw new Error('Invalid accumulated XP');
            }
            if (xp <= 0) {
                break;
            }

            owner.accumulatedExperience -= xp;
            let updatedExperience;
            try {
                updatedExperience = await saveExperience(xp);
                if (!Number.isFinite(updatedExperience)) {
                    throw new Error('Invalid XP sync response');
                }
            } catch (error) {
                owner.accumulatedExperience += xp;
                throw error;
            }

            // The response covers the submitted batch, not XP earned while awaiting it.
            applyExperience(updatedExperience + owner.accumulatedExperience);
        }
        state.confirmed = true;
    })().finally(() => { state.promise = null; });

    return state.promise;
}

module.exports = syncExperience;
module.exports.hasUnconfirmedExperience = hasUnconfirmedExperience;
