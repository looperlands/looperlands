const axios = require('axios');
const NodeCache = require("node-cache");
const Collectables = require('./collectables.js');
const platform = require('./looperlandsplatformclient.js');
const daoCache = new NodeCache();

const {
  LOOPWORMS_LOOPERLANDS_BASE_URL,
  LOOPERLANDS_BACKEND_BASE_URL,
  LOOPERLANDS_BACKEND_API_KEY,
  LOOPERLANDS_PLATFORM_BASE_URL,
  LOOPERLANDS_PLATFORM_API_KEY
} = process.env;

const platformClient = new platform.LooperLandsPlatformClient(LOOPERLANDS_PLATFORM_API_KEY, LOOPERLANDS_PLATFORM_BASE_URL);

const API_KEY = process.env.LOOPWORMS_API_KEY;
const MAX_RETRY_COUNT = 1;

const DEBUG = false;
const printResponseJSON = function (url, response) {
  if (DEBUG) {
    console.log(url, JSON.stringify(response.data));
  }
}

const updateExperience = async function (nftId, xp, retry) {
  const responseData = await platformClient.increaseExperience(nftId, xp);

  printResponseJSON('increaseExperience', responseData);
  const updatedXp = parseInt(responseData.xp);
  if (Number.isNaN(updatedXp)) {
    if (retry === undefined) {
      retry = MAX_RETRY_COUNT;
    }
    retry -= 1;
    if (retry > 0) {
      return updateExperience(nftId, xp, retry);
    } else {
      console.error("Error updating avatar experience", nftId, xp, responseData.data);
    }
  }
  return updatedXp;
}

const loadMapFlow = async function (mapId) {
  let flow;
  try {
    flow = await platformClient.loadMapFlow(mapId);

    printResponseJSON('loadMapFlow:' + mapId, flow);

  } catch (error) {
    // Repository-authored rules remain available when no Platform flow exists.
  }
  return platformClient.localPlaytest ? flow : require('./mapmakercontent').mergeFlow(mapId, flow);
}

const saveWeapon = async function (wallet, nft, weaponName) {
  try {

    const responseData = await platformClient.equip(wallet, nft, weaponName.replace("NFT_", "0x"));
    printResponseJSON('equip', responseData);

    return responseData;
  } catch (error) {
    console.error(error);
    return { "error": "Error saving weapon data" };
  }
}


const loadWeapon = async function (wallet, nft) {
  try {
    const responseData = await platformClient.getEquipped(nft);
    try {
      let weapon = responseData.weapon;
      printResponseJSON('getEquipped', responseData);
      if (weapon?.startsWith("0x")) {
        // Check if wallet still owns the equipped weapon
        const ownsWeapon = await walletHasNFT(wallet, weapon, {fresh: true});
        if (ownsWeapon === true) {
          return weapon.replace("0x", "NFT_");
        } else {
          return 'sword1';
        }
      } else {
        return weapon;
      }
    } catch (e) {
      console.error("Get weapon error", e);
      return 'sword1';
    }

  } catch (error) {
    console.error(error);
    return { "error": "Error loading weapon" };
  }
}

const walletHasNFT = async function (wallet, nft, {fresh = false, retries = MAX_RETRY_COUNT} = {}) {
  const cached = daoCache.get(`${wallet}_${nft}`);
  // Transfers and expired loans must be reflected when starting a session or equipping gear.
  if (!fresh && cached !== undefined && process.env.EVENT_EQUIPMENT_ENABLED !== 'true') {
    return cached;
  }

  try {
    const isOwner = await platformClient.checkOwnership(nft, wallet);

    // Cache ownership for 1 minute
    daoCache.set(`${wallet}_${nft}`, isOwner, 60);
    return isOwner;
  } catch (error) {
    console.error("Error while validating ownership", error, wallet, nft);
    if (retries > 1) return walletHasNFT(wallet, nft, {fresh, retries: retries - 1});
    throw error;
  }
};

const updatePVPStats = async function (wallet, nft, killIncrement, deathIncrement) {
  try {
    const responseData = await platformClient.increasePvPStats(nft, killIncrement, deathIncrement);
    printResponseJSON('increasePvpStats', responseData);
    return responseData;
  } catch (error) {
    console.error("updatePVPStats error", error);
    return { "error": "Error saving PVP stats" };
  }
};

