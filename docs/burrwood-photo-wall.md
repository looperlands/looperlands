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
2. Take a book from Iris at (99, 82). With the feature enabled, use P to
   photograph subjects while the book is active. Finish the book and hand it
   back to Iris. Older shots without a book receipt remain private in the album.
3. Enter at (74, 115). Check the two columns of three frames beside the fireplace. Walk to the left column at
   (39, 753). Press E or tap **View photo wall**. Pick a book, then a photo.
   Check the preview and cancel. Reopen, opt in and confirm. Check the album
   and the frame balance after logging in again.
4. Visit with another wallet and avatar. The wall updates when prints are hung or withdrawn.
   Only the submitting wallet and avatar can withdraw the print. Withdrawal
   releases the slot, deletes its pixels and label, and leaves the frame spent.

## Persistence and limits

The camera sends a digest of a 184 × 100 RGB print alongside visible subject IDs.
The server checks nearby subjects against the active book and signs the digest
with the wallet, avatar and book. The original and the candidate print stay
in the browser until confirmation. Only the print is submitted. The wall returns
the six visible prints, their labels, the waiting count and the caller's own
position. It sends no external media links. Positions 7–30 wait in FIFO order.

The map shows the six prints in reading order, with an acorn in each empty frame.
The room revision triggers a read-only display request for authorized visitors.
Only the visible pixels go to the room, once per revision or entry. The renderer
receives small bitmaps and releases them on exit. Opening the gallery, hanging a
print and withdrawing it still require standing at the left column.

The local platform writes the accepted print, receipt and frame debit in one
file replacement. A receipt is unique per avatar and book and survives withdrawal.
Use one local server per data directory. The local launcher can impersonate test
wallets and the test camera supplies the digest. This cannot authenticate real
media or prove the origin of the pixels against a modified client.

## Production

1. Deploy Platform with both wall migrations, then deploy Game to all servers.
   Follow the [Platform rollout guide](https://github.com/balkshamster/looperlands-platform/blob/main/docs/burrwood-photo-wall-api.md).
   Each game server needs its existing Platform API token with game data read
   and inventory write access. Servers that exchange camera receipts must share
   that key. The game reads the wall grant from the trusted session handoff.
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
4. Follow steps 2–4 above with a new photo. Check the visible prints with a
   second member, then withdraw and verify that the frame stays spent. On
   another server the room refreshes on a one-minute cycle. A non-member
   must receive no pixels. Local and older unsigned photos remain private.

The game signs a digest supplied by the browser after checking nearby matching
subjects for the active book. A modified client can submit other pixels.
Consenting prints can appear immediately without pre-moderation. Platform
retains the print and avatar label until withdrawal or operator removal.
The signed wallet endpoint allows former holders to withdraw as well.
There is no public image URL. Refer to the Platform guide for operator removal
and the retained receipt data.
