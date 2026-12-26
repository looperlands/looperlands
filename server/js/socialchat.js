const crypto = require('crypto');
const NodeCache = require('node-cache');
const Types = require('../../shared/js/gametypes');
const Utils = require('./utils');
const publicChat = require('./chat');
const Collectables = require('./collectables');
const { ChatHistory } = require('./chathistory');
const {completedIds} = require('./quests/queststate');

const HISTORY_TTL = 24 * 60 * 60;
const walletKey = wallet => String(wallet || '').toLowerCase();
const itemKind = item => /^\d+$/.test(item) ? Number(item) : item;

function shortWallet(wallet) {
    return wallet.length > 12 ? wallet.slice(0, 6) + '…' + wallet.slice(-4) : wallet;
}

// Only the server-created session supplies identity. HELLO names never enter chat.
function identityFromSession(session) {
    const wallet = String(session.walletId || '');
    const title = typeof session.title === 'string' ? session.title.trim() : '';
    const resolved = typeof session.resolvedName === 'string' ? session.resolvedName.trim() : '';
    const fallback = wallet.replace(/^0x/, '').substring(0, 6);
    // Sessions created before the full ENS field may still have a resolved name.
    const legacyName = resolved && ![fallback, wallet, shortWallet(wallet)].includes(resolved) ? resolved : '';
    const ensName = session.ensName === undefined ? legacyName : session.ensName;
    const customTitle = title && !/^player[^\p{L}\p{N}]*$/iu.test(title) ? title : '';
    return {
        title: title.replace(/0x[a-f0-9]{40}\b/gi, shortWallet),
        walletShort: shortWallet(wallet),
        label: String(customTitle || ensName || title || shortWallet(wallet)).replace(/0x[a-f0-9]{40}\b/gi, shortWallet),
        avatar: String(session.nftId || '').replace(/^0x/, 'NFT_'),
        mapId: session.mapId
    };
}

class SocialChat {
    constructor(sessionCache, inventoryGateway, history = new ChatHistory()) {
        this.sessions = sessionCache;
        this.players = new Map();
        this.locations = new Map();
        this.publicIds = new Map();
        this.walletsById = new Map();
        this.inventoryGateway = inventoryGateway;
        this.gifts = new NodeCache({stdTTL: HISTORY_TTL, checkperiod: 300, useClones: false});
        this.history = history;
    }

    identity(player) {
        const session = this.sessions.get(player.sessionId);
        if (!session || session.entityId !== player.id || session.mapId !== player.mapId ||
            walletKey(session.walletId) !== walletKey(player.walletId)) {
            return null;
        }
        return { ...identityFromSession(session), sceneName: this.sceneName(player), id: this.publicId(player.walletId) };
    }

    sceneName(player) {
        const scene = player.server?.map?.getSceneAt?.(player.x, player.y);
        return String(scene?.name || '').trim().slice(0, 120).replace(/0x[a-f0-9]{40}\b/gi, shortWallet);
    }

    publicId(wallet) {
        const key = walletKey(wallet);
        if (!this.publicIds.has(key)) {
            const id = this.history.publicId(key);
            this.publicIds.set(key, id);
            this.walletsById.set(id, key);
        }
        return this.publicIds.get(key);
    }

    isOnline(wallet) {
        return this.players.has(walletKey(wallet));
    }

    register(player, {newLogin = false} = {}) {
        if (player.isBot()) return;
        const identity = this.identity(player);
        if (!identity) return;
        const key = walletKey(player.walletId);
        const joinedId = newLogin && !this.players.has(key) ? identity.id : undefined;
        this.players.set(key, player);
        this.locations.set(key, identity.sceneName);
        this.sync(player);
        this.broadcastPresence(joinedId);
    }

    unregister(player) {
        const key = walletKey(player.walletId);
        if (this.players.get(key) !== player) return;
        this.players.delete(key);
        this.locations.delete(key);
        this.broadcastPresence();
    }

