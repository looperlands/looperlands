const {isLocalPlaytest} = require('../js/localplaytest');

const photoWall = require('../js/photowallroom');
const {allowAll} = require('../js/localdooraccess');
const {Passages} = require('./burrwood-passages');

const {woodlandKey} = require('../js/looperholdings');
const collection = 'Woodland Folk';
const at = (point, x, y) => point.x === x && point.y === y;

// The regular map door sends an ownership request before moving the avatar.
// Bind a successful check to that actor and crossing. The socket consumes it
// once, so a client cannot enter via a raw move, loot action or teleport.
class BurrwoodHouse {
    constructor(world) {
        this.world = world;
        this.passages = new Passages(world.map);
        this.permissions = new WeakMap();
        this.doors = Object.values(world.map?.doors || {}).filter(d => d.tcollection === collection);
        this.rooms = this.doors.map(door => world.map.getSceneAt?.(door.tx, door.ty)).filter(Boolean);
        this.arena = world.chestAreas?.find(area => area.id === 615);
        this.holders = new Set(isLocalPlaytest() ?
            (process.env.BURRWOOD_LOCAL_HOLDERS || '').toLowerCase().split(',').map(s => s.trim()).filter(Boolean) : []);
    }

    covers(name) {return name === collection;}

    room(x, y) {
        return this.rooms.find(scene => x >= scene.x && x < scene.x + scene.w && y >= scene.y && y < scene.y + scene.h);
    }

    async owns(session, platform) {
        if (!session?.walletId) return false;
        if (isLocalPlaytest() && session.localDoorAccess !== 'live') {
            return allowAll(session) || this.holders.has(session.walletId.toLowerCase());
        }
        return await platform.holdsLooper(woodlandKey, session.walletId) === true;
    }

    async authorize(player, session, platform) {
        if (!player?.hasEnteredGame || player.isDead || player.isBot() || player.walletId !== session.walletId ||
            player.nftId !== session.nftId) return false;
        const door = this.doors.find(d => at(player, d.x, d.y));
        this.permissions.delete(player);
        if (!door || !await this.owns(session, platform) || player.disconnected || player.isDead ||
            !at(player, door.x, door.y)) return false;
        this.permissions.set(player, {door, until: Date.now() + 10000});
        return true;
    }

    canWalk(player, x, y) {
        return this.room(player.x, player.y) === this.room(x, y) &&
            this.passages.room(player.x, player.y) === this.passages.room(x, y);
    }

    canJoinOwner(companion, x, y, ownerId = companion.companionOwnerId) {
        // Only the owner crosses collection doors. Personal passages stay individual.
        if (this.passages.room(companion.x, companion.y) || this.passages.room(x, y)) return false;
        const owner = this.world.getCompanionOwner(companion, ownerId);
        return !!owner && this.canWalk(owner, x, y);
    }

    canTeleport(player, x, y) {
        const grant = this.permissions.get(player);
        this.permissions.delete(player);
        const crossing = this.passages.crossing(player, x, y);
        if (crossing !== undefined) return crossing;
        if (!this.room(x, y)) return true;
        if (grant && grant.until >= Date.now() && at(player, grant.door.x, grant.door.y) &&
            grant.door.tx === x && grant.door.ty === y) return true;
        // A party already below the house must always be able to walk out.
        return !!this.room(player.x, player.y) && Object.values(this.world.map.doors).some(d =>
            !d.tcollection && !d.tmap && at(player, d.x, d.y) && d.tx === x && d.ty === y);
    }

    async checkSpawn(player, session, platform) {
        const privateRoom = point => point && (this.room(point.x, point.y) || this.passages.room(point.x, point.y)?.private);
        const privateCheckpoint = privateRoom(player.lastCheckpoint);
        if (!privateRoom(player) && !privateCheckpoint) return;
        if (player.isBot()) {
            // Spawn is checked before addPlayer binds the companion to its owner.
            if (!privateCheckpoint && this.canJoinOwner(player, player.x, player.y, session.owner)) return;
        } else {
            try {
                if (await this.owns(session, platform)) return;
            } catch { /* Leave public play available if the inventory is offline. */ }
        }
        player.lastCheckpoint = this.world.map.getCheckpoint(46);
        session.checkpointId = player.lastCheckpoint.id;
        player.setPosition(74, 116);
    }

    tick() {
        if (!this.arena) return;
        if (this.arena.isFull()) this.armed = true;
        if (this.armed && this.arena.isEmpty()) {
            this.armed = false;
            this.glowUntil = Date.now() + 30000;
        }
    }

    packet(player) {
        if (player && photoWall.inRoom(player, this)) {
            const rendererExtensions = [{id: 'photo-wall', script: 'photo-wall-worker.js', data: photoWall.tile}];
            if (!photoWall.enabled(this.world.id, player.hasWallGrant)) return {rendererExtensions};
            // Other game servers and wallet withdrawals share the same wall.
            const refresh = player.hasWallGrant ? Math.floor(Date.now() / 60000) : 0;
            return {rendererExtensions, photoWallRevision: refresh + (this.photoWallRevision || 0)};
        }
        if (this.glowUntil > Date.now() && player && this.world.map.getSceneAt(player.x, player.y)?.id === 4) {
            return {rendererExtensions: [{id: 'burrwood-roots', script: 'burrwood-roots-worker.js',
                data: {door: {x: 74, y: 116}, glow: this.glowUntil}}]};
        }
    }
}

module.exports = BurrwoodHouse;