const saveNFTWeaponTrait = async function (wallet, nft) {
  try {
    const response = await platformClient.rollTrait(nft);
    printResponseJSON('rollTrait', response);
    return response.trait;
  } catch (error) {
    console.error("saveNFTWeaponTrait error", error);
    return { "error": "Error saving weapon trait" };
  }
}

const saveNFTWeaponExperience = async function (wallet, nft, xp) {
  try {
    const responseData = await platformClient.increaseExperience(nft, xp);
    printResponseJSON('increaseExperience', responseData);
    return parseInt(responseData.xp);
  } catch (error) {
    console.error("SaveNFTWeaponExperience Error", error);
    return { "error": "Error saving weapon experience" };
  }
}

const saveNFTSpecialItemTrait = async function (wallet, nft) {
  try {
    const response = await platformClient.rollTrait(nft)
    printResponseJSON('rollTrait', response);
    return response.trait;
  } catch (error) {
    console.error("saveNFTSpecialItemTrait error", error);
    return { "error": "Error saving weapon trait" };
  }
}

const saveNFTSpecialItemExperience = async function (wallet, nft, experience) {
  try {
    const responseData = await platformClient.increaseExperience(nft, experience);
    printResponseJSON('increaseExperience', responseData);
    return parseInt(responseData.xp);
  } catch (error) {
    console.error("saveNFTSpecialItemExperience Error", error);
    return { "error": "Error saving special item experience" };
  }
}

const loadNFTWeapon = async function (wallet, nft) {
  try {
    const response = await platformClient.getAssetInfo(nft);
    printResponseJSON('getAssetInfo', response);
    return response;
  } catch (error) {
    console.error("loadNFTWeapon", error);
    return { "error": "Error loading weapon" };
  }
}

const getSpecialItem = async function (wallet, nft) {
  try {
    const response = await platformClient.getAssetInfo(nft);
    printResponseJSON('getAssetInfo', response);
    return response;
  } catch (error) {
    console.error("getSpecialItem", error);
    return { "error": "Error getting special item" };
  }
}

const saveAvatarMapAndCheckpoint = async function (nft, mapId, checkpointId) {
  try {
    const response = await platformClient.updateAssetPosition(nft, mapId, checkpointId);
    printResponseJSON('updateAssetPosition', response);
    return response;
  } catch (error) {
    console.error("saveAvatarMapAndCheckpoint", error);
    return { "error": "Error saving avatar map and checkpoint id" };
  }
}

let LOOT_EVENTS_QUEUE = []
let processingQueue = false;
let inventoryWritePromise;
let pendingQueue = [];
let LOOT_QUEUE_INTERVAL = undefined;

const finishInventoryWrite = function () {
  processingQueue = false;
  if (pendingQueue.length) {
    LOOT_EVENTS_QUEUE.push(...pendingQueue);
    pendingQueue = [];
  }
};

const processLootEventQueue = function () {
  if (processingQueue) return inventoryWritePromise;
  if (!LOOT_EVENTS_QUEUE.length) return Promise.resolve(true);
  processingQueue = true;
  const batch = LOOT_EVENTS_QUEUE;
  inventoryWritePromise = (async () => {
    try {
      await platformClient.storeInventoryTransaction(batch);
      LOOT_EVENTS_QUEUE = [];
      return true;
    } catch (error) {
      // Keep failed deltas. Gifts cannot proceed while these quantities are unconfirmed.
      console.error('Inventory batch failed:', error.message);
      return false;
    } finally {
      finishInventoryWrite();
    }
  })();
  return inventoryWritePromise;
};

