# Mini-game highscores

Each board ranks one all-time personal best per Looper across worlds and cabinets. A Looper keeps its score after a transfer. Equal values share a rank, with the earliest recorded achievement shown first. Every panel shows ten Loopers and the current Looper’s best, including ranks outside the top ten.

| Board | Metric | Result source |
| --- | --- | --- |
| `luckyfunkz.best-multiplier` | Highest payout divided by the total stake, rounded to 0.001× | Settled server spin |
| `jackace.win-streak` | Most consecutive profitable rounds in one table session. Break-even preserves the streak. A loss or table reset ends it. | Settled server round, including splits, doubles and insurance |
| `turtlesurfer.gates` | Most gates cleared across all laps of one ride. Dismounting or wiping out with at least one clear records the run. | Server-judged crossings |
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

## Five-point world-record bonus

The Platform credits five spendable daily points for a strictly better global score
that overtakes a different, identified player. The three server-scored boards
qualify (Turtle Surfer, JackAce, LuckyFUNKZ). Browser-reported boards including pinball
continue recording highscores but are not eligible. Ties, empty boards, repeated
submissions, and improvements over one's own best (even on another avatar) do not
pay. Older records without a recorded player wallet keep their place but cannot
trigger a payout. The bonus does not complete a daily goal or advance a weekly streak.

The existing score-write call optionally includes `playerWallet`, taken from the
server-backed session or ride at settlement, not from a browser payload. Deploy the
companion Platform migration and reward code first; older Platform versions simply
ignore this optional field. Rewards start once the updated world servers report results.
