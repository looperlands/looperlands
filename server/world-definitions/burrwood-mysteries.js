// Hints are public from the start. The player finds the next lead in the
// conversation or inspection itself and earns the answer on the last step.
const stories = [
    {
        id: 'after-lights-out',
        title: 'After Lights Out',
        hint: 'One book in the Long Table clubhouse stays warm.',
        answer: 'Wisp taught the little ones to write by joining stars in the study behind the clubhouse shelves. Their first letter home said “MUM”.',
        steps: [
            {room: 'stars', choice: 'Slide the book out',
                text: 'The book comes out an inch. The whole case slides sideways. A sliver of lamplight shines under a narrow door.'},
            {action: 'lookStarRoom',
                text: 'A small paw has joined the stars in pencil. An M, a U, another M. Underneath, in Wisp’s hand, “Your first letter! Shall we post it?” A trail of paper stars leads to the parcels on the right.'}
        ]
    },
    {
        id: 'a-good-fit',
        title: 'A Good Fit',
        hint: 'At the Dry Sock Inn, even a wet scarf gets a room number.',
        answer: 'The Dry Sock Inn keeps lost socks so children can see how much they’ve grown between visits. Kit’s row now has a little row of its own.',
        steps: [
            {room: 'inn', choice: 'Turn the loose peg',
                text: 'The quilt swings out with the door. A red boot sticks out of a wash basket. Its lace belongs to a much smaller boot.'},
            {action: 'lookInnRoom',
                text: 'A tag on the boot reads “How much have you grown?” These are Kit’s lost socks, one for each winter, from a bootee to a postie’s stocking. A new line begins below. “Kit’s little one.” A red thread runs from the line to the folded towels on the left.'}
        ]
    },
    {
        id: 'second-print',
        title: 'Just Out of Frame',
        hint: 'By Stump Square’s clubhouse, a darkroom could roll away.',
        answer: 'Iris caught two wrens hatching in a boot on Quill’s quietest shelf. The Feather Archive has renewed their loan until they can fly.',
        steps: [
            {action: 'lookCameraBarrel',
                text: 'A photo slips out from behind the curtain. One brown feather pokes out of a boot. On the back, “Second print in the warm box outside the Dry Sock Inn.”'},
            {action: 'lookInnBox',
                text: 'In the second print, two tiny beaks poke out of the boot. Quill has put it on the quietest shelf in the Feather Archive. The lending slip says “Due back when the last one flies.”'}
        ]
    },
    {
        id: 'unusual-address',
        title: 'An Unusual Address',
        hint: 'In Stump Square, three wheels rattle and one goes clop.',
        answer: 'A misprinted drawer on the parcel cart lets children write to the weather. The first letter gave the rain directions to a new puddle.',
        steps: [
            {action: 'lookPostCart',
                text: 'A drawer under the cart reads “RETURN TO WEATHER”. Inside is a letter addressed to “The next rainy day”. Mallow by Oak Hall should know where that goes.'},
            {npc: 'burrwood_mallow', option: 'Return to weather?',
                text: 'It should say “sender”. The children voted to keep it. They’ve sent the rain directions to their new puddle.'}
        ]
    },
    {
        id: 'six-seconds',
        title: 'Long Enough',
        hint: 'A loose red thread at Sundew Mere still dreams of flying.',
        answer: 'Pip stitched that first practice wing inside the glider. Six seconds in the air was all it took to see the tops of the apple trees.',
        steps: [
            {action: 'lookThreads',
                text: 'One spool carries a tag. “First try. To mend, match this thread to the seam under Pip’s glider.” The Flying Yard is west of here.'},
            {action: 'lookGliderLog', choice: 'Follow the red thread',
                text: 'Tucked inside the seam is a tiny practice wing, patched all over. Pip has stitched six little lines across it and, underneath, “Long enough to see the tops of the apple trees.”'}
        ]
    },
    {
        id: 'dry-route',
        title: 'The Short Way Home',
        hint: 'Below Stump Square’s arrows, the flood wrote in blue.',
        answer: 'The hollow milepost hides a map of the drowned mill road. A traveller’s advice for keeping dry on the old route was to bring taller boots.',
        steps: [
            {action: 'lookSignpost',
                text: 'A tap just below the blue line makes the whole post ring hollow. Something rustles inside. Try tapping the post again.'},
            {action: 'lookSignpost', choice: 'Tap it again',
                text: 'A hand-painted map drops out. The road runs right through the creek. A traveller has written in the margin, “For the dry route, turn over.” On the back is a drawing of two very tall boots.'}
        ]
    },
    {
        id: 'reserved',
        title: 'Reserved',
        hint: 'Six names share a seat on the west side of Stump Square.',
        answer: 'Sedge wrote to the oak for six children waiting for their mum. By the time the seventh boat came, its roots had grown them a seat for seven.',
        steps: [
            {action: 'lookOldSeat',
                text: 'A root curls around a letter addressed to the oak itself. Six tiny pawprints ring the wax seal. The ink still smells of berries. Nib might remember it.'},
            {npc: 'burrwood_nib', option: 'Who wrote to the oak?',
                text: 'Sedge wrote it for the six of them. “Dear Oak, please grow us a seat. Leave room for Mum.” I measured it. Seven across.'}
        ]
    },
    {
        id: 'missing-slice',
        title: 'One Piece Missing',
        hint: 'Wisp tells of a spoon in the winter sky. What’s for supper?',
        answer: 'Wisp’s pocket chart projects the Bramble Pie. The Bent Spoon reaches straight for its missing slice.',
        steps: [
            {npc: 'burrwood_wisp', option: 'What’s the spoon reaching for?',
                text: 'I left my little tin chart on Pip’s desk south of the glider in the Flying Yard. Shade it with both paws.'},
            {action: 'lookYardDesk', choice: 'Shade the chart',
                text: 'Light through the punched tin throws a round pie onto your palm, with six stars for steam holes. The Bent Spoon fits neatly into the missing slice. Wisp has named it the Bramble Pie.'}
        ]
    },
    {
        id: 'little-higher',
        title: 'A Little Higher',
        hint: 'By Toothmark Dam’s wheel, the river grew an inch a year.',
        answer: 'The marks on the mill steps chart Pike’s childhood height. The year the water appeared to drop was the year Pike took off a very tall hat.',
        steps: [
            {action: 'lookOldWheel',
                text: 'The old water gauge and the mill steps have matching pencil marks, one a year. Fenn used to set the clock by this wheel. Ask about the year the water dropped.'},
            {npc: 'burrwood_fenn', option: 'Why did the water drop?',
                text: 'That was Pike growing up! I marked the height every birthday. That year I finally made Pike take the hat off.'}
        ]
    },
    {
        id: 'heavy-wishes',
        title: 'Heavy Wishes',
        hint: 'Rill’s birthday came and went. What happened to the post?',
        answer: 'Birthday coins made the cards too heavy for the herons’ letter post. They sent the lot by fruit wagon. Rill’s was still wrapped round an apple.',
        steps: [
            {npc: 'burrwood_rill', option: 'Where did the birthday cards go?',
                text: 'I found a candle stuck to an apple. Try the wagon in the Heron Steps. Unfold one of those paper wrappers.'},
            {action: 'lookNorthApples',
                text: 'The map unfolds once more. “Happy birthday, Rill!” A silver penny is still taped inside. A beak-shaped stamp reads “TOO HEAVY FOR LETTER POST. SEND WITH FRUIT.”'}
        ]
    },
    {
        id: 'count-of-three',
        title: 'On the Count of Three',
        hint: 'Clove knows why the old cook measured pepper by ear.',
        answer: 'Three sneezes’ worth of pepper sends the soup lid flying into the supper bell. That’s how Sorrel calls the whole inn to dinner.',
        steps: [
            {npc: 'burrwood_clove', option: 'Ever tried three sneezes?',
                text: 'Once. There was a tremendous clang at the Dry Sock Inn. Lift the soup lid for me, would you? I’ll stand well back.'},
            {action: 'lookSoup',
                text: 'A peppery cloud. One sneeze, two, THREE! The lid shoots up and hits a brass bell. From every corner of the inn comes the scrape of a chair. Sorrel has set you a place.'}
        ]
    },
    {
        id: 'first-class',
        title: 'First Class',
        hint: 'Oona counts the waterfalls differently from the mapmakers.',
        answer: 'The eighth waterfall works for the post. It lives on Oona’s rain chart at Seven Falls and licks envelopes shut, one drop at a time.',
        steps: [
            {npc: 'burrwood_oona', option: 'Can I write to the eighth?',
                text: 'Try the damp map up in the northwest of Seven Falls. Look for the only streak of blue that runs uphill.'},
            {action: 'lookMapRain',
                text: 'One fat drop marches up the chart, runs along the flap of an envelope and seals it shut. A brass badge bobs to the surface. “Eighth Fall. Assistant postmaster.”'}
        ]
    },
    {
        id: 'still-there',
        title: 'Still There?',
        hint: 'In Briarberry Covert, a fallen tree knocks back.',
        answer: 'A young woodpecker made a first call from the Heron Steps. Mum was listening at the Briarberry end of the forest telephone.',
        steps: [
            {action: 'lookLogWest',
                text: 'A very small voice says, “I can’t reach!” It came from the other end of the telephone. Try the fallen log east of here in the Heron Steps.'},
            {action: 'lookLogEast',
                text: 'A young woodpecker climbs onto the tally book. Beak level at last. “Would you see if Mum can hear me?” Listen again at the western log in Briarberry.'},
            {action: 'lookLogWest',
                text: 'Two taps, a hiccup, then “MUM!” The woodpecker beside you drops a berry in astonishment. “First call. All that way.” She puts her beak to the brass plate. “I’m here.”'}
        ]
    },
    {
        id: 'small-change',
        title: 'Small Change',
        hint: 'Mothkin’s story of the first balloon has a jingle to it.',
        answer: 'Mothkin’s little sister insisted on paying the moon a toll for the first balloon flight. When the penny came back, they decided children fly free.',
        steps: [
            {npc: 'burrwood_mothkin', option: 'Did any of that change come back?',
                text: 'One coin, in a downpour. Ask Dewdrop what landed in the rain gauge. Try the balloon landing in the morning.'},
            {npc: 'burrwood_dewdrop', option: 'Did it ever rain money?',
                text: 'A penny on a scrap of blue silk. Ask Mothkin why it had “For the moon” stitched round the edge.'},
            {npc: 'burrwood_mothkin', option: 'Why pay the moon?',
                text: 'My little sister thought there’d be a toll. Wouldn’t go up without it. When it came back she said, “Children fly free!”'}
        ]
    },
    {
        id: 'page-zero',
        title: 'Before Page One',
        hint: 'Why does Vellum’s oldest book still need room for spring?',
        answer: 'An acorn sprouted in the binding of Vellum’s book of trees. Hazel planted it by the window. Every summer a branch finds its way back into the book.',
        steps: [
            {npc: 'burrwood_vellum', option: 'Which tree came first?',
                text: 'There’s a hole where its name should be. Ask Hazel, the seed keeper, what grew through the cover.'},
            {npc: 'burrwood_hazel', option: 'What grew through that book?',
                text: 'An acorn sprouted in the binding. I planted it right outside the window. Ask Vellum what happens every summer.'},
            {npc: 'burrwood_vellum', option: 'What happens in summer?',
                text: 'I leave the book open by the window. By August there’s a branch in it, holding my place.'}
        ]
    },
    {
        id: 'ceasefire',
        title: 'An Hour of Peace',
        hint: 'Briarberry Covert’s tiny fort has hoops and purple stains.',
        answer: 'The children at the berry barrel and the Crust Thieves call a truce at noon. One side brings bread, the other supplies the jam.',
        steps: [
            {action: 'lookBerryBarrel', choice: 'Open the tiny hatch',
                text: 'A Crust Thief offers you half a loaf. A small paw reaches out with a spoonful of jam. Both sides have signed a treaty on the back of a leaf. “No flinging from twelve till one.”'}
        ]
    }
];