const transferItems = async function (transfer) {
  // A gift shares the writer with loot and consumption. Deltas created during
  // its request wait until the atomic transfer has completed.
  while (processingQueue || LOOT_EVENTS_QUEUE.length) {
    let flushed;
    try { flushed = await processLootEventQueue(); }
    catch (cause) { flushed = false; }
    if (flushed === false) {
      const error = new Error('inventory_unavailable'); error.code = error.message;
      throw error;
    }
  }
  processingQueue = true;
  inventoryWritePromise = (async () => {
    const receipt = await platformClient.transferInventory(transfer);
    try {
      // Replays may follow later consumption. Refresh quantities while queued
      // game writes remain held, then include their unflushed deltas.
      const [from, to] = await Promise.all([
        platformClient.getInventoryItem(transfer.fromNftId, transfer.item),
        platformClient.getInventoryItem(transfer.toNftId, transfer.item)
      ]);
      if (!Number.isSafeInteger(from?.amount) || !Number.isSafeInteger(to?.amount)) throw new Error('Invalid quantities');
      const pendingDelta = nft => pendingQueue.filter(event => event.nftId === nft && event.item === transfer.item).reduce((sum, event) => sum + event.amount, 0);
      return {...receipt, fromQuantity: from.amount + pendingDelta(transfer.fromNftId), toQuantity: to.amount + pendingDelta(transfer.toNftId)};
    } catch (cause) {
      const error = new Error('gift_pending'); error.code = error.message; error.transferUncertain = true;
      throw error;
    }
  })().finally(finishInventoryWrite);
  return inventoryWritePromise;
};

// Read authoritative item counts under the same writer used by loot and gifts.
const refreshInventoryItems = async function (items) {
  while (processingQueue || LOOT_EVENTS_QUEUE.length) {
    if (await processLootEventQueue() === false) throw new Error('inventory_unavailable');
  }
  processingQueue = true;
  inventoryWritePromise = (async () => {
    const result = [];
    for (const item of items) {
      const response = await platformClient.getInventoryItem(item.nftId, item.item);
      if (!Number.isSafeInteger(response?.amount)) throw new Error('Invalid inventory count');
      const pending = pendingQueue.filter(event => event.nftId === item.nftId && event.item === item.item).reduce((sum, event) => sum + event.amount, 0);
      result.push({...item, quantity:response.amount + pending});
    }
    return result;
  })().finally(finishInventoryWrite);
  return inventoryWritePromise;
};

// Inventory exchanges use the same inventory writer as loot, consumption and gifts.
// The exchange adapter confirms balances and never queues an uncertain batch.
const exchangeInventory = async function (exchange) {
  while (processingQueue || LOOT_EVENTS_QUEUE.length) {
    if (await processLootEventQueue() === false) throw new Error('inventory_unavailable');
  }
  processingQueue = true;
  inventoryWritePromise = (async () => {
    const receipt = await require('./inventoryexchange').exchange(platformClient, exchange);
    return {...receipt, quantities: Object.fromEntries(Object.entries(receipt.quantities).map(([item, quantity]) => [item,
      quantity + pendingQueue.filter(event => event.nftId === exchange.nftId && event.item === item).reduce((sum, event) => sum + event.amount, 0)
    ]))};
  })().finally(finishInventoryWrite);
  return inventoryWritePromise;
};

// Process a single transaction
const saveLootEvent = async function (nftId, itemId, amount = 1) {          // Default amount to 1 if undefined
  if (processingQueue) {
    pendingQueue.push({ nftId: nftId, item: String(itemId), amount })
  } else {
    LOOT_EVENTS_QUEUE.push({ nftId: nftId, item: String(itemId), amount })
  }

  if (LOOT_QUEUE_INTERVAL === undefined) {
    LOOT_QUEUE_INTERVAL = setInterval(processLootEventQueue, 1000);    // Set LootEventQueue to process every second
  }

}

// Process multiple transactions at once
const saveMultiLootEvent = function (transactions) {
  const newEvents = transactions.map(transaction => {
    const { nftId, itemId, quantity = 1 } = transaction;
    return { nftId, item: String(itemId), amount: quantity };
  });

  if (processingQueue) {
    pendingQueue.push(...newEvents);
  } else {
    LOOT_EVENTS_QUEUE.push(...newEvents);
  }

  if (LOOT_QUEUE_INTERVAL === undefined) {
    LOOT_QUEUE_INTERVAL = setInterval(processLootEventQueue, 1000);  // Set LootEventQueue to process every second
  }
}


const getItemCount = async function (avatarId, itemId, retry) {
  try {
    const response = await platformClient.getInventoryItem(avatarId, String(itemId));
    printResponseJSON('getInventoryItem', response);
    return response.amount;
  } catch (error) {
    if (retry === undefined) {
      retry = MAX_RETRY_COUNT;
    }
    retry -= 1;
    if (retry > 0) {
      return this.getItemCount(avatarId, itemId, retry);
    } else {
      console.error("getItemCount", error);
    }
  }
}

