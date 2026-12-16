# The Long Table photo wall

## Local playtest

Build and start [Mapmaker](../RUN-NATIVE-README.md) with the documented development
settings, including `LOOPERLANDS_LOCAL_PLAYTEST=1` and `LOOPERLANDS_BIND_ADDRESS=127.0.0.1`.
Add `WOODLAND_PHOTO_WALL_ENABLED=1` before starting the server. Use an isolated
`LOOPERLANDS_LOCAL_DATA_DIR` and synthetic test identities and photos only.
The wall is disabled by default and unavailable in production.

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
with the local wallet, avatar and book. The original and the candidate print stay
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

[Platform #65](https://github.com/balkshamster/looperlands-platform/pull/65)
provides the signed wallet wall and queue contract. It requires a pre-approved
media UUID. There is no live integration in this playtest. Before enabling a
live version, the platform needs trusted private print provisioning, member-only
image retrieval, a signed game identity handoff, atomic book/frame validation and
debit with the acceptance receipt, and an owner lookup for queued or withdrawn
entries after reconnect. Keep wallet proof, finalized membership checks and former
member withdrawal on the platform. Define moderation and retention including
deletion on withdrawal. Public Memories cannot be used for this.
