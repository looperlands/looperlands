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

let storageMethods;
const localStorage = {getItem: jest.fn(), setItem: jest.fn()};
vm.runInNewContext(fs.readFileSync(require.resolve('./storage'), 'utf8'), {
    localStorage, Class: {extend: definition => definition}, define: factory => {storageMethods = factory();}
});

function conversation(nftId = 'avatar', walletId = 'wallet') {
    const app = {
        storage: {...storageMethods, walletId, nftId},
        game: {mapId: 'burrwood', makeChoice: jest.fn()},
        initResourcesDisplay: jest.fn(), showDialoguePopup: jest.fn()
    };
    return {
        open(dialogue, npc = 42, map = 'burrwood') {
            app.game.mapId = map;
            methods.showChoicesPopup.call(app, npc, dialogue);
            return app.showDialoguePopup.mock.calls.at(-1)[1];
        },
        accept() {app.game.makeChoice.mock.calls.at(-1)[2]();}
    };
}

const yes = {text: 'To the pier', goto: 'pier'}, no = {text: 'Stay here', goto: 'back'};
const question = {text: 'Going somewhere?', options: [yes, no]};

beforeEach(() => {
    const store = new Map();
    localStorage.getItem.mockReset().mockImplementation(key => store.get(key) ?? null);
    localStorage.setItem.mockReset().mockImplementation((key, value) => store.set(key, value));
});

test('accepted choices survive a reload and reordering for this avatar, NPC, map and question only', () => {
    const game = conversation();
    const first = game.open(question);
    first.onChoice(yes);
    expect(first.isTaken(yes)).toBe(false);
    expect(localStorage.setItem).not.toHaveBeenCalled();
    game.accept();
    const again = conversation();
    const reopened = again.open({...question, options: [no, {...yes}]});
    expect(reopened.isTaken({...yes})).toBe(true);
    expect(reopened.isTaken(no)).toBe(false);
    expect(reopened.isTaken({...yes, goto: 'other'})).toBe(false);
    expect(again.open({...question, text: 'Another question'}).isTaken(yes)).toBe(false);
    expect(again.open(question, 7).isTaken(yes)).toBe(false);
    expect(again.open(question, 42, 'main').isTaken(yes)).toBe(false);
    expect(conversation('other').open(question).isTaken(yes)).toBe(false);
    expect(conversation('avatar', 'other').open(question).isTaken(yes)).toBe(false);
});

test('one visible authored reply is remembered through a new greeting, navigation is never marked', () => {
    const game = conversation();
    game.open({...question, replyGroup: 'pier', options: [yes]}).onChoice(yes);
    game.accept();
    expect(game.open({...question, replyGroup: 'pier', text: 'Welcome back!'}).isTaken(yes)).toBe(true);
    expect(game.open({...question, replyGroup: 'shop'}).isTaken(yes)).toBe(false);
    const next = {text: 'Continue', goto: 'next'};
    const navigation = game.open({text: 'Go on', options: [next]});
    navigation.onChoice(next);
    game.accept();
    expect(navigation.isTaken(next)).toBe(false);
    expect(localStorage.setItem).toHaveBeenCalledTimes(1);
});

test('unavailable storage still allows replies and in-session checkmarks', () => {
    localStorage.getItem.mockImplementation(() => {throw Error('disabled');});
    localStorage.setItem.mockImplementation(() => {throw Error('disabled');});
    const game = conversation();
    game.open(question).onChoice(yes);
    game.accept();
    expect(game.open(question).isTaken(yes)).toBe(true);
});

test('rereading a letter returns to its position in the drawer', () => {
    const app = {showDialoguePopup: jest.fn()};
    const letters = [{title: 'Petition', text: 'To the council'}, {title: 'Postcard', text: 'Dear Minnow'}];
    methods.showLetterCollection.call(app, {message: 'In the drawer'}, letters, 13);
    const [list, menu] = app.showDialoguePopup.mock.calls[0];
    expect(menu.readingTitle).toContain('2 / 13');
    menu.onChoice(list.options[1]);
    const [page, reader] = app.showDialoguePopup.mock.calls[1];
    expect(reader.readingTitle).toBe('Postcard');
    expect(page.text).toBe('Dear Minnow');
    reader.onChoice(page.options[0]);
    expect(app.showDialoguePopup.mock.calls[2][1].selectedIndex).toBe(1);
});