const avatarHasItem = async function (avatarId, itemId) {
  let cached = daoCache.get(`${avatarId}_${itemId}`);
  if (cached !== undefined) { return cached; }
  const itemCount = await this.getItemCount(avatarId, itemId);
  let result = itemCount !== undefined && itemCount > 0;
  daoCache.set(`${avatarId}_${itemId}`, result, 30);
  return result;
}


let MOB_KILL_QUEUE = [];
let processingMobKillQueue = false;
let mobKillWritePromise = Promise.resolve(true);

const processMobKillEventQueue = function () {
  if (processingMobKillQueue) return mobKillWritePromise;
  if (!MOB_KILL_QUEUE.length) return Promise.resolve(true);
  processingMobKillQueue = true;
  const batch = MOB_KILL_QUEUE;
  MOB_KILL_QUEUE = [];

  mobKillWritePromise = (async () => { try {
    const response = await platformClient.storeKills(batch);
    printResponseJSON('storeKills', response);
    return true;
  } catch (error) {
    // Preserve both the failed batch and kills collected during the request.
    MOB_KILL_QUEUE = batch.concat(MOB_KILL_QUEUE);
    console.error("Error saving mob kills", error);
    return false;
  } finally {
    processingMobKillQueue = false;
  } })();
  return mobKillWritePromise;
}

const flushPendingWrites = async function () {
  while (processingQueue || LOOT_EVENTS_QUEUE.length) {
    if (await processLootEventQueue() === false) throw new Error('Inventory writes are not saved');
  }
  while (processingMobKillQueue || MOB_KILL_QUEUE.length) {
    if (await processMobKillEventQueue() === false) throw new Error('Kill writes are not saved');
  }
};

let MOB_KILL_QUEUE_INTERVAL = undefined;

const saveMobKillEvent = async function (avatarId, mobId) {
  if (MOB_KILL_QUEUE_INTERVAL === undefined) {
    MOB_KILL_QUEUE_INTERVAL = setInterval(processMobKillEventQueue, 1000 * 30); // save the loot event queue every 30 seconds
  }
  MOB_KILL_QUEUE.push({ nftId: avatarId, mob: mobId, amount: 1 });
}

const loadAvatarGameData = async function (avatarId, options = {}) {
  const {mobKills: travelKills, retries = MAX_RETRY_COUNT} = typeof options === 'number' ? {retries: options} : options;
  try {
    const responseData = await platformClient.getGameData(avatarId, {includeKills: !travelKills});
    printResponseJSON('getGameData', responseData);

    const mobKills = travelKills ?? responseData.kills;
    if (!mobKills || typeof mobKills !== 'object') throw new Error('Missing avatar kill progress');
    let items = responseData.items.reduce((avatarItems, itemCount) => {
      const itemId = itemCount.item;
      if (itemId) {
        avatarItems[itemId] = itemCount.quantity;
      }
      return avatarItems;
    }, {});

    let quests = responseData.quests.reduce((avatarQuests, quest) => {
      const status = quest.status;
      if (status) {
        let questsByStatus = avatarQuests[status];
        if (questsByStatus) {
          questsByStatus.push(quest);
        } else {
          avatarQuests[status] = [quest];
        }
      }
      return avatarQuests;
    }, {});

    // An empty choices collection can arrive as {}. Quest consumers expect a list.
    const choices = Array.isArray(responseData.choices) ? responseData.choices : [];
    require('./quests/burrwood-bestiary').applyBookChoices({quests, choices});

    const companion = responseData.companion;
    if (companion !== undefined && (companion?.appearance?.assetType !== 'companion' ||
        companion.appearance.nftId !== avatarId || !Number.isSafeInteger(companion.xp) || companion.xp < 0)) {
      throw new Error('Invalid companion game data');
    }
    return {
      ...(companion && {companion}),
      mobKills: mobKills,
      quests: quests,
      items: items,
      choices: choices,
    };
  } catch (error) {
    if (retries > 1) return loadAvatarGameData(avatarId, {mobKills: travelKills, retries: retries - 1});
    console.error("loadAvatarGameData", error);
    throw error;
  }
}

