# Burrwood

Burrwood is a walkable forest and a postal mystery. Somebody reopened a pipe last used to send letters uphill. Now fish are arriving in the post and the council blames the beaver.

## Playtest

For a separate playtest checkout, run `git clone --branch codex/burrwood --single-branch https://github.com/looperlands/looperlands.git burrwood-test`. Start Docker Desktop and open **start-local.bat** on Windows or **start-local.command** on macOS inside that folder. The first build can take several minutes. For setup without Docker, follow the [native launcher guide](../RUN-NATIVE-README.md).

Open [the interactive walkthrough](Burrwood-Walkthrough.html) from the checkout in a browser to track your checks. It contains spoilers. Keep **Local progress** selected in the Toolbox so quests unlock the doors as you play.

In the [Toolbox](http://127.0.0.1:8010/local/) choose a fresh avatar, Main, tile **38, 214**. Walk north into the leafy arch with the winged envelope at **38, 213**. It stands on the grass just west of the town spawn. The return arch is due south at **86, 134** in Burrwood. Alternatively launch at **86, 121** in Burrwood. Use **E** at a prompt. **Space** or **Next** advances a cutscene. **Back** revisits a shot, **Auto** reads at a timed pace and **Esc** skips the whole scene. The local provider remembers the avatar's progress between sessions.

Press **H** or choose **Menu → Show hints**. Pick a quest above the clue. A dot marks an active quest. Follow the postmarks to the next step or entrance, then cross to see the next leg. The setting stays on until you turn it off. Interview Zip before Pike to check that the trail leads to the remaining witness.

For a prepared local run, open **Playtest → Burrwood test suite** in the Toolbox. Choose a stage to launch with hints on, an unused local character, the appropriate quest history, items and a separate test wallet. Each launch starts fresh and replaces the previous suite session. The local clock is shared. Only clubhouse and private dungeon scenarios use the authoring door override.

The **River Road** group has 12 shortcuts. Press **E** to inspect. Compare the winch and speaking pipe before and after repairs, then try the two Trout Run drawings. At Kite Crossing, press **E** again when the centre of the plane reaches the green band. At the Siphon, float a practice boat before choosing a rescue plan. In Spore Warrens, close the reading and press **P** to frame the newt. Two more stops take you to the fallen oak and Pike’s stack of logs.

Press **X** for the Journal. An active quest shows the next task or where to report. Reopen a completed entry for the directions to the next chapter. If you meet a witness early, ask about the local trouble for directions to the quest giver.

Open the [Mysteries & Secrets walkthrough](http://127.0.0.1:8010/local/burrwood-mysteries.html) from the Burrwood test suite for a map of each stop, conversation choices, and optional answers. Its checklist is local to your browser.

Press **J** and choose **Mysteries & Secrets** to see 23 optional discoveries, including all seven resident stories. Each unsolved entry has a riddle under its title. Listen for familiar details in local stories and look for them as you explore. When you solve a mystery, the guide crosses off its title and replaces the hint with the answer. One mystery requires Woodland Folk clubhouse access. The other 22 are on public routes.

<details>
<summary>Local mystery checks (spoilers)</summary>

The **Clubhouse bookshelf** and **Dry Sock Inn** stages start beside a hidden passage. Inspect the object, try the extra action and step through. Check the guide before and after examining the object at the far end of the room. The answer should appear only after that last inspection. Follow the paper stars to the parcels in the Night School for [Wisp’s Star Letter](../art/burrwood/star-letter.pxa), or the red thread to the folded towels in the Wash House for [Kit’s Sock Pin](../art/burrwood/sock-pin.pxa). Each keepsake belongs to the character who found it. Inspect the same spot again to reread the note. Only the first visit to that spot grants an item, even if the room mystery was already solved. Free-to-play characters keep their items for the session. Walk south to the exit and use **E** to return. The **Stump Square post** stage lets you check a repeat inspection without changing rooms.

</details>

Coordinates are **column, row**. East increases the column, south increases the row. Villagers patrol near the listed positions. Click a villager to speak. Look for Mallow, the squirrel with the mailbag, in front of the teal doors. Read the petition at **82, 117** and try the fallen apples beside the wagons. The canopy and caves are reached through doors inside the same map.

The striped balloon just east of the bakery at **106, 115** takes you to the Flying Yard. This route is open from the start. Look for Pip under the glider. Follow the east road to the lotus house on Sundew Mere and keep going to Seven Falls. Walk back west past the lotus house to Pip. Use the western basket at **24, 546** for Stump Square.

For a local WebGL2-only test, keep the launcher’s sessionId and replace all other query parameters with `&renderer=webgl2`. Enable **Fullscreen** in Settings. The read-only indicator reports the active compositor and completed world frames per second. It blocks play if WebGL2 fails and resumes when the device recovers. Normal launches retain the renderer switch and the weather controls.

### The Long Table and Under the Table

Walk west from Oak Hall to the oak door beneath the teal roof. Step north from **74, 116** into the clubhouse. Owning a Woodland Folk avatar in the linked wallet is enough, whatever avatar you play. Walk south from the central rug to return to the square.

Your companion follows you into the clubhouse and up and down the dungeon stairs. You can also summon one inside the clubhouse or on any dungeon floor.

Tansy brings pie at 19:30, Purl brings a letter at 20:00 and Fenn follows at 20:30. They head home at 22:00. Allow time for the walk from the market. Visit the long table, greet a neighbour in world chat or ask about supper or the moths. The card table, knitting, star charts and tea blending are scenery for future games.

Go east through the glasshouse and south to the stair lanterns. Follow the moths to the lantern court. Defeat the Velvet Matriarch and her guards for the first shared chest. Take the amber-lit stairs to Lost Post or use the western steps to return to the clubhouse. Each lower floor has one shared chest. Blue lights mark the way back up.

| Floor | Enemy levels | Chest | Stairs down |
| --- | --- | --- | --- |
| Under the Table | 6–14 | Lantern court | 158, 770 |
| Lost Post | 12–17 | Sealed dispatch | 70, 831 |
| Dewmill | 17–22 | Spillway | 100, 838 |
| Amethyst Choir | 22–27 | Choir stalls | 65, 898 |
| The Letterwood | 28–34 | Undelivered letters | — |

Letters that never reached their owners have taken root in the Letterwood. Look for red wax seals on the planks and mail tucked into the amber-lit oaks. **The Unsent**, a level 34 owl folded from lost letters, guards the last chest with two patrols. Step out of the marked square before Inkfall lands.

The platform collection key is `Burrwood · Woodland Folk`. Both the ERC-721 token and its holder must be on Base (8453). The contract is `0xae29961b083b77dd63f467ef2197f75a3da93f69`. The server needs read access to the game wallet inventory. The server checks positive balances in the authenticated wallet’s Looper inventory at the clubhouse entrance, on each descent and when resuming inside. Rental and reservation records do not count. The exits stay open if the service is unavailable. For offline Mapmaker sessions, set `BURRWOOD_LOCAL_HOLDERS` to comma-separated test wallet addresses. Live mode uses the platform. Mapmaker’s explicit local **Allow all doors** mode skips checks for authoring.

The clubhouse and dungeon use the [editable Pixel Studio sources](../art/burrwood/long-table), the Burrwood tilesheet and its height profiles. The four frames of Canopy supply dusk, pines, oak and lilac in [the parallax assets](../client/img/parallax). The atmosphere settings and hearth effects live in [the world definition](../tools/worlds/burrwood.json).

### Returning to Burrwood

Walking into a checkpoint or arriving through a door saves a safe area for your avatar. All 46 local routes land in one of 56 checkpoints. You can reappear a few tiles away from where you stopped. The original 15 checkpoint IDs still work.

In the Toolbox, choose **Last saved checkpoint** with the same map and avatar. Clear any custom coordinates with **Use checkpoint instead**. A numbered checkpoint or custom coordinates let you test a specific location. With no saved checkpoint on this map you start at the entrance.

A green check identifies a reply you’ve already chosen. This history stays in the current browser for each wallet and avatar. You can still pick that reply again.

### Iris’s photo books

Press **M** to see your region, its area names and nearby quest givers. Look for **Iris** on the north bank of Stump Pond (**99, 82**). From Stump Square, walk east past the hot-air balloon, follow the road north along the pond and turn left above the orange tree. Press **E** beside the mouse in the yellow beret. Choose any of her four books. Only one can be active at a time.

- **Hold Still, Burrwood!** has 16 wildlife portraits. Try the ducks on the pond first.
- **A Traveller’s Guide to Burrwood** has 21 dangerous species on public routes. Photograph them alive. Look for Amberburrow, Flarecoat and Rifthorn in [Lavaland](#training-and-party-routes). You can finish without entering the Woodland Folk dungeon.
- **Faces of Burrwood** has 44 neighbours. Include your own avatar in each picture. Stand next to Iris for the first one.
- **The Sky in Pieces** has 16 sketches. Match them in any order to bring a private panorama of Burrwood to life.

Ask Iris to set a book aside, confirm, then try another book. Pause that one before resuming the first. Rejoin with the same avatar and check that the credited entries survive. The first three books each earn a different empty frame and Lantern Honey. The fourth earns a glowing blue butterfly.

Press **P** or use the camera in the top left. The shutter and **Retake photo** both count. A gold check marks each new portrait. Press **X** and select a portrait for directions. The wildlife book shows missing portraits in grey and completed ones in colour. The other books mark each subject as **To find** or **Taken**.

Choose **Album** in the camera or **Menu → Photo album** to see your shots, newest first. The album saves each shutter frame in this browser for the current avatar, including retakes. Use **Download PNG** for a copy you can keep if you clear site data. Your journal tracks sightings separately.

For **Hold Still, Burrwood!**, fill sixteen spaces in any order. Photograph the six named friends below, one Alder duck family, one copper teal, a copper butterfly, a rosebib robin, a chestnut hedgehog and the five species in the table. One picture can catch several subjects. Each species counts once, wherever you find it. Take the finished book to Iris for two jars of Lantern Honey.

| Subject | Where to watch |
| --- | --- |
| Reed frog | Look for a puff of yellow throat among the ferns east of Iris. |
| Russet fox kit | Follow the road south from the return arch. Watch the grass on the right at the fork. |
| River otter | Check the ferry pond south of Toothmark Dam for an otter cracking a mussel. |
| Sky jay | Look north of the glider in the Flying Yard or in the treetops at the Rookery, Kite Crossing and Crown Post. |
| Glowcap snail | Follow the upper path from the Flying Yard towards Sundew Mere. Check under the big green mushroom, or look in Spore Warrens. |

These five go about their routines even when you walk close. The trail points to a local sighting when the subject lives in your current area. To try each shot locally, choose the animal under **Iris’s photo books** in the Burrwood playtest launcher. The Journal starts with the earlier portraits filled in. Books handed in before the five additions stay complete.

Look for robins pecking in the grass northeast of the striped balloon and hedgehogs snuffling by the bridge south of Oak Hall. They move away if you get too close. The ducks give swimmers room too. Stand back for the easiest shot.

#### The Sky in Pieces

Open the sketchbook with **X**. Choose a sketch, then **Pin sketch** to lay it over the scene. The guide stays out of the picture. Each credited photo replaces its sketch on this device. The checkmark and panorama stay with the avatar if a print is unavailable.

- **Places** starts with the striped balloon east of Rye Bakery. Try the camera with **P**.
- **Light** shows what to look for at sunrise and by moonlight. Check the Burrwood clock and the next rain or snow in the notebook.
- **Groups** needs everyone in the frame at once. Allow time for residents to walk to their meeting spots.
- **Encounters** starts with a little preparation. Use **E** or tap each prompt, then watch for the pose. If you miss it, retake the photo. The preparations stay ready for the next weather window.

Open **My panorama** or **Menu → Photo album → Panorama** from any map. Check that the matching piece gains colour and motion, and that **Pause** stops the animation. Return all sixteen photos to Iris. Walk past flowers, then stand still and watch the butterfly land. Walk under a tree to check that the canopy covers both the player and the butterfly. Use **Show blue butterfly** under the finished panorama to hide or restore it for this avatar in this browser.

For quick checks, the **The Sky in Pieces** group in the local launcher opens each shot with the earlier entries filled in. Use **Hand in · The Sky in Pieces** under Iris’s books to test the reward.

### The Forgotten Couriers

Finish **The Twelfth Postcard**, then talk to Mallow by the teal doors in Stump Square. Try the little landing south of the mill wheel at Toothmark Dam. Press **E** by a mailbag and open the Journal with **X**. Read the letter, work out who it’s for and talk to that resident. You can carry several letters and deliver them in any order.

Each delivery earns a stamp. All twelve reveal the old post office. Fetch each repair part and bring it back to the hollow tree. After the fourth repair, open the chest for **Courier’s Boots**. They give 5% more movement speed on every map, up to your speed limit. You can hide the trail of letters in the completed Journal entry and keep the speed bonus.

For quick checks, choose **The Forgotten Couriers** in the [Burrwood test suite](http://127.0.0.1:8010/local/burrwood.html). Jump to any mailbag, the first or last delivery, all twelve stamps, each repair, the chest or the completed route.

### Small discoveries

Walk up to an object and press **E** or tap its prompt. You can revisit the [original 59 readings](Burrwood-Walkthrough.html#inspections) and seven River Road stops at any time. Each of the twelve desks with a chart and quill holds a different note. Try Pip’s flight plan at **35, 554** or the delivery book in Oak Hall. Two wells far apart have a story in common. None of these readings spends items or advances a quest.

After Mallow opens Oak Hall, walk north past Sedge to the sorting drawers at **28, 434**. Press **E** or tap **Browse collected letters** to see how many of the 13 envelopes this avatar has opened. Select a title to read it again. The postcard counts once, even if you stamp it again. Desk notes and other scenery are separate.

The eight wooden boards with a red pin open the area map at your position. Look beside the south bank of Stump Square, at Briarberry and Heron Steps, down in Moleworks and Spore Warrens, near Seven Falls, in the Upside Down and in the Quartz Choir.

### Pike’s Workshop · A Tooth Short

After **A River With a Return Address** (`BURR_RUN`), head west from Stump Square to Toothmark Dam. Pike’s wheel runs on the little brook before the river returns. Once the stronger current catches the worn teeth, ask Pike near **34, 116** why it sticks. This optional repair can happen before or after **The Twelfth Postcard**. It does not settle the demolition order.

Enter at **33, 113**. Inspect the gears beside the back bench at **32, 471** with **E** or the touch prompt. Repair five drives. Pick a part, tap a gold pin to fit a gear, and tap the part again to lift it. Broken pins cannot take gears. A large gear has twice the reach of a small one. Use the river to turn each purple mill gear in the direction of its arrow. Green means a match. The arrows stay visible with reduced motion.

Touching gears reverse the spin. Blue pins take small gears. Select a belt and tap the **+** on a route between them. Open belts preserve direction and crossed belts reverse it. Opposing paths jam the drive. Use **Undo** to back out a move, **Reset** to clear this drive, or **Hint** for a nudge from Pike. On a keyboard use **1–4** to select a part, the arrow keys to move, **Space** or **Enter** to fit or lift it, and **Ctrl/Cmd+Z** to undo.

**Next drive** keeps completed layouts in this browser tab when storage is available. **Test mill** checks all five on the server. Ask Pike outside to release the brake. The workshop hatch at **39, 478** opens for that player. Inspect the three barrels along the left wall, starting by the lamps. Stand beside them at **48, 475**, **48, 479** and **48, 483**. The first is empty. The second holds a returned echo. The third holds one bottle of Kiln Gin per character and Pike’s note about the paper boat. You can reread it at the barrel. It is separate from the Oak Hall letters. Climb back at **50, 485**.

Local Toolbox testers can start at **A Tooth Short · Pike**, **Gears** or **Millrace**. Use the same saved character in a normal local session to check persistence. Each new suite launch creates a fresh character. Free avatars keep the repair only for the current session.

### Toothmark Dam · The Missing Chord

Three little bowls of clover sit untouched by the ferry pond. Ask **Thistle** near **34, 143** who usually taps back. Walk east and ask **Zip**, the bird outside the Dry Sock Inn, about the rabbits. Take the copper lift southeast of the inn at **158, 144**. The public route passes level 12–40 patrols. You can follow **H** without a story key or a raid clear.

Look for two gold glints above a large crystal. Start at the violet outcrop in northeast Copperroot, follow the trail to the teal one in southeast Glowcap Basin, then descend to the violet one in southeast Quartz Choir. Stand at the base and press **E** or tap the crystal. Watch the flash, then tap the same colours in any order. Keys **1–5** work too. **Replay** repeats the lights and sound. **Call back** keeps correct picks if you miss. A reply from each kit tells you where to go next.

Ride the lift back to Kingfisher Reach and return to Thistle to call the three kits home and receive the hare quartz keepsake. You can replay the calls after the reunion. **Ambient** controls nearby tinkles. **Sound** controls the calls, and all three are playable while muted.

The local playtest has six starts under **The Missing Chord** including the first conversation, Zip’s clue, each cave and the reunion.

<details>
<summary>See the first crystal’s visual cue in Copperroot</summary>

![Copperroot shows the two colours to match and three empty kit portraits](images/burrwood-missing-chord.png)

</details>

### Toothmark Dam · Two Tugs for Up

After **A Tooth Short**, ask Pike about the dock behind the waterwheel. Test the red rope in the vise on the workshop’s left side at **19, 480**. Take the right hatch down to the millrace and ring the brass bell left of the north well at **48, 473**. Use **E** or tap the prompt. The checks work in either order. The lift stays bolted until you report back to Pike outside.

The reward is a two-way ride for that character. From the workshop, take the right hatch and walk north to the well at **50, 473**. Confirm travel to the dock. The hatch beside the wheel at **19, 116** goes back to the millrace. Climb the south ladder to return to the workshop.

In the local Burrwood suite, search for **Two Tugs for Up**. **Pike** starts just before the offer, **Bell** has the rope checked and **Lift** starts at the unlocked well. **Dock fishing** starts on the landing with a Willow Rod.

### Rye Bakery · A Fair Slice

Enter the bakery at **98, 115**. Stand beside the pies on the left table or the family tin at **147, 439** and tap **Share a pie** or press **E**. Open **?** for the story of Rye’s grandmother.

Drag a straight line anywhere across the pie. The preview extends to both edges of the crust. Release to lock in the cut. Three guests arrive for levels 1–7. Tansy joins for levels 8–12, Fenn for 13–16 and Bobbin for 17–20. Aim for two cuts for three or four guests, three cuts for five or six. One spare cut is allowed from four guests onward. Intersections change the number of pieces. Each guest needs exactly one piece. Choose **New pie** to start the same level over. Rye automatically matches pieces to guests for the highest bonus, breaking ties in favour of more complete special orders. A tick appears beside each fulfilled wish.

**Serve** any split. Equal shares earn 1,000 points for any table size. The more uneven the split, the fewer points you earn. The guests split a further 300 bonus points equally across all special wishes. Using the minimum number of cuts adds 100 points.

Serve all 20 pies in one game to set a high score. The header shows the running total and how many different pies you’ve served. Play in any order. Serving a pie again replaces its score, even if the new score is lower. **Next pie** takes you to an unserved pie. Closing the bakery ends the game. Choose **Scores** to compare each Looper’s best completed total. **New game** starts again at zero.

For the optional **Room for One More** quest, ask Rye **Who are the extra plates for?** and offer to serve. Pick one level for each table size, in any order. Fulfil one guest’s entire special order at each table. A guest who only wants a fair slice does not count. The Journal tracks each table once. Return to Rye for two Bramble Tarts.

### Between the trees

Six friendly animals walk short routes in the woods. They start moving when a player comes within six tiles of the route, so you can watch without blocking the path. Approach and press **E** to spend a moment with one or leave quietly. These visits are independent of the postal mystery. The [forest guide](Burrwood-Walkthrough.html#wildlife) shows each route.

| Animal | Look between the trees | Route |
| --- | --- | --- |
| [Petal](../art/burrwood/petal.pxa), rabbit | East of Oak Hall, just above the balloon | 102, 107 to 105, 107 |
| [Thistle](../art/burrwood/thistle.pxa), rabbit | West of the ferry pond | 34, 142 to 34, 145 |
| [Conker](../art/burrwood/conker.pxa), squirrel | West of the upper brook in Briarberry Covert | 75, 37 to 75, 40 |
| [Tumble](../art/burrwood/tumble.pxa), squirrel | Southwest of the dam below the large green oak | 9, 156 to 12, 156 |
| [Dapple](../art/burrwood/dapple.pxa), fawn | East of the Heron Steps bridge | 140, 35 to 140, 38 |
| [Bramble](../art/burrwood/bramble.pxa), fawn | Under the autumn trees north of the Dry Sock Inn | 138, 101 to 140, 101 |

### Swimming ponds

Follow a [swimming route](Burrwood-Walkthrough.html#ponds) or walk south from one of these banks. Try **49, 132** south of the mill bridge, **122, 136** southwest of the inn, **100, 85** north of Stump Square or **29, 508** in the Flying Yard. Walk back to dry ground for the **Fish** prompt. The rod is optional for swimming.

At the north end of the Flying Yard pond, take the stone steps on the east bank up to **21, 504**. Press **E** or tap **Dive** on the pale rock lip to jump. Swim northeast and climb the steps again. Walking into the rim stops you there.

Eight [alder duck families](../art/burrwood/alder-ducks.pxa) and seven [copper teal](../art/burrwood/copper-teal.pxa) swim in 15 ponds. Their animations play as harmless map effects. Export each 100-frame Pixel Studio project as a 10 × 10 grid of 144 × 96 frames at 1×. Keep the centre of each effect at the bottom of its circuit and the visible frames over water.

### Morel’s Kettle

Use **E** at a kettle in the Dry Sock Inn, Spore Warrens or Long Table and choose **Brew potions**. The local **Morel’s Kettle · Brewing** stage starts with a bag of common supplies, fish and oddities. The separate **Rare plants** and **Water plants** stages let you test gathering without giving away rare stock.

Choose a base and partner. Matching properties double their strength. Friendly pairs last 10 seconds longer. Rivals keep only the first property for 15 seconds unless you finish with a binder such as Honeycap. Tap a slot to replace it, then tap it again to clear it. A finish uses one extra ingredient. Check the green effects and red drawbacks before bottling. **Oddities** and keepsakes stamp a reusable label and stay in the bag.

The rarest ingredient you spend sets the brew’s strength, even in the finish slot. Adding another rare ingredient won’t raise that tier again. A fish that is common at one pier and rare elsewhere counts as common throughout Burrwood. Legendary recipes have their own fixed effects.

| Ingredient tier | Base duration | Haste | Silvercurrent reroll | Lucky Pockets retry |
| --- | ---: | ---: | ---: | ---: |
| Ordinary | 30s | +6% | 25% | 15% |
| Rare | 40s | +8% | 35% | 20% |
| Very rare | 50s | +10% | 45% | 25% |

Long adds 10 seconds. Moonlit adds 20 seconds and slows attacks. Strong and Overboil halve the duration. Overboil also makes melee hits hurt more, or slows your attacks if the brew already protects you from melee hits. Silvercurrent’s reroll chance tops out at 65%. A provision retry tops out at 75% and can still come up empty.

| Try mixing | What to check |
| --- | --- |
| Coalfin + Velvetcap + Woodmint | Cindercoat prevents vent burns and reduces incoming melee damage by 8% for 90 seconds. |
| Glassjaw + Reedheart + Cinderfig | Glasswater halves vent damage, widens the target by 12% and gives a 35% chance at a second fishing roll for 60 seconds. Matching rod perks take precedence. |
| Sunforge koi + Emberbloom + Copperbulb | Forgeheart reflects 22% of ordinary melee hits and adds 12% melee damage. Attack speed drops 10% for 45 seconds. |
| Petalfin + Plumheart + Woodmint | Plum Blossom Tea lights up ripe plants within 12 tiles and widens the fishing target by 12% for 90 seconds. |
| Petalfin + Fallstar + Glass Lotus | Starfall Draught doubles the catch target for 90 seconds. Every cast rolls twice and keeps the rarer catch. Lucky and Upper Hand already give their respective bonuses and do not stack. |
| Sunplum + Alder dace | Silvercurrent has a 25% chance to roll twice and keep the rarer catch. The fishing target shrinks by 15%. |
| Skipper Nut + Woodmint | Lucky Pockets adds haste and a 15% chance to retry an empty ordinary creature drop for provisions. You draw more aggro. |
| Glow Morel + Woodmint | Foxfire marks ripe plants within six tiles and reduces stealth. Try a Wisp finish to extend its reach. |
| Hollow Bark + Briarberry | Briarcoat reflects part of an ordinary creature’s melee hit. You attack more slowly. |
| Bramble tart + Bramble tart + Toastroot | Overboil doubles the regeneration bonus for half the time and raises incoming melee damage by 20%. |

**Rare** shows the special plants. Tap an empty stack for a clue. Step beside a plant and use **E** or tap the prompt. Skim floating plants from the bank or dock directly beside them. After skimming, **E** casts again. No rod is needed to gather. Each avatar gets a personal patch per species. When the patch grows back it moves to another spot in the same area. Very rare plants take six hours to grow back. Dew halves drawbacks, rounded up in magnitude. Buoyant adds eight percentage points to the fishing target width bonus.

Plumheart grows along the paths around the Plum Forest pond. Look for its pink petals and golden centre. After you pick it, a new plant appears at a different spot in 15 minutes.

Look for Goldthistle and Foamflower around Stump Square, Whorlweed at Kingfisher Reach, Lotus Berry in Sundew Mere, Fallstar at Seven Falls and Prismcap in Glowcap Basin. Trout Run has Rudderleaf and Minnow Pea. Look for rising drops under Rainbell and Batberry in The Upside Down. Toastroot and Hearth Rose grow inside the Long Table. Finish **Two Tugs for Up** to reach Tidecurl and Glass Lotus on Pike’s dock. Two more plants grow behind secret passages. The kettle’s **Hint** button offers clues to special combinations.

Press **X** or **J** and choose **Notebook** alongside Quests and the Field Guide. **Recipes** shows Morel’s suggestions and your last 20 distinct mixtures. **Plants** lists all 17 special plants with their habitats, current stock and regrowth timers. **Discoveries** tracks nine special and eleven legendary brews. Select a question mark for a clue. Bottle a recipe to record it permanently in that collection, even after it leaves the recent list. Different finishes and substitutions for the same result count once. Choose **Mix again** beside a kettle to restore the ingredients without spending anything.

Open **Inventory → Items** for harvested herbs and bottled potions. Matching recipes stack. A different finish or label gets a separate slot. Choose **Assign slot** or drag a stack to a quick slot and use keys **1–4**. The assignment survives drinking the last bottle and brewing more. Only pinned potions appear on the field bar. Bottle color follows the strongest main ingredient, with a consistent tie break. Plants give round flasks, loot gives square ones, fish give tall ones and rare herbs or secret recipes give diamond bottles.

**Travel and gifting**. Brew only at a Burrwood kettle. Saved characters can carry bottles to any map and send a full or partial stack to another online character through **Direct messages → Gift** on the same server. You can be on different maps. Receiving a bottle leaves the recipe for you to discover. The 90-second cooldown travels with the avatar. Drink after arriving, since an active effect ends when you change maps.

Nearby players in the same scene see the sip burst, orbiting sparks and flashes when luck or reflection triggers. They can also see Midnight Mischief turn you into an Acorn Skipper and Ghost of the Grove make you translucent. Plant markers, fishing hints and cooldowns stay on your own screen.

**Where effects work**. PvP areas and minigame zones suppress potions while their timers keep counting down. Plant detection and legendary pier markers work only in Burrwood. A potion whose only benefit is finding plants stays in your bag elsewhere. Loot luck can retry an empty drop from eligible ordinary creatures for Burrwood provisions or, elsewhere, a healing pickup. Bosses, summons and quest rewards are excluded.

When Lucky activates on a cast, it supplies the second roll. Upper Hand replaces a positive target bonus on that cast. Fishing penalties still apply. Saved characters retain their notebook, bottles, herbs and timers. Free-to-play guests keep them for the current session. Active potions and costumes are temporary.

The Journal’s ink illustrations are in [art/journal/brewing.pxa](../art/journal/brewing.pxa). Export the single frame to `client/img/journal/brewing.png`. Outdoor land plants use bare grass or cavern moss, floating plants use water, and indoor planters sit at the edge of a room. The editable sprites live in [botanicals.pxa](../art/burrwood/botanicals.pxa) and [brewing.pxa](../art/burrwood/brewing.pxa). Export as horizontal eight-frame strips, one row per animation, to the corresponding `client/img/burrwood-*.png` files.

### Fishing

Starfall Draught needs two plants with six-hour regrowth timers. Skim Fallstar at Seven Falls and finish with Glass Lotus from Pike’s dock. Save the bottle for water with legendary fish, such as Kingfisher bend. Two rolls raise the chance of hooking a legendary from 0.2% to 0.3996% per cast. You still need to land the fish. The Plum Forest pond supplies Petalfin and has no legendary fish.

The regional waters have 27 [fish](../art/fishing/burrwood-fish.pxa) and seven [lost objects](../art/fishing/burrwood-oddities.pxa), each object found at one pier and in its regional waters. For the legendary fish try Kingfisher bend (Willow veil), Reed beds (Lotus crown) and Spray pier (Warden of the Falls). Pike’s dock adds 13 exclusive catches. The [three lava fish and a lost key](../art/fishing/burrwood-lava.pxa) bring the Burrwood collection to 51.

Speak to **Bobbin**, the otter in a straw hat on the pier just south of Oak Hall. He gives your avatar a permanent **Willow Rod** when you start **A Bite for Bobbin**. It lives in **Tools**. Click open water **one or two tiles north, south, east or west** of your feet to cast automatically. Diagonal casts do not work. The Willow Rod starts at level 1. Bobbin can upgrade it for Burrwood during [Every Colour of Morning](#every-colour-of-morning). You can also use a levelled NFT rod.

| Banks | Rod level | Possible catches | Test cast from → to |
| --- | --- | --- | --- |
| Briarberry Covert, The Heron Steps, Stump Square, Kingfisher Reach and The Flying Yard | 1 | Alder dace, Foxfin trout, Acorn chub, Quillfin, Waxseal carp, Sunletter, Briar barb, Kingfisher dart, Willow veil, Fish petition, Rubber duck, Tiny violin | Stump Square **77, 125** → **77, 124** or **77, 123** |
| Plum Forest pond | 1 | Petalfin, Alder dace, Foxfin trout, Kingfisher dart | South bank **132, 944** → **132, 943** |
| Toothmark Dam, Trout Run and Sundew Mere | 2 | Reed loach, Plumgill, Mudbutton, Catkin perch, Sundew goby, Ribbon roach, Lantern belly, Dam runner, Lotus crown, Left sock, Bag of water | Toothmark Dam **25, 107** → **24, 107** |
| The Siphon and Seven Falls | 3 | Root skulker, Rainbow char, Pebble bullhead, Mistfin, Copper whisker, Echo eel, Spraywing, Warden of the Falls, False teeth, Royal plunger | Seven Falls **148, 545** → **148, 546** |
| Lavaland · Cinder Orchard | 2 | Coalfin, Glassjaw, Sunforge koi, Kiln key | Copper bridge **44, 951** → **46, 951** or **42, 951** |

In Lavaland, stand on any of the six copper bridges and look for **Fish in lava**. Cast into the bright orange current from the deck. A sizzling float marks the cast. The Sunforge koi and the brass Kiln key are both rare catches. To try it locally, select **Side stories → Cinder Orchard · Lava fishing** in the Burrwood test suite. You start at night with a level 2 Willow Rod.

For an eastward cast in Briarberry Covert, stand at **53, 35** and try **54, 35** and **55, 35**. The seven piers still have their own catches. Click one tile south of the listed position to test each one.

| Fishing spot | Stand here | Rod level | Possible catches |
| --- | --- | --- | --- |
| Post bridge | 81, 122 | 1 | Alder dace, Foxfin trout, Plumgill, Quillfin, Waxseal carp, Sunletter, Fish petition |
| Reed beds | 28, 123 | 2 | Reed loach, Foxfin trout, Plumgill, Mudbutton, Catkin perch, Sundew goby, Lotus crown, Left sock |
| Kingfisher bend | 134, 121 | 1 | Alder dace, Reed loach, Foxfin trout, Acorn chub, Kingfisher dart, Willow veil, Rubber duck |
| Deep spring | 48, 388 | 3 | Root skulker, Plumgill, Rainbow char, Pebble bullhead, Copper whisker, Echo eel, False teeth |
| Trout Run pier | 144, 389 | 2 | Reed loach, Foxfin trout, Rainbow char, Ribbon roach, Lantern belly, Dam runner, Bag of water |
| Sundew slip | 84, 549 | 1 | Plumgill, Reed loach, Foxfin trout, Briar barb, Tiny violin |
| Spray pier | 135, 549 | 3 | Foxfin trout, Root skulker, Rainbow char, Mistfin, Spraywing, Warden of the Falls, Royal plunger |

At Post bridge, enable **Settings → Interface → Fish Catch Cards**. Cast at **81, 123**. When the fish reaches the green zone, click the bar or the bobber. Immediately cast on the same tile again. The first catch card should still show the fish, quantity, rarity and XP. Reel in the second catch and check that each success counts once. Miss the green zone on the next bite and verify that nothing is awarded. With cards disabled, expect a short catch message instead.

#### Every Colour of Morning

Finish **A Bite for Bobbin**, then ask Bobbin about his postcard for Minnow. After you accept, the fish below swim free automatically until their colour is complete. Other catches go into your bag, including any extra fish from a double catch. You keep fishing XP and Field Guide credit for every catch.

| Pier | Release | Rod |
| --- | --- | --- |
| Post bridge | 25 Alder dace | 1 |
| Sundew slip | 12 Briar barb | 1 |
| Kingfisher bend | 3 Kingfisher dart | 1 |
| Reed beds | 4 Sundew goby | 2 |
| Trout Run pier | 3 Lantern belly | 2 |
| Deep spring | 5 Echo eel | 3 |
| Spray pier | 2 Spraywing | 3 |

Visit the piers in any order as the story opens up the map. Show Bobbin a **Gale Knot** from a Gale Moth for level 2, then a **Sump Carapace** from a Sump Beetle for level 3. He gives both samples back.

Open the Journal with **X**. Each swatch is a colour from that fish’s sprite. Finish a species to reveal its colour everywhere in the [postcard](../art/journal/morning.pxa), including the reflections in the water. Bring the finished card to Bobbin to send it and unlock the [Sunrise Float](../art/burrwood/sunrise-float.pxa) on all your rods. The float is cosmetic.

In the local Burrwood test suite, search for **Every Colour of Morning**. Choose **Bobbin** for the offer, **Willow Rod** for both samples, **Last catch** for 53/54 or **Sunrise Float** to preview a cast after hand-in.

#### Pike’s millpool

Finish **Two Tugs for Up** and ride the lift behind the wheel at Toothmark Dam. Bobbin’s Willow Rod works here. Try **15, 119** and cast south to **15, 120** or **15, 121**. All 43 open-water targets around the landing share this level 1 catch table. The other banks at the dam still require level 2.

| Rarity | [Fish](../art/fishing/pike-dock-fish.pxa) | [Lost objects](../art/fishing/pike-dock-oddities.pxa) |
| --- | --- | --- |
| Common | Flourfin, Splinter barb, Millstone sucker | Self-raising flour, Pike’s lunch |
| Uncommon | Spindle loach, Paddle perch | Pike’s pencil |
| Rare | Rivetscale | Clockwork duck |
| Epic | Glasswing koi | Pocket mill |
| Legendary | The Bellringer | |

With **Pike’s lunch** in your inventory, ride back through the mill. Ask Pike **What’s biting in the brook?** and choose **I caught your lunch.** You keep the sandwich. For the legendary trail, ask Fernwick in Stump Square and Sloe at the dam for a local story.

When editing in Tiled, keep **Shore fishing (keep first)** below **Collision**. Paint transparent GID **9020** on blocked molten lava within casting range, keeping the float clear of dark bank edges and bridge decks. For open water use **9021** (millpool), **9022** (brook), **9023** (reeds) or **9024** (spring). Reserve **9021** for water reachable only from the lift landing. The [fish sign and bait pail](../art/fishing/pike-dock-tackle.pxa) occupy three tiles starting at **15, 115**. Leave the eight water tiles at each of the seven other piers to its Mapmaker fishing area so edits to a whole lake can exclude the pier.

### Creature camps and drops

Each coordinate marks a tile inside the patrol. Follow the gold outlines in the [camp guide](Burrwood-Walkthrough.html#critters) to search the whole area. Most kills leave nothing. Healing potions restore up to 40 HP on pickup. Invincibility potions activate immediately for 7.5 seconds. During Loam’s jobs, Rust Mites, Sump Beetles and Bogbloom guarantee their respective washers, cordial and tide gear until you have enough. Keep one cordial for **The Night Shift**.

| Enemy | Forest or tunnels | Flying Yard to Seven Falls | Example drop and effect |
| --- | --- | --- | --- |
| Crust Thief | 43, 20 · 15, 53 · 144, 12 | 44, 515 · 55, 559 | Bramble tart restores up to 40 HP. Cooldown 15 seconds. |
| Sump Beetle | 59, 337 · 95, 334 | 123, 514 · 151, 554 | Fizzcap cordial increases attack speed by 25% for 30 seconds. Cooldown 60 seconds. |

Two more pairs of Crust Thieves roam the west orchard at **57, 115** and the Heron path at **125, 70**. Look for Sump Beetles at Siphon bend **38, 378** and on the Trout Run bank **124, 390**.

The [25 new provisions](../art/burrwood/previews/wild-provisions.png) are bag items. Look at a provision before using it to check the trade-off. Sump Carapace reduces melee damage taken by 35% but slows attacks by 20% for 20 seconds. Open an Express Parcel and step aside so another player can take the potion.

Try Kiln Gin from the Kiln King, Cindertail or Kilnclaw. For 15 seconds, melee and ranged damage rise by 40% and the whole scene ripples. Reduced motion replaces the ripple with a warm tint. Watch the gold **Kiln Gin haze** timer. When it ends, both boosts and the visual effect should stop together. The separate cooldown on the bottle lasts 75 seconds.

**Repeatable provisions** show a green time bonus halfway through the effect. Use one more copy before expiry to extend both the benefit and drawback by half the original duration. The shared cooldown also grows by half, measured from first use. Replacing either modifier cancels the offer. Other provisions cannot be extended.

| Provision | Effect | With second copy | Cooldown | Extended cooldown |
| --- | ---: | ---: | ---: | ---: |
| Sump Carapace | 20s | 30s | 60s | 90s |
| Gill Chews | 60s | 90s | 100s | 150s |
| Postmark Wing | 30s | 45s | 60s | 90s |
| Fiddle Curl | 16s | 24s | 48s | 72s |
| Moonwing Dust | 24s | 36s | 60s | 90s |
| Acorn Whistle | 20s | 30s | 50s | 75s |

**Strong but slow** works best when a heavy first hit counts. Burr Pear grants 40% more melee damage at 15% lower attack speed for 18 seconds. Quartz Fang grants 40% more ranged damage at 20% lower attack speed for 24 seconds.

Test the tart while injured. Try a second use of each item during its cooldown. The extra item should remain in your inventory. Check that the speed bonus wears off and that unspent items survive a relaunch.

### Training and party routes

Burrwood’s public routes have 164 patrols covering 10,320 walkable tiles and 392 spawn slots. Each patrol keeps its level when it respawns. For solo training, start on the south bank at Toothmark Dam, then take the trail north of the mill for larger groups. The long west gallery in Moleworks loops back through the lower tunnel.

**Optional hunts** start at the copper lift southeast of the Dry Sock Inn. Ask Tansy about training, cross the bridge south of the inn, then follow the road southeast past the chest. Step up to the lift at **158, 144** and choose **Travel**. It brings you to **10, 650**. Walk east, south and finally west. Read the letters along the way for the next turn. You can skip the guarded rooms, turn back at any time and ride the lift at **10, 649** to **158, 145**. The main story stays above.

| Route | Patrols | Spawn slots | Levels and landmarks |
| --- | ---: | ---: | --- |
| Forest roads | 57 | 141 | 1–3 near town, up to 9 at the northern ridge |
| Rookery to Crown Post | 7 | 17 | 3–4 along the canopy |
| Moleworks and Spore Warrens | 34 | 93 | 2–3 on the main route, up to 11 in the side tunnels |
| Siphon and Trout Run | 6 | 13 | 2–5 around the sluices |
| Flying Yard to Seven Falls | 10 | 27 | 1–4 along the water |
| Copperroot | 9 | 21 | 12–20, east from the lift |
| Glowcap Basin | 10 | 26 | 21–30, east to the green caps and then south |
| Quartz Choir | 10 | 22 | 31–40, west below the Basin |
| The Last Kiln | 10 | 21 | 41–50, west to the furnace |
| Lavaland · Cinder Orchard | 11 | 11 | 41–50, six copper bridges around the central island |

**Cinder Orchard errands** start with Sorrel inside the Dry Sock Inn. Enter at **133, 113** and walk north to the counter at **142, 479**. Take both jobs before leaving if you want to make one trip.

- **Lights with Feet** helps Sorrel make a warning sign. Use the camera **[P]** to photograph a live Amberburrow and Flarecoat in either order. Stay back from the patrols. This job requires no kills and can run alongside an Iris book. Return to Sorrel for a Velvetcap to brew Cindercoat.
- **[The Dented Lunchbox](../art/burrwood/journal-lunchbox.pxa)** opens as soon as you accept the photo job. Ask Sorrel about her missing tin. Defeat one Rifthorn in Cinder Orchard to recover it, then suggest a new use for the tin. Ask about the menu on your next visit. Either choice earns the same [Copper Crossing pin](../art/burrwood/copper-crossing.pxa). Both jobs award a permanent Journal medal.

**Lavaland** branches off the eastern end of the Last Kiln. From the tally at **82, 705**, walk west to **70, 704**, then south and east around the rock wall. Take the lift at **77, 715**. You can visit before fighting the Kiln King. You arrive at **10, 942**. Walk one tile north to **10, 941** to ride back to **77, 716**.

Seven lava vents hiss and erupt near the banks. Watch for four marked tiles and a two-second countdown. Step outside the corners to avoid a 24 HP burn. All six bridges and the lift are safe from vents. Try **54, 943** for a close look from the east crossing. The **Ambient** slider controls the bubbling current. **Sound** controls the pressure bursts and fishing cues.

Look east of the landing for an [Amberburrow](../art/burrwood/amberburrow.pxa) at level 41 and follow the western bank north for a [Flarecoat](../art/burrwood/flarecoat.pxa) at 44. Cross the first copper bridge east to find a [Rifthorn](../art/burrwood/rifthorn.pxa) at 48. A level 50 Rifthorn patrols the southeast path. Stay on ash or copper when crossing the orchard. The lava channels block movement.

In [Party clearings](Burrwood-Walkthrough.html#party), select a chest to see all its patrols. Clear every pack in the same row before the first enemy respawns. A single shared chest appears between the packs. Wait for the whole group to respawn before trying again. For a party run, split between the ends and finish in the middle. These fights are optional.

| Clearing | Packs to clear | Chest location | Reward |
| --- | --- | --- | --- |
| Briar picnic, across the bridge south of Pike | 2 Skippers, 2 Crust Thieves | 18, 141 | Lantern Honey |
| Orchard watch, north of Burr | 3 Post Moths, 2 Gale Moths | 61, 20 | Amberbark Resin |
| Hollow grove, beyond the inn to the east | 1 Hollow Guard, 2 Fiddlefronds, 3 Thornbucks | 156, 107 | Lantern Honey |
| Lantern vault, north branch east of Loam | 2 Rust Mites, 3 Sluice Snappers | 51, 271 | Pepperseed Mix |
| Spore hollow, far east tunnel beyond Reed | 3 Thornbucks, 2 Fiddlefronds, 1 Hollow Guard | 163, 295 | Lantern Honey |
| Copper crown, south loop in Copperroot | 2 Thornbucks, 2 Fiddlefronds, 1 Hollow Guard | 61, 664 | Lantern Honey |
| Glowcap nest, northeast of the Basin | 2 Thornbucks, 3 Puffcaps, 1 Quartzback | 150, 635 | Pepperseed Mix |
| The prism pool, southwest of Quartz Choir | 2 Quartzbacks, 2 Prismrays, 1 Hollow Guard | 108, 721 | Amberbark Resin |
| The Last Kiln, western furnace | 2 Cindertails, 2 Kilnclaws, the Kiln King | 18, 704 | Kilnheart Tea |

Watch the curled green tails. A Fiddlefrond springs forward as its fern straightens, scattering pollen at its nose. A Prismray folds its fins above its eyes before diving. In the Spore Warrens, Bogbloom flares its pink gills and opens its lily as it leaps.

Look under the luminous mushroom caps for [Puffcaps](../art/burrwood/puffcap.pxa) at levels 22, 27 and 29. [Prismrays](../art/burrwood/prismray.pxa) patrol Quartz Choir at 32, 34, 37 and 39. In the Last Kiln, look for the curling flame of a [Cindertail](../art/burrwood/cindertail.pxa) at 41, 43 and 48 or the porcelain shell of a [Kilnclaw](../art/burrwood/kilnclaw.pxa) at 44, 47 and 49.

The level 50 Kiln King returns after one minute. Kilnheart Tea adds 50% XP for 90 seconds and shares the XP potion cooldown. Wait three minutes before drinking another cup.

All 22 exploration chests draw one supply from a local selection. Lantern Honey adds 25% XP for 60 seconds. Amberbark Resin reduces incoming melee damage by 20% for 45 seconds. Pepperseed Mix adds 15% to melee and ranged damage for 45 seconds. Each cooldown lasts twice the effect duration. Bramble tarts and Fizzcap cordial also appear. The walkthrough lists each chest’s possible contents.

### Clubhouse visitors

These are game times. Residents set off when their activity changes and walk between stops while Burrwood is occupied. From a cold start, allow time to get from home to the door. You can meet them along the road or talk to them once they arrive. Evening guests Tansy, Purl and Fenn join the rotation at supper.

| Resident | Clubhouse visit | Other stops |
| --- | --- | --- |
| Peat | 00:45–06:30 · mushroom tea | Orchard, Briarberry Covert, market |
| Clove | 02:15–08:00 · spiced tea | Rye Bakery, Dry Sock Inn, Kingfisher Bend |
| Sloe | 04:45–10:00 · first tea | Ferry pond, Toothmark Dam, mill bridge |
| Hazel | 06:45–12:15 · breakfast | West fork, Briarberry Covert, river bridge |
| Nib | 08:45–14:45 · writing desk | Mail cart, Pike’s Workshop, west orchard |
| Dewdrop | 10:45–17:00 · weather forecast | Stump Pond, balloon landing, pond road |
| Vellum | 13:45–20:15 · library | Pike’s Workshop, west market, Rye Bakery |
| Mothkin | 16:00–20:30 · knitting | Dry Sock Inn, balloon landing, Kingfisher Bend |
| Fernwick | 21:45–02:30 · fireside | Pike’s Workshop, mill bridge, bakery lamps |
| Wisp | 22:00–03:30 · star charts | Balloon landing, Stump Pond, Heron Steps |

### A day on the road

Twenty-three residents have independent schedules. The times below are good places to look. They need time to walk there, and they take different detours on each circuit. Ask for a local story, then try the second question. Someone else may recognise what you’ve found. Sloe can give you a lead if you lose the thread.

Use **The missing minute**, **Two blue tickets** or **West market gossip** in the [local test suite](http://127.0.0.1:8010/local/burrwood.html) for a quick start. Each jump resets the suite character. Keep the same session and walk between witnesses to follow a story.

Nearby residents can stop and turn to each other. Leave them a little space to hear both sides. Talking to a speaker interrupts the exchange. Public stories belong to the running world. Discoveries from your own answers belong to your avatar. In the clubhouse you can still ask questions after a room-specific welcome.

<details>
<summary>Story connections and testing notes · spoilers</summary>

Under **Tell me a local story**, follow the new question with each of the first two residents in either order. The other witness offers a shortcut after the first clue. The person in the third column gains a new question once both clues are known. Their answer unlocks a personal follow-up.

| Mark | Two accounts | Compare them with | Follow up with |
| --- | --- | --- | --- |
| Ticket | Purl and Vellum | Fenn | Sloe |
| Socks | Flit and Mothkin | Spool | Kip |
| Letter | Moss and Hazel | Nib | Vellum |
| Spoon | Del and Bram | Morel | Wick |
| Mug | Kip and Dewdrop | Oona | Rill |
| Light | Wisp and Peat | Fernwick | Purl |
| Orange peel | Clove and Rill | Tansy | Mothkin |

Ask Sloe for a story and check the remaining marks. After all seven answers, inspect Sloe’s mailbag and speak to Tansy. The marks are stored as ordinary dialogue choices. No quest, item, door or reward is changed by a discovery.

**Two blue tickets.** Purl and Tansy have to agree to a date before Clove can get the wrong idea. Either of them can correct the gossip. The couple get the last word. Watch the balloon landing at lunch or the clubhouse at supper.

**One More Turn.** Other districts already whistle the tune. Fenn confides in Tansy or Vellum before signing the song. Only then can anyone publicly name the composer. The parcel cart connects the two stories. Both plots advance on completed exchanges with an audience and restart when the world restarts.

The [conversations](../server/npc-behaviors/burrwood-conversations.js) use real positions for local remarks. Keep the named [inspectable objects](../tools/tiles/burrwood.json) and [placed lights](../tools/worlds/burrwood.json) in walking range when editing routes. [Visitor schedules](../server/npc-behaviors/burrwood.json) and [other local routines](../tools/npcs/burrwood.json) load together.

</details>

| Game time | Meeting place | Residents |
| --- | --- | --- |
| 06:00–11:00 | Toothmark Dam at 34, 121 | Fenn and Purl |
| 11:00–15:00 | Balloon landing at 107, 121 | Purl and Tansy |
| 11:00–15:00 | Little river bridge at 81, 69 | Moss and Rill |
| 11:00–16:00 | Kite Crossing at 90, 223 | Flit and Spool |
| 14:00–19:00 | Glowcap junction at 95, 320 | Wick and Morel |
| 14:00–19:00 | Lotus house at 84, 547 | Kip and Oona |
| 15:00–19:00 | Dry Sock Inn at 132, 119 | Tansy and Fenn |
| 19:00–19:30 | West market at 71, 120 | Fenn, Purl and Tansy |
| 19:30–22:00 | The Long Table | Tansy, joined by Purl at 20:00 and Fenn at 20:30 |

Moss and Rill sometimes bring the afternoon rounds down from the two forks to the market. Del checks locks from west to east in the Siphon. Bram dives for lost property in Trout Run and heads for the far bend after 15:00. They stay on their respective sides of the ladder.

### Fourteen quests

The five chapters of the river mystery end back in Stump Square. Speak to Rudder a second time before leaving the Siphon. Loam’s extra shifts are optional. Burr, Brisk and Pip offer independent stories. Brisk’s second witness is accessible after Mallow opens the canopy route.

<details>
<summary>River mystery · five chapters and both endings</summary>

1. **Return to Sender** — Accept Mallow’s petition at **83, 118**. Check that Oak Hall is locked. Try each witness’s fishing advice first to verify that it leaves the objectives open. Choose “Show me the wheel” with Pike at **34, 116** and “Where was the fish?” with Zip at **134, 116**. Return both statements to Mallow for a warrant, then enter Oak Hall at **86, 115**.
2. **Air Mail, By Accident** — Find Sedge on the rug at **28, 439**. Take the upper-right ladder at **34, 434** to the Rookery. Walk north to Tock at **27, 187**. Show Mallow’s warrant or ask about Cob if you completed the first chapter before the warrant was added. Walk east through Kite Crossing. Find Cob by the yellow roof at **144, 186** and ask for the order. Walk back to the Rookery stairs at **25, 229** or use the mail chute at **144, 235**. Report to Sedge, descend the west stair at **22, 434**, then use the Root Cellar well at **85, 443**.
3. **Two Washers Short** — Accept Loam’s job at **25, 282**. Ask Pea at the brass wheel **70, 318** about the washers. Defeat two Rust Mites near **54, 312** or **79, 316**. Pick up both brass washers. Show Reed the washers at **148, 282**, then give them to Loam. Watch the pressure gauge by the desk settle into green. Return later to check that it stays there. The well at **147, 345** leads to the Siphon.
4. **A River With a Return Address** — Meet Rudder at **22, 392** in the Siphon. Ask Minnow at **50, 377** about the cork. Choose a slow current or let Minnow captain a mail-sack boat. Report to Rudder for one Riverkeeper pin. Talk to him again for the final chapter.
5. **The Twelfth Postcard** — Take the east ladder at **83, 391**. Watch Minnow’s rescue in Trout Run. Press **E** on the postcard at **138, 380**, then take the ladder at **137, 378**. Check that the reverse bypass at **87, 444** is still shut. Go up the cellar stairs at **85, 435** and deliver the card to Sedge at **28, 439** for two Fizzcap cordials. Leave through the south doors at **28, 450**.

**The celebration** plays once when you reach Stump Square near **86, 116**. The slow current leads to **The river sings again**. The mail boat leads to **A captain’s welcome**. Stay through the eighth caption. Speak to Mallow afterwards to read the family’s letter or ask about Pike. Neither option repeats a reward. The reverse flood bypass is now open.

Returning after a restart? If you have the pin alone, ask Rudder for the postcard. If you have already handed the postcard to Sedge, walk to the teal doors in the square. A save that recorded both plans follows the boat. A save with no boat choice follows the swim. Use another avatar for the other ending.

</details>

<details>
<summary>Side stories and shortcut checks</summary>

1. **The Night Shift** — After delivering the washers, speak to Loam again at **25, 282**. Defeat two Sump Beetles near **59, 337** or **95, 334**. Then show Pea at **70, 318** one Fizzcap cordial. Keep it until you report to Loam. Exactly one bottle should leave your inventory when he signs it out. Test both ends of the survey lift.
2. **Pie With a Side of Spines** — Speak to Burr at **39, 44**. Defeat three Crust Thieves near **43, 20** or **15, 53** after accepting the job. Enter Rye Bakery at **98, 115**. Ask Rye at **142, 439** about the spines in Burr’s pie. The whistling pie leaves the interview unfinished. Leave via **142, 447** and report to Burr for two Bramble tarts. Ride the pie lift to the bakery and back.
3. **A Pair of Left Feet** — Accept Brisk’s request at **123, 44**. Enter the inn at **133, 113**. Ask Sorrel at **142, 479** “Have you seen a left boot?” Leave via **142, 488**. Once Oak Hall is open, take its east ladder at **34, 434**. Enter the Feather Archive at **146, 182**. Ask Quill at **85, 479** “Any boots in the post?” Exit at **85, 490**, take the chute at **144, 235** and leave Oak Hall at **28, 450**. Tell Brisk about both boots, then try the return chute in Oak Hall.
4. **Six Seats for Seven** — Take the balloon at **106, 115** and accept Pip’s request at **36, 546**. Ask Dimple about the six harnesses at **84, 544**. Press **E** on the white dandelion at **130, 544** to release the seeds. If you tried it before accepting, choose “Shake out another” and release the seeds again. Offer to fit the spare sling for Thimble at **133, 544**. Walk west through Sundew Mere, report to Pip and climb the glider stairs at **38, 544**. Count the pups, read the bedtime list at **86, 599** and take the balloon at **99, 600** back to the yard.
5. **The Flood That Grew Feet** — Finish The Night Shift, then talk to Loam again at **25, 282**. Look for Bogbloom’s pink gills and water lily in the side chamber southwest of Reed, near **133, 305**. Defeat the boss, pick up the tide gear and deliver it to Loam for three Bramble tarts.
6. **A Bite for Bobbin** — Meet Bobbin at **79, 121**. Stand at **81, 122** and click **81, 123**. Catch one Alder dace after accepting the job and show it to Bobbin for two Bramble tarts. Relaunch with the same avatar. The rod and fish stay in the bag and you can cast again.
7. **Hold Still, Burrwood!** — Start the [photo walk](Burrwood-Walkthrough.html#PHOTOS) with Iris at **99, 82**. Take a picture, retake it and check the same entry in the Journal. Rejoin with the same avatar. Finish the sixteen portraits and return for two jars of Lantern Honey. See [Iris’s photo books](#iriss-photo-books) for the other two books.
8. **Room for One More** — Visit [Rye Bakery](#rye-bakery--a-fair-slice) at **98, 115**. Accept the job, serve the four different table sizes, then rejoin with the same avatar. Check the Journal and collect the two tarts from Rye once. The dialogue about Burr’s pie stays available throughout.

</details>

<details>
<summary>All 13 locked directions · trigger tiles and expected landings</summary>

Try each reachable entrance before handing in the quest. It should explain the lock. After turn-in, step onto the trigger and compare the landing coordinate. Where prompted, choose **Stay here** first. Step off and back on, then confirm **Travel**. Each arrow runs from trigger to landing. Return triggers usually sit one tile away from the landing.

| Completed quest | Route | Trigger → landing |
| --- | --- | --- |
| Return to Sender | Stump Square to Oak Hall | 86, 115 → 28, 448 |
| Air Mail, By Accident | Oak Hall to the Root Cellar | 22, 434 → 85, 436 |
| Air Mail, By Accident | Cellar well to Moleworks | 85, 443 → 21, 281 |
| Two Washers Short | Southeast well to the Siphon | 147, 345 → 17, 392 |
| A River With a Return Address | East ladder to Trout Run | 83, 391 → 117, 391 |
| A River With a Return Address | Trout Run to the Root Cellar | 137, 378 → 87, 445 |
| The Night Shift | Survey lift east | 65, 321 → 140, 348 |
| The Night Shift | Survey lift west | 140, 347 → 65, 322 |
| The Twelfth Postcard | Cellar bypass to Trout Run | 87, 444 → 137, 379 |
| Pie With a Side of Spines | Pie lift to Rye Bakery | 32, 43 → 142, 437 |
| Pie With a Side of Spines | Pie lift to Briarberry Covert | 142, 436 → 32, 44 |
| A Pair of Left Feet | Oak Hall to Crown Post | 34, 446 → 144, 236 |
| Six Seats for Seven | Glider to The Upside Down | 38, 544 → 86, 602 |

Walk up to the Crown Post chute from the south. Watch a sealed letter leave the slot. A second player near the sorter in Oak Hall can watch it arrive. Wait by the chute and check that standing still does not dispatch another letter.

The downhill mail chute at **144, 235** always returns to Oak Hall at **34, 447**. Only the uphill ride requires Brisk’s quest.

</details>

### Local weather and performance

Use a local playtest with `previewClock=1` in the session URL. At **27, 116** beside the mill, set **Time of day** to noon and use **Weather** to compare the same view.

- **Clear** should show the open wooden wheel and spray around a stationary axle. **Sunrays** should add shifting shafts in daylight. At midnight they should disappear.
- **Cloudy** cools the scene and softens shadows. **Rain** should show streaks and larger drops even at night. **Snow** should drift at different speeds. Reduced motion suppresses moving precipitation.
- Enter Pike’s workshop at **33, 113**. The room should stay dry and free of sunbeams. **Default weather** should show **Sheltered** inside.
- Back outside, select **Default weather** and hold noon. Each phase lasts 5 minutes 36 seconds to 12 minutes, including a 20-second fade. The full 56-minute cycle runs through clear, sunrays, clouds, rain, clouds and snow. You can join at any point in the cycle. **Resume clock** releases the time slider. Select default weather separately to clear a preset.
- Watch the green FPS counter while walking the bridge from **86, 121** toward the return arch. Stop short of **86, 134**. Where available, switch between **WebGL2** and **Canvas** and repeat at the same time and weather.

For a night performance check, walk north and south past the mushrooms at **34, 36** in Briarberry Covert. Repeat at **151, 75** and cross the bridge into Kingfisher Reach. Use clear weather at noon, dusk and 22:00. Check for pauses during continuous movement and again a second after entering the next scene. The grass above the river should match the forest floor right up to the water, with ripples still visible between the reeds.

| Briarberry Covert | The Heron Steps |
| --- | --- |
| ![Glowing mushrooms beside the path](images/burrwood-mooncaps.png) | ![Riverbank at the north end of the bridge](images/burrwood-bridge-night.png) |

## Compare the Burrwood renderers locally

After installing the game dependencies, run these commands from the repository root.

```sh
node bin/build-client.js
node bin/check-client-assets.js client-build
node bin/local-burrwood-webgpu.js
```

Open [the campfire](http://127.0.0.1:18993/native/campfire?sky=night), [Village lights](http://127.0.0.1:18993/native/lamps?sky=night) or [Sundew Mere](http://127.0.0.1:18993/native/mere?sky=night&art=original) in a browser with WebGPU. The default port is 18993. Set `BURRWOOD_WEBGPU_PORT` to change it. Use one playtest tab at a time because the locations use the same local avatar.

- Press **G** to swap between WebGPU and the original renderer at the same camera position. The badge shows the backend that drew the frame. The original combines Canvas 2D layers with WebGL2 when available.
- **Main artwork** uses the shipped landscape shaders on both renderers. **Original art** uses the authored tiles and sprites on both. Changing the location starts a fresh local session. Changing the artwork or weather keeps you in place.
- Choose **Benchmark** and stand still. Each backend gets a one-second warm-up and four seconds of samples. Worker time includes preparing and submitting a frame. GPU completion can happen later. Frame p95 is the 95th percentile of intervals between completed worker draws. The game caps rendering at 60 FPS.

The comparison controls are local to `/native/` in Burrwood. Ordinary play [prefers WebGPU on every map](world-renderer.md). Both modes use the same game simulation, assets and HTML interface. WebGPU draws the world directly, including actors, lights, weather and in-world labels. Asset loading can still use Canvas 2D for one-time metadata. The older `/gpu/` route previews the landscape on the original renderer.

### Flowering plums

Visit [Trout Run](http://127.0.0.1:18993/world/plumrun), [Stump Square](http://127.0.0.1:18993/world/plum), [Briarberry Covert](http://127.0.0.1:18993/world/plumpond) or [Seven Falls](http://127.0.0.1:18993/world/plumfalls). Walk near a trunk to shake loose petals. Watch the hollows for a shy pair of eyes. Switch **Main artwork** to **Original art** to compare the underlying map stamps.

The WebGPU landscape selects complete Crown stamps by their bottom middle tile. The root coordinates seed each tree's limbs, flowers, colour and movement. Keep collision and shadows on the original stamp. Run `node --test bin/burrwood-plum.test.mjs` to check the generator and placement against the shipped map.

### Plum Forest

In Stump Square, cross the wooden bridge south of the striped balloon. Follow the road southwest. South of the glowing teal portal, take the [dirt path between the flowering plums](http://127.0.0.1:18993/world/plumgate). Walk straight through to [Plum Forest](http://127.0.0.1:18993/world/plumforest). The path north of the pond takes you back. Both approaches have checkpoints.

For **A Pocketful of Plums**, find [Petal](http://127.0.0.1:18993/world/plumpetal), the rabbit north of the balloon in Stump Square. Ask about her folded ear. The Journal tracks each dormouse separately. Use **E** or tap beside a dormouse to call it. Your new companions follow your footsteps around the pond. Bring all three to the leaf nest in the clearing south of the pond, tuck them in and tell Petal. After that, visit the nest whenever you want company on a walk. Your companions head home automatically when you leave the forest.

The forest has fourteen wildlife spots. Look for fox kits, butterflies, robins, hedgehogs, frogs, otters, ducks and sky jays for the wildlife album. The three [dormice and their nest](../art/burrwood/dormice.pxa) have their own [Journal illustration](../art/journal/dormice.pxa). The local Toolbox includes five **Side stories** starting points for Petal, the trail, the nest, the trip home and a return visit.

You can also visit without the quest. Pick Plumheart on the paths around the [pond](http://127.0.0.1:18993/world/plumpool) and catch Petalfin with a level 1 rod. Both ingredients are exclusive to this forest. Combine them in either order at a Burrwood kettle and finish with Woodmint from Stump Square to bottle Plum Blossom Tea.

In scene 991 the two plum Crown stamps (first GIDs 484 and 489) grow flowering trees in WebGPU. Keep a complete 5 × 6 stamp with a blocked root. The other Crown stamps keep their green foliage.

## Editing the world

The [Tiled source](../tools/maps/tmx/burrwood.tmx) has 172 × 968 cells of 16 × 16 pixels. The forest occupies rows 0–159, the canopy 160–259, the tunnels 260–359, the waters 360–419, and the six rooms 420–499. The Flying Yard, Sundew Mere and Seven Falls share rows 500–575. The Upside Down roost occupies rows 576–619. The four connected hunting caverns share rows 620–731. The Long Table and Under the Table share rows 732–791. Lost Post and Dewmill share rows 792–851. Amethyst Choir and The Letterwood share rows 852–911. Lavaland occupies columns 0–85 of rows 912–967 and Plum Forest occupies columns 86–171 of the same rows. The transparent collision tile is GID 120. Keep trigger, landing and waypoint cells open.

The [Cinder Orchard terrain](../art/burrwood/light-nights/lava/terrain.pxa) has 96 tiles. Export the 8 × 12 sheet at 1×. Place each pair of rows side by side, left to right, to make a 16 × 6 block starting at atlas tile **48, 201** (GID **12913**). Use **Ground** for the base and **Fringe** for banks, shadows and reflected heat. Block lava, rock and plant bases on **Collision**. Keep the three tiles across each copper deck open. Rebuild both Burrwood map exports after changing the TMX and check both lift landings on foot.

The [Pixel Studio gorge](../art/burrwood/light-nights/lava/gorge.pxa) spans the entire 86 × 56 tile scene. Its three layers carry the molten surface, basalt banks and six bridge decks. After reshaping the river or moving a crossing in Tiled, align those layers to the new collision edge. Export at 1× with transparency to [gorge.png](../client/img/burrwood/light-nights/gorge.png). The game draws it at tile **0, 912** in daylight and at night.

The [Cinder Orchard plants](../art/burrwood/cinder-botanicals.pxa) have four 24 × 24 poses per row, playing at four frames per second. Export all four rows to `cinder-botanicals.png` in the [garden atlas directory](../client/img/burrwood/light-nights/). The last field in each animated crop is the frame count. Keep the roots on blocked basalt margins. They are decorative and never cover a casting tile.

The [lava renderer](../client/js/burrwood-lava-worker.js) measures distance to the banks using the eight molten palette colours. Reserve these colours for lava. The current fades close to solid pixels and the outer two pixels stay fixed. Export the [bubble sheet](../art/burrwood/light-nights/lava/boil.pxa) to [boil.png](../client/img/burrwood/light-nights/boil.png) at 1×. Each row has ten 20 × 20 frames anchored at **10, 12**. The first row needs twelve pixels of clearance and the second needs nine. Check both at the bridge at **44, 950**. Reduced motion or turning off ambience leaves the painted river still.

Keep the [area map](../client/img/common/miniMap_burrwood.png) aligned with the full map at six pixels per tile, including Plum Forest east of Lavaland. The current image is 1032 × 5808 pixels. Render the terrain, gorge, permanent plants and lifts, then press **M** at each landing to check the scene boundaries and player marker.

For terrain edits, copy the border on **both** sides of a seam. The **Loam** layer blends adjacent vegetation and stone. **Worn edges** has the footpath margins, **Tideline** has the banks and glints, and **Fringe** adds board edges, contact shadows and cave rims. Include a one-cell margin around turns so the diagonal joins come along. Keep the water GIDs beneath the overlays for the water renderer. Do not cover the animated cells at Seven Falls with a second ripple.

The [Burrwood terrain scene](../server/world-definitions/burrwood-cliff.js) positions three single-frame Pixel Studio projects. Export each at 1× with transparency to the same basename in [client/img/burrwood](../client/img/burrwood/). For the two banks, also export just the hidden snow layer at the same size with the suffix `-snow.png`. Keep the canvas margins intact so the snow and terrain line up.

| Artwork | Top left tile | Walkability | Local preview |
| --- | --- | --- | --- |
| [Flying Yard cliff](../art/burrwood/flying-yard-cliff.pxa) | 16, 502 | Block columns 17–26 on rows 505–507. Leave the eastern steps open. The server checks the launch strip and deep water at the landing. | [Dive](http://127.0.0.1:18993/play/dive?sky=day) |
| [The Heron Steps](../art/burrwood/heron-steps.pxa) | 97, 43 | Keep the five-tile trail at columns 101–105 clear through both landings. Block only the sandstone shoulders. | [Steps](http://127.0.0.1:18993/play/steps?sky=day) |
| [The Upside Down roots](../art/burrwood/upside-down-roots.pxa) | 74, 607 | The hanging roots occupy the sky below the existing grass edge. Keep the island boundary unchanged. | [Roots](http://127.0.0.1:18993/play/roots?sky=day) |

Use `?sky=night` to check the same locations after dark. The dive uses an existing `walk_down` frame and the water renderer for immersion. The splash and ripples are drawn at runtime.

The [boardwalk sheet](../art/burrwood/boardwalk-edges.pxa) has three rows at atlas **32, 147** and a fourth at **6, 161**. Use the wet or dry trim on **Fringe** and space the posts on **Rails** several planks apart. Copy the adjoining water shadow with each bevel. The water renderer reads the top tile, so preserve the local shadow variant where two water surfaces overlap. Both this sheet and the mill hatches list their export alpha values in the source.

The [forest crossings](../art/burrwood/forest-crossings.pxa) start at atlas **0, 174**. Each irregular span is a separate Pixel Studio part. The **Approaches** layer also holds shared sills, bank edges and shadow corners. Keep the 16 px grid aligned, apply the export alpha values in the source, and keep the original water and collision tiles under the cut corners. Check both landings at walking speed after moving a span.

The [fishing pier](../art/burrwood/fishing-pier.pxa) starts at atlas **31, 31**. Stamp its four columns and two rows on **Fishing docks**, directly above each fishing area. At Seven Falls, repeat the second column once to span the wider landing. Keep the cork and posts on the sides so a cast from the middle stays visible.

For trees, use a full **5 × 6** selection on **Back grove** or a free **Trees** layer in front of it. Keep the whole stamp inside one scene. Start with the northernmost trees and use a later layer for overlapping trees closer to the player. Keep ferns and loose decorations clear of trunks, piers and building entrances. The Tiled `v` property draws the canopy, sign boards and top of the arch over players. Use `c` on the separate collision layer at the base. Keep the centre of the arch open from **86, 132** through **86, 134**.

The [Pixel Studio source](../art/burrwood/stump-square.pxa) contains the twelve tree variants, postern, signs, fern, carts and bread basket. Export at 1× and place each part in its matching atlas rectangle. Keep contact shadows translucent so they stay out of the height bake.

The [millrace barrels](../art/burrwood/mill-barrels.pxa) are three original 32 × 32 stamps. Render the 96 × 32 Pixel Studio strip at 1× and place it at atlas pixel **576, 2400**. From left to right, the empty barrel, returned echo and gin start at GIDs **9637, 9639, 9641**.

Use material-coloured edges for plants, bark and cave fungi, rather than a continuous dark ink outline. Keep the underside and contact edge darker so the props stay legible on a busy surface. For crafted items such as the gear crate, retain selective dark boundaries where they separate the rim, face and base. Do not add a second painted ground shadow when a height proxy already casts one.

The [native atlas](../client/img/1/tilesheet_burrwood.png) is 64 tiles across. The table gives **one-based GIDs** for the top left of each stamp. Select a rectangle across rows in Tiled. Each vertical step adds 64. Use nearest-neighbour scaling for the 2× and 3× sheets.

| Stamp | First GID | Size in tiles |
| --- | --- | --- |
| Ground materials | 1–119 | 7 variants per material, wrapping at column 64 |
| Oaks and maples | 121, then 449–499 in steps of 5 | 5 × 6 |
| Rye Bakery, meadow, gold and teal cottages | 2711, 504, 840, 847 | 7 × 5 each |
| Oak Hall and The Long Table | 9428, 5232 | 13 × 11 and 9 × 7 |
| Return arch | 867 | 5 × 5 |
| Red, green, purple and gold caps | 872, 876, 880, 884 | 4 × 4 |
| Cider, drying rack and shelf | 888, 891, 894 | 3 × 3 |
| Desk, direction sign, ladder and lift | 1409, 1412, 1415, 1418 | 3 × 3 |
| Brass and green valves | 1424, 2030 | 3 × 3 |
| Flowering shrubs | 1427, 1429, 1431, 1433, 1435, 1437 | 2 × 2 each |
| Ripples, flame, pennant and glowing caps | 1679, 1683, 1687, 1691 | 4 frames each |
| Water lilies | 1899–1902 | 1 × 1 each |
| Roadside ferns | 1903, 1905, 1907, 1909, 1911, 1913 | 2 × 2 each |
| Apple, parcel and bread wagons | 1989, 2020, 2033 | 4 × 3 |
| Bunting, workshop and mill | 1993, 2000, 2009 | 7 × 2, 9 × 7, 7 × 8 |
| Pier and pressure station | 2016, 2497 | 4 × 2, 4 × 3 |
| Bread basket and soup counter | 2024, 2027 | 3 × 3 |
| Fluorite and malachite | 2037, 2040 | 3 × 3 |
| Postbox and potted fern | 2503, 2505 | 2 × 3 |
| Sorting drawers and mail tower | 2507, 2526 | 7 × 5, 6 × 8 |
| Mail and orchard signs | 2520, 2523 | 3 × 3 |
| Letter kites and telescope | 3027, 3310 | 6 × 7, 4 × 4 |
| Glider and windsock | 3521, 3538 | 17 × 11, 3 × 4 |
| Seven Falls | 4225 | 19 × 14 |
| Bat nursery | 5121 | 19 × 11 |
| Flight basket and sail loft | 5140, 5151 | 7 × 8, 11 × 9 |
| Cattails and thread rack | 5162, 5165 | 3 × 3 |
| Pie lift | 5532 | 3 × 3 |

### Terrain and foliage in Pixel Studio

Draw at 1× on a 16-pixel grid. Replace the entire destination rectangle, including transparent pixels. In the table below each row of a ground sheet holds seven 16 × 16 variants. Count GIDs across the atlas row break for the moss strip starting at 64. Leave the sky key, chasm and boardwalk at 43–56 and 92–98 intact.

| Source | Destination in the native atlas |
| --- | --- |
| [Meadow](../art/burrwood/meadow.pxa) | Rows start at GIDs 1, 8 and 113 |
| [Trails](../art/burrwood/trails.pxa) | Rows start at 15, 22 and 29 |
| [Pond water](../art/burrwood/pond-water.pxa) | Rows start at 36 and 106 |
| [Caverns](../art/burrwood/caverns.pxa) | Rows start at 57, 64 and 71 |
| [Cellars](../art/burrwood/cellars.pxa) | Rows start at 78, 85 and 99 |
| [Banks and borders](../art/burrwood/banks-and-borders.pxa) | Copy the top 1024 × 800 pixels to GID 5825 and the first 240 × 16 pixels of the last row to 5170 |
| [Stump Square](../art/burrwood/stump-square.pxa) | Read the first three rows of four 80 × 96 trees left to right. Start at 121, then 449 through 499 in steps of five. Convert shadow keys `#171831`, `#181932` and `#191a33` to `#171831` at alpha 34, 54 and 87 respectively |
| [Toadstools](../art/burrwood/toadstools.pxa) | 256 × 64 at 872. Set `#15122c` to alpha 127 |
| [Flowering shrubs](../art/burrwood/flowering-shrubs.pxa) | 192 × 32 at 1427. Set `#171831` to alpha 74 |
| [Ripples](../art/burrwood/ripples.pxa) | Four 16 × 16 frames at 1679, 240 ms each, no spacing |
| [Water lilies](../art/burrwood/water-lilies.pxa) | 64 × 16 at 1899 |
| [Cattails](../art/burrwood/cattails.pxa) | 48 × 48 at 5162 |

On the **Tideline** layer, fill grass and sand all the way to the clay edge when painting over water. Keep the open water transparent so ripples can move underneath. The [snow mask](../client/js/scenery-snow-worker.js) uses the waterline palette to distinguish banks from other trims. Check the bends at **128, 76**, **130, 75** and **132, 74** in both Clear and Snow after changing these colors.

[Seven Falls](../art/burrwood/seven-falls.pxa) has four 304 × 224 frames at 172 ms. Copy the full first frame to GID 4225. For each local tile `(x, y)`, look up `gid = 4225 + x + 64 * y` in the client map's `animated` table. Only cells with `slideAmount` 256 have space for more frames. For those cells copy the same tile from frames 1–3 to `gid + 16 * frame`. Whole-frame pastes would overwrite the static columns.

### Pixel Studio exports

The [River Road index](../art/burrwood/river-road/index.csv) lists the 48 prop projects and their atlas origins. Export four 32 × 32 poses horizontally at 1× with no padding. Stamp only the first 2 × 2 tiles on the **River Road** layer. The four cells advance by 32 pixels at the same interval. Keep the top row high and the base solid on land. The bottle and boat sit on existing water. The separate FallenOak and Kindling stamps replace GIDs 1985 and 4013. Keep Kindling in Furnishings in sync.

The softened FallenOak, Fungi and GearCrate use their existing source projects and atlas rectangles. Fungi (GID 10889) keeps its 495 ms frames; GearCrate (GID 10401) keeps its 452 ms frames. Preserve every frame’s native alpha silhouette. For the potted fern (GID 2505), only replace the opaque body from the Stump Square `Fern` part at offset (1, 14) in its 32 × 48 stamp; retain its existing translucent contact pixels. Re-export the same rectangles at 2× and 3× with nearest-neighbour scaling. See the [native in-game comparison](../art/burrwood/previews/Tile-polish-before-after.png).

The same palette-aware treatment applies to the four [woodland parasols](../art/burrwood/toadstools.pxa) (GIDs 872, 876, 880, 884), the [mineral veins](../art/burrwood/mineral-veins.pxa) (2037, 2040), and the three Stump Square `Square`, `EastPost` and `Orchard` parts (1412, 2520, 2523). Place each 33 × 44 direction sign part at offset (7, 2) inside its 48 × 48 stamp; only update the existing opaque pixels, retaining the already-trimmed edges and contact shadow. The Furnishings `BayTree` (3707) keeps the original shadow and changes only the planter outline. The existing [postbox](../art/burrwood/postbox.pxa) (2503, 32 × 48) and [cider barrels](../art/burrwood/cider-barrels.pxa) (888, 48 × 48) now have editable native Pixel Studio projects. For both, export `#15122c` at alpha 120 and `#151022` at alpha 104; the source layers keep those original contact pixels separate. Keep the red mail icon, wood arrows and metal barrel bands legible rather than removing all dark accents. See the [natural props](../art/burrwood/previews/Tile-polish-natural-before-after.png), [village props](../art/burrwood/previews/Tile-polish-village-before-after.png) and [12 native stamps](../art/burrwood/previews/Tile-polish-expanded-native.png) before/after.

Export both frames of [Trial runs](../art/burrwood/river-road/TrialRuns.pxa) and [Minnow’s drawings](../art/burrwood/river-road/MinnowsDrawings.pxa) separately at 1× to `client/img/parallax`. Their filenames are `burrwood-gust.png`, `burrwood-eddy.png`, `burrwood-swim.png` and `burrwood-sail.png`, respectively.

Burrwood NPCs, including [Iris](../art/burrwood/iris.pxa), [Pike](../art/burrwood/pike.pxa), [Bobbin](../art/burrwood/bobbin.pxa) and the roaming animals, use 128 × 192 sheets. Export four 32 × 32 frames per row in this order — `idle_down`, `idle_up`, `idle_right`, `walk_down`, `walk_up`, `walk_right`. Keep the front-facing idle first for portraits. The client mirrors the right-facing rows for leftward movement. Keep the sprite definitions in `client/sprites` and the entity registry in sync.

The [robin](../art/burrwood/robin.pxa) and [hedgehog](../art/burrwood/hedgehog.pxa) use twelve 24 × 24 frames in one row. Leave space around the wildlife for a hop or scurry. If you replace an animated subject’s sprite sheet, update its target in Iris’s quest so every placement of the same artwork still counts.

The [reed frog](../art/burrwood/reed-frog.pxa) and [glowcap snail](../art/burrwood/glow-snail.pxa) use 64 × 32 frames, the [fox kit](../art/burrwood/fox-kit.pxa) 80 × 32, the [river otter](../art/burrwood/river-otter.pxa) 112 × 32 and the [sky jay](../art/burrwood/sky-jay.pxa) 96 × 48. Export each 144-frame loop as a 12 × 12 grid at 1× without padding. Each frame includes room for the whole route. A 1 × 2 placement anchors the feet at the bottom of the first tile. Keep reactions and hazards off. Use the first pose for the matching Journal portrait in `client/img/quest-photos/BURR_PHOTOS/` and leave both versions outline-free.

Export without preview gaps. For atlas stamps, copy only the matching rectangle into the native sheet before updating the 2× and 3× copies. Keep the following editable sources in sync with their runtime images.

- [Roadside ferns](../art/burrwood/roadside-ferns.pxa) contain six 32 × 32 stamps in one row. Set palette entries 0 and 1 to alpha 54 and 96 on export for translucent ground shade. [Waymarker](../art/burrwood/waymarker.pxa) uses four 16 × 16 frames left to right at GIDs 1687–1690, 180 ms each.
- [Pie lift](../art/burrwood/pie-lift.pxa) uses the **Workshop** layer. Align the bottom middle tile with the trigger at both ends. Leave that cell walkable.
- [Toothmark mill](../art/burrwood/toothmark-mill.pxa) is the fixed 112 × 128 building. Export the [waterwheel](../art/burrwood/toothmark-wheel.pxa) separately as 24 frames of 96 × 88 in six columns. Update the **Toothmark waterwheel** FX sprite in the [scene document](../tools/worlds/burrwood.json). Keep its 3 × 3 region at **22, 117**, scale **1**, 12 fps. Keep foreground tiles clear of the rotating wheel.
- The [Crust Thief](../art/burrwood/crust-thief.pxa) and [Sump Beetle](../art/burrwood/sump-beetle.pxa) each use four 48 × 48 frames per row. Keep the ten animation rows in the order specified by the [Crust Thief](../client/sprites/burrwood_crustthief.json) and [Sump Beetle](../client/sprites/burrwood_sumpbeetle.json) sprite definitions. Export the [Bramble tart](../art/burrwood/bramble-tart.pxa) and [Fizzcap cordial](../art/burrwood/fizzcap-cordial.pxa) as single 16 × 16 icons. Update all three image scales for characters and items.

All ten [windsocks](../art/burrwood/windsock.pxa) share a twelve-frame animation. Export the upper 48 × 32 strip at pixel **272, 880**. GIDs 3539, 3540, 3603 and 3604 advance 48 pixels every 156 ms. Keep the stationary mast and binding above the player through GIDs 3666 and 3667. Only the bottom left tile blocks movement.

Move the [propeller](../art/burrwood/propeller.pxa) FX with the glider. Export the sixteen 48 × 48 frames in one row. The hub stays at the same point in every frame. The bottom of the sprite sits at the centre of its placement rectangle. For the propeller, place a 3 × 4 region at **37, 542** with scale **1.625**. Keep the tiles behind the rotating blades on the ground layer. The mother bat’s face uses the overhead layer. Set `renderAbove` on the blinking eye sprite so it stays visible over the face. The falls use four frames at 172 ms with a 16-tile horizontal stride. The first three columns are static.

[Tansy](../art/burrwood/tansy.pxa), [Purl](../art/burrwood/purl.pxa) and [Fenn](../art/burrwood/fenn.pxa) use the same NPC layout. Their [daily routines and conversations](../server/npc-behaviors/burrwood.json) load alongside the quest NPCs. [Rust Mite](../art/burrwood/rustmite.pxa) and [Bogbloom](../art/burrwood/bogbloom.pxa) use the Sump Beetle layout. [Mallow’s warrant](../art/burrwood/writ.pxa), [brass washer](../art/burrwood/washer.pxa) and [tide gear](../art/burrwood/ratchet.pxa) each use one 16 × 16 frame. Export the three scales to the matching sprite IDs in the [entity registry](../shared/js/mapmakerentities.json).

[Acorn Skipper](../art/burrwood/skipper.pxa), [Post Moth](../art/burrwood/postmoth.pxa), [Gale Moth](../art/burrwood/galemoth.pxa), [Sluice Snapper](../art/burrwood/snapper.pxa), [Fiddlefrond](../art/burrwood/fiddlefrond.pxa), [Thornbuck](../art/burrwood/thornbuck.pxa) and [Hollow Guard](../art/burrwood/hollowguard.pxa) use the same ten animation rows. Each has four frames per row.

The copper lift leads to [Lanternwings](../art/burrwood/lanternwing.pxa), [Quartzbacks](../art/burrwood/quartzback.pxa) and the [Kiln King](../art/burrwood/kilnking.pxa). The [Kilnheart Tea](../art/burrwood/kilntea.pxa) icon marks the final party reward.

The [Willow Rod](../art/burrwood/willowrod.pxa) has nine 48 × 48 rows in [casting order](../client/sprites/burrwood_willowrod.json). Export the [inventory icon](../art/burrwood/willowrod-icon.pxa) as one frame and the [painted cork](../art/burrwood/willow-float.pxa) as a two-frame strip. Both use 16 × 16 frames.

The [resident sprites](../art/burrwood/) use their lowercase names as filenames. The [honey](../art/burrwood/honey.pxa), [resin](../art/burrwood/resin.pxa) and [pepperseed](../art/burrwood/pepper.pxa) icons each use one 16 × 16 frame. [Quest giver dialogue](../server/js/dialogue/burrwood.js) runs between hand-ins. The [authored trees and cinematics](../tools/worlds/burrwood.json) handle the neighbours and both homecomings.

### Interior tiles

The six rooms share a base set of furniture, wall hangings and small props in [Furnishings](../art/burrwood/furnishings.pxa). [Woodwork](../art/burrwood/woodwork.pxa) holds the three woven rugs, the doormat, beams, corner leaves and flour tracks. Export the interior sheets at 1× with transparent backgrounds. Use alpha 120 for `#15122c` and 85 for `#151022` to keep the contact shadows soft.

Copy these rectangles into the native atlas, using zero-based tile coordinates throughout. The three 9 × 9 rugs share a strip split across two rows of stamps.

| Source | From (x, y) | Size in tiles | Atlas (x, y) |
| --- | --- | --- | --- |
| Furnishings | 0, 0 | 44 × 9 | 20, 57 |
| Woodwork · upper five rows of rugs | 0, 0 | 27 × 5 | 0, 2 |
| Woodwork · lower four rows of rugs | 0, 5 | 27 × 4 | 27, 2 |
| Woodwork · trim and details | 0, 9 | 28 × 4 | 36, 43 |

Apply [Stump Square interiors](../art/burrwood/stump-square-rooms.pxa) **after** the base furniture and clubhouse sheets. Replace each rectangle including transparent pixels, except for the window trim. The Dry Sock Inn shares the hearth and the Feather Archive shares the sorting clock.

| Piece | From (x, y) | Size in tiles | Atlas (x, y) |
| --- | --- | --- | --- |
| Rye oven | 0, 0 | 4 × 5 | 25, 57 |
| Bread rack | 4, 0 | 4 × 5 | 54, 57 |
| Dispatch cabinet | 8, 0 | 4 × 5 | 44, 57 |
| Sorting clock | 12, 0 | 7 × 5 | 10, 39 |
| Hearth | 19, 0 | 5 × 5 | 20, 57 |
| Acorn standard | 24, 0 | 3 × 4 | 47, 62 |
| Pie stand | 0, 5 | 4 × 3 | 29, 62 |
| Supper table | 4, 5 | 18 × 4 | 39, 17 |
| Bay window trim · overlay on Library window, preserve `#76c8eb` | 22, 5 | 6 × 5 | 58, 32 |

In Tiled, keep **Joinery** and **Rug details** below the desks and stairs. **Furnishings** and **Room details** hold the furniture and props. The brass lamps carry their own glow. When moving a solid item, move its footprint on **Collision** too. Keep every landing clear, including the southeast corner of Oak Hall and the east side of the cellar well.

The [placed PixelFX](../tools/worlds/burrwood.json) supply ten indoor `fire/candle` decorations and three fires. Leave the openings clear in the furniture artwork. Export [Hearth fire](../art/burrwood/hearth.pxa) as 30 frames of 32 × 32 in one row without spacing. Use the same custom PixelFX sheet at 15 fps in the Dry Sock Inn and The Long Table (scale 1) and Rye Bakery (scale 0.8125). Keep **Render above** enabled for the rising embers.

When moving a fireplace, oven, workbench or book stack, move its effects and matching Tiled lights with it. Keep the PixelFX regions centred on the candle dishes or just below the coals. Place the matching lights 12 pixels above each effect anchor and use the `fire` animation. Keep tiles behind the candle flames on the ground layer so the effects remain visible.

### Pike’s Workshop and the mill landing

The [roof and side bays](../art/burrwood/pike-roof.pxa) dress the shared workshop façade at **26, 107**. The [landing](../art/burrwood/pike-yard.pxa) starts at **24, 112**. Keep the existing waterwheel FX clear, the winch on the deck and the path through the front door walkable. Inside, keep the [bench fittings and stock](../art/burrwood/pike-joinery.pxa) aligned with the candle and leave the millrace return at **38, 478** visible.

Export each sheet at 1× with transparency. Set the alpha of `#151022`, `#15122c`, `#311c36` and `#402336` to 70, 120, 40 and 165 respectively. Copy the following rectangles in zero-based tile coordinates.

| Source | From (x, y) | Size in tiles | Atlas (x, y) |
| --- | --- | --- | --- |
| Roof and side bays | 0, 0 | 16 × 7 | 32, 152 |
| Landing | 0, 0 | 19 × 8 | 0, 150 |
| Bench fittings and stock | 0, 0 | 16 × 10 | 48, 152 |
| Bench fittings and stock | 0, 10 | 16 × 2 | 32, 159 |
| [Lift fittings](../art/burrwood/pike-lift.pxa) | 0, 0 | 6 × 2 | 42, 150 |
| [Mill hatches](../art/burrwood/mill-hatches.pxa) | 0, 0 | 9 × 3 | 53, 147 |

Place the three lift stamps on **Room details**. The first two columns fit the vise at **18, 476**, the third holds the bell at **48, 470** and the last three attach the mooring cleat at **12, 115**. Keep the rope above the bench.

Centre the closed 3 × 3 hatch on each door at **39, 478** and **19, 116** on **Room details**. Leave the top row clear for the lid. The mill renderer swaps in the second stamp as each player unlocks that route. Place the third stamp on **Landmarks** centred at **50, 484** for the climb back to the workshop.

### Clubhouse artwork

Use the [clubhouse sources](../art/burrwood/long-table) at 1×. The table uses zero-based tile positions within each Pixel Studio sheet and the shared atlas. Set the shadow colour `#151022` to alpha 100. Keep `#76c8eb` opaque in the artwork. The renderer cuts it out at runtime, so the two bay windows and the glasshouse windows must replace the ground tiles underneath.

| Sheet | Piece | Source (x, y) | Size | Atlas (x, y) |
| --- | --- | --- | --- | --- |
| Supper | Table | 0, 0 | 18 × 4 | 39, 17 |
| Supper | Stool | 0, 4 | 1 × 1 | 57, 17 |
| Supper | RedSeat | 1, 4 | 1 × 1 | 58, 17 |
| Supper | Runner | 18, 0 | 5 × 2 | 59, 17 |
| Supper | Stairs | 18, 2 | 3 × 3 | 0, 18 |
| Supper | Arms | 21, 2 | 2 × 2 | 3, 18 |
| Library | Window | 0, 0 | 6 × 5 | 58, 32 |
| Library | Pillar | 6, 0 | 2 × 5 | 0, 33 |
| Library | Ladder | 8, 0 | 3 × 5 | 8, 33 |
| Library | Sash | 11, 0 | 5 × 3 | 5, 18 |
| Library | Bloom | 16, 0 | 6 × 4 | 10, 18 |
| Library | Sofa | 0, 5 | 6 × 4 | 2, 34 |
| Library | Throw | 6, 5 | 9 × 3 | 31, 34 |
| Library | Fern | 15, 5 | 3 × 4 | 16, 18 |
| Library | Orb | 19, 5 | 2 × 4 | 19, 18 |
| Root-lantern | RootLight | 0, 0 | 4 × 4 | 34, 18 |
| Pastimes | Cards | 0, 1 | 5 × 3 | 57, 19 |
| Pastimes | Knitting | 5, 1 | 4 × 3 | 11, 33 |
| Pastimes | Herbs | 9, 0 | 6 × 4 | 40, 34 |
| Pastimes | Stars | 15, 0 | 4 × 4 | 46, 34 |
| Library | Plaid | 22, 0 | 6 × 4 | 50, 34 |
| Library | Heather | 22, 5 | 3 × 4 | 56, 37 |
| Library | Marigold | 25, 5 | 3 × 4 | 59, 37 |
| Exteriors | OakHall | 9, 0 | 13 × 11 | 19, 147 |
| Exteriors | Clubhouse | 0, 4 | 9 × 7 | 47, 81 |
| Relics | PostOak | 0, 0 | 4 × 5 | 44, 38 |
| Relics | Stele | 4, 0 | 3 × 4 | 48, 38 |
| Relics | Wheel | 7, 0 | 3 × 4 | 51, 38 |
| Relics | Glowfern | 10, 0 | 3 × 4 | 0, 42 |
| Relics | Mailbag | 13, 0 | 3 × 4 | 3, 42 |
| Relics | Medals | 4, 4 | 12 × 1 | 38, 21 |

Keep eight foreground placements along the eaves. To change the forest view, export the four Canopy frames individually at 384 × 192 pixels. The two background images scroll at different speeds behind the windows. The oak and lilac images use the same anchors with independent sway. Export Velvet-Matriarch as ten rows of four 80 × 80 frames. Use nearest-neighbour scaling for the 2× and 3× sheets.

### Dungeon artwork

Export [Ledges.pxa](../art/burrwood/long-table/Ledges.pxa) as ten strips of 16 tiles. The first strip of each pair holds floors, walls, cliffs and contact shadows. Keep the two shadow tiles clear of the parallax cutout palette. Keep the cliff ends transparent where the chasm shows through. The second holds the four mosaic quarters, bridges and trim. Copy each strip separately into the atlas.

| Floor | Source rows | First strip (x, y) | Second strip (x, y) |
| --- | --- | --- | --- |
| Under the Table | 0, 1 | 30, 23 | 46, 23 |
| Lost Post | 2, 3 | 18, 24 | 34, 24 |
| Dewmill | 4, 5 | 0, 30 | 16, 30 |
| Amethyst Choir | 6, 7 | 0, 38 | 48, 42 |
| The Letterwood | 8, 9 | 6, 44 | 6, 45 |

Keep the top three rows of the fern, flowers, orb and root lantern above the player. Block only their base row. Include the tall props from [Relics.pxa](../art/burrwood/long-table/Relics.pxa) in the height profile and the inlays flat. Export the two frames of **Chasm.pxa** separately at 384 × 256 for the abyss and arches. **Rafters.pxa** supplies the bunting and pendant at 400 × 112 each. Keep the near and far layers on separate scroll factors. Export the two **Garlands.pxa** frames at 244 × 80 for the library and glasshouse.

**Mushroom-rims.pxa** supplies the two 64 × 64 cap highlights. Center them on the 4 × 4 stamps. The three **Crystal-light.pxa** frames trace the violet crystals, teal crystals and crystal ferns. Follow the alpha conversion in the source file. Keep **Slow pulse** on the placed lights so other caves keep their own lighting. The small crystal anchors are 24 pixels right and 13 down from the stamp origin, matching the existing tile glow. The crystal fern anchor is 24 right and 32 down.

Export [Unsent.pxa](../art/burrwood/long-table/Unsent.pxa) as ten rows of four 96 × 96 frames without gaps. Use nearest-neighbour scaling for 2× and 3×.

### Canopy and Oak Hall tiles

Export the following Pixel Studio sheets horizontally with no padding. Positions are zero-based tile coordinates in the 64-column atlas. The map uses only each first frame. The animated cells advance by the full width of a frame, in pixels, using Tiled’s `slideAmount` and `frames` properties.

| Source | Atlas position | Frame size in tiles | Timing |
| --- | --- | --- | --- |
| [Owl post](../art/burrwood/owl-post.pxa) | 0, 141 | 4 × 6 | 8 frames at 200 ms |
| [Cellar steps](../art/burrwood/cellar-steps.pxa) | 32, 141 | 3 × 3 | 4 frames at 250 ms |
| [Mail hatch](../art/burrwood/mail-hatch.pxa) | 44, 141 | 3 × 3 | 4 frames at 250 ms |
| [Root edges](../art/burrwood/root-edges.pxa) | 56, 141 | 6 × 1 | Static edge pieces |
| [Rookery ladder](../art/burrwood/rookery-ladder.pxa) | 32, 144 | 3 × 3 | 4 frames at 250 ms |
| [Bridge rails](../art/burrwood/bridge-rails.pxa) | 44, 144 | 18 × 3 | Copy the first 11 columns to 0, 147 for the near rail |

Bridge sections share their last post. Use the pennant variant for a decorated rear span. Keep the two upper rows of the near rail above the player and the foot of the rail solid. Retain the branches on **Clouds** and use parallax alone for cloud cover.

### Woodland avatars

[Clover the fox](../art/burrwood/avatars/clover.pxa), [Button the rabbit](../art/burrwood/avatars/button.pxa) and [Moss the dormouse](../art/burrwood/avatars/moss.pxa) are editable Pixel Studio projects. Each has a standalone player sheet alongside it. They have no account or collectible bindings.

Export the whole project as rows at 1× with transparent padding cells and zero spacing. Each 160 × 288 sheet follows [the player template](../nft_template/armorspritemap.json). For each direction (right, up, down), export attack, walk and idle in that order with 5, 4 and 2 frames. The game mirrors right for left. Keep the last opaque boot pixel at y = 27 in each 32 × 32 cell. Leave equipment and ground shadows to the game.

### Oak Hall and the lanes

The [Stump Square artwork comparison](../art/burrwood/previews/Stump-Square-before-after.png) shows the original square above the updated version. Each view pairs the three entrances with their interiors, from The Long Table on the left through Oak Hall to Rye Bakery on the right.

- Place [Exteriors.pxa](../art/burrwood/long-table/Exteriors.pxa) on the Landmarks layer with Oak Hall at **80, 105** and the clubhouse at **70, 109**. Place Rye Bakery at **95, 111**. Keep rows 114 and 115 behind the player at all three doors.
- Export [Rye Bakery and the turf cottages](../art/burrwood/stump-square-homes.pxa) at 1×. Copy the four 112 × 80 stamps from left to right to GIDs **2711, 504, 840, 847**, replacing transparent pixels too. Set `#171831` to alpha 86. Keep the panes at (17, 42) and (79, 42) in native pixels. The short cottage steps leave the ladders underneath visible. The red burrow under the Dry Sock Inn still uses GID 833.
- The workshop uses the 16 × 10 pane at (48, 83) from [the original Oak Hall](../art/burrwood/oak-hall.pxa) at (23, 52) and (105, 52). Coordinates are local to each stamp in native pixels.
- In [Garden lanes](../art/burrwood/garden-lanes.pxa), copy the 112 × 32 garland from (0, 0) to GID 1993, the twelve wildflower and ground details from (0, 32) to 1439, the four grass tiles from (128, 0) to 1915 and the eight path details from (128, 16) to 1891. Replace the full rectangles including transparent pixels.
- [Honey window](../art/burrwood/honey-window.pxa) supplies the [window glow](../client/img/lighting/burrwood-window.png). On export set the eight palette entries’ alpha values to 8, 17, 29, 44, 61, 124, 224 and 255 in order. Tile glows follow the window and garland artwork. Keep the two placed brass lights aligned with the lanterns on Oak Hall. Check the square at **86, 116** with clear weather after sunset.

### Main entrances

The [town postern](../art/burrwood/town-postern.pxa) has six 80 × 96 frames. The path crosses the sill at **38, 213** and fades into Town’s grass. Keep the two canopy rows above the player and the meadow below the player. Leave the entrance and return tile walkable.

Pack these rectangles into Main’s native atlas. Coordinates are in pixels within each frame. Both animated strips advance every 160 ms so the falling leaf crosses the tile boundary.

| Artwork | Source (x, y) | Size | First GID | Frames |
|---|---|---|---|---|
| Arch | 16, 0 | 48 × 64 | 3241 | All six, side by side |
| Outer ferns | 0, 48 and 64, 48 | 16 × 16 each | 3319 and 3320 | First |
| Meadow edges | 0, 64 and 48, 64 | 32 × 16 each | 3321 and 3329 | First |
| Path and fireflies | 32, 64 | 16 × 16 | 3323 | All six, side by side |
| Scattered leaves | 16, 80 | 48 × 16 | 3342 | First |

Duckville’s Portal Room uses the same postern at **137, 481**. Use only the top 80 pixels so the trail stops before the wall. In Duckville’s native atlas, place the middle 48 × 80 of the first frame at (1488, 592). Pack the six 16 × 80 centre strips from (32, 0) side by side at (1536, 592), advancing 16 pixels every 160 ms. Place the outer 16 × 32 verges from (0, 48) and (64, 48) at (1472, 640) and (1632, 640). Keep `length=1` on the still tiles so they draw above the animated floor.

The [Looporia arch](../art/looporia/town-arch.pxa) at **33, 198** uses its existing ten-frame layout. Each 16-pixel column of the 48 × 48 frame has its own strip at y = 1568, 1616 or 1664. The orange gate at **30, 198** has a different destination. When exporting from Pixel Studio, omit the one-pixel preview gaps. Update all three scales and rebake Main’s height profile if the posts change.

### Music and scenery

Burrwood’s 36 scenes use 16 themes. The 14 loops in **The Second Post** follow the pace of each area. Crossing between scenes with the same theme keeps the music playing. The opening call from Stump Square returns in a minor key in the Letterwood.

| Track | Music ID | Scenes |
| --- | --- | --- |
| First Post | `burrwoodpostmark` | Stump Square |
| Two Hares Ahead | `burrwoodbramble` | Briarberry Covert, The Heron Steps, Plum Forest |
| Cogs and Catkins | `burrwoodcogs` | Toothmark Dam, Pike’s Workshop |
| The Willow Line | `burrwoodwillow` | Kingfisher Reach, Trout Run, Sundew Mere |
| One More Chair | `burrwoodsupper` | Rye Bakery, The Dry Sock Inn, The Long Table |
| Paper on the Wind | `burrwoodkites` | The Rookery, Kite Crossing, Crown Post |
| Catch a Thermal | `burrwoodthermal` | The Flying Yard, Seven Falls |
| Sky Beneath Our Feet | `burrwoodmirror` | The Upside Down |
| The Night Shift | `burrwoodshift` | Moleworks, Copperroot, Dewmill |
| Under the Glowcaps | `burrwoodspores` | Spore Warrens, Glowcap Basin |
| Velvet and Wax | `burrwoodvelvet` | Under the Table, Lost Post |
| Chorus in the Stone | `burrwoodprism` | Quartz Choir, Amethyst Choir |
| The Furnace Crown | `burrwoodkiln` | The Last Kiln, Lavaland |
| The Unsent | `burrwoodunsent` | The Letterwood |

To see track names, open **Settings → Audio**, select **Show music player** and save. Use the arrow to skip through the map’s tracks. The return arrow brings back the area theme. A new area theme also clears the skip. The player stays hidden during streams and scripted music.

Oak Hall and Feather Archive keep `burrwoodhearth`. The Root Cellar and The Siphon keep `burrwoodunder`. All seven earlier themes remain available in Mapmaker. Set scene music in the [world definition](../tools/worlds/burrwood.json) and append new IDs to [the client music list](../client/js/audio.js) to preserve numeric track selections.

All 36 scenes have positional ambience. The 88 sources share 15 loops, including the molten current in Lavaland. Try walking from the Stump Square post office to the river, past the paddles at Toothmark Dam, then inside Pike’s Workshop to hear the gears. In **Settings → Audio**, adjust **Ambience** independently of music and effects.

Edit sources in **Mapmaker → Ambient sounds**. The [world definition](../tools/worlds/burrwood.json) refers to [local WAV loops](../client/audio/ambient/CREDITS.md) by content hash. Story splashes use **burrwood-splash**. Use both MP3 and Ogg when updating a music track or a story sound.

The Living World renderer parts grass as you walk past it. Try **76, 127**. At a pier, stand still for a few seconds with fishing inactive to skip a stone.

Watch the glints and leaves drift east from the reed beds past the Post bridge (**81, 122**) to Kingfisher Reach (**133, 121**). The Siphon flows east into Trout Run. The Heron Steps brook, Toothmark millrace (**27, 119**) and Seven Falls outflow run south. The forest pools and Sundew Mere keep their gentle shimmer. Currents are visual and leave movement and casting unchanged.

In Mapmaker → **Water & swimming**, select the tile-based area and set **Current** to a direction or **No current**. After editing a bank, pick the topmost ripple and shoreline tiles over open water. Leave planks, reeds and tree tiles out. The narrower current areas take priority over the surrounding pools.

At **83, 549** in Sundew Mere, watch for teal shoals beneath the ripples after dusk. In Mapmaker, enable **Bioluminescent fish at night** under **Lighting & game time** for scenes with tile-based water and a day/night cycle. The glow follows the scene clock. It leaves fishing and swimming unchanged.

### Light, motion and height

All thirteen outdoor scenes follow Main’s clock. The sky and shadows change gradually at dawn from **05:00 to 07:00** and at dusk from **17:00 to 19:00**. The meadow and night garden fade into each other over about 19 real seconds, centered on **06:00** and **18:00**. Rooms and tunnels keep their own lighting. Their night crystals follow the outdoor clock.

At **34, 36** in Briarberry Covert, let the clock run from **17:55** through **18:05**, then repeat from **05:55** through **06:05**. The mushroom caps, their stems and the surrounding terrain should fade together. At The Heron Steps, walk across the bridge and check that the riverbank stays in sync with the ground. Jump directly from noon to midnight to test a cold start.

![Briarberry Covert across dusk on the top row and The Heron Steps across dawn below. Each row runs from left to right.](images/burrwood-dusk-dawn.webp)

Export [falling petals](../art/burrwood/light-nights/blossom-drift.pxa) and [rising cinders](../art/burrwood/light-nights/cinders.pxa) as transparent 384 × 224 tiles in [client/img/parallax](../client/img/parallax), with the `burrwood-` prefix. Their `-far` counterparts have separate 264 × 154 drawings. Export all four at 1×. The [world atmosphere](../tools/worlds/burrwood.json) places the nearest flecks in front of the canopy. Where there is a second layer, it moves more slowly behind the player. Keep `pixelSnap` enabled on both layers to preserve hard edges as they drift. Keep each scene within the renderer’s eight-layer limit.

Light Nights follows that clock in all 36 scenes, including sheltered rooms. Edit the [Pixel Studio sheets](../art/burrwood/light-nights) and export each at 1× to the [game artwork directory](../client/img/burrwood/light-nights). In [art.json](../client/img/burrwood/light-nights/art.json), each frame lists the crop in pixels (left, top, width, height), the light’s height above the base, its hex colour and its radius in pixels. Each placement gives the frame name and map tile coordinates. The bottom centre of the frame sits at the bottom centre of that tile. Keep the two lift bases one tile north of their travel prompts. Check the smaller lamps against a standing player and keep walking routes clear.

Main uses [silhouette profiles](../tools/maps/height_profiles/main.json) to give its buildings and trees height. Burrwood uses the same baker with [its own profile](../tools/maps/height_profiles/burrwood.json). The baker reads native pixels and writes the [height texture](../client/img/common/height-proxies/burrwood.png). The game resolves it via the proxy catalog. Bounds are source pixels. The rounded crown shape keeps the trunk narrower than the leaves. Collision and the local-light blockers are independent of this texture.

The Seven Falls body uses the first animation frame and ends above the pool. Shrubs and ferns share one profile per row of variants. The canopy and pier rails rise above the planks. Hanging garlands use `raisedAbove` and transparent padding below the flags to leave room for characters beneath them. Keep decks, distant clouds and the pool at ground height.

After changing a silhouette, run `python3 tools/maps/generate_main_height_proxies.py --map burrwood` with Pillow installed. Add `--check` to compare against the saved bake. In a local preview use **Show shadow proxies**, switch back to cast shadows and compare morning, afternoon and night. See [lighting](mapmaker-lighting.md).

The [parallax oaks](../art/burrwood/parallax-oaks.pxa) have separate roots, trunk and two overlapping crowns. In the atmosphere editor, use **Tree shadow part** on placed layers so each casts from its own height. Keep the roots on the ground, the trunk among characters and the leaves in the foreground. Pair GreenHem with GreenCrown (boughs 0 and 1), or RussetHem with RussetCrown (3 and 2). Use scale 1 for all four layers. Enable **Snap to map pixels** for the roots and trunk only so both crowns sway smoothly. With centred anchors, the roots, trunk, lower leaves and upper leaves sit 6, 42, 80 and 103 pixels above the placement point.

The [scene document](../tools/worlds/burrwood.json) places far forest and cloud layers behind the canopy bridges. The village uses moving ground shade, separate roots, trunks and foreground crowns, shafts of sunlight and passing bird shadows. The caves use distant rock, mist and luminous spores. Water, moths, mail birds, leaping trout and the mill wheel use the game's water and FX systems. Preview the moving layers while walking past a tree or crossing an exposed bridge.

The [entity definitions](../shared/js/mapmakerentities.json) contain the enemy drops, item effects and cooldowns. Keep each sprite ID aligned with its native PNG and animation rows.

Use [Quest Builder](mapmaker-quest-builder.md) with [dialogue trees](mapmaker-dialogues.md) for the recorded answers. [Quests](../tools/quests/burrwood.json), [routines](../tools/npcs/burrwood.json) and [interactions](../tools/tiles/burrwood.json) are separate authoring documents. Preserve choice IDs when editing text. Save and build both affected maps after changing a cross-map door, then start a fresh session. Run `npm run check` at the repository root.
