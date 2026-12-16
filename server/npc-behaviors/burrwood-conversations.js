const residents = require('./burrwood.json');
const {placements} = require('../../tools/tiles/burrwood.json');
const {placedFx} = require('../../tools/worlds/burrwood.json');

const conversations = [...residents.conversations];

// The first named neighbour opens each exchange. Use the actual inspectable
// object or placed light so a moved prop takes its dialogue with it.
function pair(first, second, ...exchanges) {
    for (const exchange of exchanges) {
        if (exchange === null) continue; // Its landmark was removed in Mapmaker.
        const {lines, ...conditions} = Array.isArray(exchange) ? {lines: exchange} : exchange;
        const steps = lines.map((text, i) => ({npc: 'burrwood-' + (i % 2 ? second : first), text}));
        conversations.push({cooldownSeconds: 65, ...conditions, steps});
    }
}
// The hearth lights both sides of the table and the wheel carries along the tunnel.
const reach = {'long-table-fire': 13, lookWheelwork: 12, lookLogWest: 9, lookNorthApples: 9, lookSoup: 9, lookThreads: 10};
function by(object, ...lines) {
    const point = placements?.find(p => p.action === object) || placedFx?.find(f => f.id === object);
    if (!point) return null;
    return {near: {x: point.x, y: point.y, radius: reach[object] || 7}, lines};
}
const ferry = (at, next, ...lines) => ({story: {id: 'blue-tickets', at, ...(next && {next})}, lines});
const song = (at, next, ...lines) => ({story: {id: 'one-more-turn', at, ...(next && {next})}, lines});

// The tickets are printed before the first meeting. The order for two rings
// is real. Only the people who hear Clove's version think there is a wedding.
pair('purl', 'tansy',
    ferry('start', 'invited', 'I’ve got two blue tickets. Fancy the long way round?', 'Who’s the other passenger?', 'Me. I was hoping we could call it a date.', 'Then I’ll bring the good pie.'),
    ferry('invited', 'rumour', 'Clove saw my order for two rings. She wants to know the date.', 'Our date? As soon as we can slip away.', 'She’s already bought a hat.', 'Oh, Purl. She thinks we’re getting MARRIED.'),
    ferry('rumour', 'cleared', 'Clove’s asking who’s carrying the rings.', 'I am. Two fried apple rings. I put a correction on the cart.', 'Is she upset?', 'A bit. I let her keep the hat.'),
    ferry('cleared', 'moored', 'I owe you a better date. We never even left the pier.', 'I know. I tied us back up.', 'Why?', 'You’d have had to let go of my paw.'),
    ferry('moored', null, 'Another date?', 'Same bit of rope.', 'I’ve put a cushion on the knot.'),
    ferry('moored', null, 'I named the boat after you.', 'Purl, that says “The Good Pie”.', 'I named the big one after you.'),
    ['Do you still get seasick?', 'Only if I watch you row.', 'Close your eyes.', 'The pie disappears when I do that.'],
    by('lookBreadCart', 'The bread cart’s listing to port.', 'I’ll eat the heavy side.', 'You’re a credit to the fleet.'),
    ['You brought a picnic basket aboard?', 'It’s a lifeboat for the pastry.', 'Does it float?', 'Let’s never find out.']);
pair('clove', 'tansy',
    ferry('invited', 'rumour', 'Two rings for your ferry trip? Tansy! Can I tell just one person?', 'Clove, wait. What do you think they’re for?', 'I’VE GOT A WEDDING TO DRESS FOR!'),
    ferry('rumour', 'cleared', 'I’ve told half the market to wear blue.', 'Clove. The rings are APPLE. I’ve pinned a correction on the parcel cart.', 'I’ll go round again. Can I still wear blue?', 'You look lovely in blue.'),
    ferry('cleared', null, 'I’ve apologised to every guest.', 'All six?', 'All sixty.'),
    ['New spice. Guess.', 'Nutmeg, a touch of clove and the inside of your pocket.', 'I’m going to start charging you rent in there.'],
    ['A secret ingredient for your next pie.', 'That’s a spoon.', 'Lick it.', 'Can I keep the spoon?']);
pair('clove', 'purl',
    ferry('invited', 'rumour', 'Two rings on your order, Purl. Is that why you wanted blue tickets?', 'They’re for Tansy, but—', 'A ferry wedding! I knew it. I’m telling Zip.'),
    ferry('rumour', 'cleared', 'Who’s giving Tansy away?', 'Nobody. I ordered two apple rings. I put a notice on the cart.', 'Oh. I’ll cancel the swans.'),
    ferry('moored', null, 'I hear the ferry’s staying in again.', 'Perfect weather for it.', 'You two are very bad for trade.'),
    ['Your passengers keep sneezing.', 'I know. I’ve taken the sail down.', 'Economical. I like it.'],
    ['Can I send a sack of pepper across?', 'Certainly. I’ll put it in the stern and row from the bank.']);
pair('clove', 'zip',
    ferry('rumour', null, 'Purl’s bought rings! A wedding on the water. Tell nobody.', 'Of course. Do fish count?', 'How many fish?', 'How public did you want this to be?'),
    ferry('cleared', null, 'Did you see the correction on the cart?', 'Yes. The fish are keeping the flowers.'),
    ['Zip, did my cinnamon go overboard?', 'No.', 'Why are you so sure?', 'I’ve never seen a trout lick a river clean.'],
    by('lookInnBox', 'Are those my socks in the warm box?', 'No idea. Describe the smell.', 'Ginger.', 'Good. I can rule out six pairs.'),
    ['Name that spice in one sniff.', 'Can I have two?', 'Why?', 'I’d like to say goodbye to my eyebrows.']);
pair('clove', 'mothkin',
    ferry('rumour', null, 'Can you do a veil for a wedding at sea?', 'For whom?', 'I promised I wouldn’t say.', 'Then I shall make it entirely the wrong size.'),
    ferry('moored', null, 'I’m sorry about that veil.', 'It keeps the flies off two apple rings beautifully.'),
    ['One button fell in the stew.', 'Which one?', 'The pearl.', 'Oh good. I’ve still got the matching pea.'],
    ['Can you sew a smell into a scarf?', 'Try wearing it to work.']);
pair('tansy', 'zip',
    ferry('rumour', null, 'You’ve been staring at my paws all morning.', 'Clove said there’d be rings.', 'You’re looking at the wrong end of me.'),
    ['What did the river give you today?', 'A silver spoon. Initials T. P.', 'Tansy, Pie taster.', 'Last week you said it stood for Town Property.'],
    by('lookInnBox', 'The warm box smells of pie.', 'You hid one under my socks.', 'I thought those were the oven gloves.'),
    ['Did you see who took the last slice?', 'I did.', 'We can discuss this over half a slice.']);
pair('mothkin', 'tansy',
    ferry('rumour', null, 'Clove won’t tell me who’s getting married. May I measure your head?', 'Only if I can measure hers. For a very tight hat.'),
    ['I’ve let your apron out again.', 'What about the pocket?', 'That now has its own apron.'],
    ['I found a cherry in the lining of your coat.', 'I’ve been saving that.', 'Since winter?', 'I’m very patient.']);
