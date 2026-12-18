# High Post
High Post is a friendly two-player card game at the existing card table in Burrwood's The Long Table. Approach from the south and open the existing minigame prompt. The clubhouse entrance retains its existing access rules. The two-card game lets both people commit a card from a private hand before revealing; Classic flips the top card. In Classic practice the Postmaster flips immediately. In Two-card practice the Postmaster pauses to choose a card. Nearby players can watch. Within 12 tiles of the table, passersby hear two cards land together on each public reveal. Private choices stay silent. Open the table to hear its own effects instead.

A match uses 52 cards plus 2 jokers, equal starting piles, and no stakes. After a tie, each side adds a blind card if available. The blind cards stay face down through repeated ties. Only the deciding cards determine who wins the pile. Once it is awarded, both players see every card in the pile before it flies onto the winner’s stack. If the draw pile runs out, shuffle won cards into a new draw pile. At five minutes the current round becomes the final round (a pending tie resolves first), then remaining holdings score by rank. Natural exhaustion ends the match earlier. If both players run out during a tie, each gets back the cards they contributed to the tie pile for scoring. That standoff is a draw and does not rank. Mutual draws end only between rounds; leaving abandons the game. A temporarily disconnected player has 60 seconds to return to the same table on the same server with the same signed-in wallet and Looper. The clock continues. Rejoining with a fresh session makes that match unranked. A server restart does not preserve matches.

Points shown at the table are server-calculated from draw, won, and hand holdings after settlement. The global leaderboard is enabled by default. Set `HIGH_POST_RANKED_ENABLED=0` on the game server to disable it. It accepts completed two-card human matches on distinct wallet, Looper, and session identities. At least one hand must have been revealed through player choices before the timer expires. The complete-deck score is 446. Scores use a separate idempotency key per seat. CPU games, Classic, abandonment and mutual draws do not rank; no Daily Points are awarded. The existing leaderboard shares a rank between equal scores; no additional sweep tiebreak is enabled.

## First game and controls

Select Two-card or Classic, then wait for a friend or choose Play the Postmaster for CPU practice. In Two-card, click a card or press 1 or 2. In Classic, use Flip card or the space bar. The guide explains the first reveal, including a tie-break if necessary. Dismiss it with × or restart it from How to play during a match. Each mode saves its own completion flag in browser storage. When storage is unavailable, the flag lasts until the table closes.

The client uses the public reveal and the previous tie pile for animations and streaks. These effects do not change scores. The arcade passes the SFX volume, mute state and reduced motion preference to the table.

## Artwork

Pixel Studio sources are in `art/burrwood/high-post-*.pxa`. Run the following from the repository root with the Pixel Studio CLI installed.

```sh
for asset in atlas felt icons rail title
do
    pixelstudio render "art/burrwood/high-post-$asset.pxa" --scale 1 -o "client/apps/highpost/high-post-$asset.png"
done
pixelstudio render art/burrwood/high-post-owl.pxa --strip --scale 1 -o client/apps/highpost/high-post-owl.png
```

The card atlas uses 42 × 58 cells in 13 columns and five rows. Cells 52 and 53 are jokers and 54 is the back. The owl strip contains six 60 × 52 frames with one pixel between frames.