    updateLocation(player) {
        const key = walletKey(player.walletId);
        if (this.players.get(key) !== player) return;
        if (this.locations.get(key) === this.sceneName(player)) return;
        const identity = this.identity(player);
        if (!identity) return;
        this.locations.set(key, identity.sceneName);
        this.broadcastPresence();
    }

    locate(sessionId, targetId) {
        const session = this.sessions.get(sessionId);
        const requester = this.players.get(walletKey(session?.walletId));
        const target = this.players.get(this.walletsById.get(targetId));
        if (!requester || requester.sessionId !== sessionId || !this.identity(requester) ||
            !target || target === requester || !this.identity(target)) return null;

        const location = {mapId: target.mapId, completed: completedIds(session.gameData)};
        if (target.mapId !== requester.mapId) return location;
        if (!Number.isInteger(target.x) || !Number.isInteger(target.y)) return null;
        return {...location, x: target.x, y: target.y};
    }

    roster() {
        return [...this.players.values()].map(player => this.identity(player)).filter(Boolean);
    }

    broadcastPresence(joinedId) {
        const roster = this.roster();
        for (const player of this.players.values()) {
            const receiver = this.identity(player);
            if (!receiver) continue;
            const packet = [Types.Messages.CHAT_PLAYERS, roster];
            if (joinedId && joinedId !== receiver.id) packet.push(joinedId);
            player.send(packet);
        }
    }

    sync(player) {
        const me = this.identity(player);
        if (!me || this.players.get(walletKey(player.walletId)) !== player) return;
        const world = this.history.get('world') || [];
        player.send([Types.Messages.CHAT_STATE, {
            me, players: this.roster(), world,
            map: world.filter(message => message.mapId === me.mapId),
            direct: this.history.get('inbox:' + walletKey(player.walletId)) || []
        }]);
        this.sendInventory(player);
    }

    inventory(player) {
        if (!this.identity(player)) return [];
        const items = this.sessions.get(player.sessionId)?.gameData?.items || {};
        const goods = Object.entries(items).filter(([item, quantity]) => Number.isSafeInteger(quantity) && quantity > 0 && Collectables.isTransferable(itemKind(item))).map(([item, quantity]) => ({
            ...this.itemDetails(item), quantity, description: Collectables.getInventoryDescription(itemKind(item)) || ''
        }));
        return goods.concat(player.server?.scenes?.inventoryGifts?.items(player) || []);
    }

    sendInventory(player) {
        if (this.identity(player)) player.send([Types.Messages.CHAT_INVENTORY, this.inventory(player)]);
    }

    setQuantity(wallet, nftId, item, quantity) {
        for (const sessionId of this.sessions.keys()) {
            const session = this.sessions.get(sessionId);
            if (session?.nftId === nftId && walletKey(session.walletId) === walletKey(wallet) && session.gameData) {
                session.gameData.items = {...session.gameData.items, [item]: Math.max(0, quantity)};
                this.sessions.set(sessionId, session);
            }
        }
        const player = this.players.get(walletKey(wallet));
        if (player) {
            this.sendInventory(player);
            const kind = itemKind(item);
            if (player.nftId === nftId && this.identity(player) && Types.isResource(kind)) player.send([Types.Messages.RESOURCE, kind, Math.max(0, quantity)]);
        }
    }