pair('purl', 'sloe',
    ferry('invited', null, 'Will you cover one crossing? I’ve asked Tansy out.', 'I’ll cover two. You row in circles when you’re nervous.'),
    ferry('moored', null, 'Did you tell the passengers why we didn’t sail?', 'I said the captain had an important paw to hold.'),
    ['You’ve pinched my best oar.', 'You borrowed my worst boat.', 'I thought that was a crate.', 'That’s my best boat.'],
    by('lookFerryLog', 'A feather in the fare column. Your doing?', 'Your duck paid in advance.', 'He works here.'),
    by('lookOldWheel', 'Race you round Pike’s wheel?', 'Last one back dries the mail.', 'I’m withdrawing on medical grounds.'),
    ['Your crate’s drifting away.', 'Let it. It knows the route better than I do.']);
pair('nib', 'vellum',
    ferry('start', null, 'The blue tickets came out with a heart on each.', 'I know. Purl brought them back.', 'Oh no.', 'He wanted the hearts a bit bigger.'),
    ferry('rumour', null, 'Clove wants sixty invitations by tea.', 'I’ll bind them in pencil.'),
    ferry('moored', null, 'Purl wants two more tickets.', 'I’ll leave room for you to have the same accident.'),
    ['I’ve blotted your last chapter.', 'Good. Now the butler has an alibi.'],
    by('long-table-fire', 'Can you dry this page by the fire?', 'Certainly. How much of the ending would you like to keep?'),
    ['You’ve spelt my name with two Bs.', 'One’s a fly. Wait a bit.']);
pair('purl', 'fenn',
    ferry('invited', null, 'How do I make an evening last longer?', 'I can lose you a minute. After that you’re on your own.'),
    ferry('moored', null, 'I didn’t need the extra minute after all.', 'Keep it. I’ve been hiding them in your timetable for years.'),
    ['You’ve put my ferry down as late again.', 'I’ve put the river down as early. You owe me lunch.'],
    by('lookOldWheel', 'Time me round this wheel.', 'Ready. Steady. Yesterday.', 'There’s a reason we don’t race anymore.'),
    ['Do you charge extra for bad news?', 'Sorry, Purl. I have to tell you the time.']);

// The melody already circulates anonymously. Fenn can confide in two trusted
// friends. Only Fenn can decide to sign it and let the rest of town know.
pair('fenn', 'tansy',
    song('start', 'private', 'Promise you won’t laugh? I wrote “One More Turn”.', 'The song everyone whistles? Fenn!', 'I said don’t laugh.', 'I’m smiling. There’s a difference.'),
    song('private', 'signed', 'I signed the song. It’s on the parcel cart.', 'Your real name?', 'And a small apology for the high bit.', 'I like the high bit.'),
    song('signed', null, 'They want an encore.', 'Go on. I’ll watch the clock.', 'You ate the last one I left with you.', 'It was a gingerbread clock.'),
    ['You can’t time a pie by smell.', 'Tell me the time, then.', 'Quarter past rhubarb. Oh.'],
    ['Your pie’s ready in precisely thirty seconds.', 'Then you’ve got twenty-nine seconds to find a fork.']);
pair('fenn', 'vellum',
    song('start', 'private', 'That unsigned tune you copied. I wrote it.', 'I know. You ruled the bars exactly one minute apart.', 'Would you mind keeping that quiet?', 'I’ll leave the cover blank.'),
    song('private', 'signed', 'Put my name on “One More Turn”. I’ve signed the copy on the cart.', 'At last. I’ve been carrying that F round in my pocket for weeks.'),
    ['You’ve bound June in front of May.', 'You complained May dragged.', 'I did. Thank you.'],
    ['How long does a book take to mend?', 'One chapter and two cups of tea.']);
pair('fenn', 'fernwick',
    song('signed', null, 'How did everyone hear my song so quickly?', 'I taught it to the night shift.', 'All of them?', 'The first two. Echo did the rest.'),
    ['Your lamps are going out early.', 'Your clock’s going home late.', 'Meet in the middle?', 'Dusk, then.'],
    ['I’ve appointed you keeper of twilight.', 'I accept. You can have dawn.']);
pair('sloe', 'vellum',
    song('signed', null, 'Fenn signed it! I saw the sheet on the cart.', 'I’ve made a waterproof edition for you.', 'Can I sing in the bath?', 'It’s only waterproof.'),
    ['I dried your book under a brick.', 'Perfectly flat!', 'You’ll have to read it all at once.'],
    ['Your book’s got a tide mark.', 'That’s where you stopped reading.']);
pair('nib', 'fenn',
    song('signed', null, 'I saw your autograph on the cart.', 'Is the ink holding?', 'Yes. I’m less sure about the high note.'),
    ['Have a look at my new minute hand.', 'You’ve drawn it on my wrist.', 'It’ll wash off in sixty seconds.'],
    by('lookPostCart', 'Clop. There’s that oak wheel.', 'Let it go round again. I’m borrowing the rhythm.'),
    ['You’re tapping your foot on my paper.', 'Sorry.', 'Don’t stop. I need a dotted line.']);
pair('moss', 'rill',
    song('signed', null, 'Rill! The cart says Fenn wrote our tune!', 'That explains why the chorus takes exactly a minute to deliver.'),
    ['Did you take a shortcut through my hedge?', 'No.', 'Then why is my entire harvest running east?', 'I’ll turn round.'],
    by('lookLogWest', 'Two knocks for my end of the log.', 'What’s three?', 'I’m home but I’ve got jam on both paws.'),
    ['I put a stamp on your jam.', 'Moss, you can’t post a smell.', 'Then why did three bears follow you here?']);
pair('rill', 'wisp',
    song('signed', null, 'I brought you a signed copy of Fenn’s song.', 'Two notes are missing.', 'Look in the fold. They’re very small.'),
    ['How do I deliver a letter to the North Star?', 'Leave it with me. I’m up when it is.'],
    by('lookLogEast', 'Three missed calls on this log.', 'Four. I just rang to ask where you were.'),
    ['I’ve got a letter addressed to the moon.', 'Leave it on my desk. It comes round the window.']);
pair('fenn', 'pike',
    ['Your wheel skips a beat.', 'You always tap your foot on that bit.', 'I never said to fix it.'],
    by('lookOldWheel', 'The fifth spoke’s a whisker short.', 'I was six when I made it.', 'I know. I’ve been setting my clock by it ever since.'),
    ['Your clockwork fish stopped swimming.', 'You have to wind it up.', 'I told it the dam was crooked. That usually works.']);
pair('fenn', 'zip',
    ['I need a witness for the missing minute.', 'I saw it go by.', 'When?', 'Just now. Oh, there goes another.'],
    by('lookInnBox', 'I left two socks in there at ten.', 'You’re wearing one.', 'That accounts for Tuesday.'),
    ['I distinctly heard the bell twice.', 'Once from here. Once from across the water.']);
