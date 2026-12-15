const {entryCollections} = require('../config.json');
const {allowAll} = require('./localdooraccess');

// Only the server's map catalogue determines the required collection. Travel
// within the same destination group (including a ticket retry) stays available.
async function canEnterMap(destination, session, platform, source) {
    const required = Object.hasOwn(entryCollections, destination) && entryCollections[destination];
    if (!required || required === entryCollections[source] || allowAll(session)) return true;
    const owns = await platform.checkOwnershipOfCollection(required, session.walletId, session);
    if (typeof owns !== 'boolean') throw new Error('Invalid collection response');
    return owns;
}

module.exports = {canEnterMap};