    async sendGift(player, target, text, item, quantity, requestId) {
        const sender = this.identity(player);
        if (!sender || this.players.get(walletKey(player.walletId)) !== player) return false;
        if (!/^[a-zA-Z0-9_-]{8,80}$/.test(requestId) || !/^[a-zA-Z0-9_-]{1,64}$/.test(item) || !Number.isSafeInteger(quantity) || quantity < 1 || quantity > 1000000) {
            return this.fail(player, 'invalid_gift', 'direct', target, requestId);
        }
        const transferId = crypto.createHash('sha256').update(walletKey(player.walletId) + '\0' + requestId).digest('hex');
        const messageText = Utils.sanitize(text.slice(0, Types.MAX_CHAT_LENGTH));
        const confirmed = (this.history.get('inbox:' + walletKey(player.walletId)) || []).find(message => message.id === transferId);
        if (confirmed) {
            if (confirmed.recipient.id !== target || confirmed.message !== messageText || confirmed.attachment.item !== item ||
                confirmed.attachment.quantity !== quantity || confirmed.sender.avatar !== sender.avatar) {
                return this.fail(player, 'request_conflict', 'direct', target, requestId);
            }
            player.send([Types.Messages.CHAT_MESSAGE, {...confirmed, requestId}]);
            this.sendInventory(player);
            return true;
        }
        let gift = this.gifts.get(transferId);
        if (gift && (gift.target !== target || gift.text !== messageText || gift.item !== item || gift.quantity !== quantity || gift.fromNftId !== player.nftId)) {
            return this.fail(player, 'request_conflict', 'direct', target, requestId);
        }
        if (gift?.message) {
            player.send([Types.Messages.CHAT_MESSAGE, {...gift.message, requestId}]);
            this.sendInventory(player);
            return true;
        }
        if (!gift) {
            const provider = player.server?.scenes?.inventoryGifts;
            const local = provider?.accepts(item);
            if (!local && !Collectables.isTransferable(itemKind(item))) return this.fail(player, 'item_not_transferable', 'direct', target, requestId);
            const recipientPlayer = this.players.get(this.walletsById.get(target));
            const recipient = recipientPlayer && this.identity(recipientPlayer);
            if (!recipient || recipient.id === sender.id || recipientPlayer.nftId === player.nftId) return this.fail(player, 'player_offline', 'direct', target, requestId);
            if (local && provider !== recipientPlayer.server?.scenes?.inventoryGifts) {
                return this.fail(player, 'gift_same_map', 'direct', target, requestId);
            }
            const available = !local && this.inventory(player).find(entry => entry.item === item);
            if (!local && (!available || available.quantity < quantity)) return this.fail(player, 'insufficient_items', 'direct', target, requestId);
            gift = {target, text: messageText, item, quantity, sender, recipient, senderWallet: player.walletId, recipientWallet: recipientPlayer.walletId, fromNftId: player.nftId, toNftId: recipientPlayer.nftId};
            if (local) {
                // Scene stock is committed synchronously, outside platform balances.
                try {
                    const details = provider.transfer(player, recipientPlayer, item, quantity, transferId);
                    if (details.error) return this.fail(player, details.error, 'direct', target, requestId);
                    gift.receipt = {details};
                } catch {
                    return this.fail(player, 'inventory_unavailable', 'direct', target, requestId);
                }
            }
            this.gifts.set(transferId, gift);
            if (local) {
                this.sendInventory(player);
                this.sendInventory(recipientPlayer);
            } else {
                // Reserve immediately so the same units cannot be consumed or sent twice.
                this.setQuantity(player.walletId, player.nftId, item, available.quantity - quantity);
            }
        }
        if (!gift.inFlight) {
            gift.inFlight = (async () => {
                try {
                    if (!gift.receipt) {
                        gift.receipt = await this.inventoryGateway.transferItems({requestId: transferId, fromNftId: gift.fromNftId, toNftId: gift.toNftId, item, quantity});
                        this.setQuantity(gift.senderWallet, gift.fromNftId, item, gift.receipt.fromQuantity);
                        this.setQuantity(gift.recipientWallet, gift.toNftId, item, gift.receipt.toQuantity);
                        const recipient = this.players.get(walletKey(gift.recipientWallet));
                        if (recipient?.nftId === gift.toNftId) recipient.server?.server?.fieldGuide?.observe(recipient, 'obtain', item, quantity);
                    }
                    const message = {
                        id: transferId, channel: 'direct', sender: gift.sender, recipient: gift.recipient,
                        message: gift.text, epoch: Date.now(), mapId: gift.sender.mapId,
                        attachment: {...(gift.receipt.details || this.itemDetails(item)), quantity, transferId}
                    };
                    this.history.append(['inbox:' + walletKey(gift.senderWallet), 'inbox:' + walletKey(gift.recipientWallet)], message);
                    gift.message = message;
                    const receiver = this.players.get(walletKey(gift.recipientWallet));
                    if (receiver && this.identity(receiver)) receiver.send([Types.Messages.CHAT_MESSAGE, gift.message]);
                    return true;
                } catch (error) {
                    gift.error = gift.receipt || error.transferUncertain ? 'gift_pending' : error.code || 'gift_unavailable';
                    if (!gift.receipt && !error.transferUncertain) {
                        const session = this.sessions.get(player.sessionId);
                        const current = session?.gameData?.items?.[item] || 0;
                        this.setQuantity(gift.senderWallet, gift.fromNftId, item, current + quantity);
                        this.gifts.del(transferId);
                    }
                    return false;
                } finally { gift.inFlight = null; }
            })();
        }
        const sent = await gift.inFlight;
        if (sent && this.identity(player)) player.send([Types.Messages.CHAT_MESSAGE, {...gift.message, requestId}]);
        else if (!sent) this.fail(player, gift.error, 'direct', target, requestId);
        return sent;
    }

