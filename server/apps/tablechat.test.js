const TableChat = require('./tablechat');

test('only the current group receives filtered messages; roster changes invalidate stale sends', () => {
    let now = 0;
    const chat = new TableChat(() => now);
    const a = {}, b = {}, c = {}, visitor = {};
    const deliver = jest.fn();
    const scope = chat.scope([a,b]);
    expect(chat.scope([b,a])).toBe(scope);
    chat.send([a,b],visitor,'Outside','Injected',scope,deliver);
    chat.send([a],a,'A','Solo',scope,deliver);
    expect(deliver).not.toHaveBeenCalled();
    chat.send([a,b],a,'A','Hi\nthere',scope,deliver);
    expect(deliver.mock.calls).toEqual([
        [a,{author:'A',text:'Hi there',mine:true}],
        [b,{author:'A',text:'Hi there',mine:false}]
    ]);
    chat.send([a,b],a,'A','Too fast',scope,deliver);
    expect(deliver.mock.calls.at(-1)).toEqual([a,{notice:expect.stringMatching(/wait/)}]);
    now = 750;
    deliver.mockClear();
    chat.send([a,c],a,'A','For prior opponent only',scope,deliver);
    expect(deliver).not.toHaveBeenCalled();
    const newScope = chat.scope([a,c]);
    chat.send([a,c],a,'A','x'.repeat(241),newScope,deliver);
    expect(deliver).not.toHaveBeenCalled();
    chat.send([a,c],a,'A','fuck',newScope,deliver);
    expect(deliver.mock.calls.map(([peer,message]) => [peer,message.text])).toEqual([[a,'****'],[c,'****']]);
});