pair('fenn', 'hazel',
    ['That oak’s five minutes late.', 'It’s two hundred years old. Give it a chair.'],
    ['I’ve stopped your acorn rolling.', 'What did you use?', 'The little hand. We’ll have to be vague till noon.']);
pair('fenn', 'mallow',
    ['You’ve stamped this letter tomorrow.', 'Then for once you can’t say I’m late.'],
    ['Have you seen my second hand?', 'It went by first-class post. Seemed a promotion.']);
pair('mothkin', 'fenn',
    ['I sewed up the tear in your waistcoat.', 'I kept spare seconds in there.', 'That explains the ticking in my thimble.'],
    ['How long for a hem?', 'Six minutes.', 'Could I have that in inches?']);
pair('fenn', 'sloe',
    ['Your mail boat’s a day behind.', 'Then you can have yesterday’s paper. The ending’s better.'],
    ['Any urgent post?', 'A sundial.', 'Is it running?', 'Only the paint.']);
pair('peat', 'fenn',
    ['What time did this mushroom open?', 'Three.', 'It’s a little fast. I’ll move it into the shade.'],
    ['I’ve grown you a new clock.', 'It’s got twelve toadstools.', 'At noon they all go off. Stand well back.']);
pair('fenn', 'wisp',
    ['I’ve got us down for a meeting at midnight.', 'Splendid. Which star are we using?'],
    ['Daylight saving?', 'I keep mine in a little jar for reading.']);
pair('dewdrop', 'fenn',
    ['Two minutes of rain left.', 'On whose authority?', 'A snail who’s just taken his washing in.'],
    ['I think I broke your stopwatch.', 'It’s full of water.', 'I was timing the rain.']);

// Outside town the same tune travels in work songs, and things that fall
// off the mail route turn up on somebody else's shift.
pair('brisk', 'rill',
    ['You’ve brought my letter back.', 'You wrote “To the fastest runner in Burrwood”.', 'I meant me.', 'Catch me and it’s yours.'],
    ['First to the bridge gets the jam.', 'I’ve already delivered it.', 'You started early!', 'You finished breakfast twice.'],
    by('lookNorthApples', 'I’ve eaten the map.', 'Fine. Point your nose towards the apples. Now retrace your bites.'));
pair('brisk', 'wisp',
    ['I could run right round that little star.', 'You did. That’s your reflection in my lens.'],
    ['Found my boot up there?', 'I’ve found a constellation that looks like it smells.']);
pair('moss', 'burr',
    ['How many berries did you want?', 'A basketful.', 'Before or after quality control?', 'I’ll fetch another basket.'],
    by('lookBerryBarrel', 'That barrel just sneezed.', 'Quick. Pass it a handkerchief.', 'Ow!', 'I meant on the end of a stick.'),
    ['I’ve found a berry the size of an apple.', 'Moss, put that back on my tree.']);
pair('burr', 'hazel',
    ['Why have you numbered my apples?', 'So I can put the pips back in order.', 'They’ve got names, you know.'],
    by('lookBerryBarrel', 'That’s the third berry they’ve fired at me.', 'Stand still. I’m planting a hedge where they land.'),
    ['You planted an apple tree in my path.', 'I planted it thirty years ago. You moved the path.']);
pair('peat', 'burr',
    ['May I borrow the shady side of your tree?', 'Certainly. Bring it back before noon.'],
    ['You’ve got a very fine fungus there.', 'That’s my hat.', 'Either way, don’t water it.']);
pair('hazel', 'moss',
    ['Another empty jar, Moss?', 'Smell it.', 'Blackberry.', 'Good. Nib wants that colour.'],
    by('lookLogWest', 'Was that two knocks?', 'Gran calling from Briarberry.', 'How do you know?', 'She waits for me to knock back.'),
    ['You’ve left a hole in the hedge.', 'That’s Gran’s gate.', 'It has no gate.', 'She’s very trusting.']);
pair('moss', 'peat',
    ['Your mushrooms have crossed the path again.', 'You put jam on the other side.', 'I was testing a theory.'],
    ['Gran says you still owe her a reading lamp.', 'She kept the stalk. Wait two nights.']);
pair('rill', 'iris',
    ['Another photograph of my tail?', 'Well, stop running.', 'Done.', 'Lovely. Now where’s the rest of you?'],
    by('lake-clearing-campfire', 'Can you post a picture of that spark?', 'It moved.', 'You’ve had practice with me.'),
    ['How do I look?', 'Like a very fast smudge. Your best one yet.']);
pair('dewdrop', 'iris',
    ['Did you catch that rainbow?', 'I’ve got both ends.', 'And the middle?', 'A duck walked through it.'],
    by('lake-clearing-campfire', 'Is the smoke going left in your picture?', 'Yes.', 'Good. Hold it there while I finish my forecast.'),
    ['I need a picture of yesterday’s fog.', 'Take the blank one off the top.']);
pair('wisp', 'iris',
    ['Would you mind taking a portrait of the moon?', 'Full face or profile?', 'Surprise me.'],
    ['I’ve got a star in my eye.', 'Stand very still. That’s just the light I needed.'],
    by('lake-clearing-campfire', 'Count the stars in your picture.', 'Two hundred. Why?', 'You’ve caught seven sparks trying to get in.'));
pair('flit', 'tock',
    ['Another tear in the night mail?', 'A very small one.', 'I can see the sky through your trousers.', 'It’s a very small sky.'],
    ['I’ve stitched your ledger shut.', 'Flit!', 'You wanted the numbers to stay put.']);
pair('spool', 'cob',
    ['Do we stamp letters before or after a gale?', 'Before. Otherwise we stamp the tree.'],
    by('lookFlightLedger', 'You’ve logged me as a parcel.', 'Did you or did you not arrive tied up in string?', 'I’d rather you logged me as a surprise.'),
    by('lookChute', 'I counted four knocks in the chute.', 'Send lunch.', 'Five.', 'Send mine too.'),
    ['I signed for a gentle breeze.', 'I said it very gently.']);
pair('flit', 'spool',
    ['I found your measuring ribbon.', 'How far did it blow?', 'You’re not going to like the unit.', 'Go on.', 'Two villages.'],
    ['I’ve sewn pockets into your kite.', 'What for?', 'The tiny socks it keeps bringing home.'],
    ['You’re humming “One More Turn”.', 'Only to keep the knots even.', 'Then why did you bow?']);
pair('wick', 'loam',
    ['I’ve installed a lamp you can turn off from bed.', 'How?', 'You sleep next to the switch.'],
    by('lookOldSurvey', 'I’ve filled the blank corner of the survey.', 'What did you put there?', 'A smaller blank corner. For later.'),
    ['Foreman wants a raise.', 'He’s a glowworm.', 'Exactly. Top shelf, please.']);
pair('wick', 'pea',
    ['One bulb out by your wheel.', 'I’ve put in a pear.', 'A pair of what?', 'Just the one pear.'],
    by('lookWheelwork', 'Hear the little knock?', 'Pear wood. Thirteenth tooth.', 'It keeps perfect time for “One More Turn”.', 'Sing quietly. The other teeth get jealous.'),
    ['Your wheel’s keeping time with my lamp.', 'I’m teaching it to count.']);
