const axios = require('axios');
const { LooperLandsPlatformClient } = require('./looperlandsplatformclient.js');
jest.mock('axios');


// Mock process events to avoid actual exit
jest.spyOn(process, 'on').mockImplementation(() => { });

describe('LooperLandsPlatformClient', () => {
  let client;
  const apiKey = 'fake-api-key';
  const baseUrl = 'http://fake-url.com';

  beforeEach(() => {
    axios.create.mockReturnValue({
      get: jest.fn().mockResolvedValue({ data: {} }), // Mock implementation if needed
      put: jest.fn().mockResolvedValue({ data: {} }), // Ensure `put` is mocked
      post: jest.fn().mockResolvedValue({ data: {} }), // Ensure `post` is mocked
      delete: jest.fn().mockResolvedValue({ data: {} }),
    });

    client = new LooperLandsPlatformClient(apiKey, baseUrl);
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  describe('constructor', () => {
    it('should initialize axios client with headers', () => {
      expect(axios.create).toHaveBeenCalledWith({
        baseURL: baseUrl,
        headers: {
          'Content-Type': 'application/json',
          'x-api-key': apiKey
        }
      });
    });

    it('platform not defined', () => {
      client = new LooperLandsPlatformClient(undefined, undefined);
      expect(axios.create).toHaveBeenCalledWith({
        baseURL: baseUrl,
        headers: {
          'Content-Type': 'application/json',
          'x-api-key': apiKey
        }
      });
    });
  });



  describe('createOrUpdateGameServer', () => {
    it('should send a PUT request to update game server details', async () => {
      const hostname = 'localhost';
      const port = 8080;
      const name = 'Test Server';

      process.env.NODE_ENV = 'production';
      await client.createOrUpdateGameServer(hostname, port, name);

      expect(client.client.put).toHaveBeenCalled();
    });

    it('should not attempt to register in non-production environments', async () => {
      process.env.NODE_ENV = 'development';
      const response = await client.createOrUpdateGameServer('localhost', 8080, 'Test Server');

      expect(response).toBeUndefined();
    });
  });

  describe('takeGameServerOffline', () => {
    it('should send a POST request to take the server offline', async () => {
      const mockedData = { success: true };
      axios.create.mockReturnValue({
        post: jest.fn().mockResolvedValue({ data: mockedData })
      });
      process.env.NODE_ENV = 'production';

      await client.takeGameServerOffline();

      expect(client.client.post).toHaveBeenCalled();
    });
  });

  describe('getSpinIndex', () => {
    it('should fetch spin index from the API', async () => {
      const spin = 7;

      jest.spyOn(client.client, 'get').mockResolvedValue({ data: { spin } });

      const result = await client.getSpinIndex();

      expect(result).toBe(spin);
    });
  });

  describe('getNFTDataForGame', () => {
    function deferred() {
      let resolve, reject;
      const promise = new Promise((yes, no) => { resolve = yes; reject = no; });
      return {promise, resolve, reject};
    }

    function metadata(tokenHash) {
      return {token: {tokenHash}, assetType: 'weapon', options: {sprite: tokenHash}};
    }

    it('shares one backend request across simultaneous lookups and retains the successful cache', async () => {
      const response = deferred();
      client.client.get.mockReturnValue(response.promise);
      const lookups = Array.from({length: 60}, () => client.getNFTDataForGame('shared'));
      await Promise.resolve();
      expect(client.client.get).toHaveBeenCalledTimes(1);
      expect(client.client.get).toHaveBeenCalledWith('/api/asset/nft/shared');

      response.resolve({data: metadata('shared-token')});
      const results = await Promise.all(lookups);
      expect(results[0]).toEqual({tokenHash: 'shared-token', assetType: 'weapon', nftId: 'shared', options: {sprite: 'shared-token'}});
      expect(results.every(result => result === results[0])).toBe(true);
      expect(await client.getNFTDataForGame('shared')).toBe(results[0]);
      expect(client.client.get).toHaveBeenCalledTimes(1);
    });

    it('loads different NFTs concurrently and allows them to complete out of order', async () => {
      const first = deferred(), second = deferred();
      client.client.get.mockImplementation(url => url.endsWith('/first') ? first.promise : second.promise);
      const firstLookup = client.getNFTDataForGame('first');
      const secondLookup = client.getNFTDataForGame('second');
      await Promise.resolve();
      expect(client.client.get).toHaveBeenCalledTimes(2);

      second.resolve({data: metadata('second-token')});
      expect((await secondLookup).tokenHash).toBe('second-token');
      expect(client.nftDataCache.first).toBeUndefined();
      first.resolve({data: metadata('first-token')});
      expect((await firstLookup).tokenHash).toBe('first-token');
    });

    it('rejects all callers on a shared HTTP failure and retries on a later lookup', async () => {
      const response = deferred();
      client.client.get.mockReturnValue(response.promise);
      const results = Promise.allSettled([client.getNFTDataForGame('retry'), client.getNFTDataForGame('retry')]);
      await Promise.resolve();
      response.reject({response: {status: 503}});
      for (const result of await results) {
        expect(result.status).toBe('rejected');
        expect(result.reason.message).toBe('HTTP error! status: 503');
      }
      expect(client.nftDataCache.retry).toBeUndefined();
      client.client.get.mockResolvedValue({data: metadata('recovered')});
      expect((await client.getNFTDataForGame('retry')).tokenHash).toBe('recovered');
      expect(client.client.get).toHaveBeenCalledTimes(2);
    });

    it('does not cache malformed metadata and allows a subsequent retry', async () => {
      client.client.get.mockResolvedValueOnce({data: {assetType: 'weapon'}});
      const results = await Promise.allSettled([client.getNFTDataForGame('malformed'), client.getNFTDataForGame('malformed')]);
      expect(results.every(result => result.status === 'rejected')).toBe(true);
      expect(client.nftDataCache.malformed).toBeUndefined();
      client.client.get.mockResolvedValue({data: metadata('valid')});
      expect((await client.getNFTDataForGame('malformed')).tokenHash).toBe('valid');
      expect(client.client.get).toHaveBeenCalledTimes(2);
    });

    it('releases a failed pending lookup even when getNFT throws synchronously', async () => {
      const getNFT = jest.spyOn(client, 'getNFT').mockImplementationOnce(() => { throw new Error('sync failure'); });
      const results = await Promise.allSettled([client.getNFTDataForGame('sync'), client.getNFTDataForGame('sync')]);
      expect(results.every(result => result.status === 'rejected' && result.reason.message === 'sync failure')).toBe(true);
      getNFT.mockResolvedValue(metadata('valid'));
      expect((await client.getNFTDataForGame('sync')).tokenHash).toBe('valid');
      expect(getNFT).toHaveBeenCalledTimes(2);
    });

    it('keeps requests and cached metadata isolated between platform clients', async () => {
      const other = new LooperLandsPlatformClient('other-key', 'http://other-platform');
      const first = deferred(), second = deferred();
      jest.spyOn(client, 'getNFT').mockReturnValue(first.promise);
      jest.spyOn(other, 'getNFT').mockReturnValue(second.promise);
      const firstLookup = client.getNFTDataForGame('same-id');
      const secondLookup = other.getNFTDataForGame('same-id');
      await Promise.resolve();
      expect(client.getNFT).toHaveBeenCalledTimes(1);
      expect(other.getNFT).toHaveBeenCalledTimes(1);
      second.resolve(metadata('other-platform-token'));
      first.resolve(metadata('first-platform-token'));
      expect((await firstLookup).tokenHash).toBe('first-platform-token');
      expect((await secondLookup).tokenHash).toBe('other-platform-token');
      expect((await client.getNFTDataForGame('same-id')).tokenHash).toBe('first-platform-token');
      expect((await other.getNFTDataForGame('same-id')).tokenHash).toBe('other-platform-token');
    });
    it('should return cached data if available', async () => {
      const nftId = 'nft123';
      const cachedData = { tokenHash: 'abc123', assetType: 'Art', nftId };
      client.nftDataCache[nftId] = cachedData;

      const result = await client.getNFTDataForGame(nftId);

      expect(result).toEqual(cachedData);
    });

    it('should fetch and cache NFT data if not in cache', async () => {
      const nftId = 'nft456';
      const nftData = {
        tokenHash: 'def456',
        assetType: 'armor',
        nftId: nftId
      };
      axios.create.mockReturnValue({
        get: jest.fn().mockResolvedValue({ data: nftData })
      });

      jest.spyOn(client, 'getNFT').mockImplementation(() => ({
        token: {
          tokenHash: nftData.tokenHash
        },
        assetType: nftData.assetType
      }));

      const result = await client.getNFTDataForGame(nftId);

      expect(client.nftDataCache[nftId]).toEqual({
        tokenHash: 'def456',
        assetType: 'armor',
        nftId: nftId
      });
      expect(result).toEqual({
        tokenHash: 'def456',
        assetType: 'armor',
        nftId: nftId
      });
    });

    it('should handle an exception', async () => {
      const nft = 'nft123';
      process.env.NODE_ENV = 'production';
      axios.create.mockReturnValue({
        get: jest.fn().mockImplementation(() => {
          throw new Error("error");
        })
      });
      client = new LooperLandsPlatformClient(apiKey, baseUrl);
      await expect(client.getNFTDataForGame(nft)).rejects.toThrow("error");
    });        
  });

  describe('handleError', () => {
    it('keeps the transport code without logging the Axios request or API headers', () => {
      const log = jest.spyOn(console, 'error').mockImplementation(() => {});
      try {
        expect(() => client.handleError({request: {}, code: 'ECONNRESET', config: {headers: {'x-api-key': 'test'}}}))
          .toThrow('No response received (ECONNRESET)');
        expect(log).not.toHaveBeenCalled();
      } finally {
        log.mockRestore();
      }
    });

    it('should throw an error with a custom message', () => {
      const error = { response: { status: 404 } };

      expect(() => client.handleError(error)).toThrow('HTTP error! status: 404');
    });
  });

  describe('checkOwnership', () => {
    it('should fetch ownership', async () => {
      const nft = 'nft123';
      const wallet = 'walletABC';

      process.env.NODE_ENV = 'production';
      axios.create.mockReturnValue({
        get: jest.fn().mockResolvedValue({ data: true })
      });
      client = new LooperLandsPlatformClient(apiKey, baseUrl);
      const result = await client.checkOwnership(nft, wallet);

      expect(client.client.get).toHaveBeenCalledWith(`/api/asset/nft/${nft}/owns?wallet=${wallet}`);
      expect(result).toEqual(true);
    });

    it('should handle an exception', async () => {
      const nft = 'nft123';
      const wallet = 'walletABC';
      process.env.NODE_ENV = 'production';
      axios.create.mockReturnValue({
        get: jest.fn().mockImplementation(() => {
          throw new Error("error");
        })
      });
      client = new LooperLandsPlatformClient(apiKey, baseUrl);
      await expect(client.checkOwnership(nft, wallet)).rejects.toThrow("error");
    });    
  });

  describe('checkCollectionOwnership', () => {
    it('should check for ownership', async () => {
      const collection = 'a collection';
      const wallet = 'walletABC';

      process.env.NODE_ENV = 'production';
      axios.create.mockReturnValue({
        get: jest.fn().mockResolvedValue({ data: true })
      });
      client = new LooperLandsPlatformClient(apiKey, baseUrl);
      const result = await client.checkOwnershipOfCollection(collection, wallet);

      expect(client.client.get).toHaveBeenCalledWith(`/api/collection/${collection}/owns?wallet=${wallet}`);
      expect(result).toEqual(true);
    });


    it('should handle an exception', async () => {
      const collection = 'a collection';
      const wallet = 'walletABC';
      process.env.NODE_ENV = 'production';
      axios.create.mockReturnValue({
        get: jest.fn().mockImplementation(() => {
          throw new Error("error");
        })
      });
      client = new LooperLandsPlatformClient(apiKey, baseUrl);
      await expect(client.checkOwnershipOfCollection(collection, wallet)).rejects.toThrow("error");
    });
  });
  describe('increaseExperience', () => {
    it('should send a POST request to increase experience and return response data', async () => {
      const nftId = 'nft123';
      const xp = 100;
      const responseData = { success: true };

      client.client.post.mockResolvedValue({ data: responseData });

      const result = await client.increaseExperience(nftId, xp);

      expect(client.client.post).toHaveBeenCalledWith('/api/game/asset/xp', { nftId, xp });
      expect(result).toEqual(responseData);
    });

    it('should handle an error thrown by the POST request', async () => {
      const nftId = 'nft123';
      const xp = 100;
      const error = new Error('Network Error');

      client.client.post.mockRejectedValue(error);

      jest.spyOn(client, 'handleError').mockImplementation(() => {});

      await client.increaseExperience(nftId, xp);

      expect(client.client.post).toHaveBeenCalledWith('/api/game/asset/xp', { nftId, xp });
      expect(client.handleError).toHaveBeenCalledWith(error);
    });
  });

  describe('equip', () => {
    it('should send a POST request to equip the item and return response data', async () => {
      const wallet = 'walletABC';
      const nftId = 'nft123';
      const equipped = '0x123';
      const responseData = { success: true };

      client.client.post.mockResolvedValue({ data: responseData });

      const result = await client.equip(wallet, nftId, equipped);

      expect(client.client.post).toHaveBeenCalledWith('/api/game/asset/equip', { wallet, nftId, equipped });
      expect(result).toEqual(responseData);
    });

    it('should return undefined if equipped string does not start with "0x"', async () => {
      const wallet = 'walletABC';
      const nftId = 'nft123';
      const equipped = '123';

      const result = await client.equip(wallet, nftId, equipped);

      expect(result).toBeUndefined();
      expect(client.client.post).not.toHaveBeenCalled();
    });

    it('should handle an error thrown by the POST request', async () => {
      const wallet = 'walletABC';
      const nftId = 'nft123';
      const equipped = '0x123';
      const error = new Error('Network Error');

      client.client.post.mockRejectedValue(error);

      jest.spyOn(client, 'handleError').mockImplementation(() => {});

      await client.equip(wallet, nftId, equipped);

      expect(client.client.post).toHaveBeenCalledWith('/api/game/asset/equip', { wallet, nftId, equipped });
      expect(client.handleError).toHaveBeenCalledWith(error);
    });
  });
  describe('getEquipped', () => {
    it('should send a GET request to retrieve equipped items and return response data', async () => {
      const nftId = 'nft123';
      const responseData = { equipped: '0x123' };

      client.client.get.mockResolvedValue({ data: responseData });

      const result = await client.getEquipped(nftId);

      expect(client.client.get).toHaveBeenCalledWith(`/api/game/asset/equipped/${nftId}`);
      expect(result).toEqual(responseData);
    });

    it('should handle an error thrown by the GET request', async () => {
      const nftId = 'nft123';
      const error = new Error('Network Error');

      client.client.get.mockRejectedValue(error);

      jest.spyOn(client, 'handleError').mockImplementation(() => {});

      await client.getEquipped(nftId);

      expect(client.client.get).toHaveBeenCalledWith(`/api/game/asset/equipped/${nftId}`);
      expect(client.handleError).toHaveBeenCalledWith(error);
    });
  });
  describe('increasePvPStats', () => {
    it('should send a POST request to increase PvP stats and return response data', async () => {
      const nftId = 'nft123';
      const kills = 10;
      const deaths = 5;
      const responseData = { success: true };

      client.client.post.mockResolvedValue({ data: responseData });

      const result = await client.increasePvPStats(nftId, kills, deaths);

      expect(client.client.post).toHaveBeenCalledWith('/api/game/asset/pvp', { nftId, kills, deaths });
      expect(result).toEqual(responseData);
    });

    it('should handle an error thrown by the POST request', async () => {
      const nftId = 'nft123';
      const kills = 10;
      const deaths = 5;
      const error = new Error('Network Error');

      client.client.post.mockRejectedValue(error);

      jest.spyOn(client, 'handleError').mockImplementation(() => {});

      await client.increasePvPStats(nftId, kills, deaths);

      expect(client.client.post).toHaveBeenCalledWith('/api/game/asset/pvp', { nftId, kills, deaths });
      expect(client.handleError).toHaveBeenCalledWith(error);
    });
  });
  describe('rollTrait', () => {
    it('should send a POST request to roll a trait and return response data', async () => {
      const nftId = 'nft123';
      const responseData = { success: true };

      client.client.post.mockResolvedValue({ data: responseData });

      const result = await client.rollTrait(nftId);

      expect(client.client.post).toHaveBeenCalledWith('/api/game/asset/trait', { nftId });
      expect(result).toEqual(responseData);
    });

    it('should handle an error thrown by the POST request', async () => {
      const nftId = 'nft123';
      const error = new Error('Network Error');

      client.client.post.mockRejectedValue(error);

      jest.spyOn(client, 'handleError').mockImplementation(() => {});

      await client.rollTrait(nftId);

      expect(client.client.post).toHaveBeenCalledWith('/api/game/asset/trait', { nftId });
      expect(client.handleError).toHaveBeenCalledWith(error);
    });
  });
  
  describe('getAssetInfo', () => {
    it('should send a GET request to retrieve asset info and return response data', async () => {
      const nftId = 'nft123';
      const responseData = { name: 'Asset Name', description: 'Asset Description' };

      client.client.get.mockResolvedValue({ data: responseData });

      const result = await client.getAssetInfo(nftId);

      expect(client.client.get).toHaveBeenCalledWith(`/api/game/asset/info/${nftId}`);
      expect(result).toEqual(responseData);
    });

    it('should handle an error thrown by the GET request', async () => {
      const nftId = 'nft123';
      const error = new Error('Network Error');

      client.client.get.mockRejectedValue(error);

      jest.spyOn(client, 'handleError').mockImplementation(() => {});

      await client.getAssetInfo(nftId);

      expect(client.client.get).toHaveBeenCalledWith(`/api/game/asset/info/${nftId}`);
      expect(client.handleError).toHaveBeenCalledWith(error);
    });
  });

  describe('updateAssetPosition', () => {
    it('should send a POST request to update asset position and return response data', async () => {
      const nftId = 'nft123';
      const map = 'MapName';
      const checkpoint = 5;
      const responseData = { success: true };

      client.client.post.mockResolvedValue({ data: responseData });

      const result = await client.updateAssetPosition(nftId, map, checkpoint);

      expect(client.client.post).toHaveBeenCalledWith('/api/game/asset/position', { nftId, map, checkpoint: 5 });
      expect(result).toEqual(responseData);
    });

    it('should send a POST request with default checkpoint if not provided', async () => {
      const nftId = 'nft123';
      const map = 'MapName';
      const responseData = { success: true };

      client.client.post.mockResolvedValue({ data: responseData });

      const result = await client.updateAssetPosition(nftId, map);

      expect(client.client.post).toHaveBeenCalledWith('/api/game/asset/position', { nftId, map, checkpoint: 1 });
      expect(result).toEqual(responseData);
    });

    it('should handle an error thrown by the POST request', async () => {
      const nftId = 'nft123';
      const map = 'MapName';
      const checkpoint = 5;
      const error = new Error('Network Error');

      client.client.post.mockRejectedValue(error);

      jest.spyOn(client, 'handleError').mockImplementation(() => {});

      await client.updateAssetPosition(nftId, map, checkpoint);

      expect(client.client.post).toHaveBeenCalledWith('/api/game/asset/position', { nftId, map, checkpoint: 5 });
      expect(client.handleError).toHaveBeenCalledWith(error);
    });
  });

  describe('storeInventoryTransaction', () => {
    it('should send a POST request to store inventory transactions and return response data', async () => {
      const transactions = [{ item: 'sword', quantity: 1 }, { item: 'shield', quantity: 1 }];
      const responseData = { success: true };

      client.client.post.mockResolvedValue({ data: responseData });

      const result = await client.storeInventoryTransaction(transactions);

      expect(client.client.post).toHaveBeenCalledWith('/api/game/inventory/transactions', transactions);
      expect(result).toEqual(responseData);
    });

    it('should handle an error thrown by the POST request', async () => {
      const transactions = [{ item: 'sword', quantity: 1 }, { item: 'shield', quantity: 1 }];
      const error = new Error('Network Error');

      client.client.post.mockRejectedValue(error);

      jest.spyOn(client, 'handleError').mockImplementation(() => {});

      await client.storeInventoryTransaction(transactions);

      expect(client.client.post).toHaveBeenCalledWith('/api/game/inventory/transactions', transactions);
      expect(client.handleError).toHaveBeenCalledWith(error);
    });
  });

  describe('getInventoryItem', () => {
    it('should send a GET request to retrieve an inventory item and return response data', async () => {
      const nftId = 'nft123';
      const itemId = 'item456';
      const responseData = { itemId, name: 'Sword of Truth', quantity: 1 };

      client.client.get.mockResolvedValue({ data: responseData });

      const result = await client.getInventoryItem(nftId, itemId);

      expect(client.client.get).toHaveBeenCalledWith(`/api/game/asset/inventory/${nftId}/${itemId}`);
      expect(result).toEqual(responseData);
    });

    it('should handle an error thrown by the GET request', async () => {
      const nftId = 'nft123';
      const itemId = 'item456';
      const error = new Error('Network Error');

      client.client.get.mockRejectedValue(error);

      jest.spyOn(client, 'handleError').mockImplementation(() => {});

      await client.getInventoryItem(nftId, itemId);

      expect(client.client.get).toHaveBeenCalledWith(`/api/game/asset/inventory/${nftId}/${itemId}`);
      expect(client.handleError).toHaveBeenCalledWith(error);
    });
  });
  describe('farming plots', () => {
    it('should fetch farm plots for a map', async () => {
      const responseData = [{ mapId: 'duckville', x: 1, y: 2 }];
      client.client.get.mockResolvedValue({ data: responseData });

      const result = await client.getFarmPlots('duckville');

      expect(client.client.get).toHaveBeenCalledWith('/api/game/farming/plots?map=duckville');
      expect(result).toEqual(responseData);
    });

    it('should fetch one farm plot', async () => {
      const responseData = { mapId: 'duckville', x: 1, y: 2 };
      client.client.get.mockResolvedValue({ data: responseData });

      const result = await client.getFarmPlot('duckville', 1, 2);

      expect(client.client.get).toHaveBeenCalledWith('/api/game/farming/plot/duckville/1/2');
      expect(result).toEqual(responseData);
    });

    it('should save a farm plot', async () => {
      const plot = { mapId: 'duckville', x: 1, y: 2, state: 'prepared' };
      client.client.put.mockResolvedValue({ data: plot });

      const result = await client.saveFarmPlot(plot);

      expect(client.client.put).toHaveBeenCalledWith('/api/game/farming/plot', plot);
      expect(result).toEqual(plot);
    });

    it('should delete a farm plot', async () => {
      const responseData = { success: true };
      client.client.delete.mockResolvedValue({ data: responseData });

      const result = await client.deleteFarmPlot('duckville', 1, 2);

      expect(client.client.delete).toHaveBeenCalledWith('/api/game/farming/plot/duckville/1/2');
      expect(result).toEqual(responseData);
    });
  });

  describe('storeKills', () => {
    it('should send a POST request to store kills and return response data', async () => {
      const kills = [{ nftId: 'nft123', killCount: 10 }, { nftId: 'nft456', killCount: 20 }];
      const responseData = { success: true };

      client.client.post.mockResolvedValue({ data: responseData });

      const result = await client.storeKills(kills);

      expect(client.client.post).toHaveBeenCalledWith('/api/game/asset/kill', kills);
      expect(result).toEqual(responseData);
    });

    it('should handle an error thrown by the POST request', async () => {
      const kills = [{ nftId: 'nft123', killCount: 10 }, { nftId: 'nft456', killCount: 20 }];
      const error = new Error('Network Error');

      client.client.post.mockRejectedValue(error);

      jest.spyOn(client, 'handleError').mockImplementation(() => {});

      await client.storeKills(kills);

      expect(client.client.post).toHaveBeenCalledWith('/api/game/asset/kill', kills);
      expect(client.handleError).toHaveBeenCalledWith(error);
    });
  });

  describe('getGameData', () => {
    it('can wait for a slow save on the keep-alive socket used by a music poll', async () => {
      const http = require('node:http');
      const sockets = new Set();
      const save = {kills: {2: 100}, items: [], quests: [], choices: []};
      const server = http.createServer((request, response) => {
        sockets.add(request.socket);
        response.setHeader('Content-Type', 'application/json');
        if (request.url.startsWith('/api/game/asset/data/')) {
          setTimeout(() => response.end(JSON.stringify(save)), 300);
        } else {
          response.end('{}');
        }
      });
      // Shorten the agent's idle timer to reproduce the five-second cutoff in CI.
      const agent = new http.Agent({keepAlive: true, timeout: 150});
      await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
      try {
        client.client = jest.requireActual('axios').create({
          baseURL: 'http://127.0.0.1:' + server.address().port, httpAgent: agent, proxy: false
        });
        await client.loadMusic('duckville');
        await client.getEquipped('avatar');
        await expect(client.getGameData('avatar')).resolves.toEqual(save);
        expect(sockets.size).toBe(1);
      } finally {
        agent.destroy();
        await new Promise(resolve => server.close(resolve));
      }
    });

    it('can request fresh inventory and quests without a kill recount on map travel', async () => {
      client.client.get.mockResolvedValue({data: {items: [], quests: [], choices: []}});
      await client.getGameData('nft123', {includeKills: false});
      expect(client.client.get).toHaveBeenCalledWith('/api/game/asset/data/nft123?includeKills=0', {timeout: 30000});
    });

    it('should send a GET request to retrieve game data and return response data', async () => {
      const nftId = 'nft123';
      const responseData = { gameData: 'some game data' };

      client.client.get.mockResolvedValue({ data: responseData });

      const result = await client.getGameData(nftId);

      expect(client.client.get).toHaveBeenCalledWith(`/api/game/asset/data/${nftId}`, {timeout: 30000});
      expect(result).toEqual(responseData);
    });

    it('should handle an error thrown by the GET request', async () => {
      const nftId = 'nft123';
      const error = new Error('Network Error');

      client.client.get.mockRejectedValue(error);

      jest.spyOn(client, 'handleError').mockImplementation(() => {});

      await client.getGameData(nftId);

      expect(client.client.get).toHaveBeenCalledWith(`/api/game/asset/data/${nftId}`, {timeout: 30000});
      expect(client.handleError).toHaveBeenCalledWith(error);
    });
  });


  describe('getInventory', () => {
    it('should send a GET request to retrieve inventory and return response data', async () => {
      const walletAddress = 'wallet123';
      const nftId = 'nft456';
      const responseData = { inventory: [{ itemId: 'item789', quantity: 2 }] };

      client.client.get.mockResolvedValue({ data: responseData });

      const result = await client.getInventory(walletAddress, nftId);

      expect(client.client.get).toHaveBeenCalledWith(`/api/game/wallet/inventory/${walletAddress}/${nftId}`, {timeout: 10000});
      expect(result).toEqual(responseData);
    });

    it('should propagate inventory errors so callers can preserve existing inventory', async () => {
      const walletAddress = 'wallet123';
      const nftId = 'nft456';
      const error = new Error('Network Error');

      client.client.get.mockRejectedValue(error);

      jest.spyOn(client, 'handleError').mockImplementation(() => {});

      await expect(client.getInventory(walletAddress, nftId)).rejects.toBe(error);

      expect(client.client.get).toHaveBeenCalledWith(`/api/game/wallet/inventory/${walletAddress}/${nftId}`, {timeout: 10000});
      expect(client.handleError).not.toHaveBeenCalled();
    });
  });
  describe('setQuestsStatus', () => {
    it('should send a POST request to set quest status and return response data', async () => {
      const nftId = 'nft123';
      const questKey = 'quest456';
      const status = 'completed';
      const responseData = { success: true };

      client.client.post.mockResolvedValue({ data: responseData });

      const result = await client.setQuestsStatus(nftId, questKey, status);

      expect(client.client.post).toHaveBeenCalledWith('/api/game/asset/quest', { nftId, questKey, status });
      expect(result).toEqual(responseData);
    });

    it('should handle an error thrown by the POST request', async () => {
      const nftId = 'nft123';
      const questKey = 'quest456';
      const status = 'completed';
      const error = new Error('Network Error');

      client.client.post.mockRejectedValue(error);

      jest.spyOn(client, 'handleError').mockImplementation(() => {});

      await client.setQuestsStatus(nftId, questKey, status);

      expect(client.client.post).toHaveBeenCalledWith('/api/game/asset/quest', { nftId, questKey, status });
      expect(client.handleError).toHaveBeenCalledWith(error);
    });
  });
  describe('getCompanions', () => {
    it('should send a GET request to retrieve companions and return response data', async () => {
      const wallet = 'wallet123';
      const responseData = { companions: [{ id: 'companion1', name: 'Buddy' }, { id: 'companion2', name: 'Pal' }] };

      client.client.get.mockResolvedValue({ data: responseData });

      const result = await client.getCompanions(wallet);

      expect(client.client.get).toHaveBeenCalledWith(`/api/game/wallet/${wallet}/companions`);
      expect(result).toEqual(responseData);
    });

    it('should handle an error thrown by the GET request', async () => {
      const wallet = 'wallet123';
      const error = new Error('Network Error');

      client.client.get.mockRejectedValue(error);

      jest.spyOn(client, 'handleError').mockImplementation(() => {});

      await client.getCompanions(wallet);

      expect(client.client.get).toHaveBeenCalledWith(`/api/game/wallet/${wallet}/companions`);
      expect(client.handleError).toHaveBeenCalledWith(error);
    });
  });

  describe('getAllLooperClasses', () => {
    it('should fetch and cache player classes if not already cached', async () => {
      const playerClassesData = {
        class1: { description: 'Class 1 description', modifiers: {meleeDamageDealt: 1, meleeDamageTaken: 1 }},
        class2: { description: 'Class 2 description', modifiers: {moveSpeed: 1.2, rangedDamageDealt: 1.5 }}
      };

      client.client.get.mockResolvedValue({ data: playerClassesData });

      const result = await client.getAllLooperClasses();

      expect(client.client.get).toHaveBeenCalledWith('/api/game/modifiers/traits');
      expect(result['class1'].description).toEqual(playerClassesData['class1'].description);
      expect(result['class1'].meleeDamageDealt).toEqual(playerClassesData['class1'].modifiers.meleeDamageDealt);
    });

    it('should return cached player classes if already cached', async () => {
      LooperLandsPlatformClient.playerClasses = {
        class1: { description: 'Class 1 description', meleeDamageDealt: 1, meleeDamageTaken: 1 }
      };

      const result = await client.getAllLooperClasses();

      expect(client.client.get).not.toHaveBeenCalled();
      expect(result).toEqual(LooperLandsPlatformClient.playerClasses);
    });
  });

  describe('getLooperModifierData', () => {
    it('should fetch modifier data for an NFT', async () => {
      const nftId = 'nft123';
      const modifierData = { meleeDamageDealt: 2, moveSpeed: 1.2 };

      client.client.get.mockResolvedValue({ data: modifierData });

      const result = await client.getLooperModifierData(nftId);
      expect(client.client.get).toHaveBeenCalledWith(`/api/game/asset/modifiers/undefined/${nftId}`);
      expect(result).toEqual(modifierData);
    });

    it('should handle an error thrown by the GET request', async () => {
      const nftId = 'nft123';
      const error = new Error('Network Error');

      client.client.get.mockRejectedValue(error);

      jest.spyOn(client, 'handleError').mockImplementation(() => {});

      await client.getLooperModifierData(nftId);

      expect(client.client.get).toHaveBeenCalledWith(`/api/game/asset/modifiers/undefined/${nftId}`);
      expect(client.handleError).toHaveBeenCalledWith(error);
    });
  });

  describe('setLooperClass', () => {
    it('should send a POST request to set the looper class and return response data', async () => {
      const nftId = 'nft123';
      const playerClass = 'warrior';
      const responseData = { success: true };

      client.client.post.mockResolvedValue({ data: responseData });

      const result = await client.setLooperClass(nftId, playerClass);

      expect(client.client.post).toHaveBeenCalledWith('/api/game/asset/trait', { nftId, trait: playerClass });
      expect(result).toEqual(responseData);
    });

    it('should handle an error thrown by the POST request', async () => {
      const nftId = 'nft123';
      const playerClass = 'warrior';
      const error = new Error('Network Error');

      client.client.post.mockRejectedValue(error);

      jest.spyOn(client, 'handleError').mockImplementation(() => {});

      await client.setLooperClass(nftId, playerClass);

      expect(client.client.post).toHaveBeenCalledWith('/api/game/asset/trait', { nftId, trait: playerClass });
      expect(client.handleError).toHaveBeenCalledWith(error);
    });
  });
  
  describe('get shop inventory', () => {

    it('should get the shop inventory', async() => {
      const shopId = 'nft123';

      client.client.get.mockResolvedValue({ data: "test"});

      jest.spyOn(client, 'handleError').mockImplementation(() => {});

      await client.getShopInventory(shopId);

      expect(client.client.get).toHaveBeenCalledWith('/api/game/shop/inventory/' + shopId);

    });

  });

  describe('register choice', () => {

    it('acknowledges a saved choice when the platform returns an empty body', async () => {
      client.client.post.mockResolvedValueOnce({ status: 200, data: '' });

      await expect(client.registerChoice('nft123', 'burr:sky:dive:1')).resolves.toEqual({ success: true });
      expect(client.client.post).toHaveBeenCalledWith('/api/game/asset/choice', {
        nftId: 'nft123', choice: 'burr:sky:dive:1'
      });
    });

    it.each([false, { success: false }, { status: false }])('preserves a negative acknowledgement %j', async data => {
      client.client.post.mockResolvedValueOnce({ status: 200, data });
      await expect(client.registerChoice('nft123', 'choice')).resolves.toEqual(data);
    });

    it('rejects a failed request even when its body is empty', async () => {
      client.client.post.mockRejectedValueOnce({ response: { status: 400, data: '' } });
      await expect(client.registerChoice('nft123', 'choice')).rejects.toThrow('HTTP error! status: 400');
    });
  });

  
});
