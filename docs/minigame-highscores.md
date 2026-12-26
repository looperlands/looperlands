# Mini-game highscores

Each board ranks one all-time personal best per Looper across worlds and cabinets. A Looper keeps its score after a transfer. Equal values share a rank, with the earliest recorded achievement shown first. Every panel shows ten Loopers and the current Looper’s best, including ranks outside the top ten.

| Board | Metric | Result source |
| --- | --- | --- |
| `luckyfunkz.best-multiplier` | Highest payout divided by the total stake, rounded to 0.001× | Settled server spin |
| `jackace.win-streak` | Most consecutive profitable rounds in one table session. Break-even preserves the streak. A loss or table reset ends it. | Settled server round, including splits, doubles and insurance |
| `turtlesurfer.precision` | Total points across one ride: 100–150 per clear based on the crossing's distance from gate centre relative to gate width; misses give no points. Dismount or wipeout with at least one clear records the run. | Server-judged crossings |
| `turtlesurfer.gates` | Classic archive: most gates cleared across all laps of one ride. Historical results stay separate and are not converted. | Server-judged crossings |
| `piano.song-<index>-v1` | Best completed performance per Nexus Grand arrangement | Server-scored lane timing, holds and streaks |
| `darts.nexus-nine` | Points on a completed nine-dart card at the Nexus Arcade board, up to 501 | Server-scored from the horizontal and vertical lock times |
| `highpost.long-table-v1` | Highest card value in one completed two-card human match, up to 446 (enabled by default) | Server settlement of remaining holdings |
| `fairslice.full-game-v1` | Highest total across all 20 pies in one game, up to 28,000 points | Server-scored cuts and berry placement for each pie |
| `bowling.tenpin-solo-v1` | Best completed solo ten-frame game, including tenth-frame bonus balls, up to 300. Head-to-head does not rank. | Server-simulated rolls and pinfall |
| `skeeball.nexus` | Points from nine Skee-Ball rolls, including jackpot cups | Server replay |
| `crossing.nexus` | Rush Crossing progress, collected tickets and time bonuses across three lives | Server replay |
| `duckshot.nexus` | Duck Snap photo accuracy, streaks and golden ducks across three flights | Server replay |
| `ufochase.classic` | Highest points when clearing the arena or losing the last life. All three lives share one playthrough. | Client-reported |
| `spaceowls.classic` | Highest points in one completed playthrough | Client-reported |
| `penguinglide.fewest-moves` | Fewest moves in the solved paths of all 13 mazes. Undo and maze restarts discard the superseded path. | Client-reported |

The website’s Hall of Legends reads board definitions from the public game-server `GET /minigame-boards` catalog. Each definition includes the board ID, display name, metric, unit, ranking direction and result source, with an optional scale and singular unit. The platform supplies the top ten from the same personal bests used in-game.

## Add a game

1. Register a stable board ID in `server/js/minigameboards.js`. Declare its name, metric, integer bounds, display unit, ranking direction and result source. Use a new ID when the rules change enough to make scores incomparable.
2. Record the result at the game’s completion boundary using one of the integrations below.
3. Call `window.LooperHighscores.open(boardId)` from the game's menu or final screen. Call `window.LooperHighscores.close(boardId)` on teardown.

### Server-scored game

Generate a UUID when the authoritative round starts. Keep it with the round through settlement and retries. After successful settlement, send the result with the NFT ID from the authenticated session.

```js
platformClient.recordMinigameScore(boardId, round.id, session.nftId, score)
    .catch(error => console.warn('Score delivery failed:', error.message));
```

The client retries transient platform failures with the same UUID. A retry of an accepted result receives the same acknowledgement. Reusing an ID with a different Looper or score returns a conflict. After retries are exhausted, the game logs the delivery failure and the settlement stands. Outstanding score writes are held in memory during delivery.

### Client-reported game

Capture the ticket promise on the playthrough so a restart can begin while the prior result is in flight. Handle ticket or submission failures as an unavailable score. Abandoning a run has no result.

```js
const ticket = window.LooperHighscores.startRun(boardId).catch(() => null);
// At the end of this playthrough:
const runId = await ticket;
if (runId) await window.LooperHighscores.finishRun(boardId, runId, score);
```

The host handles these calls for iframe games. Space Owls sends a playthrough number at start and again with its final points. The active world session binds the ticket to the Looper and board. Tickets expire after 24 hours, disconnecting retires the player's tickets, and rapid restarts are rate-limited. Browser results are labeled in the panel. Local standalone scores stay in their original store.

## Platform and rollout

Deploy the companion `looperlands-platform` migration `Version20261201120000` and API first, then deploy the world servers with the rebuilt client. The existing game-server token needs `game_data_read` and `game_data_write_activity`.