pair('morel', 'reed',
    ['Have a taste. What’s missing?', 'My ladle.', 'Keep going. It’s in there.'],
    by('lookJade', 'Felt on every tooth. That’s thoughtful.', 'The little ones need their sleep.', 'I’ll take the croutons out.'),
    ['Lunch has changed colour.', 'Again?', 'This time I wrote down how.']);
pair('morel', 'pea',
    ['You ordered pea soup?', 'I ordered soup, Morel.', 'Good. I was worried.'],
    by('lookWheelwork', 'That little knock means lunch.', 'That’s every thirteen teeth.', 'Well, I’ve made plenty.'),
    ['Your wheel could stir twelve pots at once.', 'Last time we tried that, Loam got gravy through the tap.']);
pair('wick', 'morel',
    ['Is this soup meant to cast a shadow?', 'That’s your spoon.', 'It just waved.'],
    ['Which jar is the glowworm in?', 'The one wearing a little hard hat.', 'The jar?', 'It’s safer for everyone.'],
    by('lookWheelwork', 'One knock for the lamp, two for the soup.', 'Three for the poor soul who mixed them up.'),
    by('lookCavePost', 'Both arrows say home.', 'Follow the one that smells of onions.', 'That’s you.', 'Come on, then.'));
pair('del', 'rudder',
    ['Another spoon from the upstairs well.', 'Did Bram send a fork?', 'Two spoons tied together.', 'He’s getting closer.'],
    ['I’ve oiled every hinge in the lock.', 'What’s squeaking, then?', 'I was doing the sound. I thought you’d miss it.'],
    ['I need one minute off.', 'All right. I’ll hum.', 'From the beginning, please. I like the bit about the far bank.']);
pair('minnow', 'del',
    ['You’re singing it wrong.', 'The Siphon’s in B flat.', 'The frogs say A.', 'The frogs are sitting on the tuning fork.'],
    by('lookDials', 'May I draw another mark on the dial?', 'What would it say?', '“Fetch a snack.”', 'Just below “Fetch Rudder”, then.'),
    ['I found a coin!', 'That’s a bubble.', 'Then I’d like change in little bubbles, please.']);
pair('kip', 'pip',
    ['I can land a loaf on a saucer from here.', 'Yesterday you landed one in my tea.', 'I allow for drift now.'],
    by('lookGliderLog', 'Put me down for nine seconds!', 'You were in the air for six.', 'The toast was still up there.'),
    ['Permission to fly low?', 'How low?', 'I’d like to walk this batch.']);
pair('dimple', 'kip',
    ['The basket’s two stitches wider.', 'Wonderful. More room for buns.', 'I was thinking about your knees.', 'They’ve had breakfast.'],
    ['What’s weighing the glider down?', 'My emergency loaf.', 'Kip. This is a bakery with handles.'],
    by('lookThreads', 'Never cut the red thread.', 'I know. It’s the only thing keeping the rolls in alphabetical order.'));
pair('oona', 'dimple',
    ['That raincoat you made me leaks.', 'Where?', 'In the pocket.', 'That’s the rain gauge.'],
    ['Can you sew a cloud back together?', 'Bring me a dry one.', 'You always say that.']);
pair('oona', 'thimble',
    ['Your sail’s singing again.', 'Which note?', 'The seventh.', 'Good. The falls needed a stand-in.'],
    ['Can you patch a hole in a forecast?', 'Certainly. Call it a sunny spell.']);
pair('kip', 'oona',
    ['Was that thunder?', 'I was hoping it was your stomach.', 'It was. I just wanted to see how good you were.'],
    ['I baked us a weather vane.', 'Where’s west?', 'I got peckish.'],
    by('lookThreads', 'A red thread round the rolls?', 'So I can fish them out of the rain.', 'You’ve thought of everything.', 'You’re still holding the other end.'));

// The mill and the night shift. Small favours are a second currency here.
pair('hazel', 'sloe',
    ['Did my acorn reach the far bank?', 'It’s put down roots on the boat.', 'I’ll change the address.'],
    ['Another sack of seeds for you.', 'Will they travel quietly?', 'The peas might roll about a bit.'],
    by('long-table-fire', 'Did you carve that little tree by the fire?', 'No. Your acorn was in my pocket when I sat down.'));
pair('fernwick', 'wisp',
    ['I’ve turned the lamp down one notch.', 'There. A little star, just above it.', 'That’s a hole in my hat.', 'I’ve named it after you anyway.'],
    by('long-table-fire', 'I’ll bank the fire. You shut the sky.', 'Give me a minute. Somebody’s left the moon out.'),
    ['I can take you home with my eyes shut.', 'I know. That’s why I carry the chart.']);
pair('fernwick', 'pike',
    ['I brought the lamp caps back.', 'Too small?', 'Perfect. The little stars you punched let the dark in.'],
    by('lookOldWheel', 'You’re still adding marks to that spoke.', 'One for every apprentice.', 'That crooked one’s mine.', 'You were very short.'),
    ['Why is there a bite out of the moon?', 'I’ve been here all evening. Ask anyone.']);
pair('fernwick', 'sloe',
    ['You’re late with the oil.', 'You left your lamp at home.', 'How did you find me?', 'I followed the swearing.'],
    ['I’ll light the west bank.', 'I’ll take the reflection to the east.']);
pair('pike', 'sloe',
    ['Why’s there a stamp on my dam?', 'It’s addressed to the other side.', 'Take it off.', 'I’m trying. It thinks it lives here.'],
    by('lookOldWheel', 'Stop tying your mailbag to my wheel.', 'But it sorts the letters by weight.'),
    ['I carved you a new float.', 'It’s shaped like a stamp!', 'You can post it back if it sinks.']);
pair('fernwick', 'hazel',
    ['A tree’s grown through my lamp again.', 'Lovely! Does it have a name?', 'No.', 'It’s looking at you.'],
    ['I saved you a jar of soot.', 'And I’ve got your acorn caps.', 'Same trade next year?', 'Same tree.']);
pair('fernwick', 'purl',
    ['The last light’s for you.', 'Leave it a little longer. Someone’s still crossing.', 'Who?', 'A snail. He insisted on swimming.'],
    ['How much to ferry a flame?', 'One match there, a little lighter back.']);
pair('pike', 'purl',
    ['The boat’s still leaking?', 'Only on the outside.', 'Stay there. I’ll fetch the good hammer.'],
    by('lookOldWheel', 'That spoke used to be your first oar.', 'I’d like visiting rights.'),
    ['I found a plank with your name on it.', 'It’s my emergency ferry.']);
pair('peat', 'pike',
    ['Is that a mushroom growing out of your bench?', 'It’s an apprentice.', 'Good posture.'],
    ['I’ll take your sawdust.', 'What’ll you pay?', 'In a week, dinner.']);
