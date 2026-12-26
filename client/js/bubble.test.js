const fs = require('fs');
const vm = require('vm');

test('an NPC reply outlives the adjacency check of the prompt it replaces', () => {
    let manager;
    const element = {
        0: {textContent: 'Hello'}, appendTo() {}, html() {}, remove() {},
        addClass() {}, removeClass() {return this;}, find() {return this;}
    };
    class DialogueText {static presentInstant() {} cancel() {}}
    const Class = {extend: methods => class {
        constructor(...args) { Object.assign(this, methods); this.init(...args); }
    }};
    vm.runInNewContext(fs.readFileSync(require.resolve('./bubble'), 'utf8'), {
        Class, _: require('underscore'),
        define(_, create) {
            const BubbleManager = create(() => element, class {isOver() {return false;}}, DialogueText);
            manager = new BubbleManager({});
        }
    });
    let nearby = true;
    manager.create(12, 'Talk', 0, () => nearby);
    manager.create(12, 'Hello', 100, undefined, {dialogue: true});
    nearby = false;
    manager.update(200);
    expect(manager.getBubbleById(12)).toBeTruthy();
    manager.create(12, 'Talk', 300, () => nearby);
    manager.update(400);
    expect(manager.getBubbleById(12)).toBeNull();
});
