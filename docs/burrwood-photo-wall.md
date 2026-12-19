# The Long Table photo wall

The six frames are part of the room scenery. They stay visible when the wall
is disabled or a photo request fails. Viewing prints still requires access.

![Six empty frames beside the fireplace](images/burrwood-empty-frames.png)

## Local playtest

Build and start [Mapmaker](../RUN-NATIVE-README.md) with the documented development
settings, including `LOOPERLANDS_LOCAL_PLAYTEST=1` and `LOOPERLANDS_BIND_ADDRESS=127.0.0.1`.
Add `WOODLAND_PHOTO_WALL_ENABLED=1` before starting the server. Use an isolated
`LOOPERLANDS_LOCAL_DATA_DIR` and synthetic test identities and photos only.
The local wall is disabled by default. Production uses a signed Platform session.

1. In Playtest choose Burrwood, a Woodland Folk avatar and local door access
   **Allow all**, or a test wallet in `BURRWOOD_LOCAL_HOLDERS`. Keep the same
   browser, game origin, wallet and avatar for the book and its frame.
2. Bring two or more empty frames from Iris. Open the camera and take photos anywhere.
   Old album photos work too. Use the same browser, origin, wallet and avatar.
3. Enter at (74, 115). Walk to the left column at (39, 753) and press E or tap
   **View photo wall**. Choose from album, browse the pages and tap a photo
   for a larger preview. Pick the frame type if you have several. Hang the
   photo or join the queue for one frame.
4. Choose **Hang another photo** to spend one more frame. Multiple frames
   of the same type work too. Each new print has its own place on the wall
   or in the queue. Check that the balance survives reconnecting.
5. Select one of your prints from the dropdown, or click its thumbnail in
   the gallery to enlarge and select it. **Change photo** replaces only that
   print for free, even while waiting or when you have no empty frames left.
   The print keeps its number and place. Check the other prints are unchanged.
6. Only the submitting wallet and avatar can change or withdraw a print in game.
   **Withdraw** shows the selected print or queue position before confirmation.
   It releases that slot, deletes its pixels and label, and leaves the frame spent.

![Local picker with a sample album on page two](images/burrwood-wall-picker.png)

![Three prints from one player with a fourth frame available](images/burrwood-multiple-prints.png)

## Persistence and limits

Only the selected 184 × 100 RGB print is submitted when the player publishes.
The original stays in IndexedDB. No book completion, camera receipt or
subject match is needed. The wall returns up to six visible prints, their labels,
the waiting count and the caller's own print IDs and positions in `myEntries`.
Positions 7–30 wait in FIFO order. Queued photos stay private.

The map shows the six prints in reading order, with an acorn in each empty frame.
The room revision triggers a read-only display request for authorized visitors.
Only the visible pixels go to the room, once per revision or entry. The renderer
receives small bitmaps and releases them on exit. Opening the gallery, hanging a
print and withdrawing it still require standing at the left column.

The local platform writes the accepted print, receipt and frame debit in one
file replacement. A receipt identifies one purchase and survives withdrawal.
Use one local server per data directory. The local launcher can impersonate test
wallets. Use synthetic data only.

## Production

1. Deploy Platform with the three legacy wall migrations and the automatic
   PostgreSQL upgrade `Version20261219230000`, then deploy Game to all servers.
   Follow the [Platform rollout guide](https://github.com/balkshamster/looperlands-platform/blob/main/docs/burrwood-photo-wall-api.md).
   Each game server needs its existing Platform API token with game data read
   and inventory write access. The game reads the wall grant from the trusted session handoff.
2. After staging verification and review of the sharing and moderation limits,
   enable `WOODLAND_PHOTO_WALL_ENABLED=1` on the **Platform web service**.
   The production game ignores its local playtest flag. Set the Platform flag
   to 0 to disable the wall without discarding spent-frame receipts.
3. Start a game from the lobby with a Woodland Folk holder account. The game
   session works across login networks without a separate wallet signature.
   Platform still checks ownership on Base. Free and shared event avatars can
   view prints. Use a persistent Looper to hang or withdraw your own print.
   Start a new game session after eight hours. Keep the same browser and
   origin for the album.
4. Follow steps 2–6 above with multiple photos. Check the visible prints with a
   second member and verify that the withdrawn frame stays spent. On
   another server the room refreshes on a one-minute cycle. A non-member
   must receive no pixels.

A modified client can supply other pixels. Prints appear immediately.
Platform retains the current print and avatar label until withdrawal or removal.
The signed wallet endpoint allows former holders to withdraw as well.
There is no public image URL. Refer to the Platform guide for operator removal
and the retained receipt data.
