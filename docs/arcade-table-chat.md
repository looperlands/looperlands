# Arcade chat

Nexus Chess, Nexus Bowling, Nexus Darts and Pocket Pool share a collapsible **Table chat** overlay. A message reaches only the human players currently seated at that table. The overlay appears after opponents join, works out of turn, and clears when the participants change. Chat is live only: it is not replayed, stored in the world chat history, or forwarded to Discord. Waiting players, spectators, solos and CPU opponents are not recipients.

**World chat** in the arcade header opens the existing World, My map and direct-message panel without leaving the cabinet. Escape in either chat closes that chat first instead of the game; closing the cabinet restores the world chat panel to its normal place.

The server checks current seat membership and the current chat scope before delivery. The scope changes when the recipients change, so a delayed send cannot be redirected to a new opponent. Text is plain, filtered, capped at 240 characters, and rate-limited per sender. The guest cannot specify an arbitrary recipient. Pocket Pool retains its existing server packet for older clients; new clients also send the scope.
