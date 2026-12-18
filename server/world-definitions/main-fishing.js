const Types = require('../../shared/js/gametypes');
const NpcTalk = require('../../shared/js/npctalk');

// Branch from the usual greeting on Main without changing shared NPC lines on other maps.
function rumour(kind, {name, reply, question, clue}) {
    const [greeting, ...lines] = NpcTalk[kind];
    return {
        npc: Types.getKindFromString(kind), name, start: 'hello',
        nodes: {
            hello: {text: greeting, options: [
                {text: reply, goto: 'usual'},
                {text: question, goto: 'fishing'}
            ]},
            usual: {text: lines},
            fishing: {text: clue}
        }
    };
}

module.exports = {
    id: 'main-fishing',
    dialogues: [
        rumour('agent', {
            name: 'Agent', reply: 'Go on.',
            question: 'What’s in that soggy file?',
            clue: 'Wild Will reported a missing crown. Last seen on the end of a level 3 rod. The witness is a gull. Try the pirate on Party Beach first.'
        }),
        rumour('wildwill', {
            name: 'Wild Will', reply: 'Aye, I’m armed!',
            question: 'What happened to your crown?',
            clue: 'The Tidecrown? Had it on me line till it ducked under the planks! Try the far end of either beach dock.'
        }),
        rumour('nyan', {
            name: 'Nyan', reply: 'Nyan?',
            question: 'What’s that scrap of paper?',
            clue: 'Nyan pats a singed note flat. “Lost my level 4 rod to the Caldera Wyrm. If found, please return to the miner in northeast Lavaland.”'
        }),
        rumour('miner', {
            name: 'Miner', reply: 'What’s down in the caves?',
            question: 'How did you lose your rod?',
            clue: 'I was on the first bridge north of the Desert. Saw a seam of gold in the lava, dropped a hook in. Then the whole seam swam upstream!'
        })
    ]
};