    itemDetails(item) {
        const kind = itemKind(item);
        const label = typeof kind === 'number' ? Collectables.getInventoryDescription(kind) || Types.getKindAsString(kind) : item;
        const collectableImage = Collectables.getCollectableImageName(kind);
        // Non-collectable goods return their numeric kind; fish already return a sprite name.
        const image = typeof collectableImage === 'number' ? 'item-' + Types.getKindAsString(collectableImage) : String(collectableImage);
        return {item, name: String(label).replace(/[_-]/g, ' '), image};
    }

    fail(player, code, channel, target, requestId) {
        player.send([Types.Messages.CHAT_ERROR, { code, channel, target, requestId }]);
        return false;
    }

    send(player, channel, target, text, requestId = '') {
        const sender = this.identity(player);
        if (!sender || this.players.get(walletKey(player.walletId)) !== player) return false;
        if (!['world', 'map', 'direct'].includes(channel)) return this.fail(player, 'invalid_channel', channel, target, requestId);
        const messageText = Utils.sanitize(text.slice(0, Types.MAX_CHAT_LENGTH));
        if (!messageText.trim()) return this.fail(player, 'empty_message', channel, target, requestId);

        let recipient;
        let recipientPlayer;
        if (channel === 'direct') {
            recipientPlayer = this.players.get(this.walletsById.get(target));
            recipient = recipientPlayer && this.identity(recipientPlayer);
            if (!recipient || recipient.id === sender.id) {
                return this.fail(player, 'player_offline', channel, target, requestId);
            }
        }
        const message = {
            id: crypto.randomBytes(12).toString('hex'), channel: channel === 'direct' ? 'direct' : 'world', sender,
            recipient, message: messageText, epoch: Date.now(), mapId: sender.mapId
        };
        const deliver = receiver => receiver.send([Types.Messages.CHAT_MESSAGE, {
            ...message, requestId: receiver === player ? requestId : undefined
        }]);
        try {
            this.history.append(channel === 'direct'
                ? ['inbox:' + walletKey(player.walletId), 'inbox:' + walletKey(recipientPlayer.walletId)] : ['world'], message);
        } catch (error) {
            console.error('Chat history could not be saved:', error.code || error.name);
            return this.fail(player, 'history_unavailable', channel, target, requestId);
        }
        if (channel === 'direct') {
            deliver(player);
            deliver(recipientPlayer);
        } else {
            for (const receiver of this.players.values()) {
                if (this.identity(receiver)) deliver(receiver);
            }
            publicChat.addMessage(sender.label, messageText, sender);
        }
        return true;
    }
}

function gameplayNameFromSession(session) {
    const identity = identityFromSession(session);
    const name = Utils.sanitize(identity.label);
    const displayName = identity.label === identity.title ? name : name.substr(0, 15);
    return session.rewardTitle ? displayName + ' · ' + Utils.sanitize(session.rewardTitle) : displayName;
}

module.exports = { SocialChat, identityFromSession, shortWallet, gameplayNameFromSession };
