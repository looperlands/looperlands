const {result} = require('./minigame-record');
const context = {boardId:'darts.nexus-nine',runId:'run-1',value:310};

test('an ordinary saved score, a rank, or an unavailable classification is not a record', () => {
    expect(result({recorded:true, rank:1, pointsAwarded:0},context)).toBeNull();
    expect(result({personalBest:null,worldRecord:null,pointsAwarded:5},context)).toBeNull();
});
test.each([
    [{personalBest:true},'personal',false],
    [{personalBest:true, pointsAwarded:5},'personal',false],
    [{firstRecord:true,worldRecord:false,pointsAwarded:0},'first',false],
    [{firstRecord:true,worldRecord:true,pointsAwarded:5},'first',false],
    [{worldRecord:true,pointsAwarded:0},'world',false],
    [{worldRecord:true,pointsAwarded:null},'world',false],
    [{worldRecord:true,pointsAwarded:'5'},'world',false],
    [{worldRecord:true,pointsAwarded:5},'world',true]
])('uses explicit record classification and ledger receipt (%j)', (receipt, kind, award) => {
    expect(result(receipt,context)).toMatchObject({kind,award});
});
test('legacy verified Pinball awards still show, but never on a conflicting first record', () => {
    const pinball = {...context,boardId:'pinball.dragonforge'};
    expect(result({pointsAwarded:5},pinball)).toMatchObject({kind:'world',award:true});
    expect(result({firstRecord:true,pointsAwarded:5},pinball)).toMatchObject({kind:'first',award:false});
    expect(result({worldRecord:false,pointsAwarded:5},pinball)).toBeNull();
});
test.each([{boardId:'piano.song-1-v1'},{runId:'elsewhere'},{value:311}])('rejects a receipt for another run/board/value %j', other => {
    expect(result({worldRecord:true,...other},context)).toBeNull();
});
test('formats correct point/move/ball boards and never celebrates wager outcomes', () => {
    expect(result({personalBest:true},{...context,boardId:'penguinglide.fewest-moves',value:149}).score).toEqual('149 moves');
    expect(result({personalBest:true},{...context,boardId:'pocketpool.cpu',value:1}).score).toEqual('1 ball');
    expect(result({worldRecord:true,pointsAwarded:5},{...context,boardId:'luckyfunkz.best-multiplier'})).toBeNull();
    expect(result({personalBest:true},{...context,boardId:'jackace.win-streak'})).toBeNull();
});