// Sloe crosses off each mark when the third resident gives the answer.
// The follow-up conversations have their own surprises.
const residentStories = [
    {
        choice: 'burr:tale:minute',
        title: 'Just in Time',
        hint: 'Purl kept a ticket for the last ferry. Where did the time go?',
        answer: 'Fenn held the minute hand until Sloe’s mum reached the pier. Purl marked her ticket with a little empty chair.'
    },
    {
        choice: 'burr:tale:socks',
        title: 'A Change of Wind',
        hint: 'Mothkin’s smallest socks flew before their owner did.',
        answer: 'A crosswind carried Mothkin’s washing past a little bat’s window. She took her socks and sent the rest on with a thank-you note.'
    },
    {
        choice: 'burr:tale:ink',
        title: 'In Bloom',
        hint: 'Why does Moss save the darkest berries for letter writers?',
        answer: 'Nib writes home in blackberry ink. Even with her failing sight, Mum knows the scent of her old hedge before anyone reads the letter aloud.'
    },
    {
        choice: 'burr:tale:spoons',
        title: 'One Short',
        hint: 'Down in the Siphon, Del counts the spoons going up the well.',
        answer: 'The twelfth spoon hangs by the kitchen door on a red thread. Three taps tell Morel to keep the soup hot for the late shift.'
    },
    {
        choice: 'burr:tale:loaf',
        title: 'On the Move',
        hint: 'Kip’s bread usually crackles. Why did one loaf clink?',
        answer: 'The brass cup that fell into Kip’s dough was a soup mug. Oona tied it to the basket for a courier too busy to sit down.'
    },
    {
        choice: 'burr:tale:star',
        title: 'Low in the Sky',
        hint: 'One star on Wisp’s chart shines best in river fog.',
        answer: 'A green glowcap on the riverbank guided Purl’s boat home through the fog. Its light meant somebody was still keeping a place.'
    },
    {
        choice: 'burr:tale:parcel',
        title: 'An Invitation',
        hint: 'You could sort Clove’s parcels with your eyes shut.',
        answer: 'Rill delivered a curl of orange peel and a single clove to whoever was still working late. The scent of pie was an invitation to supper.'
    }
];

module.exports = {stories, residentStories};