pair('pike', 'vellum',
    ['Your new press is ready.', 'It’s got teeth marks.', 'That’s my signature.'],
    ['I gave your press an extra handle.', 'For a third paw?', 'Oh. I’ll come back.']);
pair('nib', 'pike',
    ['Stop chewing the end of my pen.', 'It’s a fine bit of oak.', 'That was the writing end.'],
    ['Could you make me a smaller pen?', 'Go and have a cup of tea. I’m halfway through this one.']);
pair('nib', 'hazel',
    ['The oak galls are perfect. What do I owe you?', 'Write the labels for my seed jars.', 'All of them?', 'We can start with A.'],
    ['I spilled a drop on your acorn.', 'Good. We’ll know which tree is yours.']);
pair('hazel', 'peat',
    ['You planted a mushroom in my seed tray.', 'It looked lonely.', 'It’s got forty friends now.'],
    ['The oak leaf pile is yours.', 'And the good earth under it is yours.', 'We make a very nice autumn.']);
pair('fernwick', 'peat',
    ['There’s a mushroom in my lamp.', 'You said you needed a nightcap.'],
    by('long-table-fire', 'That basket’s edging closer to the fire.', 'The caps like a bedtime story. Read them the menu backwards.'),
    ['Your lamp’s grown an ear.', 'Good. I’ve been telling it stories for weeks.']);
pair('peat', 'sloe',
    ['You delivered the mushrooms upside down.', 'They were right way up when I left.', 'Oh. They’re doing tricks again.'],
    ['I planted a spare cap in your boat.', 'Does it float?', 'It will if you stop taking bites out of it.']);
pair('fernwick', 'nib',
    ['I need blacker ink.', 'How black?', 'I want to draw a night you can switch on.'],
    by('lookPostCart', 'The cart’s flinging ink again.', 'Hold the lantern higher. I’m making a star chart.'),
    ['Your ink looks green in this light.', 'Try the other eye. I got a little on your spectacles.']);
pair('dewdrop', 'hazel',
    ['One drop for each new seed.', 'How sweet!', 'I’m six drops short. May I borrow your watering can?'],
    ['The forecast is scattered acorns.', 'Sorry. I tripped.']);
pair('dewdrop', 'nib',
    ['Is your ink waterproof?', 'Entirely.', 'Then why is my forecast running?', 'It knows what’s coming.'],
    by('long-table-fire', 'There’s a storm brewing over that page.', 'It’s a blot.', 'I know a low pressure system when I see one.'),
    ['Can I borrow your blotter?', 'How big is the spill?', 'About half the square.']);
pair('dewdrop', 'wisp',
    ['I need that cloud till morning.', 'I only want a small hole in it.', 'For the moon?', 'For one very shy star.'],
    ['I’ve got tomorrow down as clear.', 'I’ll sharpen my telescope.', 'Your pencil, surely?', 'Oh. That explains a lot.']);
pair('dewdrop', 'mothkin',
    ['The hat works beautifully. My head’s dry.', 'And your tail?', 'Could you make a second, smaller hat?'],
    ['How much rain can this cloth take?', 'More than you can.', 'Is that a challenge?']);
pair('mothkin', 'sorrel',
    ['Six pairs of socks mended.', 'I gave you eleven socks.', 'I made the last one a pen pal.'],
    by('lookSoup', 'That spare bowl’s wearing a sock.', 'A little cosy. Keeps supper warm for the last arrival.', 'You’re learning.'),
    ['I’ve paired up the lost socks.', 'Those two don’t match.', 'They get on beautifully.']);
pair('clove', 'rye',
    ['One pinch of cinnamon as requested.', 'Clove, this is a sack.', 'I’ve got big fingers.'],
    by('lookPieTin', 'Shall we measure by your gran’s pawprint?', 'Good idea. Last time we used yours we fed the whole street.'),
    ['One of us has put salt in the sugar jar.', 'One of us is about to invent a biscuit.']);
pair('sorrel', 'clove',
    ['Your pepper made a guest sneeze through the night.', 'Did you charge for the room?', 'And the wake-up calls.'],
    by('lookSoup', 'Leave the spare bowl plain, please.', 'I did.', 'It’s steaming sideways.', 'It’s next to mine.'),
    ['How do I keep your soup so quiet?', 'Let it simmer down.']);
pair('rye', 'vellum',
    ['What did you do with that flour?', 'Made paste.', 'I know. I’ve just tried to turn the page on my sandwich.'],
    by('lookPieTin', 'That tin was Gran’s.', 'Shall I bind her recipes?', 'Start with the pawprint. That’s the whole first page.'),
    ['I’ve put flour by for your next book.', 'You’re getting a credit on the title page.']);

// Market trades, the passing post and the crowd around Bobbin’s pier.
pair('mothkin', 'purl',
    ['You’ve put your coat on inside out.', 'I know. It’s raining on the outside.', 'That’s where I put the waterproof bit.'],
    ['I’ve patched your sail with my old skirt.', 'It keeps trying to dance.', 'Let it lead.']);
pair('clove', 'fenn',
    ['When’s the last bell?', 'Why?', 'I’m timing a sneeze.', 'I’ll warn the choir.'],
    ['How many seconds in a minute?', 'Sixty.', 'Wrong. Tansy’s back for thirds.']);
pair('mothkin', 'vellum',
    ['My needle says you owe it a holiday.', 'I gave it a whole chapter in bed.', 'It came back with a bent spine.'],
    by('long-table-fire', 'Did you leave that book by the fire?', 'Yes. It’s a slow burner.'),
    ['I need the thread from your saddest book.', 'Why?', 'I’m making handkerchiefs.']);
pair('clove', 'peat',
    ['One pinch of pepper for your mushrooms?', 'Absolutely not. They sneeze out another dozen.'],
    ['What spices do you grow?', 'Mostly very small umbrellas.', 'I’ll take six for the drinks.']);
pair('hazel', 'purl',
    ['I found your first ferry.', 'Is it still seaworthy?', 'It’s a walnut tree, Purl.'],
    ['I’ll trade you a sapling for a crossing.', 'Which bank?', 'Both. I’m planning a bridge.']);
pair('nib', 'tansy',
    ['I can write your name on a single crumb.', 'Go on, then.', 'I’ll need the crumb back.'],
    by('lookBreadCart', 'Who took a bite out of the labels?', 'You said the ink was edible.', 'The ink was. The labels were mine.'),
    ['I need a pie for a still life.', 'You’ve got about forty seconds.']);
pair('mallow', 'purl',
    ['Special delivery for the captain.', 'That’s me.', 'It says “yellow bill, very loud”.', 'I’ll get him.'],
    ['Can you carry a letter upriver?', 'Write it on a salmon.']);
pair('fernwick', 'mallow',
    ['Do I need a stamp to post a lantern?', 'Only if you’re sending it by light mail.'],
    ['Want a light for the sorting room?', 'Yes. Yesterday I put the sunset in the wrong bag.']);
