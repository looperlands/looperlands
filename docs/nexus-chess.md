# Nexus Chess

Walk to either chair at the chess table near the grand piano in the Nexus Arcade and press **E** or **Play**. The first player can wait while another Looper takes the opposite chair. The board faces each player; use touch, click, or the arrow keys and Enter to move. The server decides legality and the result. Promotion offers four pieces. A player can claim a draw after three repetitions or fifty moves; stalemate, insufficient material, fivefold repetition and the seventy-five move rule end automatically.

Leaving the overlay during a match resigns. After a disconnect, the same game session can rejoin its original chair for sixty seconds. The game is local to the current world and does not persist across server restarts. There is no AI opponent or ranking.

The two chairs are authored in `tools/worlds/duckville.json`; the normal Duckville map exporter validates their walkability and emits both client forms and the server triggers. The artwork follows the original Nexus Arcade lounge preview. It uses the actual Duckville chess station crop (`client/apps/chess/table.webp`), its ivory and onyx piece silhouettes, and editable Pixel Studio pieces and walnut sources (`art/arcade/nexus-chess.pxa` and `art/arcade/nexus-chess-walnut.pxa`). Export their first frames at 1× with transparency to `client/apps/chess/pieces.png` and `client/apps/chess/walnut.png` respectively.