- `PUT /api/game/minigame-highscores/{boardId}/runs/{runId}` accepts `{nftId, value, direction}` from a game server. The first accepted result establishes the board's direction. The platform resolves the asset, records the run and conditionally updates its personal best in one transaction.
- `GET /api/game/minigame-highscores/{boardId}?nftId=…` returns `{entries, personalBest}`. Each entry contains `rank`, `name`, `value` and `isMe`. The world server adds the display metadata.

Mapmaker saves scores in its local platform state. The Space Owls world preview has a temporary score store for its fixture session.

## A Fair Slice

The first serving at Rye Bakery starts a game for the active Looper. The server
returns a run ID and the score for each pie served so far. Later servings include
that ID. The server checks the player’s location and recalculates each score from
the cuts. Each pie earns up to 1,000 points for even areas, 300 for wishes and
100 for using the fewest cuts. Pies may be served in any order. Serving the same
pie again replaces its score in the current game.

The twentieth distinct pie locks the total. The server records it once, using the
same run ID for delivery retries. Closing the bakery abandons an unfinished game.
Historical per-pie records stay separate because they may come from different
games. The website lists only the full-game board once all world servers have
updated and the platform’s five-minute catalog cache has refreshed. The bakery
quest still checks each serving independently. No Daily Points are awarded.

## Ranked Midway rounds

Skee-Ball, Rush Crossing and Duck Snap share a replay format. Start on the
game’s trigger in Duckville. The Duck Snap cabinet and Butterfly Grove Garden
dock use one board. The world server issues a run ID and random seed for the
authenticated Looper. The client sends `{replay: {version: 1, ticks, inputs}}`
at the end of the round. Each input is a pair of the zero-based tick and an
action array. The server checks chronological order, a limit of four actions
per tick, each game's input and duration bounds, and elapsed time.

The world server runs the [shared rules](../shared/js/midway.js) at 30 ticks
per second and records the computed score only when the replay ends exactly
on the final tick. A retry must reuse the same inputs and run ID. Spectator
messages never submit scores. These three boards track personal bests and
global rankings without awarding Daily Points.

## Verified Pinball scores and five-point world-record bonus

Dragonforge, Lunaria Orbit, and Nexus Undertow use the same fixed-tick engine in
the cabinet and on the server. At the cabinet, the active session receives a
table-bound run ticket. The cabinet submits timed control inputs (flippers,
plunger, and nudges) and engine ticks, not its score. The world server replays
them, accepts only a completed three-ball game, and computes the recorded score.
Time, input count and concurrent validation are bounded. Replay validation
cannot prove that a human, rather than a bot, generated legal inputs.

The Platform credits five spendable daily points if the verified score strictly
beats the global record of another identified player. The three Pinball tables
are the **only** reward boards. Ties, empty boards, identical-wallet improvements
(including on a different avatar), repeated submissions, and older records without
a recorded player wallet do not pay. Existing records keep their place. This
bonus does not complete a daily goal or advance a weekly streak.

The existing score-write call optionally includes `playerWallet`, taken from the
server-backed session after replay, not from the browser proof. The Platform
returns `pointsAwarded`, including on same-run retries without awarding again.
The cabinet shows a Daily Points card for a confirmed five-point award. If the
player has already restarted or left the cabinet, the card appears back in the
world during the same session. A missing reward result from an older Platform
is shown as “Global score saved. Reward status unavailable.” The cabinet retries
temporary submission failures on the original ticket.

In production the world server sends confirmed five-point records to the
Discord game log. A channel cache miss triggers a channel lookup. If delivery
fails after the Discord client's retries, the server logs the board and run ID.
Mapmaker uses its local Points Exchange balance and the same record rules.

Deploy the companion Platform migration and reward code first; older Platform
versions ignore the optional field and cannot award points. Roll out the new
world servers and rebuilt client together. Older browser-only Pinball
submissions are no longer accepted by the new world servers.

### Duckville UFO Chase replay (protocol 1)

Upgraded clients can request a seeded run at the Duckville cabinet. The Game Server
binds the seed to the current Looper, session and ticket, then recomputes the final
score against Duckville's exported collision grid and tunnels at 30 ticks/second.
A proof must contain the chronological turn inputs and finish exactly on the winning
or final-lost tick. Proofs are bounded to 20 active minutes and 6,000 inputs (8 per tick);
the verifier also checks the elapsed server time and limits concurrent replays.
A network timeout does not prevent local play.

The board ID, direction and historic rows stay unchanged. Legacy clients can still
save an **unverified** score using the old run ticket; no wallet is forwarded for
that result and it cannot earn Daily Points. The Platform requires the companion
trusted-board allowlist addition for UFO Chase record rewards. A higher verified
result does not earn points for replacing a legacy leader with unknown ownership.