const setQuestStatus = async function (avatarId, questId, status, wallet, retry) {
  try {
    const response = await platformClient.setQuestsStatus(avatarId, questId, status, wallet);
    printResponseJSON('setQuestStatus', response);
    return response;
  } catch (error) {
    console.error("setQuestStatus", error);
    if (retry === undefined) {
      retry = MAX_RETRY_COUNT;
    }
    retry -= 1;
    if (retry > 0) {
      return setQuestStatus(avatarId, questId, status, wallet, retry);
    } else {
      console.error("setQuestStatus", error);
    }
  }
}

const saveConsumable = async function (nft, item, qty) {
  this.saveLootEvent(nft, item, qty);
  await processLootEventQueue();
}

const registerChoice = function (nft, choice) {
  return platformClient.registerChoice(nft, choice);
}

const getBots = async function (walletId) {
  let botsResponse = await platformClient.getCompanions(walletId);
  printResponseJSON('getCompanions', botsResponse);
  return botsResponse;
}

const newBot = async function (mapId, botNftId, xp, name, walletId, ownerEntityId, x, y, gameServerURL, dynamicNFTData, retry) {
  if (platformClient.localPlaytest) {
    return {error: 'Companions are not configured for local playtests'};
  }
  const options = { headers: { 'X-Api-Key': LOOPERLANDS_BACKEND_API_KEY } }
  const url = `${LOOPERLANDS_BACKEND_BASE_URL}/newBot`;
  try {
    let sessionRequest = {
      "nftId": botNftId,
      "mapId": mapId,
      "xp": xp,
      "name": name,
      "walletId": walletId,
      "owner": ownerEntityId,
      "x": x,
      "y": y,
      "gameServerURL": gameServerURL,
      "dynamicNFTData": dynamicNFTData
    }
    const response = await axios.post(url, sessionRequest, options);
    printResponseJSON(url, response);
    return response.data;
  } catch (error) {
    if (error?.response?.status === 409) {
      return error?.response?.data;
    }
    if (retry === undefined) {
      retry = MAX_RETRY_COUNT;
    }
    retry -= 1;
    if (retry > 0) {
      return this.newBot(mapId, botNftId, xp, name, walletId, ownerEntityId, x, y, gameServerURL, retry);
    } else {
      console.error("newBot", error);
    }
  }
}

const getShopInventory = async function (shopId) {
  return await platformClient.getShopInventory(shopId);
}

const getResourceBalance = async function (nftId, itemId) {
  // Check if there are any pending transactions for the given nftId and itemId
  if (!LOOT_EVENTS_QUEUE?.length && !pendingQueue?.length) {
    return await getItemCount(nftId, itemId);
  }

  const hasPendingTransactions = LOOT_EVENTS_QUEUE.some(event => event.nftId === nftId && event.item === String(itemId)) ||
    pendingQueue.some(event => event.nftId === nftId && event.item === String(itemId));

  // If there are pending transactions, wait for them to be processed
  if (hasPendingTransactions) {
    //console.log('[LOOT_EVENTS_QUEUE] Waiting for pending transactions to process...');
    await new Promise(resolve => {
      const interval = setInterval(() => {
        const stillPending = LOOT_EVENTS_QUEUE.some(event => event.nftId === nftId && event.item === String(itemId)) ||
          pendingQueue.some(event => event.nftId === nftId && event.item === String(itemId));
        if (!stillPending) {
          clearInterval(interval);
          resolve();
        }
      }, 250); // Check every 250ms
    });
  }

  return await getItemCount(nftId, itemId);
}


// Process a Group of Transactions or a Single Transaction
const updateResourceBalance = async function (nftId_or_transactionData, itemId = Types.Entities.GOLD, quantity = 1) {
  if (Array.isArray(nftId_or_transactionData)) {
    // Group >> updateResourceBalance(transactionData) >> pass an array where each index contains {nftId, itemId, quantity}
    const transactionData = nftId_or_transactionData;
    saveMultiLootEvent(transactionData);
  } else {
    // Single >> updateResourceBalance(nftId, itemId, quantity) >> pass nftId, itemId (defaults to GOLD), quantity (defaults to 1)
    const nftId = nftId_or_transactionData;
    saveLootEvent(nftId, itemId, quantity);
  }
  await processLootEventQueue();
}

