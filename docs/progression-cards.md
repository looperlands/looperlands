# Looper, equipment and companion cards

The production client loads `progressioncards` through `app`. The HUD shows equipment, Looper and companion portraits in that order. B/V and gamepad shortcuts still open the player and equipment cards. The companion portrait and menu entry appear when a companion is present or recovering. Cards start closed and remain open during movement and combat. The player card includes class modifiers, companion progress and buff details. The equipped-item card supports weapons, tools and projectile selection. Inventory and settings hide the deck. Escape closes all cards.

## Evolution and companion status

The Looper and companion cards show a timeline only for assets with [configured evolutions](avatar-evolutions.md). Statistics supply optional `avatarEvolution` and `botInfo.evolution` objects. Each contains sorted, unique unlock `levels` and the asset's earned `level`. Temporary event levels leave the timeline unchanged. The card marks unlocked levels in green, outlines the next one in gold and shows the remaining thresholds without revealing future artwork.

The companion card reads active effects from the consumable HUD. Each item effect can include an `image` key for the item consumed, even when the last one has left the inventory. The card shows the effect label alone when artwork is unavailable. The badge above the portrait prioritizes the XP timer. Turning off effect timers keeps the icons and names visible on the card.

Defeat clears the active effects. The game server supplies `botInfo.recoveryMs` for the relay's one-minute recovery window, measured locally from defeat. At zero, the badge reads “Ready” and the card offers to summon the named companion through the existing inventory action. The relay can still decline the request during combat and the player can retry.

A confirmed same-asset level increase opens only the affected cards. Cards enter from the right, receive pixel motes from the world character, fill to 100%, reveal the new level and banner with a pixel burst, then reset to actual overflow progress. An icon travels back to the HUD and is removed when its animation finishes. Total duration is roughly 2.5 seconds, with an 85 ms stagger and small timing jitter. Existing world level-up effects remain; companion level-ups retain their compact notification.

A card opened only for the celebration closes afterward. Previously open cards remain open. Explicitly opening or inspecting a temporary card keeps it open, including during its exit. Overlapping celebrations restart using current state and preserve manual visibility. Death, map/session changes, hidden tabs and destruction cancel effects; map/session changes and death close cards. Animation never gates gameplay or authoritative updates. Existing sound, effects, XP-popup and reduced-motion preferences apply.

The existing `/session/:sessionId/statistics` response adds `experience`: cumulative `{id,type,xp}` snapshots for avatar, equipped NFT weapon/tool, and companion. Only server-cached authoritative totals are used, including unsynced combat XP and persisted farming receipts. No reward endpoint or new persistence path is added.

Positive deltas show `+N XP`, `+N Tool XP` or `+N Companion XP` above the player. **Floating weapon XP messages are deliberately omitted**; weapon XP and level-up cards still update. Initial loads and newly equipped assets establish silent baselines. Repeated/stale lower XP totals do not create duplicate labels. XP within a readback interval coalesces per asset; it is not attributed to an individual source. Ordinary XP does not auto-open cards.

Combat, quests and fishing refresh statistics through existing handlers; quest completion now also refreshes statistics. A non-overlapping read every two seconds while active and visible catches other award sources, including farming. Late statistics from a departed map, session, player or equipment are discarded. Projectile controls are only rebuilt when their equipment or selection changes, preserving focus during ordinary refreshes.

## Validation

`npm test -- --runInBand --coverage=false client/js/progressioncards.test.js client/js/progressioncards.companion.test.js client/js/game.levelup.test.js server/js/ws.statistics.test.js client/js/app.levelup.test.js client/js/consumablehud.test.js client/js/fieldmenu.test.js bin/build-client.test.js`

From `bin/`, `bash build.sh` verifies packaging and entry/worker/dynamic-import assets. Local fixture gameplay verifies production startup, quest XP feedback, level-up cards and temporary-card cleanup; the fixture harness and test reward controls are not shipped.