pair('mothkin', 'zip',
    ['Hold still. I’m making you a collar.', 'Will it float?', 'Do you plan to?', 'I like to keep my options open.'],
    by('lookInnBox', 'Are those the socks I just mended?', 'No.', 'Why is one still attached to me?'),
    ['How did you get a fish in your pocket?', 'I was trying to get it out of my sleeve.']);
pair('mallow', 'tansy',
    ['Do you know anything about a pie posted without a lid?', 'I won’t say another word without my baker.'],
    ['Please stop licking the stamps twice.', 'Please stop making them taste of pear.']);
pair('fernwick', 'tansy',
    ['Your pie’s glowing.', 'I know. I borrowed some of Morel’s stock.', 'I’ll leave the lamps off.'],
    ['Hold this lamp while I tie my boot.', 'How do I turn it down?', 'Why?', 'The crust’s going brown.']);
pair('bobbin', 'fenn',
    ['You can tell the time by the fish.', 'How?', 'Wait for one to jump.', 'I’ve been here an hour.', 'There you are.'],
    ['May I borrow your minute hand?', 'It comes back straight this time, Bobbin.']);
pair('mallow', 'nib',
    ['The new postmark is invisible.', 'Only till it rains.', 'All right. I’ll book Dewdrop.'],
    ['You signed for your ink with a pawprint.', 'The ink was in the parcel.']);
pair('dewdrop', 'tansy',
    ['Looks like a light dusting.', 'That’s icing sugar.', 'Cancel the gritters!'],
    by('lookBreadCart', 'Have you seen my little brass gauge?', 'Is it loaf-shaped?', 'No.', 'It is now.'),
    ['It’s raining crumbs.', 'Sorry. I’m trying to whistle.']);
pair('purl', 'vellum',
    ['You’ve made me a very heavy book.', 'It’s an anchor in three volumes.'],
    ['Why does this page fold out?', 'In case you lose a sail.']);
pair('clove', 'mallow',
    ['I’d like to post a small secret.', 'I’ll need a larger bag.'],
    ['Is this letter confidential?', 'Very.', 'Pity. I know a quicker way.']);
pair('bobbin', 'dewdrop',
    ['Is it going to rain on the fish?', 'They’ve been warned.'],
    ['Been watching that float for hours.', 'It’s my rain gauge.', 'I knew it was a big one.']);
pair('nib', 'sloe',
    ['Any sign of my waterproof ink?', 'Yes. It’s written “HELP” down the side of my boat.'],
    ['You’ve brought my bottle back empty.', 'I’ve brought it back full of river.', 'Oh good. That’s the next ingredient.']);
pair('bobbin', 'nib',
    ['I need you to draw the one that got away.', 'How big?', 'Turn the page sideways.'],
    ['I need ink that runs.', 'Writing a fishing story?', 'Drawing a river.']);
pair('clove', 'wisp',
    ['You named a star after my pepper?', 'It was the smallest one I could see.', 'And now?', 'I’m waiting for my eyes to stop watering.'],
    ['Is there a constellation shaped like a spoon?', 'Yes. Put the soup down. You’ll never reach.']);
pair('wisp', 'zip',
    ['What do you call a star in the river?', 'Bait that knows a trick.'],
    ['That flash was a meteor.', 'It had fins.', 'A very local meteor.']);
pair('dewdrop', 'mallow',
    ['I’ve put a storm warning in the post.', 'Express?', 'It was when I wrote it.'],
    ['I’ve got good news and wet news.', 'Leave the wet one outside.']);
pair('bobbin', 'clove',
    ['What did you put on my bait?', 'A little mint.', 'Now the trout are asking for the menu.'],
    ['Can I pay for pepper with a fish?', 'Only if he’s got exact change.']);
pair('bobbin', 'fernwick',
    ['Lower that light a little.', 'Better?', 'Yes. Now I can see exactly what I’m not catching.'],
    ['You’ve attracted a moth.', 'That’s my apprentice. He’s shadowing me.']);
pair('nib', 'wisp',
    ['Is that a chart or did I sneeze on it?', 'Both. You’ve discovered three new moons.'],
    ['The dark ink’s for the sky, then?', 'For the space between the stars. I’ll need a bigger bottle.']);
pair('dewdrop', 'vellum',
    ['Could you bind a book of weather?', 'I’ll need a spine, two boards and a drain.'],
    ['I’ve pressed a raindrop for you.', 'Lovely. I was wondering why page nine was stuck to October.']);
pair('mallow', 'mothkin',
    ['Can you fix a hole in the post?', 'How big?', 'We’ve lost Thursday.'],
    ['I’ve tangled the string again.', 'You’ve knitted a very small bag. Keep going.']);
pair('bobbin', 'mothkin',
    ['I’ve got a knot you might like.', 'That’s a sleeve.', 'That explains the button on my hook.'],
    ['Another net?', 'A shawl.', 'I shall compliment the next fish I see.']);
pair('wisp', 'mothkin',
    ['Can you put a star on each cuff?', 'Of course.', 'Could you do the elbows too? I get lost turning round.'],
    ['There’s a hole in the sky.', 'I’ve patched it twice. Someone keeps wishing on it.']);
pair('dewdrop', 'purl',
    ['What’s the river doing?', 'Going that way.', 'I need a bit more detail.', 'Going that way quite briskly.'],
    ['Any wind out there?', 'My passengers are rowing with their hats.']);
pair('bobbin', 'purl',
    ['Your ferry’s scared the fish away.', 'They bought tickets.', 'Where to?', 'Anywhere you aren’t.'],
    ['You’ve caught my line again.', 'I prefer to think you’ve landed a ferry.']);
pair('mallow', 'vellum',
    ['Could you bind a book of undelivered letters?', 'Leave the last thread loose. Someone might still come.'],
    ['The dictionary’s arrived.', 'Wonderful. I’m lost for words.']);
pair('bobbin', 'sloe',
    ['I’ve hooked a letter.', 'Read me the address.', '“To whoever pulls this out.”', 'Right. Sign here, please.'],
    ['There’s a fish in your mailbag.', 'He’s on a correspondence course.']);
pair('mallow', 'sloe',
    ['I said first class, not first glass.', 'It’s a very nice bottle.'],
    ['Why is the mailbag dripping?', 'The river insisted on a copy.']);
pair('clove', 'sloe',
    ['Who told you about my secret blend?', 'Nobody. The entire boat smells of cardamom.'],
    ['Try my new tea.', 'Will it stain?', 'Only the inside of the boat.']);
pair('nib', 'purl',
    ['Two tickets, no smudges.', 'I happen to like your smudges.', 'So you keep telling me.'],
    ['May I use you as a reference?', 'Of course. What for?', 'A particularly handsome shade of green.']);
pair('peat', 'purl',
    ['A mushroom wants passage.', 'Port or starboard?', 'Shade, please.'],
    ['Do you charge extra for spores?', 'Only if they take a seat.']);
pair('clove', 'fernwick',
    ['That lamp oil smells familiar.', 'It’s cinnamon.', 'I knew someone was dipping into my night stock.'],
    ['Can you keep a secret?', 'I work nights.', 'Right. I’ll find someone else.']);
