# Trigger & event builder

Open **Triggers & events**, choose a map and click **New rule**. Give the rule a name, choose its **When** event, add any **If** conditions, then arrange its **Then** actions. Conditions must all pass; invert a condition to require its opposite. Actions run in order.

For a boss gate, start with the **Boss → gate preset**. Select the boss mob and the gate's exact Trigger ID. The gate connections list shows matching entrances and links to **Doors & portals**, where you can change their trigger conditions and messages. Activating a trigger satisfies that trigger condition; the gate's other requirements still apply. Add a private NPC or player message, or a notification, after activation to explain what happened. These fields use the [shared dialogue editor](mapmaker-dialogues.md#shared-dialogue-editor), including styles, preview and Undo. Notifications and private speech support all four styles in the game.

Events include player spawn, mob kills, item loot, quest completion, NPC interaction, areas and trigger changes. Conditions cover kills, current inventory, quests, level and active triggers. Actions include trigger changes, messages, quest requests, sound and music. The editor only offers supported game blocks. Trigger feedback cycles are rejected when saving; disabling a rule removes it from the active flow.

## Test and save

Expand the player setup and enter inventory, kills, quests and active triggers, then simulate the selected event. The log shows whether conditions pass and which actions are requested. Preview state is separate from your saved game. Quest requests in this simulation do not verify objectives, eligibility or rewards.

Triggers belong to the running map world and can affect other players there. The legacy flow engine stops a chain if an action fails, including trying to activate an already active trigger. Keep repeated events in mind when ordering actions.

**Save** writes the map's rules section to `tools/worlds/<map>.json`, preserving its dialogues and atmosphere. Concurrent edits to the same section require a reload before saving. Use **Build tools**, then start a fresh local session to exercise the actual rule and gate. The same saved rules load in production after commit and deployment, alongside existing Platform flows. Saving only changes your checkout; it does not deploy or modify the Platform flow.

Continue with [Doors & portals](mapmaker-doors.md), [Dialogue trees](mapmaker-dialogues.md) and [Building maps](mapmaker-building.md).

Successful interactions emit **Player uses an interaction**. Select the interaction and a named action, or choose any successful action. From the saved interaction editor, **Connect this action to an event** opens a matching rule or drafts one with the references filled in. See [Interactions](mapmaker-tile-actions.md).

## Mechanisms

Open **Gameplay → Mechanisms** to connect floor controls and scene signals to a shared map trigger or a hidden Tiled layer. Choose **New mechanism**, name the connection and select its output.

- **Map trigger** powers doors, portals and lifts with the same Trigger ID. It also fires the existing trigger events. Use one owner per trigger. Give the mechanism a fresh ID that no Tiled area, sequence or event action writes to.
- **Hidden layer** shows an existing hidden layer while the connection is on. The layer can change collisions. If a player is standing on a bridge, it stays open until everyone has crossed. Build the map after adding a hidden layer in Tiled.

Choose **All inputs are on** or **Any input is on**. Use **Add input** to combine up to twelve inputs. For a floor control, select its placement button and click the map or enter whole tile coordinates. Red tiles are blocked.

- A **pressure plate** stays on until the last player leaves.
- A **toggle switch** changes state when the first player steps on. Everyone must step off before the next toggle. Multiple connections referencing the same control share its state.
- A **scene signal** reads a named boolean from a map script. In Relay-07 Works, docking the crate sets `relay-factory.bridge`, which shows the `Transfer span` layer. Keep this link for the factory route.
- A **map trigger** can drive a hidden layer. For trigger-to-trigger rules with conditions, use **Triggers & events**.

For a two-player lift, set the lift's Trigger ID to `freight_ready` in **Doors & portals**. Create a mechanism with that trigger as its output and two pressure plates as inputs. Choose **All inputs are on**. A third player can ride while both plates are occupied. Use switches if you want the players operating the controls to ride too.

**Save mechanisms** updates only the `mechanisms` section of `tools/worlds/<map>.json`. Restart the local game server to reload the connections, then start a fresh session. Control states are shared within a running world and reset on restart. The marker is drawn by the game. Terrain, artwork and door destinations stay in Tiled.

For a custom puzzle, declare `signals: ['ready']` on its world definition and implement `signal(key)` on its scene. Return a boolean from the authoritative puzzle state. The editor offers `<definition-id>.ready` on that map. The scene keeps ownership of the puzzle, rewards and animations.
