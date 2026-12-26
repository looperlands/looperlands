// The crew stays on the service strips beside the line. A scheduled route keeps
// running while the floor is occupied, even when nobody is on the strip itself.
function worker({name, job, model, stepMs, route, greeting, back, talk}) {
    const xs = route.map(p => p.x), ys = route.map(p => p.y);
    const x = Math.min(...xs), y = Math.min(...ys);
    const label = name + ' · ' + job;
    return {
        key: 'relay-' + name.toLowerCase(), label, interactionLabel: 'Talk to ' + name,
        kind: 'relay_' + model, preset: 'work', stepMs,
        origin: {x: route[0].x, y: route[0].y},
        area: {x, y, width: Math.max(...xs) - x + 1, height: Math.max(...ys) - y + 1},
        route, lines: {greeting: [greeting], return: [back], talk},
        schedule: {buildings: [], phases: [{
            at: 0, key: 'work', location: 'outside', label: job, activity: job,
            travelling: 'making rounds', explanation: greeting, route
        }]}
    };
}

const stop = (x, y, waitSeconds) => ({x, y, waitSeconds});

const npcs = [
    worker({
        name: 'Alice', job: 'Shift lead', model: 'chief', stepMs: 550,
        route: [stop(53,42,2), stop(46,42,4), stop(46,41,2), stop(54,41,3)],
        greeting: 'Alice here. Mind the arms overhead!',
        back: 'Back on shift? I kept your badge warm.',
        talk: [
            'Take the west stairs past the intake. The bridge crew needs a hand downstairs. H marks the way.',
            'I cut the power myself. We stood here in the dark and counted seven more strokes of the press.'
        ]
    }),
    worker({
        name: 'Zip', job: 'Dispatch', model: 'runner', stepMs: 360,
        route: [stop(60,42,1), stop(58,42,5), stop(66,42,3), stop(66,41,1), stop(59,41,2)],
        greeting: 'Express delivery! Is either of you the real one?',
        back: 'Just the one of you today, then.',
        talk: [
            'The little gold tapes still play. Walk right up to one and listen.',
            'Taking the night mail? Head east across the freight deck. Quill runs the launch pad.',
            'Two copies of the same shift report. Same coffee stain. Only one of them is still wet.'
        ]
    }),
    worker({
        name: 'Ohm', job: 'Reactor watch', model: 'scope', stepMs: 580,
        route: [stop(39,21,3), stop(39,27,6), stop(41,26,2), stop(41,18,4)],
        greeting: 'Quiet a second. Listen for the extra beat.',
        back: 'You heard it too, right?',
        talk: ['I keep my recorder at the foot of the reactor.', 'The core hums in my sleep. I sleep unplugged.']
    }),
    worker({
        name: 'Cinder', job: 'Castings', model: 'fitter', stepMs: 510,
        route: [stop(55,12,4), stop(61,12,2), stop(66,12,5), stop(61,13,2)],
        greeting: 'Visor down. The left die spits.',
        back: 'I saved you a warm spot.',
        talk: ['The lift west of the dies takes you down to the press.', 'We cast six hands tonight. Seven went out.']
    }),
    worker({
        name: 'Nell', job: 'Freight clerk', model: 'runner', stepMs: 400,
        route: [stop(86,61,2), stop(84,62,4), stop(88,62,2), stop(88,61,5)],
        greeting: 'Freight going up?',
        back: 'Any parcels for the floor below zero?',
        talk: ['Step on the blue plate west of the lift. The motor holds for seven seconds after you step off.',
            'One parcel came back stamped DELIVERED. I was still wrapping it.']
    }),
    worker({
        name: 'Tug', job: 'Loading dock', model: 'loader', stepMs: 740,
        route: [stop(92,62,3), stop(94,61,2), stop(97,62,5), stop(93,63,2)],
        greeting: 'Give us a little turning room.',
        back: 'Still got all ten fingers? Good.',
        talk: ['The walk east takes you to Night Dispatch. Keep south past Dead Letters for the train.',
            'Nell puts the light parcels on top. I put Nell on top.', 'See those crates? One knocks back.']
    }),
    worker({
        name: 'Tin', job: 'Intake', model: 'loader', stepMs: 630,
        route: [stop(21,56,1), stop(25,57,4), stop(24,56,2), stop(17,56,5)],
        greeting: 'Intake’s open. Watch the rollers.',
        back: 'We’re still one crate short.',
        talk: ['Follow the belt east to the press. The stairs down are just past it.',
            'I recognise every dent in these crates. One’s got my face on it.']
    }),
    worker({
        name: 'Rivet', job: 'Press repair', model: 'fitter', stepMs: 480,
        route: [stop(50,63,2), stop(56,63,5), stop(56,64,2), stop(48,64,4)],
        greeting: 'Duck when the valves hiss.',
        back: 'Found that loose bolt. It was mine.',
        talk: ['The stairs on the right lead down to the bridge deck.', 'I paint a stripe on every bolt I tighten. They come back with two.']
    }),
    worker({
        name: 'Latch', job: 'Span tender', model: 'fitter', stepMs: 560,
        route: [stop(52,78,3), stop(54,78,4), stop(54,77,1), stop(53,77,2)],
        greeting: 'I’ll watch the far end. You take the crate.',
        back: 'Mind the gap, old friend.',
        talk: ['Push from behind. The gold socket feeds the bridge.', 'If the crate gets wedged, the red R brings it back.']
    }),
    worker({
        name: 'Fuse', job: 'Power bank', model: 'spark', stepMs: 460,
        route: [stop(82,86,3), stop(86,86,2), stop(91,86,4), stop(85,87,1)],
        greeting: 'Hear that buzz? That’s me.',
        back: 'Oh good. Somebody grounded.',
        talk: ['Dock the blue cell first. Then match the number above the bank.', 'The brass stops don’t budge. I’ve tried.']
    }),
    worker({
        name: 'Hook', job: 'Gantry', model: 'loader', stepMs: 690,
        route: [stop(81,112,3), stop(92,112,5), stop(86,111,3)],
        greeting: 'Keep clear of the hook!',
        back: 'Got another order for me?',
        talk: ['Pick a part on the order, then follow it west to the sorter.', 'The hook used to come back empty. Now it brings me buttons.']
    }),
    worker({
        name: 'Tick', job: 'Sorter', model: 'runner', stepMs: 380,
        route: [stop(60,118,2), stop(53,118,3), stop(53,119,1), stop(62,119,4)],
        greeting: 'A to the left, B to the right.',
        back: 'I knew you’d come round again.',
        talk: ['Check the part symbols above the lanes. Anything the arm can’t use comes back.',
            'The belts share a lever. Once the catch clicks, the crate stays put.']
    }),
    worker({
        name: 'Prism', job: 'Optics', model: 'scope', stepMs: 500,
        route: [stop(31,104,4), stop(24,104,3), stop(24,105,1), stop(33,105,5)],
        greeting: 'Stand still. Your reflection’s catching up.',
        back: 'You’re in focus today.',
        talk: ['Follow the light from TX. Each mirror turns when you step on it.', 'I polished the far mirror. Someone polished it back.']
    }),
    worker({
        name: 'Hush', job: 'Echo monitor', model: 'spark', stepMs: 650,
        route: [stop(26,79,5), stop(23,79,3), stop(23,78,2), stop(28,78,4)],
        greeting: 'I heard you coming. Twice.',
        back: 'I kept the recorder running.',
        talk: ['Your recording can stand on a plate too.', 'The voice at the end of the tape knows all our names.']
    }),
    worker({
        name: 'Pip', job: 'Coolant fitter', model: 'fitter', stepMs: 480,
        route: [stop(128,22,3), stop(124,22,4), stop(124,23,1), stop(132,23,2)],
        greeting: 'Careful! That little tank fills fast.',
        back: 'Saved you a pair of dry gloves.',
        talk: ['Step on the tank you want to drain, then the one you want to fill. Split the coolant evenly between A and B.',
            'Changed your mind? Step on the same tank again. The pump won’t start.']
    }),
    worker({
        name: 'Quill', job: 'Airmail', model: 'runner', stepMs: 410,
        route: [stop(127,49,2), stop(131,49,3), stop(131,48,1), stop(122,48,4)],
        greeting: 'Night mail! Last call for letters.',
        back: 'Your letter came back. Heavier this time.',
        talk: ['Balance the tanks up north and light the signal grid down south. Then step on the launch pad.',
            'Looking for the train? Walk south past the signal grid. Either staircase at Dead Letters leads to Last Stop.']
    }),
    worker({
        name: 'Mica', job: 'Signal watch', model: 'scope', stepMs: 530,
        route: [stop(124,94,4), stop(127,94,1), stop(127,96,3), stop(121,96,3)],
        greeting: 'Catching the train? Keep south to Dead Letters.',
        back: 'I can still see the trail from here.',
        talk: ['Each switch flips its own light and the ones beside it, above it and below it. Get all nine lit.',
            'For Last Stop, take the south stairs at either end of Dead Letters. Ask Punch for a ticket.']
    }),
    worker({
        name: 'Punch', job: 'Ticket clerk', model: 'runner', stepMs: 470,
        route: [stop(129,143,4), stop(131,143,2), stop(131,144,1), stop(125,144,3)],
        greeting: 'Tickets here! One way or yesterday?',
        back: 'Keep that stub. The ink changes at midnight.',
        talk: ['Step on the ticket pad here. Visit Fork in the west or Kettle by the south boiler.',
            'The last passenger handed me a ticket with my name on it. I’ve never left this booth.']
    }),
    worker({
        name: 'Fork', job: 'Switch operator', model: 'spark', stepMs: 520,
        route: [stop(35,150,3), stop(30,150,2), stop(30,151,1), stop(34,151,4)],
        greeting: 'Got your ticket? Let’s set the points.',
        back: 'Same rails. Different destination.',
        talk: ['Read your ticket from left to right. Step on each switch that needs changing to match it.',
            'The boiler hall is south of the platform. Ask Kettle about the pressure.']
    }),
    worker({
        name: 'Kettle', job: 'Boiler engineer', model: 'loader', stepMs: 640,
        route: [stop(90,169,4), stop(94,169,3), stop(94,170,2), stop(89,170,4)],
        greeting: 'Mind the steam! I need seven on that gauge.',
        back: 'The whistle’s clearing its throat.',
        talk: ['Two valves raise the pressure. The third lets some out. You can step on a valve more than once.',
            'When the gauge reads seven, head north to the platform. Bell’s waiting by the whistle.']
    }),
    worker({
        name: 'Bell', job: 'Conductor', model: 'chief', stepMs: 570,
        route: [stop(82,150,3), stop(78,150,4), stop(78,151,1), stop(83,151,2)],
        greeting: 'All aboard for Last Stop!',
        back: 'I left your seat by the window.',
        talk: ['Tickets are east, switches west and the boiler down south. When all three are ready, step on the whistle pad.',
            'Count the passengers in the windows. Then count their reflections.']
    })
];

module.exports = {
    enabled: true, npcs,
    speech: {radius: 12, cooldownSeconds: 18, greetingCooldownSeconds: 180},
    conversations: [
        {cooldownSeconds: 75, steps: [
            {npc: 'relay-zip', text: 'Alice? Got a parcel for tomorrow’s shift.'},
            {npc: 'relay-alice', text: 'Then why’s it signed for yesterday?'}
        ]},
        {cooldownSeconds: 65, steps: [
            {npc: 'relay-nell', text: 'Tug, that crate’s marked fragile.'},
            {npc: 'relay-tug', text: 'I know. I’m singing it a lullaby.'}
        ]},
        {cooldownSeconds: 90, steps: [
            {npc: 'relay-alice', text: 'Zip, did you clock me out?'},
            {npc: 'relay-zip', text: 'Twice. You’re still on the board.'}
        ]}
    ]
};