pair('bobbin', 'tansy',
    ['Please stop feeding my bait to the ducks.', 'I’ve never done that.', 'Then where are the crumbs?', 'I’ve never done the ducks bit.'],
    ['That’s an impressive cast.', 'Thank you. Pass the pie.', 'I was talking to the pastry.']);
pair('hazel', 'vellum',
    ['Here’s a new leaf for your book.', 'This one has a caterpillar.', 'He’s a very slow reader.'],
    ['You made a book from our old pear tree?', 'Just the cover. Smell it when it rains.']);
pair('moss', 'nib',
    ['A basket of blackberries. I only ate the punctuation.', 'That explains the long sentences.'],
    ['Why is your mum’s ink always purple?', 'She can still read it when the light gets low.', 'I’ll save you the darkest ones.']);
pair('fernwick', 'mothkin',
    ['Come away from the light.', 'I’m working.', 'You’ve been measuring that flame for ten minutes.'],
    ['The scarf fits the lamp.', 'Does it look warm?', 'It looks nervous.']);
pair('bobbin', 'vellum',
    ['My fishing book needs a bigger cover.', 'Another tall story?', 'Landscape, please.'],
    ['I dog-eared the page about worms.', 'That was a bookmark. It’s crawled away.']);
pair('tansy', 'vellum',
    ['My recipe book’s missing a page.', 'Which one?', 'The edible paper trial.', 'I think I’ve solved it.'],
    ['Can you make me a pocket cookbook?', 'How big is the pocket today?']);
pair('clove', 'hazel',
    ['Any chance of a pepper tree?', 'Leave a peppercorn with me.', 'Just one?', 'I like a quiet garden.'],
    ['You’ve labelled my biggest jar “seed bank”.', 'It’s the safest place in town. Nobody can get the lid off.']);
pair('peat', 'wisp',
    ['The gills on this cap look like your star chart.', 'You’re holding it upside down.', 'Oh. Now it’s next week.'],
    ['My mushroom glows in the dark.', 'So do all my favourite things.']);
pair('fernwick', 'rill',
    ['I left every third lamp lit for you.', 'I know. I’ve been running in threes.'],
    ['Any news from the north?', 'A woodpecker’s trying to send Morse code. He’s through the log.']);
pair('mallow', 'wisp',
    ['Where do I send a wish that came back?', 'Try the next star along. That one’s moved.'],
    ['I’ve got an envelope addressed to “the brightest one”.', 'I’ll put it by the telescope. It might be for you.']);
pair('mothkin', 'peat',
    ['I need a little brown button.', 'How little?', 'Smaller than that.', 'You should’ve asked a minute ago.']);
pair('hazel', 'tansy',
    ['I planted a whole row of apple trees for you.', 'I can wait.', 'It’ll take years.', 'I’ll sit down.'],
    ['This tree’s already grown two inches.', 'That’s two inches closer to pie.']);
pair('nib', 'peat',
    ['Can I use a cap as an ink stamp?', 'May I use your bottle as a nursery?', 'Fair.'],
    ['May I draw your mushroom?', 'Only if you get its good side.', 'Which is?', 'The underside. Give me the paper.']);
pair('clove', 'vellum',
    ['If I tell you something, will you keep it under cover?', 'Hardback or paperback?'],
    ['Don’t open that book too quickly.', 'Why?', 'I pressed a peppercorn on page nine.']);
pair('mallow', 'rill',
    ['That tune was meant to be delivered in writing.', 'I’ve got the receipt.', 'That’s a whistle.', 'Exactly.'],
    ['You broke the village record!', 'What was my time?', 'I meant the one we play at dances.']);
pair('dewdrop', 'rill',
    ['Did you outrun the shower?', 'Yes. It’s waiting for me at the other end.'],
    by('lookLogEast', 'Another missed call on the log.', 'Was it for me?', 'It sounded urgent. It had bark on it.'));
pair('sloe', 'tansy',
    ['A parcel for the pie inspector.', 'It’s very light.', 'I checked it for leaks the whole way.'],
    ['Would you like your pie tin back?', 'Yes, please.', 'I’ll have to move the passengers first.']);
pair('tansy', 'wisp',
    ['I made you a crescent tart.', 'That was a full moon a moment ago.', 'Time flies.'],
    ['I’ve made a star-shaped pie.', 'It’s missing a point.', 'I was making a wish.']);
pair('dewdrop', 'fernwick',
    ['If the fog gets thicker, ring your bell.', 'I’ve only got a lamp.', 'I’ll bring a spoon.'],
    ['How do you keep a flame dry in a storm?', 'I walk under your hat.', 'Oh. That’s who’s been humming.']);
pair('moss', 'purl',
    ['Is a jar a passenger or cargo?', 'Depends. Is it going to sing all the way across again?'],
    ['Can I pay my fare in berries?', 'It depends. Do they roll?', 'A bit.', 'You’ll have to sit in the middle.']);
pair('nib', 'rill',
    ['Give my mum this bottle. Upright, please.', 'The bottle or me?', 'Let’s aim high. Both.'],
    ['Don’t bend this envelope.', 'I’ll run in a straight line.', 'But the road bends.', 'I know. Open the window.']);
pair('peat', 'tansy',
    ['How many mushrooms in a pie?', 'Six.', 'Quick. Close the lid.'],
    ['Is there any pie left?', 'One piece. You’ll have to share.', 'With whom?', 'Me. It’s my piece.']);
pair('rill', 'tansy',
    ['Express delivery. One empty jar.', 'Moss asked me to send it back full.', 'I’ll wait. I’m also empty.'],
    ['One pie, signed for and delivered.', 'Where’s the receipt?', 'Under the crust. I ran out of envelopes.']);
pair('rill', 'fenn',
    ['I got here in a minute flat.', 'A minute sharp. You’re singing it a little high.'],
    ['May I borrow a minute?', 'Bring it back before the hour.', 'I’ll send it express.']);
pair('mothkin', 'rill',
    ['One wing’s shorter than the other.', 'I know. Helps on corners.'],
    ['I’ve put a pocket on each wing.', 'Which one’s for outgoing post?', 'The one you wave.']);
pair('fernwick', 'moss',
    ['That berry juice stains for days.', 'You wanted a red lamp.', 'I was thinking of painting the glass, not my face.'],
    ['I can’t see a thing through this hedge.', 'Try holding your lamp up.', 'That’s better. Your gran’s waving.']);
pair('bobbin', 'wisp',
    ['A star just fell in my net.', 'Throw it back. It’s too small.'],
    ['Can you see my float through that lens?', 'Yes. There’s a frog reading the instructions.']);
pair('mothkin', 'sloe',
    ['Found the little socks I pegged to a kite?', 'No. Have you tried the Rookery?', 'That’s a very long washing line.'],
    ['You’re wearing my missing sheet.', 'It’s a sail.', 'Then why are there buttons up the front?']);
pair('rill', 'bobbin',
    ['Have a message for the far bank?', 'Ask them to let go of my line.'],
    ['Special delivery for a worm.', 'Try the bait tin.', 'It says “New address. Very large trout.”']);
