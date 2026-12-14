const fs = require('fs');
const vm = require('vm');
let methods;
vm.runInNewContext(fs.readFileSync(require.resolve('./app'), 'utf8'), {
    setTimeout: jest.fn(), Class: {extend: definition => definition}, define: (_, factory) => {methods = factory();},
});

test.each(['Enter', 'e', ' '])('%s during reveal completes text without selecting a response', key => {
    const app = {dialogueText: {isTyping: true, finish: jest.fn()}};
    const event = {key, preventDefault: jest.fn(), stopImmediatePropagation: jest.fn()};
    methods.handleChoiceKeyboardInput.call(app, event);
    expect(app.dialogueText.finish).toHaveBeenCalledTimes(1);
    expect(event.preventDefault).toHaveBeenCalledTimes(1);
    expect(event.stopImmediatePropagation).toHaveBeenCalledTimes(1);
});

test('navigation during reveal does not change the selected response', () => {
    const app = {dialogueText: {isTyping: true, finish: jest.fn()}};
    const event = {key: 'ArrowDown', preventDefault: jest.fn(), stopImmediatePropagation: jest.fn()};
    methods.handleChoiceKeyboardInput.call(app, event);
    expect(app.dialogueText.finish).not.toHaveBeenCalled();
    expect(event.preventDefault).toHaveBeenCalledTimes(1);
});

test('holding Enter after reveal does not confirm a choice', () => {
    const app = {dialogueText: {isTyping: false}};
    const event = {key: 'Enter', repeat: true, preventDefault: jest.fn(), stopImmediatePropagation: jest.fn()};
    methods.handleChoiceKeyboardInput.call(app, event);
    expect(event.preventDefault).toHaveBeenCalledTimes(1);
});

test('reordered replies retain their history only for the same map, NPC and question', () => {
    const app = {game: {mapId: 'main'}};
    const reply = {text: 'Tell me more', goto: 'story'};
    const key = (npc, text, option = reply) => methods.dialogueChoiceKey.call(app, npc, {text}, option);
    const taken = key(7, ['Hello', 'What now?']);
    expect(key(7, ['Hello', 'What now?'], {...reply})).toBe(taken);
    expect(key(8, ['Hello', 'What now?'])).not.toBe(taken);
    expect(key(7, 'Another question')).not.toBe(taken);
    expect(key(7, ['Hello', 'What now?'], {...reply, goto: 'other'})).not.toBe(taken);
    app.game.mapId = 'forest';
    expect(key(7, ['Hello', 'What now?'])).not.toBe(taken);
});

test('only an accepted NPC reply shows as taken when the question is reopened', () => {
    const app = {
        game: {mapId: 'burrwood', makeChoice: jest.fn()}, takenDialogueChoices: new Set(),
        dialogueChoiceKey: methods.dialogueChoiceKey, initResourcesDisplay: jest.fn(),
        showDialoguePopup: jest.fn()
    };
    const open = options => {
        methods.showChoicesPopup.call(app, 42, {text: 'Going somewhere?', options});
        return app.showDialoguePopup.mock.calls.at(-1)[1];
    };
    const yes = {text: 'To the pier', goto: 'pier'}, no = {text: 'Stay here', goto: 'back'};
    const first = open([yes, no]);
    first.onChoice(yes);
    expect(app.game.makeChoice).toHaveBeenCalledWith(42, 'pier', expect.any(Function));
    expect(first.isTaken(yes)).toBe(false);
    app.game.makeChoice.mock.calls[0][2]();
    const again = {...yes};
    const reopened = open([no, again]);
    expect(reopened.isTaken(again)).toBe(true);
    expect(reopened.isTaken(no)).toBe(false);
    expect(open([yes]).isTaken(yes)).toBe(false);
});
