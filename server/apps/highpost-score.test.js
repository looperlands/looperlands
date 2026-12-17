const {startSettlement, settle} = require('./highpost-score');

const board = {min:0,max:446};
const result = {reason:'time',points:[180,266],roundCount:10};
function seat(suffix) {
    return {player:{sessionId:'session-' + suffix, walletId:'wallet-' + suffix,nftId:'nft-' + suffix},
        platform:{recordMinigameScore:jest.fn().mockResolvedValue({accepted:true})}};
}

test('submits each authenticated Looper’s personal score once under different UUIDs', async () => {
    const seats = [seat('a'),seat('b')];
    const match = startSettlement(seats, true, board);
    match.manualReveals++;
    await Promise.all(settle(match, seats, result));
    expect(settle(match, seats, result)).toEqual([]);
    const [left,right] = seats.map(s => s.platform.recordMinigameScore.mock.calls[0]);
    expect(left).toEqual(['highpost.long-table-v1',expect.stringMatching(/^[0-9a-f-]{36}$/),'nft-a',180]);
    expect(right).toEqual(['highpost.long-table-v1',expect.stringMatching(/^[0-9a-f-]{36}$/),'nft-b',266]);
    expect(left[1]).not.toBe(right[1]);
});

test('excludes classic, CPU, duplicate identity, inactive, changed ownership, and non-natural ends', () => {
    const seats = [seat('a'),seat('b')];
    expect(startSettlement(seats,false,board)).toBeNull();
    expect(startSettlement([seats[0],{...seats[1], cpu:true}],true,board)).toBeNull();
    const duplicate = {...seats[1], player:{...seats[1].player,walletId:'WALLET-A:avatar'}};
    expect(startSettlement([seats[0],duplicate],true,board)).toBeNull();
    const match = startSettlement(seats,true,board);
    expect(settle(match,seats,result)).toEqual([]);
    match.manualReveals++;
    expect(settle(match,seats,{...result,reason:'mutual'})).toEqual([]);
    expect(settle(match,seats,{...result,reason:'abandoned'})).toEqual([]);
    expect(settle(match,seats,{...result,points:[300,300]})).toEqual([]);
    seats[1].player.nftId = 'different-avatar';
    expect(settle(match,seats,result)).toEqual([]);
    expect(seats.every(s => s.platform.recordMinigameScore.mock.calls.length === 0)).toBe(true);
});
