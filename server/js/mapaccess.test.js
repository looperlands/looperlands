const {canEnterMap}=require('./mapaccess');
const session = {walletId:'connected',mapId:'main'};

test.each(['relayfactory', 'relaylabs'])('all external entry into %s requires the authenticated wallet collection', async map => {
    const checkOwnershipOfCollection=jest.fn().mockResolvedValueOnce(false).mockResolvedValueOnce(true);
    const platform={checkOwnershipOfCollection};
    await expect(canEnterMap(map,session,platform,'relaygate')).resolves.toBe(false);
    await expect(canEnterMap(map,session,platform)).resolves.toBe(true);
    expect(checkOwnershipOfCollection).toHaveBeenCalledWith('Relay-07','connected',session);
});

test('leaving, changing floors and retrying an internal ticket do not need the platform', async () => {
    for (const [source,dest] of [['relayfactory','relaygate'],['relaylabs','relayfactory'],
        ['main','relaygate'],['relaygate','main'],[undefined,'relaygate'],['main','duckville']]) {
        await expect(canEnterMap(dest,session,{},source)).resolves.toBe(true);
    }
});

test.each([undefined,{},'true'])('malformed provider results are an outage, not a decision (%p)', async result => {
    await expect(canEnterMap('relayfactory',session,{checkOwnershipOfCollection:async()=>result},'main')).rejects.toThrow();
});
