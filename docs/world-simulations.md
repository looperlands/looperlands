# Shared scene simulations

Enable the effects in the Toolbox for the map or the active scene. Export the map and test the scene in play. The controls select existing workers through the [GPU extension API](gpu-extensions.md). Burrwood keeps its native models and authored placement.

| Effect | What to try | Canvas and WebGL fallback |
| --- | --- | --- |
| Waves | Click or swim in mapped water with wakes enabled. The solver refracts the lit world inside the water mask. | Existing water painter |
| Weather | Select rain, then let it clear. Ground under cover stays drier and exposed patches retain moisture. This uses the local forecast. | Existing rain and puddles |
| Leaves | Walk beneath overhead tiles. The worker treats those tiles as tree crowns, so overhead roofs can also shed leaves. Fallen leaves settle on land when the map has no early material mask. | A few drifting leaves |
| Flock | Visit an outdoor scene in daylight and approach the birds. A family needs three separate horizontal stretches of three adjacent dry, walkable tiles in the retained terrain. | Three feeding birds with the same pixel art |
| Fireflies | Check a snow-free scene at dusk. Clusters reuse the glow and motion of the woodland hollows. | Dusk particles |
| Wind | Watch responsive foliage and water under a travelling gust. | Standard animations |
| Sunlight | Visit a sunlit outdoor canopy with shadow proxies and dynamic lights enabled. | Normal scene lighting |

Ambience must be enabled. Reduced motion stops waves and falling leaves and keeps the birds still. Heavy rain, storms or snow keep birds away. Snow cover suspends local wetness. Each tile in the active area uses 256 bytes of wetness history. A field exceeding the device's buffer limits falls back to standard weather.

The worker uses the resolved map or scene rectangle in art pixels. Changing maps or scenes releases the simulation buffers. GPU passes run on the renderer's device and share its actor, material and lit textures. A scene that happens to use Burrwood's waterfall ID cannot trigger its atlas stamps.