// Transfer a Resource from one account to another (default: SEND 1 GOLD)
const transferResourceFromTo = async function (from, to, amount = 1, resource = Types.Entities.GOLD) {
  if (amount <= 0) return false;

  const fromBalance = await getResourceBalance(from, resource); // CHECK BALANCE OF ACCOUNT SENDING 
  if (fromBalance >= amount) {

    const transactionData = [
      { nftId: from, itemId: resource, quantity: -amount },     // ACCOUNT SENDING
      { nftId: to, itemId: resource, quantity: amount },        // ACCOUNT RECEIVING
    ];
    saveMultiLootEvent(transactionData);
    await processLootEventQueue();
    return true; // TRANSFER SUCCESSFUL'

  } else {
    //console.log(`[TRANSFER FAIL] ${from} ${resource} balance [${fromBalance}] is less than transfer requested [${amount}] to ${to}`);
    return false; // TRANSFER FAIL
  }
}

const completePartnerTask = async function (walletId, taskId) {
  if (platformClient.localPlaytest) return platformClient.completePartnerTask(walletId, taskId);
  const options = { headers: { 'X-Api-Key': API_KEY } };
  try {
    const url = `${LOOPWORMS_LOOPERLANDS_BASE_URL}/partnerTasks.php?walletID=${walletId}&task=${taskId}`
    const response = await axios.get(url, options);
    printResponseJSON(url, response);
    return response.data;
  } catch (error) {
    console.error(error);
    return { "error": "Error completing partner task" };
  }
}

const getPartnerTask = async function (walletId, taskId) {
  if (platformClient.localPlaytest) return platformClient.getPartnerTask(walletId, taskId);
  const options = { headers: { 'X-Api-Key': API_KEY } };
  try {
    const url = `${LOOPWORMS_LOOPERLANDS_BASE_URL}/partnerTasksRpt.php?walletID=${walletId}&task=${taskId}`
    const response = await axios.get(url, options);
    printResponseJSON(url, response);
    return response.data[0];
  } catch (error) {
    console.error(error);
    return { "error": "Error completing partner task" };
  }
}

const getInventory = async function (walletId, nftId) {
  let rcvInventory = await platformClient.getInventory(walletId, nftId)
  printResponseJSON('getInventory', rcvInventory);
  return rcvInventory;
}

const isEmptyObject = function (value) {
  return value && typeof value === "object" && !Array.isArray(value) && Object.keys(value).length === 0;
}

const isNotFoundError = function (error) {
  return error?.message?.includes("status: 404");
}

// Atomic farming bypasses the non-idempotent loot batch and shares its writer.
const loadFarmState = (mapId, x, y) => platformClient.getFarmState(mapId, x, y);
const commitFarmTransaction = async function (transaction) {
  while (processingQueue || LOOT_EVENTS_QUEUE.length) {
    if (await processLootEventQueue() === false) throw new Error('inventory_unavailable');
  }
  processingQueue = true;
  inventoryWritePromise = (async () => {
    const receipt = await platformClient.commitFarmTransaction(transaction);
    const quantities = Object.fromEntries(Object.entries(receipt.quantities).map(([item, quantity]) => [item,
      quantity + pendingQueue.filter(event => event.nftId === transaction.nftId && event.item === item).reduce((sum, event) => sum + event.amount, 0)
    ]));
    return {...receipt, quantities};
  })().finally(finishInventoryWrite);
  return inventoryWritePromise;
};

const commitTileSequence = async function(transaction) {
  while(processingQueue || LOOT_EVENTS_QUEUE.length) {
    if(await processLootEventQueue()===false)throw new Error('inventory_unavailable');
  }
  processingQueue=true;
  inventoryWritePromise=(async()=>{
    const receipt=await platformClient.commitTileSequence(transaction);
    const quantities=Object.fromEntries(Object.entries(receipt.quantities).map(([item,quantity])=>[item,
      quantity+pendingQueue.filter(e=>e.nftId===transaction.nftId&&e.item===item).reduce((sum,e)=>sum+e.amount,0)]));
    return {...receipt,quantities};
  })().finally(finishInventoryWrite);
  return inventoryWritePromise;
};