pair('moss', 'sloe',
    ['Have you seen my jam jars?', 'They’ve been promoted to portholes.'],
    ['I need those jars back for jam.', 'But I can see the river through them.', 'You can see it over the side, too.']);
pair('hazel', 'rill',
    ['The packet marked “urgent” can wait.', 'How long?', 'Till spring.'],
    ['Why are you running backwards?', 'I tore the seed packet. I’m planting a very straight row.']);
pair('purl', 'wisp',
    ['I steer by that star you showed me.', 'That was Fernwick.', 'That explains the detour.'],
    ['You’re sure that’s north?', 'Positive.', 'Then we’ve been going south for an hour.', 'I was too polite to mention it.']);
pair('nib', 'clove',
    ['Please stop sniffing my ink.', 'Please stop making it smell like jam.'],
    ['The new ink smells like orange peel.', 'I thought your letters could use a little zest.']);
pair('dewdrop', 'moss',
    ['My little rain gauge is purple.', 'It’s been a very good year for berries.'],
    ['Can a cloud be purple?', 'Only if you shake the bush hard enough.']);

pair('bobbin', 'mallow',
    ['You’ve stamped my fishing licence “perishable”.', 'That’s for the bait.', 'Good. I was starting to worry.'],
    ['That letter’s for a Mr Dace.', 'Can you get him to sign?', 'I’ve been trying since Tuesday.'],
    ['Anything in the post for me?', 'A very short petition from the fish.', 'How short?', '“Stop.”']);
pair('purl', 'rill',
    ['You missed the ferry.', 'I ran round the pond.', 'Was it faster?', 'I’d rather not say.'],
    ['Ticket, please.', 'The duck ate it.', 'That’s how we validate them.']);
pair('mothkin', 'nib',
    ['I need blue thread to match this stain.', 'I can make the rest of the coat match.', 'You stay right there.'],
    ['My thimble’s gone blue.', 'I borrowed it for a very small inkwell.']);
pair('fernwick', 'vellum',
    ['One more page, then lights out.', 'That’s what you said at chapter three.', 'I want to know if they get home.'],
    ['I trimmed the library lamps.', 'Good. The moths have started borrowing books.']);
pair('dewdrop', 'peat',
    ['Why is it only raining on your hat?', 'Private arrangement with a cloud.'],
    ['I forecast a light mist.', 'So did my mushrooms. They’ve all brought towels.']);
pair('clove', 'dewdrop',
    ['Could you send a breeze towards the bakery?', 'Advertising?', 'Fresh cinnamon. Follow your nose.'],
    ['You’re sneezing. Hay fever?', 'Pepper front moving in from the west.']);
pair('moss', 'tansy',
    ['How was the blackberry tart?', 'Beautiful. I saved you the purple bit.', 'That’s your tongue.'],
    ['I brought you a basket of berries.', 'You’ve got a very small basket.', 'You’ve got a very long road.']);
pair('moss', 'vellum',
    ['Gran sent you a pressed leaf.', 'For my collection?', 'For page nine. That’s where she fell asleep.'],
    ['Do you want the recipe for Gran’s jam?', 'I’ve got it on the cover of my book. In jam.']);
pair('rill', 'vellum',
    ['I can carry two books at a time.', 'Take the little one too. It’s only a short story.'],
    ['Every book in my bag has opened to the same page.', 'They’re travelling together. They want to stay in touch.']);
pair('fenn', 'moss',
    ['Why is my clock sticky?', 'You said the hands needed jammed in place.', 'I said they WERE jammed.'],
    ['Do you pick by the hour?', 'By the handful.', 'Our clocks have a lot in common.']);
pair('mothkin', 'hazel',
    ['Acorn caps for buttons?', 'Of course. Take the matching oak leaf for a pocket.'],
    ['I need a green that goes with everything.', 'Give this leaf till autumn. You can have your pick.']);
pair('dewdrop', 'sloe',
    ['Rain coming from the west.', 'Right. I’ll turn the envelopes round.'],
    ['Your boat’s half full of rain.', 'Is it going anywhere?', 'East.', 'Good. So am I.']);
pair('wisp', 'sloe',
    ['Your mail boat’s got a star in it.', 'Shall I send it back?', 'Let it see the far bank first.'],
    ['I can see the post in my telescope.', 'Who’s it for?', 'I may be nosy, but I’m not that nosy.']);
pair('peat', 'vellum',
    ['Please leave a gap in that binding.', 'For a bookmark?', 'For a mushroom with literary ambitions.'],
    ['How many books fit on a toadstool?', 'Three, if the reader stands.']);
pair('clove', 'rill',
    ['Do you need the address?', 'Orange and clove. Last one working.', 'I’ve put an extra curl in for you.'],
    ['How did you find me in that fog?', 'You put cinnamon on your scarf.', 'Clever.', 'It made my eyes water.']);
pair('peat', 'rill',
    ['I put a mushroom in the post.', 'I know. I’m now delivering a family of seven.']);
pair('peat', 'mallow',
    ['How much to post a mushroom?', 'Weigh it quickly. It’s about to go up a bracket.'],
    ['Can I post a patch of shade?', 'Try folding it into a dark envelope.']);
pair('hazel', 'mallow',
    ['Have you delivered my seed catalogues?', 'I planted them. There’s a little library coming up.'],
    ['I’ve collected my post. It’s all leaves.', 'They’ve got your tree on them.']);
pair('moss', 'mallow',
    ['How many stamps for this jar?', 'I’ll need to check the weight.', 'With a spoon?'],
    ['Why do you weigh the jam twice?', 'The scales get hungry.']);
pair('bobbin', 'moss',
    ['You can’t catch trout with jam.', 'I caught you.'],
    ['A blackberry fell off my hook.', 'That’s the first one to escape all morning.']);
pair('bobbin', 'hazel',
    ['What are you planting?', 'A second fishing rod. Give the reed a few weeks.'],
    ['I’m growing a very fine beard.', 'That’s river weed. Hold still.']);
pair('bobbin', 'peat',
    ['I’ve caught your hat.', 'Keep it. There’s a new one coming through.'],
    ['Does your hat always glow like that?', 'Only when there’s a bite.', 'Could you sit a bit closer?']);
pair('peat', 'mothkin',
    ['Do you mend mushroom caps?', 'How bad is it?', 'A caterpillar’s put in a skylight.']);
pair('rill', 'sloe',
    ['I’ll do the uphill post.', 'And I’ll do the downstream post.', 'Who takes the middle?', 'We’ll toss a stamp.'],
    ['Last one to the bridge buys tea.', 'Which bridge?', 'See you there!']);
pair('rill', 'peat',
    ['There’s a parcel here that won’t stop growing.', 'Put it somewhere dark. I’ll fetch a basket.']);

module.exports = {
    ...residents,
    npcs: residents.npcs.map(npc => ({...npc, greetingNode: 'hello'})),
    speech: {radius: 12, cooldownSeconds: 12, greetingCooldownSeconds: 120, meetingDistance: 5},
    conversations
};