const loadFarmPlots = async function (mapId) {
  try {
    const plots = await platformClient.getFarmPlots(mapId);
    printResponseJSON('loadFarmPlots', plots);
    console.info("[tileStage.dao] loadFarmPlots", JSON.stringify({
      mapId,
      type: Array.isArray(plots) ? "array" : typeof plots,
      count: Array.isArray(plots) ? plots.length : undefined,
      keys: plots && !Array.isArray(plots) && typeof plots === "object" ? Object.keys(plots) : undefined,
    }));
    return Array.isArray(plots) ? plots.filter((plot) => !isEmptyObject(plot)) : [];
  } catch (error) {
    console.info("[tileStage.dao] loadFarmPlots error", JSON.stringify({
      mapId,
      message: error?.message,
      treatedAsEmpty: isNotFoundError(error),
    }));
    if (isNotFoundError(error)) {
      return [];
    }
    throw error;
  }
}

const loadFarmPlot = async function (mapId, x, y) {
  try {
    const plot = await platformClient.getFarmPlot(mapId, x, y);
    printResponseJSON('loadFarmPlot', plot);
    console.info("[tileStage.dao] loadFarmPlot", JSON.stringify({
      mapId,
      x,
      y,
      type: Array.isArray(plot) ? "array" : typeof plot,
      keys: plot && typeof plot === "object" ? Object.keys(plot) : undefined,
      isEmptyObject: plot && typeof plot === "object" && !Array.isArray(plot) && Object.keys(plot).length === 0,
      state: plot?.state,
      crop: plot?.crop,
    }));
    return isEmptyObject(plot) ? null : (plot || null);
  } catch (error) {
    console.info("[tileStage.dao] loadFarmPlot error", JSON.stringify({
      mapId,
      x,
      y,
      message: error?.message,
      treatedAsMissing: isNotFoundError(error),
    }));
    if (isNotFoundError(error)) {
      return null;
    }
    throw error;
  }
}

const saveFarmPlot = async function (plot) {
  try {
    console.info("[tileStage.dao] saveFarmPlot", JSON.stringify({
      mapId: plot?.mapId,
      x: plot?.x,
      y: plot?.y,
      state: plot?.state,
      crop: plot?.crop,
      ownerNftId: plot?.ownerNftId,
      keys: plot && typeof plot === "object" ? Object.keys(plot) : undefined,
    }));
    const result = await platformClient.saveFarmPlot(plot);
    printResponseJSON('saveFarmPlot', result);
    console.info("[tileStage.dao] saveFarmPlot result", JSON.stringify({
      mapId: plot?.mapId,
      x: plot?.x,
      y: plot?.y,
      type: Array.isArray(result) ? "array" : typeof result,
      keys: result && typeof result === "object" ? Object.keys(result) : undefined,
      state: result?.state,
      crop: result?.crop,
    }));
    return result;
  } catch (error) {
    console.error("[tileStage.dao] saveFarmPlot error", JSON.stringify({
      mapId: plot?.mapId,
      x: plot?.x,
      y: plot?.y,
      state: plot?.state,
      crop: plot?.crop,
      ownerNftId: plot?.ownerNftId,
      message: error?.message,
      stack: error?.stack,
    }));
    throw error;
  }
}

const deleteFarmPlot = async function (mapId, x, y) {
  const result = await platformClient.deleteFarmPlot(mapId, x, y);
  printResponseJSON('deleteFarmPlot', result);
  return result;
}

module.exports = {
  updateExperience,
  saveWeapon,
  loadWeapon,
  loadMapFlow,
  walletHasNFT,
  updatePVPStats,
  saveNFTWeaponTrait,
  saveNFTWeaponExperience,
  saveNFTSpecialItemTrait,
  saveNFTSpecialItemExperience,
  loadNFTWeapon,
  getSpecialItem,
  saveAvatarMapAndCheckpoint,
  saveLootEvent,
  saveMultiLootEvent,
  getItemCount,
  avatarHasItem,
  saveMobKillEvent,
  loadAvatarGameData,
  setQuestStatus,
  saveConsumable,
  getBots,
  newBot,
  getShopInventory,
  getResourceBalance,
  updateResourceBalance,
  transferResourceFromTo,
  transferItems,
  refreshInventoryItems,
  exchangeInventory,
  completePartnerTask,
  getPartnerTask,
  getInventory,
  loadFarmState,
  commitFarmTransaction,
  commitTileSequence,
  loadFarmPlots,
  loadFarmPlot,
  saveFarmPlot,
  deleteFarmPlot,
  processLootEventQueue,
  flushPendingWrites,
  registerChoice,
};
